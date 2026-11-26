# OpenForm V1: open survey-data library and shared contract

*   **Author:** Ayoub Erraouy
*   **Status:** Proposed
*   **Date:** 2026-11-22

--------------------------------------------------------------------------------

## Overview

OpenForm is an open library of survey data, built like Scribd: you share data to get data. A student or researcher searches a topic and gets three kinds of result:

1.  **Full data:** a survey with its questions and its respondent rows. Downloading it costs credits.
2.  **Results only:** a survey with its questions and how people answered (counts per option), but no rows.
3.  **Questions only:** single questions with their options and response format. The user picks some and OpenForm turns them into a new Google Form.

Credits are a contribution game, not money. Nothing is bought or sold. Users earn credits mainly by uploading a survey with its dataset, and also by answering other users' forms (the credit depends on the answer quality) and by confirming which questions are similar. They spend credits on downloads and on getting respondents for their own forms.

V1 starts with 187 English public surveys from five sources (ESS, GSS, Sikt, Stack Overflow, Twin-2K-500): 60,414 searchable questions. The demo runs locally and is not deployed.

This document is also the **shared contract** for the team. The Data, Backend, ML and Frontend parts are built against it in parallel, so the parts fit at the end.

## The Problem

**For users.** A student or researcher who needs survey data usually writes a questionnaire from zero and collects answers again, even when a similar survey with data already exists. Existing surveys are hard to find and hard to compare:

*   They are spread over many archives (Sikt, NORC, ESS, GitHub, Hugging Face), each with its own website, file format (CSV, SPSS, Stata, PDF codebooks, APIs) and access rules.
*   Most archives describe whole studies. Few let you search by question and see how people answered it.
*   When a student finishes a thesis, the data stays in a private Excel file. The next student starts again from zero.

**For the team.** Three people build three parts (data, backend and frontend, ML) in six weeks. Without an agreed contract (the same tables, ids and API shapes), each part assumes something different and the parts cannot be joined at the end. The first draft contract was written by one person to show a structure. It was never agreed, and it is archived (not in this repository).

**Proposed solution.** One platform that gathers public surveys at the question level, keeps each question's wording, options and answers, and lets users add their own surveys. Credits reward users for sharing. This document fixes the contract first, then the plan to build on it.

## Goals

1.  **One shared contract**, agreed by the whole team by **29 Nov 2026**: the database tables, lake layout, search index, id formats, job types and API shapes. After that date it changes only through new numbered migration files and a dated change note.
2.  **Search:** a topic query returns one ranked list over the 187 surveys and 60,414 questions. Each result shows its data level ("Full data", "Results only", "Questions only"), its source and a link to the original. A search answers in under 2 seconds on a laptop.
3.  **Download:** a signed-in user with enough credits gets a zip built from the cleaned files (answers, codebook, source and licence note). The credits are taken once, even if the request is sent twice.
4.  **Upload:** a CSV in the fixed V1 format becomes a published survey (questions, options, counts, rows). This includes anonymisation (names, emails and phone numbers removed, people replaced by ids) and the uploader's review of how each column was read. The uploader earns credits once, after publishing. Uploads run as queued jobs, so many can run at the same time from day one.
5.  **Build a form:** a user picks questions and OpenForm creates and publishes a Google Form in the platform's Google account, with verified email collection and a consent notice, and adds the user as an editor.
6.  **Get respondents:** the form owner spends credits to list the form for N answers. Respondents earn those credits, scaled by answer quality. Unused credits go back to the owner when the request closes.
7.  **Earn by answering:** OpenForm reads the form's answers on a timer, scores each one, and credits each respondent once per form.
8.  **Form answers join the library:** when the owner agrees, a form's cleaned answers become a new survey with origin `created`.
9.  **Similar questions and comparison:** each question shows the other surveys that use the same wording plus the nearest questions by meaning. A pair confirmed by users is shown as "verified". Two surveys can be compared side by side.
10. **Data pipeline:** per-source Python scripts build Bronze and Silver. One Spark batch job builds Gold from Silver (checked answer distributions, quality features, embedding inputs, download files).
11. **Scale:** per-user work (uploads, form reading, crediting) runs through a job queue with workers that can be added. A load test backs the scale claim.
12. **Live demo in the first week of January 2027:** search with similar questions and their answers, a created Google Form whose answers earn credits with a quality score, an upload added to the library, and a download paid with credits.

## Non-Goals

*   Public deployment. The demo is local and closed. Publisher licence terms are re-checked before any public launch.
*   Real money, payments or selling data.
*   Languages other than English, translation, and multilingual models.
*   Questions generated by an LLM (a later version).
*   Parsing PDF or HTML codebooks, OCR, and `.sav`/`.dta` uploads.
*   Linking a user's own existing Google Form, Google watches and Pub/Sub.
*   New public sources: collection is frozen.
*   Data fusion, statistical matching, and aligning answer scales between surveys.
*   Topic classification.
*   Letting the trained quality model decide credits (it runs alongside the rules and is only logged).
*   Architecture for 10,000 users beyond the job queue and one load test.

## Open Questions

*   **Frontend owner:** still to confirm. The stack is decided (D7).
*   **Backend language:** to be decided by the team. Must be set by 29 Nov. Python shares a language with the workers; TypeScript imports `contract/api.ts` directly.
*   **Embedding model:** to be chosen (English, runs on CPU). Its vector size goes into the OpenSearch index.
*   **Credit amounts:** download price, upload reward, credit per answer, curation reward. They are stored as settings, so they can be set later without a migration.

## Decisions log

| # | Decision | Chosen | By |
| --- | --- | --- | --- |
| D1 | Survey comparison in V1 | Yes, side by side | Author |
| D2 | Credits can buy respondents | Yes, the owner pays | Author |
| D3 | Starting credits | 20 | Author |
| D4 | Answer quality | Rules decide credits; a trained model runs alongside, logged | Author |
| D5 | Answers from created forms | Join the library as a `created` survey, with consent | Author |
| D6 | Sign-up method | Google sign-in only; form answers are matched by Google email | Author |
| D7 | Frontend stack | Single-page app: React + Vite + TypeScript, TanStack Router + TanStack Query, a fake API client on `contract/examples/` until the api exists, plain HTML wireframes first (research 23 Nov 2026; Next.js rejected: it adds a server and a changing caching model the app does not need) | Author |
| A1 | Where respondent rows live | All in the lake (Parquet on MinIO) | Author |
| A2 | How parts pass work | Job table in Postgres | Author |
| A3 | Search engine | OpenSearch | Author |
| A4 | API contract format | Hand-written TypeScript types file plus example JSON | Author |

## Critical User Journeys (CUJs)

### CUJ 1: Find a survey with data

*   **Given**: the library holds the 187 public surveys; the user is not signed in.
*   **When**: the user searches "trust in police".
*   **Then**: the page shows, in order, full surveys with data (download for credits), surveys with results only or questions only, then single questions to build a new survey from. Each shows its source, years and a link to the original. Opening a question shows its wording and answer format first, with "Add to my survey", then similar questions (each can be added, and voted same or not), the same wording in other surveys, and its answer distribution.

### CUJ 2: Download a dataset for credits

*   **Given**: a signed-in user with 20 credits; a "Full data" survey priced at P credits (P ≤ 20).
*   **When**: the user clicks Download.
*   **Then**: the balance drops by P once, the ledger records the unlock, and the user gets a link to the survey's zip in Gold. Clicking again downloads again without paying again.

### CUJ 3: Upload a survey with its data

*   **Given**: a signed-in user with a CSV whose header holds the question text, or a CSV plus a codebook in the template.
*   **When**: the user uploads, ticks the consent box, reviews how each column was read, resolves the privacy flags and clicks Publish.
*   **Then**: the survey appears in search with origin `upload`; its rows are in the lake without names, emails or phone numbers; the uploader earns the upload reward once.

### CUJ 4: Build a form and get respondents

*   **Given**: a signed-in user with enough credits.
*   **When**: the user names a topic, picks and orders questions from the suggestions for that topic (or adds them from search and question pages), clicks "Create Google Form", then requests N respondents at C credits each.
*   **Then**: a published Google Form exists in the platform account with verified email collection, a consent notice and an attention check; the user is an editor; N × C credits are held from the user's balance; the form appears in other users' "Answer and earn" list.

### CUJ 5: Answer a form and earn

*   **Given**: a listed form with an open respondent request; a signed-in respondent.
*   **When**: the respondent answers the form on Google with the same Google account.
*   **Then**: within a few minutes the sync job reads the answer, the rules give it a quality score, and the respondent receives round(C × score) credits from the held amount, once. A score below the minimum gives 0, and that share stays with the request.

### CUJ 6: Publish form answers to the library

*   **Given**: a form whose request is closed and whose owner agreed to publish.
*   **When**: the owner clicks "Add answers to the library".
*   **Then**: the answers are cleaned like an upload and appear as a new survey with origin `created`.

### CUJ 7: Compare two surveys

*   **Given**: two surveys in the library.
*   **When**: the user opens Compare with both.
*   **Then**: the page shows shared questions (same wording or a verified or suggested similar pair), questions only one has, answer scales side by side, and each survey's years, country and number of respondents.

### CUJ 8: Confirm similar questions

*   **Given**: a signed-in user and a suggested similar pair.
*   **When**: the user votes "same" or "not same".
*   **Then**: the vote is stored once per user and pair, the user earns the curation reward once, and the pair becomes "verified" after enough "same" votes.

## Technical Plan (Architecture)

**The full technical contract lives in [`contract/CONTRACT.md`](../../contract/CONTRACT.md). It is the single source:** tables, lake layout, ids, search indexes, jobs, API, credit rules, Google Forms, the Spark job, risks and the Silver work before the freeze. This section only summarises it and says who holds which role. If this summary and `CONTRACT.md` disagree, `CONTRACT.md` wins.

### Containers and roles

| Container | Role | Does |
| --- | --- | --- |
| `frontend` | Frontend | Every page, built against `contract/api.ts` and its example JSON |
| `api` | Backend | Sign-in, credits and downloads, forms and Google, search and compare, curation votes, adding jobs |
| `worker`, `spark`, pipeline scripts | Data | Bronze and Silver, library load, uploads and privacy, form sync and paying answers, search sync, the Gold job |
| `ml-worker` | ML | Embeddings, similar-question pairs, the logged quality model, the quality-rules spec |
| Postgres, MinIO, OpenSearch | Shared stores | The only places containers meet; no container imports another's code |

### The contract in eight lines

1.  **14 Postgres tables** in 4 groups (library, people and credits, contribute, jobs), with types and keys.
2.  **Two SQL functions** hold the rules every part shares: `credit()` (every credit, once, never below 0) and `claim_job()` (every job, with a lease).
3.  **All answer rows live in the lake** (one MinIO bucket: bronze → silver → gold), never in Postgres.
4.  **OpenSearch** is a rebuildable copy of Postgres plus the stored vectors.
5.  **8 job types** carry work between parts; a job can't get lost, can't loop forever and is safe to run twice.
6.  **26 API calls**, written as TypeScript types plus one example JSON per call and per error.
7.  **Credits:** each event has a unique ledger key, so it can only happen once.
8.  **Google Forms:** one platform account owns every form; users only sign in with Google (D6).

The contract was reviewed 4 times (22 Nov 2026: broken parts 4 → 0).

## Alternatives Considered

### Product

#### Alternative A: Public surveys are free to download

*   **Pros**: they are free at their source anyway; no risk of looking like reselling.
*   **Cons**: credits would only pay for uploads and respondents, so the starter library would not show the share-to-get loop.
*   **Reason for Rejection**: Rejected by author: credits are a contribution game with no money involved; gathering scattered surveys in one place is the platform's own work; the free original stays one click away through the source link.

#### Alternative B: Respondent swap as the main loop, uploads second

*   **Pros**: works with an empty library (answer N forms, get N answers); respondents are what students lack most.
*   **Cons**: the library would grow only slowly; it moves the product away from shared datasets.
*   **Reason for Rejection**: Rejected by author: uploads stay the main way to earn, and cold start is not a V1 concern. Respondents are still in V1 through owner-paid requests (D2).

#### Alternative C: Remove surveys whose licence is not recorded

*   **Pros**: no licence doubt.
*   **Cons**: GSS (35 surveys), ESS (11) and Sikt (124) would leave; only 17 surveys with rows would remain.
*   **Reason for Rejection**: Rejected by author: the demo is local and closed, and synthetic data would not be trusted. Licences are re-checked before any public launch.

#### Alternative D: Parse PDF and HTML codebooks automatically

*   **Pros**: users could upload what they already have.
*   **Cons**: free-form PDFs need OCR or an LLM; no owner; it would take most of the six weeks.
*   **Reason for Rejection**: Rejected by author after review: V1 accepts one fixed CSV format, or a CSV plus a template codebook.

#### Alternative E: Results in a fixed order (Full data first, then Results only, then Questions only)

*   **Pros**: simple to explain.
*   **Cons**: a weak match with rows would rank above an exact question without rows.
*   **Reason for Rejection**: Rejected in review and approved by the author with the Technical Plan: one ranked list, with the data level as a badge and a filter.
*   **Update 23 Nov 2026 (author)**: the results page now follows the author's search order: surveys first, split by data level, then questions. Questions keep one ranked list, so an exact question without rows still ranks first among questions.

#### Alternative F: The trained quality model decides credits

*   **Pros**: may catch careful cheaters that rules miss.
*   **Cons**: no real labels; it is trained on fake bad respondents and nobody can measure how it does on real ones.
*   **Reason for Rejection**: Rejected by author (D4): rules decide credits; the model runs alongside and is logged until it proves better.

#### Alternative G: The platform creates the credits respondents earn

*   **Pros**: form owners pay nothing.
*   **Cons**: credits only grow, so they lose meaning.
*   **Reason for Rejection**: Rejected by author (D2): the owner pays for respondents.

#### Alternative H: Link a user's own existing Google Form

*   **Pros**: users keep forms they already have.
*   **Cons**: every user must grant Forms access, so the 100-user limit for unverified apps applies to everyone; respondents may never see the consent notice.
*   **Reason for Rejection**: Rejected in review and approved by the author: the platform account creates every form.

### Architecture

#### Alternative I: Respondent rows in Postgres, or split between Postgres and the lake

*   **Pros**: rows queryable with SQL; new answers usable at once (split).
*   **Cons**: tens of millions of rows make loading and backups slow on a laptop and Spark reads Postgres slowly; the split keeps the same data in two places with two code paths.
*   **Reason for Rejection**: Rejected by author (A1): all rows live in the lake as Parquet.

#### Alternative J: Message broker or HTTP calls between containers

*   **Pros**: the broker pushes jobs at once with retries built in; HTTP is easy to follow.
*   **Cons**: the broker is one more service, and a job can be lost between the database change and the send; HTTP fails when a service is down and holds the request open during long jobs.
*   **Reason for Rejection**: Chosen by author (A2): the job table in Postgres is saved in the same transaction as the change, adds no service, and the demo load (tens of jobs per minute) is far below its limit.

#### Alternative K: Postgres full-text plus pgvector, or Meilisearch

*   **Pros**: Postgres needs no second copy and no sync; Meilisearch is light and tolerates typos.
*   **Cons**: Postgres has no typo tolerance and hand-written ranking; Meilisearch has the same sync cost as OpenSearch with fewer ranking controls.
*   **Reason for Rejection**: Rejected by author (A3): OpenSearch. Cost accepted: a heavy extra service and a synced copy that `index_sync` must be able to rebuild. pgvector is no longer needed.

#### Alternative L: OpenAPI generated from the backend, or written first

*   **Pros**: generated always matches the code; written first is checked on both sides.
*   **Cons**: generated exists only after the backend is written, so the frontend waits; written first is long to write and drifts unless tested.
*   **Reason for Rejection**: Rejected by author (A4): a hand-written TypeScript types file plus example JSON, so frontend and backend start in parallel at once. Cost accepted: only the example-JSON test checks the Python api.

#### Alternative M: Spark for Bronze, Silver and uploads, or no Spark at all

*   **Pros**: Spark everywhere gives one tool; no Spark is enough at this data size (pandas or DuckDB).
*   **Cons**: the sources are too different for one Spark ingest, and Spark's start-up is slow for one small upload; no Spark misses a graded requirement.
*   **Reason for Rejection**: Rejected by author: per-source Python for Bronze and Silver, one Spark batch job for Gold, never on a user request.

#### Alternative N: Serve downloads from the raw files, credits outside the contract

*   **Pros**: no Gold build step; the backend alone owns credits.
*   **Cons**: raw files skip the anonymisation; workers produce most earn events and could not credit anyone.
*   **Reason for Rejection**: Rejected in review and approved by the author: downloads come only from `gold/downloads/`, and the credit ledger is part of the contract.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Folders after this plan: `contract/` (shared by all three), `frontend/`, `backend/` (the `api` container), `pipeline/` (the `worker` and `spark` containers), `ml/` (the `ml-worker` container), and `compose.yaml` at the root. Containers never import each other's code; they share only `contract/`. Where two containers need the same rule (claiming a job, moving credits), the rule is a SQL function in the migrations (`claim_job()`, `credit()`) that every container calls.

### Target Files to Create/Modify

#### Contract (all three; any change needs all three to agree)

##### 1. `contract/CONTRACT.md` (Create)

*   **Type / Scope**: Shared rules document.
*   **Proposed Changes**: The id formats, the freeze date (29 Nov 2026) and change rule (after the freeze, only new numbered migrations plus a dated change note at the bottom of this file), the credit rules and ledger keys, what `credit()` and `claim_job()` do, who writes each table. This replaces the archived `db/contract.md`.

##### 2. `contract/migrations/001_users_library.sql` (Create)

*   **Type / Scope**: Database schema (dbmate format, `-- migrate:up` / `-- migrate:down`).
*   **Proposed Changes**: `users` first (library tables link to it), then `surveys`, `questions`, `options`, `counts` as in `contract/CONTRACT.md`, id columns `COLLATE "C"`. Adds `surveys.abstract`, `surveys.keywords`, `surveys.download_path`, `questions.stem`, `questions.item` and `questions.is_check` (true for attention-check items, used by the quality rules). No pgvector and no embeddings table (vectors live in `gold/embeddings/`, searched through OpenSearch). Every column on its own line as `<name> <type>`, because `pipeline/core/contract.py` reads them.

##### 3. `contract/migrations/002_credits.sql` (Create)

*   **Type / Scope**: Database schema.
*   **Proposed Changes**: `credit_ledger` (unique `key`), `settings` (one typed row, seeded with `start_credits = 20` and placeholder prices), and the `credit()` function (returns inserted, exists, refused or capped; enforces `daily_earn_cap`), the only way credits move.

##### 4. `contract/migrations/003_curation.sql` (Create)

*   **Type / Scope**: Database schema.
*   **Proposed Changes**: `question_links` (unique pair, `question_a < question_b`) and `curation_votes` (unique per user and pair, linked to `question_links`).

##### 5. `contract/migrations/004_uploads_forms.sql` (Create)

*   **Type / Scope**: Database schema.
*   **Proposed Changes**: `uploads`, `forms` (draft basket plus respondent request columns), `form_items` (keyed by `google_question_id`), `form_responses` (unique `google_response_id`, unique per form and user) as in `contract/CONTRACT.md`.

##### 6. `contract/migrations/005_jobs.sql` (Create)

*   **Type / Scope**: Database schema.
*   **Proposed Changes**: `jobs` with `locked_until` and `dedupe_key`; an index on due jobs; a unique partial index on `dedupe_key` for queued jobs; the `claim_job(types, lease)` function (adds 1 to `attempts` at claim).

##### 7. `contract/lake.md` (Create)

*   **Type / Scope**: Lake layout.
*   **Proposed Changes**: Every path under `bronze/`, `silver/` and `gold/`, the file-name rule (`:` becomes `_`), the SQL-to-Parquet type map, one part per survey, the Gold zip layout, and the rule that local `data/` uses the same paths as MinIO. The typed columns of the two lake-only tables go in `contract/lake_tables.sql` (same format as the migrations, never applied by dbmate).

##### 8. `contract/search/questions.json` and `contract/search/surveys.json` (Create)

*   **Type / Scope**: OpenSearch index mappings.
*   **Proposed Changes**: Field types for the two indexes in `contract/CONTRACT.md`. The `embedding` field size comes from `settings.embedding_dim`, the only place it is defined.

##### 9. `contract/jobs.md` (Create)

*   **Type / Scope**: Job types.
*   **Proposed Changes**: For each of the 8 job types: who inserts it, who runs it, its payload fields (ids only), what it writes, and whether running it twice is safe (it must be).

##### 10. `contract/quality_rules.md` (Create, ML)

*   **Type / Scope**: Rule spec.
*   **Proposed Changes**: The exact V1 rules (attention check failed, straight-lining across a battery, duplicate answer sets, empty or junk open text), the weight of each, how they combine into a 0 to 1 score, and the minimum score that earns anything. The worker implements exactly this; ML's model is compared against it.

##### 10a. `contract/counting.md` and `contract/examples/counting_cases.json` (Create, Data)

*   **Type / Scope**: Counting spec and shared test cases.
*   **Proposed Changes**: How answer counts are built from rows: missing codes, blank answers (`(blank)`), the "not asked" code `.`, one count per choice for `multi`, numeric values as their own code, and groups by country. Answer values are normalised with `as_value`. The cases file holds small inputs with their expected counts. The worker (uploads and forms) and the Spark Gold job must both pass every case, so a question shows the same numbers before and after the nightly run.

##### 11. `contract/api.ts` (Create)

*   **Type / Scope**: TypeScript types (A4).
*   **Proposed Changes**: Page types, `MappingRow`, `PrivacyIssue`, `ApiError` and the `OpenFormAPI` method list for the one endpoint list in `contract/CONTRACT.md`. Data level labels: "Full data", "Results only", "Questions only". No `language` filter and no `english` field.

##### 12. `contract/examples/<method>.json` (Create, one per method in `api.ts`)

*   **Type / Scope**: Example responses.
*   **Proposed Changes**: One realistic response per method, built from real public surveys (for example `ess:11/trstplc`), plus `contract/examples/errors/<code>.json` for each error. The frontend mocks return these; the api test compares its responses with them.

##### 13. `contract/examples/upload_sample.csv` and `contract/examples/codebook_template.csv` (Create)

*   **Type / Scope**: Upload format.
*   **Proposed Changes**: The two accepted V1 upload formats: a CSV whose header holds the question text, and the codebook template (`var_name, text, kind, code, label`). Used by the upload page, the worker tests and the demo.

#### Pipeline (Data)

##### 14. `pipeline/core/files.py` (Modify)

*   **Type / Scope**: Python helper.
*   **Proposed Changes**: Add a lake helper that returns a pyarrow filesystem and root: local `data/` when `LAKE_URL` is unset, MinIO (S3) when it is set. Existing helpers stay.

##### 15. `pipeline/core/contract.py` (Modify)

*   **Type / Scope**: Python helper.
*   **Proposed Changes**: Read columns and types from `contract/migrations/` and `contract/lake_tables.sql` instead of `db/migrations/`; accept every type the contract uses (`text[]`, `real`, `date` included). Write Parquet to `silver/<table>/source=<source>/part-<survey_id as path>.parquet` through the lake helper instead of CSV, cast with the type map. Keep `wording_key` and `as_value`. Fail loudly if no tables are found (today it silently finds none).

##### 16. `pipeline/sources/silver/nsd.py` (Modify)

*   **Type / Scope**: Shared ESS and Sikt helper.
*   **Proposed Changes**: For `single` and `multi` questions, add the options `.` ("Not asked") and `(blank)` ("No answer"), `is_missing = true`, whenever counts contain them. Add a stem and item split for the ESS (`...`) and Sikt (` ... C.`) battery patterns.

##### 17. `pipeline/sources/silver/ess.py` and `pipeline/sources/silver/sikt.py` (Modify)

*   **Type / Scope**: Silver scripts.
*   **Proposed Changes**: Fill `stem`, `item`, `abstract` and `keywords` from Bronze; use the new option rule. Keep the existing asserts (ESS11 `netusoft`, Sikt NSD3109).

##### 18. `pipeline/sources/silver/gss.py` (Modify)

*   **Type / Scope**: Silver script.
*   **Proposed Changes**: Split the GSS battery pattern (`READ EACH ITEM ... M. Military`) into stem and item. Counts whose label matched no code get an option for that label; `(blank)` gets its option. Keep the 2021 and 2024 asserts.

##### 19. `pipeline/sources/silver/old_silver.py`, `stackoverflow.py`, `twin2k.py` (Modify)

*   **Type / Scope**: Silver scripts.
*   **Proposed Changes**: `convert` takes the old prefix (to read the old files) and the new one separately: Stack Overflow reads `so_…` and writes `stackoverflow:`; Twin-2K passes `twin2k` twice. The Stack Overflow assert key changes to `stackoverflow:2024`. Set `questions.is_check` for attention-check items instead of mapping them to plain `single` (false for every other question). Stop writing `questions.language` and `surveys.data_file` (all Silver scripts).

##### 20. `pipeline/load_library.py` (Create)

*   **Type / Scope**: Python script.
*   **Proposed Changes**: Load `surveys`, `questions`, `options` and `counts` from Silver into Postgres: insert-or-update surveys and questions by id without touching `download_path`, `owner_id` or `status`; replace each survey's options and counts as a whole; set `searchable = false` on questions no longer in Silver; then queue `embed_new` (which queues `index_sync`). Safe to run twice.

##### 21. `pipeline/gold/build_gold.py` (Create)

*   **Type / Scope**: Spark job (`local[*]`).
*   **Proposed Changes**: A loop that claims `build_gold` jobs with `claim_job()` and extends the lease while running. Read Silver Parquet; write `gold/counts_diff/` (counts recomputed from rows vs stored counts, non-missing codes only; a check, never written to Postgres), `gold/quality_features/` and `gold/downloads/<survey_id as path>.zip`; set `surveys.download_path`.

##### 22. `pipeline/worker/main.py` (Create)

*   **Type / Scope**: Worker loop.
*   **Proposed Changes**: Claim jobs with `claim_job()`, extend `locked_until` every minute while working, mark each done or failed; insert a `sync_form` job every few minutes for each form with an open request, and one `build_gold` job each night, both with a `dedupe_key` and `ON CONFLICT DO NOTHING`.

##### 23. `pipeline/worker/uploads.py` (Create)

*   **Type / Scope**: Job handlers.
*   **Proposed Changes**: `profile_upload` (read the CSV or CSV plus codebook, guess question text, kind and options, run the privacy rules, fill `mapping` and `privacy_flags`); `publish_upload` and `publish_form` (drop flagged columns, remove names, emails and phone numbers, replace people with ids, write Silver Parquet, load Postgres, credit the uploader (key `upload:<file_hash>`) or the form owner (key `publish:<form_id>`, only with `min_publish_n` paid answers) once, queue `embed_new`). `publish_form` runs a last full sync first and publishes only consented answers. Questions get `var_name` `q001`, `q002`, ...; respondents get numbered `external_id`s (random order for created forms).

##### 24. `pipeline/worker/privacy.py` (Create)

*   **Type / Scope**: Rules.
*   **Proposed Changes**: Column checks by name and content: names, emails, phone numbers, national ids, exact timestamps, free text. Each finding becomes a privacy flag with a suggested action. Publishing is blocked while a flag is unresolved.

##### 25. `pipeline/worker/forms.py` (Create)

*   **Type / Scope**: Job handler.
*   **Proposed Changes**: `sync_form`: read answers after `last_synced_at` (the latest Google `lastSubmittedTime` seen) with `forms.responses.list`, save them as a new file in `bronze/forms/<form_id as path>/` and, without emails, in `silver/form_answers/`, map each answer by `questionId` and label back to `form_items` and option codes, then for each answer in one transaction: insert `form_responses` (skip known ids, one per user and form), score with the rules in `contract/quality_rules.md` (the check item's `expected_answer`), take a slot only while the request is open and not full, call `credit()`; skip the owner and non-users; close the request and refund when full; queue `score_model`.

##### 26. `pipeline/worker/ledger.py` (Create)

*   **Type / Scope**: Credit helper.
*   **Proposed Changes**: A thin wrapper that calls the `credit()` SQL function with the keys in the credit rules in `contract/CONTRACT.md`. The rule itself lives in the database, so the api and the worker cannot disagree.

##### 27. `pipeline/worker/search_sync.py` (Create)

*   **Type / Scope**: Job handler.
*   **Proposed Changes**: `index_sync`: copy changed published surveys and their searchable questions (with vectors from `gold/embeddings/`) from Postgres to OpenSearch, and delete archived or unpublished ones; a full rebuild when called with no ids.

##### 28. `pipeline/worker/google.py` (Create)

*   **Type / Scope**: Google client.
*   **Proposed Changes**: Read form responses and close full forms with the platform account's token from `.env` (scopes `forms.responses.readonly`, `forms.body`). Creating forms is the api's job.

#### api (Backend; files named once the language is chosen)

##### 29. `backend/` (Create)

*   **Type / Scope**: Backend service.
*   **Proposed Changes**, by responsibility:
    *   Sign-in with Google (`openid email profile`) and a session cookie, creating the user and the `signup` ledger row once. Errors use the `ApiError` format; ids are path-type parameters.
    *   Library pages: search (OpenSearch query, grouped by survey), question page, survey page, compare (from `questions`, `options`, `counts`, `question_links`).
    *   Credits: wallet, download (`credit()` with key `download:<user>:<survey>`; `409 no_rows` or `409 not_ready` with no charge; then a short-lived MinIO link on `MINIO_PUBLIC_URL`), curation vote (vote, counters, status and reward in one transaction; reward only while the pair is suggested).
    *   Uploads: store the file in `bronze/uploads/<id>/`, insert the upload and `profile_upload` in one transaction; save mapping and privacy decisions; publish inserts `publish_upload`.
    *   Forms: draft baskets; create the Google Form from the draft row (kind-to-item-type map, consent notice, attention check, `emailCollectionType = VERIFIED`, `setPublishSettings`, owner as editor, Google ids saved on the same row so a retry reuses it); respondent requests and raises with `hold` rows; close (refund in one locked transaction, `isAcceptingResponses = false`); publish form answers (`publish_form`).
    *   One test per method in `contract/api.ts` that compares the response on seed data with `contract/examples/<method>.json`.

#### ml-worker (ML)

##### 30. `ml/worker.py` (Create)

*   **Type / Scope**: Worker loop.
*   **Proposed Changes**: Claims `embed_new` and `score_model` with `claim_job()` and extends the lease while working, like `pipeline/worker/main.py`.

##### 31. `ml/embed.py` and `ml/similar.py` (Create)

*   **Type / Scope**: Embeddings.
*   **Proposed Changes**: Read question text (stem plus item) from Postgres and embed it with `settings.embedding_model` (payload: survey ids; no ids = every survey with a question without a vector); re-embed every question of each survey and rewrite `gold/embeddings/model=<embedding_model_key>/part-<survey_id as path>.parquet`; for each question, write its nearest questions from other surveys as `question_links` with `status = suggested` (never changing the status of an existing pair); then queue `index_sync`.

##### 32. `ml/quality_model/train.py` and `ml/quality_model/evaluate.py` (Create)

*   **Type / Scope**: Model.
*   **Proposed Changes**: Train on real Twin-2K and Stack Overflow rows plus fake bad respondents (random, straight-line, copied); report how well the model and the rules each separate them. `score_model` reads `silver/form_answers/` and `form_items` and writes `form_responses.quality_model` only (trained on `gold/quality_features/`).

##### 33. `ml/pyproject.toml` (Create)

*   **Type / Scope**: Dependencies.
*   **Proposed Changes**: The ML container's own dependencies (embedding library, model libraries), kept out of the pipeline image.

#### frontend (Frontend)

##### 34. `frontend/` (Create; built 23-26 Nov 2026, see `docs/frontend.md`)

*   **Type / Scope**: Frontend.
*   **Proposed Changes**, by page: search and results with data-level badges and filters; question page (wording and answer format, add to my survey, similar with add and vote same or not, same wording, distribution); survey page and preview card; compare; download with price and balance; upload wizard (file, consent, column review, privacy flags, publish); survey builder (topic, suggested questions, add, remove, reorder, then the Google Form); request respondents; answer-and-earn list; wallet and ledger. Uses mocks that return `contract/examples/` until the api is ready.

#### Infrastructure and project files

##### 35. `compose.yaml` (Create; the shared stores exist, the services are added with their code)

*   **Type / Scope**: Local stack.
*   **Proposed Changes**: Postgres, a dbmate service that applies `contract/migrations/`, MinIO, OpenSearch (single node, security off for local), api, web, worker, ml-worker, spark. Each image includes `contract/`.

##### 36. One `Dockerfile` in each service folder: `frontend/`, `backend/`, `pipeline/` (worker and spark), `ml/` (Create)

*   **Type / Scope**: Images.
*   **Proposed Changes**: The worker image (Python plus `pipeline/` and `contract/`), the Spark image (Java plus pyspark plus `pipeline/gold/`), the ML image.

##### 37. `.env.example` (Create)

*   **Type / Scope**: Settings names, no values.
*   **Proposed Changes**: `DATABASE_URL`, `LAKE_URL`, MinIO keys, `OPENSEARCH_URL`, the platform Google account's OAuth client and refresh token names, the user sign-in OAuth client. Real values stay in `.env` (git-ignored).

##### 38. `pipeline/pyproject.toml` (Modify)

*   **Type / Scope**: Pipeline dependencies.
*   **Proposed Changes**: Add a Postgres driver, the OpenSearch client, the Google API client, and pyspark for the Spark image.

##### 39. `tests/load/` (Create)

*   **Type / Scope**: Load test.
*   **Proposed Changes**: A load script for search and question pages with simulated users, to back the scale claim with numbers.

##### 40. `scripts/seed_demo.py` (Create)

*   **Type / Scope**: Demo data.
*   **Proposed Changes**: Create the demo test accounts, one upload from `contract/examples/upload_sample.csv`, one project with a created form. Safe to run twice.

#### Documents

##### 41. `README.md` (Modify)

*   **Proposed Changes**: Point to the final design doc and `contract/`; replace the old folder table and the `db/` rules.
### Order of work

| Week | Data | Backend | ML | All |
| --- | --- | --- | --- | --- |
| 1 (23-29 Nov) | Silver fixes (14-19), lake layout | pick language, sign-in skeleton | `quality_rules.md`, pick embedding model | `contract/` (1-13) agreed and frozen 29 Nov; Google day-1 test; compose stack (35-37) |
| 2 (30 Nov-6 Dec) | `load_library.py`, `search_sync.py`, Gold job v0 | search, question, survey pages | embeddings and similar links | frontend owner starts against mocks |
| 3 (7-13 Dec) | upload jobs, privacy rules | uploads, wallet, download, ledger | quality model training | |
| 4 (14-20 Dec) | `sync_form`, crediting | forms, requests, compare | `score_model` | |
| 5 (21-27 Dec) | Gold job complete, load test | curation vote | model vs rules report | feature freeze 27 Dec |
| 6 (28 Dec-3 Jan) | | | | demo rehearsal with `seed_demo.py`, a recorded fallback of the Google flow, report |

### Verification Plan

*   **Schema**: dbmate applies `contract/migrations/` on an empty Postgres with no error, and rolls back cleanly.
*   **Silver**: every Silver script runs with its asserts passing; a check confirms every count code is an option, and ESS and Sikt `.` codes show as "Not asked".
*   **Gold**: the Gold job's differences report shows no unexplained difference between counts from rows and stored counts.
*   **Counting**: the worker and the Spark job both pass every case in `contract/examples/counting_cases.json`.
*   **Ledger**: writing the same key twice creates one ledger row and one balance change; a spend below zero is refused by the database.
*   **Jobs**: killing a worker mid-job puts the job back in the queue after its lease; running any job twice changes nothing the second time.
*   **API contract**: the api test passes for every method in `contract/api.ts` against its example JSON.
*   **Google**: the day-1 test (create, publish, answer from a second account, read the answer with its email).
*   **Load**: search p95 under 2 seconds with the load script on a laptop; the number of simulated users is written in the report.
*   **End to end**: the four demo flows run on `seed_demo.py` data in the compose stack.

--------------------------------------------------------------------------------

