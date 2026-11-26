"""
GSS (General Social Survey, NORC) -> Bronze: the official Stata files and the gssrdoc documentation, raw and unchanged.

    data/bronze/gss/official/yearly/<year>_stata.zip    NORC's release per survey year (.dta, plus PDFs from 2021)
    data/bronze/gss/official/cumulative/GSS_stata.zip   NORC's cumulative file, 1972-2024
    data/bronze/gss/gssrdoc/gssrdoc_<commit>.zip        question wording, options and counts per year (third-party, MIT)
    data/bronze/gss/index.json                          download facts per item

Run from the project root:
    uv run python sources/bronze/gss.py 2024 gssrdoc
    uv run python sources/bronze/gss.py all [--retry]
"""
import hashlib
import re
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from rich.console import Console

from core.client import Client
from core.files import layer_dir, load_json, save_json

PAGE = "https://gss.norc.org/get-the-data/stata.html"
NORC = "https://gss.norc.org/content/dam/gss/get-the-data/documents/stata/"   # the page's own 1975 link (spss/) is broken
COMMIT = "af3ff1904af157d7c4833a77497e1dba07db0e34"                             # kjhealy/gssrdoc, pinned (12 Mar 2026)
GSSRDOC = f"https://codeload.github.com/kjhealy/gssrdoc/zip/{COMMIT}"
args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
KEYS = None if args[:1] in ([], ["all"]) else set(args)          # e.g. 2024 cumulative gssrdoc
RETRY = "--retry" in sys.argv

BRONZE = layer_dir("bronze", "gss")
INDEX = BRONZE / "index.json"
client = Client(impersonate=None)                                # plain requests with the identifying User-Agent
console = Console()


def items() -> dict[str, tuple[str, Path]]:
    page = client.get(PAGE)
    page.raise_for_status()
    found = {year: (f"{NORC}{year}_stata.zip", layer_dir("bronze", "gss", "official", "yearly") / f"{year}_stata.zip")
             for year in sorted(set(re.findall(r"/(\d{4})_stata\.zip", page.text)))}
    found["cumulative"] = (f"{NORC}GSS_stata.zip", layer_dir("bronze", "gss", "official", "cumulative") / "GSS_stata.zip")
    found["gssrdoc"] = (GSSRDOC, layer_dir("bronze", "gss", "gssrdoc") / f"gssrdoc_{COMMIT[:7]}.zip")
    return found


def fetch(url: str, path: Path) -> dict:
    try:
        client.download(url, path)
    finally:
        path.with_name(path.name + ".part").unlink(missing_ok=True)
    if not zipfile.is_zipfile(path):
        path.unlink()
        raise RuntimeError("downloaded file is not a valid ZIP")
    with zipfile.ZipFile(path) as archive:
        members = [{"name": m.filename, "bytes": m.file_size} for m in archive.infolist() if not m.is_dir()]
    return {"url": url, "file": path.relative_to(BRONZE).as_posix(), "bytes": path.stat().st_size,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "members": members,
            "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}


def main():
    try:
        found = items()
        if KEYS and KEYS - set(found):
            raise SystemExit(f"Unknown items: {sorted(KEYS - set(found))}. Known: {list(found)}")
        index = load_json(INDEX, {})
        console.print(f"GSS: {len(found) - 2} yearly files + cumulative + gssrdoc on offer")
        for key, (url, path) in found.items():
            entry = index.get(key, {})
            if KEYS and key not in KEYS or entry.get("status") == "done" and path.exists() or entry.get("status") == "failed" and not RETRY:
                continue                                         # not asked, done, or failed before (only --retry tries again)
            try:
                index[key] = {"status": "done", **fetch(url, path), "error": None}
                console.print(f"{key}: {index[key]['bytes'] / 1e6:.1f} MB, {len(index[key]['members'])} files")
            except Exception as error:
                index[key] = {"status": "failed", "url": url, "error": f"{type(error).__name__}: {error}"[:300]}
                console.print(f"{key} FAILED: {index[key]['error']}", style="red", markup=False)
            save_json(INDEX, index)
        statuses = [entry["status"] for entry in index.values()]
        console.print({status: statuses.count(status) for status in sorted(set(statuses))})
    finally:
        client.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        console.print("[yellow]Interrupted: rerun to continue.[/yellow]")
