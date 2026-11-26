"""
Shared by stackoverflow.py and twin2k.py: maps the Silver built before the 16 Nov cleanup to the contract's tables.
shortcut: reads data/_archive/silver_v0/<source>/ instead of Bronze; port the old parsing (_archive/v0/pipeline/) when Bronze must be re-read.
"""
import pandas as pd
import pyarrow.parquet as pq

from core.contract import as_value, wording_key, write, write_chunks
from core.files import DATA

KINDS = {"choice": "single", "single": "single", "attention_check": "single", "multi": "multi",
         "numeric": "numeric", "derived": "numeric", "text": "text"}


def convert(source: str, prefix: str, url: str, data_file, only: set | None = None) -> dict[str, int]:
    """Writes data/silver/<source>/*.csv; returns respondents per survey. data_file(old_survey_id) -> path of the file a download sends."""
    old = DATA / "_archive" / "silver_v0" / source
    new_id = lambda old_id: f"{prefix}:{old_id.removeprefix(prefix + '_')}"      # so_2024 -> so:2024
    sv = pd.read_parquet(old / "surveys.parquet")
    sv = sv[sv.survey_id.isin(only)] if only else sv

    q = pd.read_parquet(old / "questions.parquet")
    q = q[q.survey_id.isin(set(sv.survey_id))]
    sid = q.survey_id.map(new_id)
    qid = sid + "/" + q.var_name
    to_new = dict(zip(q.question_id, qid))
    filled = lambda s: s.fillna("").str.strip() != ""
    text = q.text_clean.where(filled(q.text_clean), q.text_raw)
    text = text.where(filled(text), q.var_name)                          # a few 2011-2015 columns have no wording at all
    write(source, "questions", pd.DataFrame({
        "id": qid, "survey_id": sid, "var_name": q.var_name, "position": q.groupby("survey_id").cumcount(), "section": q.get("section"),
        "text": text, "stem": q.get("stem"), "item": q.get("item"), "kind": q.kind.map(KINDS), "language": "en",
        "wording_key": text.map(wording_key), "searchable": q.searchable.astype(bool)}))

    o = pd.read_parquet(old / "options.parquet")
    o = o[o.question_id.isin(to_new)].drop_duplicates(["question_id", "code"])
    o = o.assign(question_id=o.question_id.map(to_new))
    write(source, "options", pd.DataFrame({"question_id": o.question_id, "code": o.code, "label": o.label,
                                           "position": o.order, "is_missing": o.missing_type.notna()}))
    c = o.dropna(subset=["count"])
    write(source, "counts", pd.DataFrame({"question_id": c.question_id, "code": c.code, "group_by": "all", "group_value": "all",
                                          "n": c["count"].astype("int64")}))

    write(source, "surveys", pd.DataFrame({
        "id": sv.survey_id.map(new_id), "origin": "public", "source": source, "title": sv.title, "language": "en",
        "country": sv.country.where(sv.country != "worldwide"), "year_start": sv.year_start, "year_end": sv.year_end,
        "n_respondents": sv.n_respondents, "data_level": "rows", "status": "published", "licence": sv.licence,
        "source_url": url, "data_file": sv.survey_id.map(data_file)}))

    r = pd.read_parquet(old / "respondents.parquet", columns=["survey_id", "respondent_id"])
    r = r[r.survey_id.isin(set(sv.survey_id))]
    write(source, "respondents", pd.DataFrame({"id": r.survey_id.map(new_id) + "/" + r.respondent_id, "survey_id": r.survey_id.map(new_id),
                                               "external_id": r.respondent_id}))

    def responses():
        for old_sid in sv.survey_id:
            for path in sorted((old / "responses" / f"survey_id={old_sid}").glob("*.parquet")):
                for batch in pq.ParquetFile(path).iter_batches(batch_size=2_000_000):
                    b = batch.to_pandas()
                    value = b.value_code.where(b.value_code.notna(), as_value(b.value_num))
                    out = pd.DataFrame({"respondent_id": new_id(old_sid) + "/" + b.respondent_id,
                                        "question_id": b.question_id.map(to_new), "value": value})
                    yield out.dropna(subset=["question_id", "value"])
            print(f"{source} {old_sid}: answers written")

    print(f"{source} responses: {write_chunks(source, 'responses', responses()):,} rows")
    return r.groupby(r.survey_id.map(new_id)).size().to_dict()
