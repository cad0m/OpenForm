"""
Stack Overflow Developer Survey -> the contract's tables as CSV, one survey per year (2011-2025), with respondent rows.

    data/silver/stackoverflow/surveys.csv · questions.csv · options.csv · counts.csv · respondents.csv · responses.csv.gz

Run from the project root:
    uv run python sources/silver/stackoverflow.py 2024
    uv run python sources/silver/stackoverflow.py all
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

import old_silver

args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
ONLY = None if args[:1] in ([], ["all"]) else {f"so_{year}" for year in args}

if __name__ == "__main__":
    people = old_silver.convert("stackoverflow", "so", "https://survey.stackoverflow.co/",
                                lambda old_id: f"bronze/stackoverflow/{old_id[3:]}/results.csv", ONLY)
    if "so:2024" in people:
        assert people["so:2024"] == 65437, "Stack Overflow 2024 should have 65,437 respondents"
    print({survey: f"{n:,} respondents" for survey, n in people.items()})
