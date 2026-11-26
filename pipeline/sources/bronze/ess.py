"""
European Social Survey -> Bronze: questions, answer options and counts (total and per country) for all 11 rounds,
from the open API that also serves Sikt. Respondent rows need a free account and are not fetched.

    data/bronze/ess/<ESSn>/<ESSn>_metadata.json   documentation + per main data file: variables (as the API returns them) and counts
    data/bronze/ess/index.json                    status of each round and pass

Two passes over all rounds: metadata (fast), then frequencies (slow: the API rate-limits counts).

Run from the project root:
    uv run python sources/bronze/ess.py ESS11
    uv run python sources/bronze/ess.py all [--retry]
"""
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from rich.console import Console

from core.client import Client
from core.files import layer_dir, load_json, save_json

API = "https://api.nsd.no/graphql"
SERIES = "321b06ad-1b98-4b7d-93ad-ca8a24e8788a"
AGENCY = "INT_ESSERIC"
args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
ROUNDS = None if args[:1] in ([], ["all"]) else set(args)         # e.g. ESS11 ESS10
RETRY = "--retry" in sys.argv
VARIABLES_PER_REQUEST = 100     # 10 aliased batches of 10, the API's max per batch
TABLES_PER_REQUEST = 10

BRONZE = layer_dir("bronze", "ess")
INDEX = BRONZE / "index.json"
client = Client(headers={"Content-Type": "application/json", "Origin": "https://ess.sikt.no"})
console = Console()

ML = "{ en no }"
ROUND_LIST = f"""query {{ search {{ seriesMetadata(id: "{SERIES}", agencyId: {AGENCY}, instance: PUBLISHED) {{
  studies {{ id version title {ML} }} }} }} }}"""

DOCUMENTATION = f"""query($id: ID!, $version: Int) {{ search {{ studyMetadata(id: $id, version: $version, instance: PUBLISHED, agencyId: {AGENCY}) {{
  id version studyNumber studyVersion embargo analysisUnit kindOfData
  title {ML} alternateTitle {ML} abstract {ML} license {ML} universe {ML} financing {ML}
  citation {{ internationalIdentifier internationalIdentifierUrl date title {ML} publisher {ML} }}
  archive {{ restrictions {ML} accessConditions {ML} citationRequirement {ML} }}
  coverage {{ topicalCoverage {{ subject keyword {ML} }} spatialCoverage {{ countryCode }} temporalCoverage {{ referenceDate {{ startDate endDate }} }} }}
  dataCollection {{ weighting {ML} timeMethod {ML} samplingProcedure {ML} responseRate {ML} }}
  mainDataFiles {{ id version disseminationLimitation caseQuantity label {ML} }} }} }} }}"""

GROUP = f"label {ML} variables {{ id version }}"
DATA_FILE = f"""query($id: ID!, $version: Int) {{ search {{ dataFileMetadata(id: $id, version: $version, agencyId: {AGENCY}, instance: PUBLISHED) {{
  defaultWeight {{ name {ML} }} variableList {{ id version }}
  variableGroups {{ {GROUP} variableGroups {{ {GROUP} variableGroups {{ {GROUP} }} }} }} }} }} }}"""

# ESS keeps the question text in question / preQuestionStr / postQuestionStr; literalQuestion is empty (tested 14 Nov)
VARIABLE_FIELDS = f"""id version name {ML} label {ML} question preQuestionStr postQuestionStr literalQuestion {ML} preQuestion {ML}
  postQuestion {ML} interviewerInstructions {ML} filter {ML} description {ML} processDescription {ML} role {ML} concept {{ label {ML} }}
  measurementLevel dataType isWeight
  codeList(first: 20000) {{ pageInfo {{ totalCount hasNextPage }} edges {{ node {{ value isMissing label {ML} }} }} }}"""

TABLE_FIELDS = "variableValues { codeList { value } } table { path count } subtotals { grandTotal { count } }"


def gql(query: str, variables: dict, partial: bool = False):
    """partial=True returns (data, error messages) instead of raising, so the caller decides what was lost."""
    for attempt in range(6):
        response = client.post(API, json={"query": query, "variables": variables})
        response.raise_for_status()
        body = response.json()
        messages = [error.get("message") or "" for error in body.get("errors") or []]
        if attempt < 5 and any("429" in message for message in messages):
            console.print(f"[yellow]Rate limit (429): waiting {15 * 2 ** attempt} s[/yellow]")
            time.sleep(15 * 2 ** attempt)                          # the rate limit comes inside a 200 answer
            continue
        if partial:
            return body.get("data") or {}, messages
        if messages:
            raise RuntimeError(str(messages)[:300])
        return body["data"]


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def name(variable: dict) -> str:
    return (variable.get("name") or {}).get("en") or ""


def fetch_variables(refs: list[dict]) -> list[dict]:
    batches = [refs[i:i + 10] for i in range(0, len(refs), 10)]
    declare = ", ".join(f"$i{k}: [IdVersionInput!]!" for k in range(len(batches)))
    body = " ".join(f"a{k}: multipleVariableMetadata(items: $i{k}, agencyId: {AGENCY}, instance: PUBLISHED) {{ {VARIABLE_FIELDS} }}"
                    for k in range(len(batches)))
    data = gql(f"query({declare}) {{ search {{ {body} }} }}", {f"i{k}": batch for k, batch in enumerate(batches)})
    return [variable for k in range(len(batches)) for variable in data["search"][f"a{k}"] or []]


def tabulate(data_file: dict, study: dict, names: list[str]) -> tuple[dict, list[str]]:
    """Counts per option, total and by country (zero cells dropped)."""
    declare = ", ".join(f"$f{k}: FrequencyTabulationInput!" for k in range(len(names)))
    body = " ".join(f"t{k}: frequencyTabulation(input: $f{k}) {{ {TABLE_FIELDS} }}" for k in range(len(names)))
    datafile = {"id": data_file["id"], "version": data_file["version"], "studyId": study["id"], "studyVersion": study["version"]}
    inputs = {f"f{k}": {"datafile": datafile, "agencyId": AGENCY, "instance": "PUBLISHED",
                        "breakVariables": [n] if n == "cntry" else [n, "cntry"],
                        "includeMissing": True, "includeEmpty": True, "includeSubtotals": True,
                        "subtotalsMeasures": ["COUNT"], "metadataLanguage": "en"} for k, n in enumerate(names)}
    data, messages = gql(f"query({declare}) {{ analysis {{ {body} }} }}", inputs, partial=True)
    tables = {}
    for k, n in enumerate(names):
        table = (data.get("analysis") or {}).get(f"t{k}")
        if not table or not table.get("variableValues"):
            continue
        codes = [[code["value"] for code in values["codeList"]] for values in table["variableValues"]]
        counts, by_country = {}, {}
        for row in table["table"]:
            if row["count"]:
                code = codes[0][row["path"][0]]
                counts[code] = counts.get(code, 0) + row["count"]
                if len(codes) > 1:
                    by_country.setdefault(codes[1][row["path"][1]], {})[code] = row["count"]
        tables[n] = {"counts": counts, "by_country": by_country,
                     "total": ((table.get("subtotals") or {}).get("grandTotal") or {}).get("count")}
    return tables, messages


def fetch_tables(data_file: dict, study: dict, names: list[str]) -> tuple[dict, dict]:
    """Tables, and {name: error} for variables the API cannot tabulate. A refused batch is retried one variable at a time."""
    tables, messages = tabulate(data_file, study, names)
    missing = [n for n in names if n not in tables]
    if len(names) > 1:
        failed = {}
        for n in missing:
            part, part_failed = fetch_tables(data_file, study, [n])
            tables |= part
            failed |= part_failed
        return tables, failed
    if missing and any("429" in message for message in messages):
        raise RuntimeError("frequency tables still rate-limited (429) after back-off")
    return tables, {n: "; ".join(messages)[:200] or "no table returned" for n in missing}


def metadata_path(key: str) -> Path:
    return layer_dir("bronze", "ess", key) / f"{key}_metadata.json"


def metadata(key: str, ref: dict) -> dict:
    study = gql(DOCUMENTATION, {"id": ref["id"], "version": ref["version"]})["search"]["studyMetadata"]
    files = []
    for data_file in study.get("mainDataFiles") or []:
        meta = gql(DATA_FILE, {"id": data_file["id"], "version": data_file["version"]})["search"]["dataFileMetadata"]
        refs = list({v["id"]: v for v in meta["variableList"]}.values())     # ESS5 lists 45 variables twice
        variables = [v for i in range(0, len(refs), VARIABLES_PER_REQUEST) for v in fetch_variables(refs[i:i + VARIABLES_PER_REQUEST])]
        if len(variables) != len(refs):                              # an empty alias would otherwise drop variables silently
            raise RuntimeError(f"file {data_file['id']}: got {len(variables)} of {len(refs)} variables")
        files.append({"file": data_file, "default_weight": meta.get("defaultWeight"), "groups": meta["variableGroups"],
                      "variables": variables, "frequencies": {}, "frequencies_failed": {}})
    save_json(metadata_path(key), {"documentation": study, "data_files": files})
    return {"files": len(files), "variables": sum(len(f["variables"]) for f in files),
            "with_question": sum(bool(v.get("question")) for f in files for v in f["variables"])}


def frequencies(key: str, ref: dict) -> dict:
    path = metadata_path(key)
    saved = load_json(path)
    for data_file in saved["data_files"]:
        done = data_file["frequencies"].keys() | data_file["frequencies_failed"].keys()   # saved by a stopped run
        names = [name(v) for v in data_file["variables"] if (v.get("codeList") or {}).get("edges") and name(v) not in done]
        for i in range(0, len(names), TABLES_PER_REQUEST):
            tables, failed = fetch_tables(data_file["file"], saved["documentation"], names[i:i + TABLES_PER_REQUEST])
            for n, table in tables.items():
                if sum(table["counts"].values()) != table["total"]:   # a cell outside the code lists would be lost
                    failed[n] = f"counts add up to {sum(table['counts'].values())}, total {table['total']}"
                else:
                    data_file["frequencies"][n] = table
            data_file["frequencies_failed"] |= failed
            save_json(path, saved)                                   # after every batch: a stop loses at most one request
            console.print(f"  {key}: {len(data_file['frequencies'])} tables, {len(data_file['frequencies_failed'])} failed,"
                          f" {max(len(names) - i - TABLES_PER_REQUEST, 0)} to go", markup=False)
    return {"tables": sum(len(f["frequencies"]) for f in saved["data_files"]),
            "tables_failed": sum(len(f["frequencies_failed"]) for f in saved["data_files"])}


def main():
    try:
        studies = gql(ROUND_LIST, {})["search"]["seriesMetadata"]["studies"]
        rounds = {s["title"]["en"]: s for s in studies if ROUNDS is None or s["title"]["en"] in ROUNDS}
        if ROUNDS and ROUNDS - set(rounds):
            raise SystemExit(f"Unknown rounds: {sorted(ROUNDS - set(rounds))}. Known: {[s['title']['en'] for s in studies]}")
        index = load_json(INDEX, {})
        skip = {"done"} if RETRY else {"done", "failed"}
        console.print(f"ESS: {len(studies)} rounds in the series, processing {', '.join(rounds)}")
        for step in (metadata, frequencies):                         # the fast pass first: slow counts never block it
            for key, ref in rounds.items():
                entry = index.setdefault(key, {})
                if entry.get(step.__name__, {}).get("status") in skip:
                    continue
                if step is frequencies and entry.get("metadata", {}).get("status") != "done":
                    continue
                console.print(f"{key} {step.__name__} ...")
                try:
                    result = step(key, ref)
                    entry[step.__name__] = {"status": "done", **result, "error": None, "at": now()}
                    console.print(f"{key} {step.__name__} done: " + ", ".join(f"{k} {v}" for k, v in result.items()))
                except Exception as error:
                    entry[step.__name__] = {"status": "failed", "error": f"{type(error).__name__}: {error}"[:300], "at": now()}
                    console.print(f"{key} {step.__name__} FAILED: {entry[step.__name__]['error']}", style="red", markup=False)
                save_json(INDEX, index)
        console.print({key: {step: entry.get(step, {}).get("status") for step in ("metadata", "frequencies")} for key, entry in index.items()})
    finally:
        client.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        console.print("[yellow]Interrupted: rerun to continue.[/yellow]")
