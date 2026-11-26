"""
Twin-2K-500 -> the contract's tables as CSV: two surveys (waves 1-3, and the wave 4 retest) of the same 2,058 people, with respondent rows.

    data/silver/twin2k/surveys.csv · questions.csv · options.csv · counts.csv · respondents.csv · responses.csv.gz

Run from the project root:
    uv run python sources/silver/twin2k.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

import old_silver

FILES = {"twin2k_w1_3": "wave1_3_response.csv", "twin2k_w4": "wave4_response.csv"}

if __name__ == "__main__":
    people = old_silver.convert("twin2k", "twin2k", "https://huggingface.co/datasets/LLM-Digital-Twin/Twin-2K-500",
                                lambda old_id: f"bronze/twin2k/question_catalog_and_human_response_csv/{FILES[old_id]}")
    assert people == {"twin2k:w1_3": 2058, "twin2k:w4": 2058}, f"Twin-2K-500 should have 2,058 people per survey: {people}"
    print({survey: f"{n:,} respondents" for survey, n in people.items()})
