"""
Sikt Surveybanken -> Bronze, pass 1: what every study page shows without a login, for the whole catalogue (~3,100 studies).
Fast: no frequency tables here (Sikt rate-limits those); pass 2, sikt_counts.py, adds them to the same files.

    data/bronze/sikt/<NSDxxxx>/<NSDxxxx>_metadata.json   Study documentation and variables (question text, options), as the
                                                         API returns them; "frequencies" stays {} until sikt_counts.py fills it
    data/bronze/sikt/metadata_index.json                  status of every study, rewritten after each one

Run from the project root:
    uv run python sources/bronze/sikt.py 3
    uv run python sources/bronze/sikt.py all
    uv run python sources/bronze/sikt.py all --retry   # also retry studies that failed before
"""
import asyncio
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from rich.console import Console

from core.client import AsyncClient
from core.files import layer_dir, load_json, save_json

API = "https://api.nsd.no/graphql"
HEADERS = {"Content-Type": "application/json", "Origin": "https://surveybanken.sikt.no"}
args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
LIMIT = None if args[:1] in ([], ["all"]) else int(args[0])
RETRY = "--retry" in sys.argv
CONCURRENCY = 8                 # requests and studies in flight (Ayoub emailed Sikt; lower it if they ask)
VARIABLES_PER_REQUEST = 100     # 10 aliased batches of 10, the API's max per batch (tested 14 Nov)
MAX_FAILED = 10                 # stop after this many studies fail in a row

BRONZE = layer_dir("bronze", "sikt")
INDEX = BRONZE / "metadata_index.json"
console = Console()

ML = "{ en no }"
SEARCH = """query($input: ElasticSearchInput!) { elasticSearch { searchForStudiesQuery(input: $input, repo: FDATA_HARVESTER) {
  edges { node { id version studyNumber caseQuantity startDate endDate topic citation { title { en no } publisher { en no } } } }
  pageInfo { totalCount } } } }"""

DOCUMENTATION = f"""query($id: ID!, $version: Int) {{ search {{ studyMetadata(id: $id, version: $version, instance: PUBLISHED, agencyId: NO_NSD) {{
  id version studyNumber studyVersion embargo analysisUnit kindOfData
  title {ML} alternateTitle {ML} abstract {ML} license {ML} universe {ML} financing {ML}
  kindOfDataControlledVocabulary {ML} analysisUnitControlledVocabulary {ML}
  citation {{ internationalIdentifier internationalIdentifierUrl date title {ML} subTitle {ML} purpose {ML} publisher {ML}
    creators {{ role name {ML} organization {ML} }} projectLeader {{ name {ML} organization {ML} }} }}
  archive {{ restrictions {ML} accessConditions {ML} citationRequirement {ML} disclaimer {ML} }}
  coverage {{ topicalCoverage {{ subject keyword {ML} subjectControlledVocabulary {ML} }}
    spatialCoverage {{ countryCode lowestLevel description {ML} }} temporalCoverage {{ referenceDate {{ startDate endDate }} }} }}
  dataCollection {{ weighting {ML} timeMethod {ML} samplingProcedure {ML} responseRate {ML} notes {ML}
    collectionEvents {{ dataSource modeOfCollection {ML} dataCollectionDate {{ startDate endDate }} }} }}
  themes {{ name {ML} label {ML} }} series {{ id version title {ML} }} fundingSources {{ grantNumber agency {ML} }}
  relatedMaterials {{ url mimeType title {ML} typeOfMaterial {ML} }}
  dataFiles {{ id version disseminationLimitation caseQuantity variableCount label {ML} }} }} }} }}"""

GROUPS = f"""query($id: ID!, $version: Int) {{ search {{ dataFileMetadata(id: $id, version: $version, agencyId: NO_NSD, instance: PUBLISHED) {{
  defaultWeight {{ name {ML} }}
  variableGroups {{ label {ML} typeOfGroup {{ value }} variables {{ id version }}
    variableGroups {{ label {ML} typeOfGroup {{ value }} variables {{ id version }} }} }} }} }} }}"""

VARIABLE_FIELDS = f"""id version name {ML} label {ML} literalQuestion {ML} preQuestion {ML} postQuestion {ML}
  interviewerInstructions {ML} filter {ML} description {ML} concept {{ label {ML} }} measurementLevel dataType isWeight
  codeList(first: 20000) {{ pageInfo {{ totalCount hasNextPage }} edges {{ node {{ value isMissing label {ML} }} }} }}"""


async def gql(client: AsyncClient, query: str, variables: dict, partial: bool = False):
    """partial=True returns (data, error messages) instead of raising, so the caller decides what was lost."""
    for attempt in range(6):
        response = await client.post(API, json={"query": query, "variables": variables})
        response.raise_for_status()
        body = response.json()
        messages = [error.get("message") or "" for error in body.get("errors") or []]
        if attempt < 5 and any("429" in message for message in messages):
            console.print(f"[yellow]Sikt rate limit (429): waiting {15 * 2 ** attempt} s[/yellow]")
            await asyncio.sleep(15 * 2 ** attempt)                  # Sikt's rate limit, reported inside a 200 answer
            continue
        if partial:
            return body.get("data") or {}, messages
        if messages:
            raise RuntimeError(str(messages)[:300])
        return body["data"]


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def name(variable: dict) -> str:
    return (variable.get("name") or {}).get("en") or (variable.get("name") or {}).get("no") or ""


def coded(data_file: dict) -> list[str]:
    """Variables Sikt can tabulate: they have a code list and the file allows analysis (not NoDiss)."""
    if data_file["file"].get("disseminationLimitation"):
        return []
    return [name(v) for v in data_file["variables"] if (v.get("codeList") or {}).get("edges")]


async def fetch_variables(client: AsyncClient, refs: list[dict]) -> list[dict]:
    batches = [refs[i:i + 10] for i in range(0, len(refs), 10)]
    declare = ", ".join(f"$i{k}: [IdVersionInput!]!" for k in range(len(batches)))
    body = " ".join(f"a{k}: multipleVariableMetadata(items: $i{k}, agencyId: NO_NSD, instance: PUBLISHED) {{ {VARIABLE_FIELDS} }}"
                    for k in range(len(batches)))
    data = await gql(client, f"query({declare}) {{ search {{ {body} }} }}", {f"i{k}": batch for k, batch in enumerate(batches)})
    return [variable for k in range(len(batches)) for variable in data["search"][f"a{k}"] or []]


async def scrape(client: AsyncClient, node: dict) -> dict:
    """Save one study's documentation and variables; returns its counts for the index."""
    number = node["studyNumber"] or node["id"]
    study = (await gql(client, DOCUMENTATION, {"id": node["id"], "version": node["version"]}))["search"]["studyMetadata"]
    files = []
    for data_file in study.get("dataFiles") or []:
        meta = (await gql(client, GROUPS, {"id": data_file["id"], "version": data_file["version"]}))["search"]["dataFileMetadata"]
        refs = [{"id": v["id"], "version": v["version"]} for group in meta["variableGroups"] or []
                for g in [group, *(group.get("variableGroups") or [])] for v in g["variables"] or []]
        chunks = await asyncio.gather(*(fetch_variables(client, refs[i:i + VARIABLES_PER_REQUEST])
                                        for i in range(0, len(refs), VARIABLES_PER_REQUEST)))
        variables = [v for chunk in chunks for v in chunk]
        if len(variables) != len(refs):                              # an empty alias would otherwise drop variables silently
            raise RuntimeError(f"file {data_file['id']}: got {len(variables)} of {len(refs)} variables")
        files.append({"file": data_file, "default_weight": meta.get("defaultWeight"), "groups": meta["variableGroups"],
                      "variables": variables, "frequencies": {}, "frequencies_failed": {}})
    folder = BRONZE / number
    folder.mkdir(exist_ok=True)
    save_json(folder / f"{number}_metadata.json", {"search": node, "documentation": study, "data_files": files})
    analysable = sum(len(coded(f)) for f in files)
    return {"variables": sum(len(f["variables"]) for f in files), "coded": analysable,
            "frequencies": "pending" if analysable else "none"}      # "pending": sikt_counts.py fills the counts


async def run(todo: list, work, index: dict, index_path: Path, label: str) -> None:
    """Run work(key) for each key, CONCURRENCY at a time. The index is saved after every study; failures are printed
    as they happen and kept in the index (--retry redoes them); MAX_FAILED failures in a row stop the run."""
    in_a_row, stop, slots = 0, asyncio.Event(), asyncio.Semaphore(CONCURRENCY)

    async def one(key: str):
        nonlocal in_a_row
        async with slots:
            if stop.is_set():
                return
            try:
                result = await work(key)
                index[key] = {"status": "done", **result, "error": None, "at": now()}
                in_a_row = 0
                done = sum(entry["status"] == "done" for entry in index.values())
                console.print(f"{label} done {key}: " + ", ".join(f"{k} {v}" for k, v in result.items()) + f" ({done} done)")
            except Exception as error:
                index[key] = {"status": "failed", "error": f"{type(error).__name__}: {error}"[:300], "at": now()}
                console.print(f"[red]{label} FAILED {key}: {index[key]['error']}[/red]")
                in_a_row += 1
                if in_a_row == MAX_FAILED:
                    stop.set()
                    console.print(f"[red]Stopped: {MAX_FAILED} studies failed in a row. Rerun later to continue.[/red]")
            save_json(index_path, index)

    await asyncio.gather(*(one(key) for key in todo))
    entries = index.values()
    console.print(label, Counter(entry["status"] for entry in entries),
                  {k: sum(entry.get(k) or 0 for entry in entries) for k in ("variables", "coded", "tables", "tables_failed")})
    for error, n in Counter((entry.get("error") or "")[:120] for entry in entries if entry["status"] == "failed").most_common(5):
        console.print(f"[red]{n} studies failed: {error}[/red]")


async def main():
    client = AsyncClient(headers=HEADERS, concurrency=CONCURRENCY)
    try:
        found = (await gql(client, SEARCH, {"input": {"query": "*", "first": 5000}}))["elasticSearch"]["searchForStudiesQuery"]
        nodes = {edge["node"]["studyNumber"] or edge["node"]["id"]: edge["node"] for edge in found["edges"]}   # one page: small pages repeat and skip
        if len(nodes) < found["pageInfo"]["totalCount"]:
            raise RuntimeError(f"search returned {len(nodes)} of {found['pageInfo']['totalCount']} studies: raise 'first'")
        index = load_json(INDEX, {})
        skip = {"done"} if RETRY else {"done", "failed"}
        todo = [key for key in list(nodes)[:LIMIT] if index.get(key, {}).get("status") not in skip]
        console.print(f"Sikt metadata: {len(nodes)} studies in the catalogue, {len(todo)} to scrape")
        await run(todo, lambda key: scrape(client, nodes[key]), index, INDEX, "metadata")
    finally:
        await client.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        console.print("[yellow]Interrupted: rerun to continue.[/yellow]")
