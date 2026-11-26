# ml

The `ml-worker` service. Not started yet.

## What it owns

From [`contract/CONTRACT.md`](../contract/CONTRACT.md):

*   Embeddings of every question (English, runs on CPU), written to `gold/embeddings/` in MinIO.
*   Similar-question pairs, written to `question_links` as `suggested`.
*   The answer-quality model, trained and evaluated against the rules; its score is logged, never used for credits.
*   The written spec of the quality rules that the pipeline worker applies (`contract/quality_rules.md`).

## Reads and writes

Claims `embed_new` and `score_model` jobs through `claim_job()` in Postgres. Reads Silver and Gold in MinIO; writes `gold/embeddings/`, `question_links` and `form_responses.quality_model`. It has its own `pyproject.toml` when code starts.
