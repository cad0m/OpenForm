"""
GSS: Bronze -> the contract's tables as CSV, one survey per year. Wording, options and counts come from gssrdoc;
respondents and their answers from NORC's yearly Stata file. Missing answers (don't know, not asked...) stay in counts only.

    data/silver/gss/surveys.csv · questions.csv · options.csv · counts.csv · respondents.csv · responses.csv.gz

Run from the project root:
    uv run python sources/silver/gss.py 2024
    uv run python sources/silver/gss.py all
"""
import io
import re
import sys
import zipfile
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

from core.contract import as_value, wording_key, write, write_chunks
from core.files import layer_dir, load_json

BRONZE = layer_dir("bronze", "gss")
# 2022 and 2024 yearly files add a second sample (605 and 677 people) that NORC's documented counts leave out:
# keep the main sample, so answers and counts describe the same people (checked 16 Nov: every other year matches)
MAIN_SAMPLE = {"2022": 10, "2024": 13}
args = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
YEARS = None if args[:1] in ([], ["all"]) else set(args)


def parse(rd: str) -> dict | None:
    """One gssrdoc page -> name, question, codes, years asked, counts per year. None if it isn't a question."""
    name = re.search(r"\\name\{(\w+)\}", rd)
    text = re.search(r"\\details\{\s*Question\s+(.*?)\n\}", rd, re.S)
    asked = re.search(r"Question Years and Ballots(.*?)\\section\{", rd, re.S)
    if not (name and text and asked):
        return None
    values = re.search(r"\\section\{Values\}(.*?)\\section\{", rd, re.S)
    codes = [(code, label.strip()) for code, label in re.findall(r"\\verb\{\[([^\]]+)\]\}\s*([^\\\n]*)", values.group(1) if values else "")
             if code != "Empty"]
    table = re.search(r"Counts by year:\\tabular\{l+\}\{\n(.*?)\n\}", rd, re.S)
    lines = [[cell.strip() for cell in line.replace("\\cr", "").split("\\tab")] for line in (table.group(1) if table else "").split("\n") if line.strip()]
    header = lines[0][1:-1] if lines else []                       # labels between "year" and "Total"
    counts = {row[0]: {label: int(n) for label, n in zip(header, row[1:-1]) if n.isdigit()} for row in lines[1:]}
    return {"name": name.group(1), "text": " ".join(text.group(1).replace("\\%", "%").split()), "codes": codes, "header": set(header),
            "years": set(re.findall(r"\b(?:19[5-9]\d|20[0-4]\d)\b", asked.group(1))), "counts": counts}


def read_year(year: str) -> pd.DataFrame:
    with zipfile.ZipFile(BRONZE / "official" / "yearly" / f"{year}_stata.zip") as archive:
        members = [m for m in archive.namelist() if m.lower().endswith(".dta")]
        member = next((m for m in members if re.search(rf"GSS{year}\.dta$", m)), members[0])
        df = pd.read_stata(io.BytesIO(archive.read(member)), convert_categoricals=False)   # extended missing (.d, .i ...) -> NaN
    df.columns = [c.lower() for c in df.columns]
    return df[df["sample"] == MAIN_SAMPLE[year]].reset_index(drop=True) if year in MAIN_SAMPLE else df


def main():
    with zipfile.ZipFile(next((BRONZE / "gssrdoc").glob("gssrdoc_*.zip"))) as archive:
        docs = [d for n in archive.namelist() if "/man/" in n and n.endswith(".Rd") and (d := parse(archive.read(n).decode("utf-8", "replace")))]
    years = sorted(k for k, v in load_json(BRONZE / "index.json").items() if k.isdigit() and v["status"] == "done" and (YEARS is None or k in YEARS))
    surveys, questions, options, counts, respondents = [], [], [], [], []

    def responses():                                               # one year at a time; the other tables fill up on the way
        for year in years:
            df, sid = read_year(year), f"gss:{year}"
            external = as_value(df["id"]) if "id" in df else pd.Series(range(1, len(df) + 1)).astype("string")
            ids = sid + "/" + external
            respondents.append(pd.DataFrame({"id": ids, "survey_id": sid, "external_id": external}))
            surveys.append({"id": sid, "origin": "public", "source": "gss", "title": f"General Social Survey {year}", "language": "en",
                            "country": "US", "year_start": int(year), "year_end": int(year), "n_respondents": len(df), "data_level": "rows",
                            "status": "published", "source_url": "https://gss.norc.org/", "data_file": f"bronze/gss/official/yearly/{year}_stata.zip"})
            asked = [d for d in docs if year in d["years"]]
            order = {c: i for i, c in enumerate(df.columns)}
            for k, d in enumerate(asked):
                qid, valid = f"{sid}/{d['name']}", [c for c in d["codes"] if not c[0].startswith("NA")]
                kept = valid + [c for c in d["codes"] if c[0].startswith("NA") and c[1] in d["header"]]   # missing codes that occur
                questions.append({"id": qid, "survey_id": sid, "var_name": d["name"], "position": order.get(d["name"], len(order) + k),
                                  "text": d["text"], "kind": "single" if len(valid) >= 2 else "numeric", "language": "en",
                                  "wording_key": wording_key(d["text"]), "searchable": True})
                options.extend({"question_id": qid, "code": code, "label": label or code, "position": i, "is_missing": code.startswith("NA")}
                               for i, (code, label) in enumerate(kept))
                code_of = {label: code for code, label in d["codes"]}
                counts.extend({"question_id": qid, "code": code_of.get(label, label), "group_by": "all", "group_value": "all", "n": n}
                              for label, n in d["counts"].get(year, {}).items())
            cols = [d["name"] for d in asked if d["name"] in order]
            long = pd.concat([ids.rename("respondent_id"), df[cols]], axis=1).melt("respondent_id", var_name="var", value_name="value").dropna(subset=["value"])
            print(f"gss {year}: {len(df):,} respondents, {len(asked)} questions, {len(long):,} answers")
            yield pd.DataFrame({"respondent_id": long["respondent_id"], "question_id": sid + "/" + long["var"], "value": as_value(long["value"])})

    print(f"gss responses: {write_chunks('gss', 'responses', responses()):,} rows")
    for year, known in {"2021": 4032, "2024": 3309}.items():               # NORC's published totals
        if year in years:
            assert next(s["n_respondents"] for s in surveys if s["id"] == f"gss:{year}") == known, f"GSS {year} should have {known:,} respondents"
    for table, rows in {"surveys": surveys, "questions": questions, "options": options, "counts": counts}.items():
        print(f"gss {table}: {write('gss', table, rows):,} rows")
    print(f"gss respondents: {write('gss', 'respondents', pd.concat(respondents)):,} rows")


if __name__ == "__main__":
    main()
