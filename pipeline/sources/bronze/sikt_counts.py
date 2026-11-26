"""
Sikt Surveybanken -> Bronze, pass 2: counts per option for studies saved by sikt.py, written into the same files.
Goes through the Oxylabs proxy from .env (Ayoub's decision, 14 Nov).

    uv run python sources/bronze/sikt_counts.py 3
    uv run python sources/bronze/sikt_counts.py all [--retry]
"""
import asyncio
import time

import sikt as m
from core.client import AsyncClient
from core.files import load_json, save_json

TABLES_PER_REQUEST = 10
TABLE_SLOTS = asyncio.Semaphore(3)
REQUEST_GAP = 1
PROXY_TEST_URL = "https://ip.oxylabs.io/location"
INDEX = m.BRONZE / "frequencies_index.json"
TABLE_FIELDS = "variableValues { codeList { value } } table { path count } subtotals { grandTotal { count } }"
next_start = 0.0


async def pace():
    global next_start
    now = time.monotonic()
    start = max(now, next_start)
    next_start = start + REQUEST_GAP
    await asyncio.sleep(start - now)


async def proxy_works(client: AsyncClient) -> bool:
    try:
        response = await client.session.get(PROXY_TEST_URL, timeout=20)
        response.raise_for_status()
    except Exception as error:
        m.console.print(f"Proxy check failed, stopping: {error}", style="red", markup=False)
        return False
    m.console.print(f"Proxy OK: {response.text.strip()}", markup=False)
    return True


async def fetch_tables(client: AsyncClient, data_file: dict, study: dict, names: list[str]) -> tuple[dict, dict]:
    """Counts per option, and {name: error} for variables Sikt cannot tabulate. A refused batch is retried one variable at a time."""
    tables, messages = await tabulate(client, data_file, study, names)
    missing = [n for n in names if n not in tables]
    if len(names) > 1:
        failed = {}
        for part, part_failed in await asyncio.gather(*(fetch_tables(client, data_file, study, [n]) for n in missing)):
            tables |= part
            failed |= part_failed
        return tables, failed
    if missing and any("429" in message for message in messages):
        raise RuntimeError("frequency tables still rate-limited (429) after back-off")
    return tables, {n: "; ".join(messages)[:200] or "no table returned" for n in missing}


async def tabulate(client: AsyncClient, data_file: dict, study: dict, names: list[str]) -> tuple[dict, list[str]]:
    declare = ", ".join(f"$f{k}: FrequencyTabulationInput!" for k in range(len(names)))
    body = " ".join(f"t{k}: frequencyTabulation(input: $f{k}) {{ {TABLE_FIELDS} }}" for k in range(len(names)))
    datafile = {"id": data_file["id"], "version": data_file["version"], "studyId": study["id"], "studyVersion": study["version"]}
    inputs = {f"f{k}": {"datafile": datafile, "agencyId": "NO_NSD", "instance": "PUBLISHED", "breakVariables": [n],
                        "includeMissing": True, "includeEmpty": True, "includeSubtotals": True,
                        "subtotalsMeasures": ["COUNT"], "metadataLanguage": "en"} for k, n in enumerate(names)}
    async with TABLE_SLOTS:
        await pace()
        data, messages = await m.gql(client, f"query({declare}) {{ analysis {{ {body} }} }}", inputs, partial=True)
    tables = {}
    for k, n in enumerate(names):
        table = (data.get("analysis") or {}).get(f"t{k}")
        if not table or not table.get("variableValues"):
            continue
        codes = [code["value"] for code in table["variableValues"][0]["codeList"]]
        tables[n] = {"counts": {codes[row["path"][0]]: row["count"] for row in table["table"] if row["path"][0] < len(codes)},
                     "total": ((table.get("subtotals") or {}).get("grandTotal") or {}).get("count")}
    return tables, messages


async def count(client: AsyncClient, key: str) -> dict:
    path = m.BRONZE / key / f"{key}_metadata.json"
    saved = load_json(path)
    for data_file in saved["data_files"]:
        names = m.coded(data_file)
        data_file["frequencies"], data_file["frequencies_failed"] = {}, {}
        for part, failed in await asyncio.gather(*(fetch_tables(client, data_file["file"], saved["search"], names[i:i + TABLES_PER_REQUEST])
                                                   for i in range(0, len(names), TABLES_PER_REQUEST))):
            data_file["frequencies"] |= part
            data_file["frequencies_failed"] |= failed
    save_json(path, saved)
    return {"tables": sum(len(f["frequencies"]) for f in saved["data_files"]),
            "tables_failed": sum(len(f["frequencies_failed"]) for f in saved["data_files"])}


async def main():
    try:
        client = AsyncClient(headers=m.HEADERS, concurrency=m.CONCURRENCY, proxy=True)
    except KeyError as error:
        m.console.print(f"Proxy setting {error} is missing from .env, stopping", style="red", markup=False)
        return
    try:
        if not await proxy_works(client):
            return
        studies = load_json(m.INDEX, {})
        index = load_json(INDEX, {})
        skip = {"done"} if m.RETRY else {"done", "failed"}
        todo = [key for key, entry in studies.items()
                if entry["status"] == "done" and entry.get("frequencies") == "pending" and index.get(key, {}).get("status") not in skip][:m.LIMIT]
        m.console.print(f"Sikt frequencies: {len(todo)} studies to count")
        await m.run(todo, lambda key: count(client, key), index, INDEX, "frequencies")
    finally:
        await client.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        m.console.print("[yellow]Interrupted: rerun to continue.[/yellow]")
