"""
Sikt Surveybanken: Bronze -> the contract's tables as CSV, for the English studies only (V1). Sikt gives counts, not rows.
The language is read from the text itself: Sikt's "en" field often holds Norwegian.

    data/silver/sikt/surveys.csv · questions.csv · options.csv · counts.csv

Run from the project root (re-run after the Sikt count run ends: more studies will have counts):
    uv run python sources/silver/sikt.py
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))   # find core/ from any working folder

import nsd
from core.contract import wording_key, write
from core.files import layer_dir, load_json

BRONZE = layer_dir("bronze", "sikt")
EN = re.compile(r"\b(the|you|your|how|what|which|do|did|are|is|have|of|in|or|would|with)\b", re.I)
NO = re.compile(r"[æøå]|\b(og|ikke|hvor|hva|hvilke|hvilken|du|deg|din|ditt|dine|er|av|til|har|eller|som|med|de|dem|deres|vet|på|om|kan)\b", re.I)


def english(text: str) -> bool:
    return len(EN.findall(text)) > len(NO.findall(text))


def bare(text: str) -> str:
    """Lowercase, single spaces, no leading item code ("SYS24c."), to tell a question from a copied label."""
    text = re.sub(r"\s+", " ", text.lower()).strip(" .:?")
    return re.sub(r"^[a-z]*[\d.]+[a-z]?[.:)\s]+", "", text).strip()


def study(path: Path):
    """-> (survey, questions, options, counts) for an English study, else None."""
    saved = load_json(path)
    sid, search, doc = f"sikt:{path.parent.name}", saved.get("search") or {}, saved.get("documentation") or {}
    questions, options, counts, real, seen = [], [], [], 0, set()
    for data_file in saved.get("data_files") or []:
        group_of, tables = nsd.sections(data_file.get("groups")), data_file.get("frequencies") or {}
        for position, variable in enumerate(data_file.get("variables") or []):
            var = nsd.label(variable.get("name"))
            if var in seen:                                        # the same variable in a second data file
                continue
            seen.add(var)
            texts = [t.strip() for t in ((variable.get("literalQuestion") or {}).get("en"), (variable.get("literalQuestion") or {}).get("no")) if t and t.strip()]
            short = texts and len(texts[0].split()) < 6
            if not texts or not nsd.real_question(texts[0]) or short and bare(texts[0]) == bare(nsd.label(variable.get("label"))):
                continue                                           # empty, or a short label copied into the question field
            real += 1
            text = next((t for t in texts if english(t)), None)
            if not text:
                continue
            qid = f"{sid}/{var}"
            opts = nsd.options(qid, variable)
            questions.append({"id": qid, "survey_id": sid, "var_name": var, "position": position, "section": group_of.get(variable["id"]),
                              "text": " ".join(text.split()), "kind": nsd.kind(variable, opts), "language": "en",
                              "wording_key": wording_key(text), "searchable": True})
            options += opts
            if var in tables:
                counts += nsd.counts(qid, tables[var])
    if len(questions) < 10 or len(questions) < 0.8 * real:      # not an English study (a few English lines in a Norwegian one)
        return None
    title = (search.get("citation") or {}).get("title")
    survey = {"id": sid, "origin": "public", "source": "sikt", "title": nsd.label(title), "language": "en", "country": "NO",
              "year_start": nsd.year(search.get("startDate")), "year_end": nsd.year(search.get("endDate")),
              "n_respondents": search.get("caseQuantity"), "data_level": "counts" if counts else "none", "status": "published",
              "licence": nsd.label(doc.get("license")) or None, "source_url": (doc.get("citation") or {}).get("internationalIdentifierUrl")}
    return survey, questions, options, counts


def main():
    surveys, questions, options, counts = [], [], [], []
    for path in sorted(BRONZE.glob("*/*_metadata.json")):
        if found := study(path):
            surveys.append(found[0])
            questions += found[1]
            options += found[2]
            counts += found[3]
    assert any(s["id"] == "sikt:NSD3109" and s["n_respondents"] == 8804 for s in surveys), "COPSOQ III (NSD3109, 8,804 people) should be in"
    print(f"sikt: {len(surveys)} English studies, {sum(s['data_level'] == 'counts' for s in surveys)} with counts")
    for table, rows in {"surveys": surveys, "questions": questions, "options": options, "counts": counts}.items():
        print(f"sikt {table}: {write('sikt', table, rows):,} rows")


if __name__ == "__main__":
    main()
