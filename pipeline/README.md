# pipeline

The `worker` and `spark` services, plus the scripts that build the library from public sources.

## Run

Python 3.12 and [uv](https://docs.astral.sh/uv/). Run from this folder:

```bash
uv sync
uv run python sources/bronze/gss.py 2024      # one GSS year; "all" downloads every year
```

Output goes to `data/` at the repository root, with the same paths as the MinIO lake. `data/` is never committed.

## Layout

| Path | What |
| --- | --- |
| `sources/bronze/<source>.py` | Downloads one public source, unchanged, into `data/bronze/<source>/` |
| `sources/silver/<source>.py` | Turns that source's Bronze into the contract's tables in `data/silver/<source>/` |
| `core/` | Shared HTTP client, file helpers, and `contract.py` (table columns read from `contract/migrations/`) |

Sources: `ess`, `gss`, `sikt` (plus `sikt_counts`, the slow answer-count pass), `stackoverflow`, `twin2k`.

## Not ready yet

*   Silver needs `contract/migrations/*.sql`, which are not written yet; `core/contract.py` stops with an error until then.
*   The Stack Overflow and Twin-2K Silver scripts read an older local copy (`data/_archive/silver_v0/`) until their parsing is ported.
*   Planned here (see [`docs/design.md`](../docs/design.md)): `load_library.py`, `worker/` (uploads, privacy, form sync, crediting, search sync) and `gold/` (the Spark job).
