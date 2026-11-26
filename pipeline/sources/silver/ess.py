"""
European Social Survey: Bronze -> the contract's tables as CSV. ESS gives counts, not respondent rows.

    data/silver/ess/surveys.csv · questions.csv · options.csv · counts.csv

Run from the project root:
    uv run python sources/silver/ess.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

import nsd
from core.contract import wording_key, write
from core.files import layer_dir, load_json

BRONZE = layer_dir("bronze", "ess")
NETUSOFT_ESS11 = {"1": 6226, "2": 2322, "3": 2143, "4": 3982, "5": 35393, "7": 20, "8": 19, "9": 11}   # known from the API


def main():
    surveys, questions, options, counts = [], [], [], []
    for path in sorted(BRONZE.glob("ESS*/ESS*_metadata.json"), key=lambda p: int(p.parent.name[3:])):
        saved = load_json(path)
        doc, sid, people, seen = saved["documentation"], "ess:" + path.parent.name[3:], 0, set()
        for data_file in saved["data_files"]:                      # some rounds have 2 main files sharing variables
            group_of, tables = nsd.sections(data_file["groups"]), data_file["frequencies"]
            for position, variable in enumerate(data_file["variables"]):
                var, text = variable["name"]["en"], (variable.get("question") or "").strip()
                if not text or var in seen:
                    continue
                seen.add(var)
                qid = f"{sid}/{var}"
                opts = nsd.options(qid, variable)
                questions.append({"id": qid, "survey_id": sid, "var_name": var, "position": position,
                                  "section": group_of.get(variable["id"]), "text": text, "kind": nsd.kind(variable, opts),
                                  "language": "en", "wording_key": wording_key(text),
                                  "searchable": nsd.real_question(text) and not variable.get("isWeight")})
                options += opts
                if var in tables:
                    counts += nsd.counts(qid, tables[var])
                    people = max(people, tables[var]["total"] or 0)
        dates = ((doc.get("coverage") or {}).get("temporalCoverage") or {}).get("referenceDate") or {}
        surveys.append({"id": sid, "origin": "public", "source": "ess", "title": nsd.label(doc.get("alternateTitle")) or nsd.label(doc.get("title")),
                        "language": "en", "year_start": nsd.year(dates.get("startDate")), "year_end": nsd.year(dates.get("endDate")),
                        "n_respondents": people or None, "data_level": "counts", "status": "published",
                        "licence": nsd.label(doc.get("license")) or None, "source_url": (doc.get("citation") or {}).get("internationalIdentifierUrl")})

    netusoft = {c["code"]: c["n"] for c in counts if c["question_id"] == "ess:11/netusoft" and c["group_by"] == "all"}
    assert netusoft == NETUSOFT_ESS11, f"ESS11 netusoft counts changed: {netusoft}"
    for table, rows in {"surveys": surveys, "questions": questions, "options": options, "counts": counts}.items():
        print(f"ess {table}: {write('ess', table, rows):,} rows")


if __name__ == "__main__":
    main()
