"""
Stack Overflow Developer Survey -> Bronze: results.csv per year (2011-2025), plus schema.csv (2016+) and survey.pdf (2017+),
from Stack Overflow's public archive on GitHub (ODbL). Files already on disk are skipped.

    data/bronze/stackoverflow/<year>/results.csv · schema.csv · survey.pdf

Run from the project root:
    uv run python sources/bronze/stackoverflow.py 2024 2025
    uv run python sources/bronze/stackoverflow.py all
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from core.client import Client
from core.files import layer_dir

ARCHIVE = "https://media.githubusercontent.com/media/StackExchange/Survey/main/packages/archive"
args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
YEARS = range(2011, 2026) if args[:1] in ([], ["all"]) else [int(arg) for arg in args]


def files(year: int) -> list[str]:
    return ["results.csv"] + (["schema.csv"] if year >= 2016 else []) + (["survey.pdf"] if year >= 2017 else [])


def main():
    client = Client(impersonate=None)                            # plain requests with the identifying User-Agent
    failed = []
    try:
        for year in YEARS:
            for name in files(year):
                path = layer_dir("bronze", "stackoverflow", str(year)) / name
                if path.exists():
                    continue
                try:
                    print(f"{year}/{name}: {client.download(f'{ARCHIVE}/{year}/{name}', path) / 1e6:.1f} MB")
                except Exception as error:
                    failed.append(f"{year}/{name}: {error}")
                    print(f"{year}/{name} FAILED: {error}")
    finally:
        client.close()
    print(f"Stack Overflow: done, {len(failed)} failed" + "".join(f"\n  {f}" for f in failed))


if __name__ == "__main__":
    main()
