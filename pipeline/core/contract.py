"""The contract's tables as CSV files. Column order is read from contract/migrations/*.sql, so the code can't drift from the SQL."""
import gzip
import hashlib
import re

import pandas as pd

from core.files import ROOT, layer_dir

SKIP = {"created_at", "updated_at"}                  # filled by the database
TYPES = r"(?:text|int|bigint|real|boolean|jsonb|uuid|timestamptz|vector)"


def read_tables() -> dict[str, list[str]]:
    found = {}
    for sql in sorted((ROOT / "contract" / "migrations").glob("*.sql")):
        up = sql.read_text(encoding="utf-8").split("-- migrate:down")[0]
        for table, body in re.findall(r"CREATE TABLE (\w+) \((.*?)\n\);", up, re.S):
            found[table] = [c for c in re.findall(rf"^\s+(\w+)\s+{TYPES}\b", body, re.M) if c not in SKIP]
    if not found:  # without the SQL every table would silently get no columns
        raise FileNotFoundError("no CREATE TABLE found in contract/migrations/*.sql (not written yet, see README)")
    return found


COLUMNS = read_tables()


def wording_key(text: str) -> str:
    """Same wording (case and spacing ignored) -> same key."""
    return hashlib.sha1(" ".join(str(text).lower().split()).encode()).hexdigest()[:16]


def as_value(values: pd.Series) -> pd.Series:
    """Answer values as text, the way responses.value stores them: 2.0 -> '2', 3.5 -> '3.5', 'Python' stays."""
    number = pd.to_numeric(values, errors="coerce")
    whole = number.notna() & (number % 1 == 0)
    text = values.astype("string")
    text[whole] = number[whole].astype("int64").astype("string")
    return text


def shape(table: str, df: pd.DataFrame) -> pd.DataFrame:
    extra = set(df.columns) - set(COLUMNS[table])
    assert not extra, f"{table}: columns not in the contract: {sorted(extra)}"
    return df.reindex(columns=COLUMNS[table])


def write(source: str, table: str, rows) -> int:
    """data/silver/<source>/<table>.csv with exactly the contract's columns; rows is a DataFrame or a list of dicts."""
    df = shape(table, rows if isinstance(rows, pd.DataFrame) else pd.DataFrame(rows))
    path = layer_dir("silver", source) / f"{table}.csv"
    df.to_csv(path.with_name(path.name + ".tmp"), index=False)
    path.with_name(path.name + ".tmp").replace(path)     # atomic: a stop never leaves half a file
    return len(df)


def write_chunks(source: str, table: str, chunks) -> int:
    """Same for big tables: chunks is an iterable of DataFrames, written to <table>.csv.gz."""
    path = layer_dir("silver", source) / f"{table}.csv.gz"
    tmp, n = path.with_name(path.name + ".tmp"), 0
    with gzip.open(tmp, "wt", encoding="utf-8", newline="", compresslevel=1) as out:
        out.write(",".join(COLUMNS[table]) + "\n")
        for df in chunks:
            shape(table, df).to_csv(out, index=False, header=False)
            n += len(df)
    tmp.replace(path)
    return n
