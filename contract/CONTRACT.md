# OpenForm V1 Contract

*   **Status:** Draft, to be frozen on 29 Nov 2026 once Backend, Data and ML agree. The SQL and spec files in "Files this contract becomes" are not written yet; today the contract is this file, `api.ts` and `examples/`.
*   **Source:** `docs/design.md` (Technical Plan), after 4 review rounds (22 Nov 2026).
*   **Roles:** Frontend, Backend, Data, ML. Who takes which role is decided by the team.

This file is the agreement every part of OpenForm builds against: the tables, the lake files, the search index, the jobs, the API and the rules. If code and this file disagree, this file wins until it is changed.

## How this contract changes

1.  Until the freeze: edit this file; every role reviews the change.
2.  After the freeze: a new numbered migration file (never an edit to an old one) plus a dated line in the Change log below.
3.  All three roles (Backend, Data, ML) agree before a change is merged. Lake, search, jobs and API change the same way.

## Decisions this contract is built on

| # | Decision |
| --- | --- |
| D1 | Survey comparison is in V1 |
| D2 | Users can spend credits to get respondents; the form owner pays |
| D3 | A new user starts with 20 credits |
| D4 | Rules decide answer quality and credits; a trained model runs alongside, logged only |
| D5 | Consented answers from created forms join the library as a `created` survey |
| D6 | Users sign in with Google only (no email/password sign-up): form answers are matched to users by their Google email |
| A1 | All respondent rows live in the lake (Parquet on MinIO), never in Postgres |
| A2 | Parts pass work through a job table in Postgres |
| A3 | Search runs on OpenSearch |
| A4 | The API contract is a hand-written TypeScript types file plus example JSON |

### Containers and roles

```text
                         Google Forms API (platform account)
                                   ^
                                   | create, publish, close, read answers
  Browser --HTTP--> [web] --HTTP--> [api] ----------------------+
                  frontend       Backend: auth, credits,        |
                                 search, downloads, forms       |
                                   |  writes rows + jobs         |
                                   v                             |
                              [Postgres] <--- claim jobs --- [worker]  Data: uploads,  
                              app + library                  |        form sync, crediting,
                              tables, jobs                   |        search sync
                                   ^                         |
                                   |   claim jobs        [ml-worker]  ML: embeddings,  
                                   +-------------------- similar pairs, quality model (logged)
                                   |
                              [OpenSearch] <-- index sync (worker)
                              questions, surveys

  [MinIO lake]  bronze/ -> silver/ -> gold/      <- [spark] Data: Gold batch job
     bronze: api writes uploads, only worker and spark read · silver/gold: worker, ml-worker, spark · api: upload writes and download links
```

*   Each box is one container in Docker Compose. Containers share data only through Postgres, the MinIO lake, OpenSearch and HTTP. No container imports another container's code; the only shared files are in `contract/`.
*   Rules that more than one container needs are written once, as SQL functions in the migrations: `credit()` for every credit and `claim_job()` for every job (see Part 1). No container re-implements them.
*   **Backend (api):** sign-in, users, credits and download links, forms (draft, Google creation, publishing, closing), respondent requests, search and compare endpoints, curation votes, inserting jobs.
*   **Data (worker, spark, pipeline):** Bronze and Silver scripts, the library load, the upload jobs including privacy rules and anonymisation, form answer sync and crediting with the quality rules, the OpenSearch sync, the Spark Gold job.
*   **ML (ml-worker):** embeddings, similar-question pairs, the trained quality model (logged), the written spec of the quality rules that the worker applies.
*   **Frontend (web):** builds against `contract/api.ts` and the example JSON files, with mocks, before the api exists.

## Where data lives (A1: all rows in the lake)

| Store | Holds | Written by |
| --- | --- | --- |
| MinIO `bronze/` | Raw files: `bronze/<source>/...` (public), `bronze/uploads/<upload_id as path>/` (as uploaded), `bronze/forms/<form_id as path>/<sync_time>.jsonl` (one new file per sync, `sync_time` like `20261205T101500Z`; MinIO cannot append). Raw files hold personal data, so only the worker and spark can read Bronze (the api writes uploads but never reads Bronze) | pipeline scripts, api (uploads), worker (forms) |
| MinIO `silver/` | The library in Parquet: `silver/<table>/source=<source>/part-<survey_id as path>.parquet`, one part per survey for every source, for `surveys`, `questions`, `options`, `counts`, `respondents`, `responses`. Republishing a survey overwrites its part. `silver/form_answers/<form_id as path>/<sync_time>.parquet` holds form answers without emails (`response_id`, `google_question_id`, `question_id`, `code`; no `source=` folder), written by `sync_form` and read by `score_model` | Silver scripts, worker (uploads, created forms, form answers) |
| MinIO `gold/` | `gold/counts_diff/` (check), `gold/quality_features/` (one row per response, columns in `contract/quality_rules.md`; read by ml-worker), `gold/embeddings/model=<embedding_model_key>/part-<survey_id as path>.parquet` (`question_id`, `vector`; overwritten on re-embed), `gold/downloads/<survey_id as path>.zip` | spark, ml-worker (embeddings) |
| Postgres | Library metadata (`surveys`, `questions`, `options`, `counts`), app tables, jobs | library load and worker: library tables, `form_responses`, `uploads.status`, `forms` statuses and `n_paid`, credits through `credit()` · api: users, forms, uploads, votes, `question_links` status and counters, credits through `credit()` · ml-worker: `question_links` pairs and scores, `form_responses.quality_model` · spark: `surveys.download_path` · all: `jobs` |
| OpenSearch | Search copy of published surveys and their searchable questions, with vectors | worker (search sync) |

*   Respondent rows (`respondents`, `responses`) exist only in the lake. Postgres never holds answer rows; it holds counts and metadata.
*   **File names:** an id used in a file or folder name has `:` replaced by `_` (`ess:11` → `gold/downloads/ess_11.zip`, `upl:1b2c…` → `bronze/uploads/upl_1b2c…/`). Windows and Hadoop paths do not allow `:`. Inside files and tables the id keeps its `:`.
*   MinIO has one bucket, `openform`, with the prefixes `bronze/`, `silver/` and `gold/`.
*   The local `data/` folder keeps the same paths as MinIO, so scripts work on a laptop and in Docker.

## Ids (frozen on 29 Nov)

| Thing | Format | Example |
| --- | --- | --- |
| Public survey | `<source>:<key>`, where the prefix equals `surveys.source` | `ess:11`, `gss:2024`, `sikt:NSD3109`, `stackoverflow:2024`, `twin2k:w4` |
| Uploaded survey | `upl:<uuid>` (same value as the upload id) | `upl:1b2c...` |
| Created survey | `frm:<uuid>` (same value as the form id) | `frm:9f0e...` |
| Question | `<survey_id>/<var_name>`; uploads and created forms use `q001`, `q002`, ... as `var_name` | `ess:11/trstplc` |
| Respondent | `<survey_id>/<external_id>`. Uploads: the row number in the cleaned file. Created forms: numbers in a random order seeded by the form id (a rerun gives the same numbers), never the Google response id or the answer order (both could link library rows back to people) | `gss:2024/1503`, `upl:1b2c.../17` |
| User | uuid | |
| Pair of questions | `<question_a>|<question_b>`, with `question_a < question_b` | |

*   Stack Overflow changes from `so:` to `stackoverflow:` so the rule has no exception.
*   All id columns use `COLLATE "C"`, so `question_a < question_b` gives the same order in SQL and in Python.
*   In API paths, ids are passed as a path-type parameter (for example `{id:path}`), so the `/` inside a question id needs no encoding.

## Contract part 1: Postgres tables

14 tables in 4 groups. `?` = may be empty. `PK` = primary key, `→ t` = links to table `t`. Every type here must be accepted by `pipeline/core/contract.py` (its `TYPES` list gains `date` and matches `text[]` before `text`, and it returns each column's name and type, for the Parquet type map).

Migration order: `001` users and library, `002` credits, `003` curation, `004` uploads and forms, `005` jobs. `users` comes first because library tables link to it.

**Library** (written by the library load for public surveys and by the worker for uploads and created forms)

```text
surveys          id text PK · origin text (public|upload|created)
                 source text (ess|gss|sikt|stackoverflow|twin2k|upload|openform) · title text
                 abstract text? · keywords text[]? · language text (en in V1) · country text?
                 year_start int? · year_end int? · n_respondents int? · data_level text (rows|counts|none)
                 status text (draft|published|archived) · licence text? · source_url text?
                 download_path text? (set by spark when the zip exists; never Bronze) · owner_id uuid? → users
                 created_at, updated_at timestamptz
questions        id text PK · survey_id text → surveys · var_name text · position int (unique per survey) · section text?
                 text text (exact wording) · stem text? · item text? · kind text (single|multi|numeric|text|date)
                 is_check boolean (default false) · searchable boolean · wording_key text        UNIQUE (survey_id, var_name)
options          question_id text → questions · code text · label text · position int · is_missing boolean
                 PK (question_id, code)
counts           question_id text → questions · code text · group_by text (all|country) · group_value text ('all' when group_by = all) · n bigint (>= 0)
                 PK (question_id, code, group_by, group_value)
question_links   question_a text → questions · question_b text → questions · score real · status text (suggested|verified|rejected)
                 votes_same int · votes_not int        PK (question_a, question_b), CHECK question_a < question_b
curation_votes   user_id uuid → users · (question_a, question_b) → question_links · same boolean · created_at timestamptz
                 PK (user_id, question_a, question_b)
```

*   `country` empty means several countries or worldwide (ESS, Stack Overflow). Filters and Compare show it as "Several". ESS per-country numbers are in `counts` with `group_by = country`; the question page shows this breakdown.
*   `origin` and `source`: a public survey keeps its source; an upload has `source = upload`; a created form has `source = openform`.
*   For `single` and `multi` questions, every code that appears in `counts` has an option: `.` is "Not asked" and `(blank)` is "No answer", both with `is_missing = true`, for every source. Numeric questions use the value itself as the code and have no option for it.
*   Silver leaves out the 6 columns listed in Part 2; the library load never overwrites `download_path`, `owner_id` or `status`. The load inserts a new public survey as `published`; uploads and created forms become `published` through their publish job. Republishing clears `download_path` until spark rebuilds the zip. The load replaces a survey's options and counts as a whole; a question that is no longer in Silver gets `searchable = false`. The load queues `embed_new` with the ids of new surveys and of surveys whose wording changed.
*   "Same wording in N surveys" is a query on `questions.wording_key`; it is not stored as links. `question_links` holds only "similar" pairs.
*   ml-worker inserts pairs as `suggested` and may update `score`; it never changes `status`. With a new `embedding_model`, `suggested` pairs with no votes are replaced; voted, `verified` and `rejected` pairs stay (`curation_votes` → `question_links` is `ON DELETE RESTRICT`). `verified` and `rejected` are final: later votes are stored and change nothing. The api records a vote, updates the counters and the status in one transaction: `verified` at `settings.verify_votes` "same" votes, `rejected` at `settings.reject_votes` "not same" votes. Votes are rewarded only while the pair is `suggested`.

**People and credits** (`users` in migration 001; credits move only through `credit()`)

```text
users            id uuid PK · google_sub text UNIQUE · email text (UNIQUE on lower(email)) · name text
                 balance int (CHECK balance >= 0) · created_at timestamptz
credit_ledger    id bigint PK · user_id uuid → users · amount int (+ earn, − spend, never 0)
                 reason text (signup|upload|publish|download|hold|refund|answer|curation)
                 ref text · key text UNIQUE · created_at timestamptz
settings         id int PK (always 1) · start_credits int · price_download int · reward_upload int · reward_publish int
                 reward_curation int · daily_earn_cap int · min_publish_n int · verify_votes int · reject_votes int
                 (all > 0) · min_quality real (0-1) · embedding_model text · embedding_model_key text · embedding_dim int
```

*   `credit(user_id, amount, reason, ref, key)` inserts the ledger row and changes the balance in one step, and returns `inserted`, `exists` (the key was already used: nothing happens), `refused` (the balance would go below 0) or `capped` (an `answer` or `curation` credit over `daily_earn_cap` for that user's UTC day). It checks the key before the balance, so `exists` wins over `refused`. It is the only way credits move.
*   A download is "unlocked" when a ledger row with key `download:<user>:<survey>` exists.
*   `settings` is one row (`id = 1`) with one typed column per value, so the database itself checks that every price and reward is > 0. `start_credits` is 20. A new setting is a new migration. `embedding_model_key` is short, has no `/`, and is used in paths. `settings` is the only place the embedding model and its size are defined; the OpenSearch mapping reads them. `contract/quality_rules.md` holds the quality rule; `settings.min_quality` holds its threshold.

**Contribute** (written by api and worker)

```text
uploads          id text PK (upl:<uuid>) · owner_id uuid → users · status text (uploaded|profiling|needs_review|publishing|published|failed)
                 title text · description text? · file_name text · file_hash text · csv_path text · codebook_path text?
                 mapping jsonb · privacy_flags jsonb (shapes: MappingRow[] and PrivacyIssue[] in contract/api.ts)
                 consent_version text · consent_at timestamptz · error text? · created_at, updated_at timestamptz
forms            id text PK (frm:<uuid>) · owner_id uuid → users · title text · question_ids text[] (ordered)
                 status text (draft|published|closed) · google_form_id text? UNIQUE · responder_url text?
                 publish_to_library boolean · n_wanted int · credits_each int · n_paid int (CHECK n_paid <= n_wanted; n_wanted > 0 and credits_each > 0 once a request opens)
                 request_status text (none|open|closed) · last_synced_at timestamptz? · created_at timestamptz
form_items       form_id text → forms · google_question_id text · google_item_id text · position int
                 role text (question|consent|check) · question_id text? → questions (empty for consent and check)
                 expected_answer text? (check only; the Google label)        PK (form_id, google_question_id)
form_responses   id uuid PK · form_id text → forms · google_response_id text UNIQUE · user_id uuid? → users
                 email_hash text · submitted_at timestamptz · quality_rules real (0-1) · quality_model real? (0-1, logged only)
                 consented boolean (set by sync_form from the consent item) · credited int · created_at timestamptz
                 UNIQUE (form_id, user_id)
```

*   `publish_to_library` is the owner's choice when creating the form. When false, the form has no consent item and its answers can never be published.
*   A `draft` form is the user's basket of questions (`title`, `question_ids`). Creating the Google Form fills `google_form_id`, `responder_url` and `form_items`. One basket makes one form.
*   `PrivacyIssue.action` is empty until the uploader decides `drop` or `keep`.
*   `email_hash` is a salted hash, never the email. It lets the worker spot one person answering through two accounts.

**Jobs** (A2)

```text
jobs             id bigint PK · type text · payload jsonb (ids only) · status text (queued|running|done|failed)
                 attempts int · run_after timestamptz · locked_until timestamptz? · dedupe_key text? · last_error text?
                 created_at, updated_at timestamptz
                 unique index on dedupe_key WHERE status = 'queued'
```

*   Jobs that must not pile up carry a `dedupe_key` (`sync_form:<form_id>`, `build_gold`) and are inserted with `ON CONFLICT DO NOTHING`.
*   `claim_job(types, lease)` takes the oldest due job of the given types (`queued`, or `running` with `locked_until` passed) with `FOR UPDATE SKIP LOCKED`, sets it `running`, adds 1 to `attempts` and sets `locked_until = now() + lease` (5 minutes). Every worker, spark included, extends `locked_until` every minute while it works. On error the job goes back to `queued` with a later `run_after`; a job that reaches 3 attempts stays `failed`. An expired job that already has 3 attempts is set to `failed` ("lease expired") instead of being claimed, so a job that crashes its worker cannot loop forever. Every job must be safe to run twice.

| Type | Inserted by | Run by | Does |
| --- | --- | --- | --- |
| `profile_upload` | api | worker | read the CSV, guess questions and kinds, run privacy rules, fill `mapping` and `privacy_flags` |
| `publish_upload` | api | worker | clean (anonymise), write Silver, load Postgres, credit the uploader, queue `embed_new` and `build_gold` |
| `sync_form` | api (on publish), worker (every few minutes while a request is open) | worker | read new Google answers, save to Bronze, write `silver/form_answers/`, score with rules, credit respondents, close the request and the form when full |
| `publish_form` | api | worker | needs a closed form (else `409 conflict`); run a last full sync; refuse below `min_publish_n` consented answers; turn the consented answers (`role = question` items only) into a `created` survey (like `publish_upload`), credit the owner, queue `embed_new` and `build_gold` |
| `embed_new` | worker, library load | ml-worker | for each given survey (no ids = every survey with a question without a vector), re-embed all its questions from Postgres text and rewrite its part in `gold/embeddings/`; write similar pairs; then queue `index_sync` |
| `score_model` | worker | ml-worker | read `silver/form_answers/` and `form_items`, add the logged model score to new `form_responses` |
| `index_sync` | ml-worker, worker, admin script (archiving a survey) | worker | copy changed published surveys and their searchable questions to OpenSearch; delete archived or unpublished ones |
| `build_gold` | worker (once a night), an admin script | spark | run the Gold job |

## Contract part 2: lake files

*   `contract/lake_tables.sql` defines the three lake-only tables with types, in the same format as the migrations. dbmate never applies it; `pipeline/core/contract.py` reads it with the migrations. Parquet files never repeat the `source` partition column: readers take `source` from the folder.

```text
respondents      id text · survey_id text · external_id text · submitted_at date? (date only, for privacy)
responses        respondent_id text · question_id text · value text (one row per choice for multi)
form_answers     response_id uuid (= form_responses.id) · google_question_id text · question_id text? · code text
                 (no emails; written after the response commits; readers keep one row per response_id and google_question_id)
```

*   The other Silver tables use the Postgres columns except `status`, `owner_id`, `download_path`, `created_at`, `updated_at` and `source` (taken from the folder), with these Parquet types:

| SQL | Parquet |
| --- | --- |
| text | string |
| uuid | string |
| int / bigint | int32 / int64 |
| real | float32 |
| boolean | bool |
| date | date32 |
| timestamptz | timestamp (UTC) |
| text[] | list of string |
| jsonb | string (JSON text) |

*   Gold zip per survey: `responses.csv` (one row per respondent, one column per `var_name`, `multi` choices joined with `;`), `codebook.csv` (`var_name, text, kind, code, label`), `SOURCE.txt` (title, source link, licence; when the licence is empty: "Licence: see the source link"). Built only from cleaned Silver.

## Contract part 3: OpenSearch indexes

*   `questions`: `id`, `survey_id`, `text`, `stem`, `item`, `kind`, `source`, `origin`, `data_level`, `year_start`, `year_end`, `country`, `embedding` (vector, size `settings.embedding_dim`). Only searchable questions of published surveys.
*   `surveys`: `id`, `title`, `abstract`, `keywords`, `source`, `origin`, `data_level`, years, `country`, `n_respondents`. Used by the Surveys tab of search. Only published surveys.
*   The Questions tab runs one query on `questions` (words plus vector), groups hits by survey, and scores a survey by its best hit. Data level is a badge and a filter, not a fixed order.
*   Every `search` call fills both `surveys` (best matching surveys, from the `surveys` index) and `groups` (questions). The results page shows the surveys first, split by data level (Full data, then Results only, then Questions only), then the questions to build a new survey from.
*   The worker creates both indexes at start-up from `contract/search/*.json` plus `settings.embedding_dim`.
*   Postgres plus `gold/embeddings/` are the source of truth; OpenSearch is a copy. If they disagree, `index_sync` rebuilds the copy from them.

## Contract part 4: API shapes (A4)

*   `contract/api.ts` holds every page type, the `OpenFormAPI` method list, `MappingRow`, `PrivacyIssue` and `ApiError`. `contract/examples/<method>.json` holds one example response per method, and `contract/examples/errors/<code>.json` one per error.
*   The frontend mocks return the example files. The api has a test that calls each endpoint on seed data and checks the response has the same fields and types as the example. This is the only check that the api matches the TypeScript types.
*   **The one endpoint list:** sign-in with Google, sign-out, me, save settings, mark notices seen, home, search, question page, survey page, compare, wallet (the Credits section of the profile page), download, forms (create draft, list, get, set questions, add questions, save an own question, create Google Form), request respondents (or raise `n_wanted`), close request, publish form answers, answer-and-earn list, uploads (create, list mine, get, save mapping, review privacy issue, publish), curation vote. Archiving a survey is an admin script, not an endpoint.
*   **Paths:** the `ROUTES` table in `contract/api.ts` gives the method and path of every call (all under `/api`; a proposal until Backend confirms). Backend mirrors it: it cannot import a TypeScript file.
*   **Signed out:** `me` answers `{ "signedIn": false }`, never a 401, because home and search are public.
*   **Examples:** one file per call that returns data (`me` has two: signed in and `me_signed_out`) and one per error code; calls that return nothing have none. `npm run check:examples` (in `frontend/`) validates every file against the types in `api.ts`, using JSON Schemas generated from them; the backend can reuse those schemas to test its answers.
*   **Sign-in:** Google sign-in (`openid email profile`), then a session cookie on every call.
*   **Errors:** always `{ "error": code, "message": text }`: `not_signed_in` 401, `not_enough_credits` 402, `not_found` 404, `conflict` 409, `not_ready` 409, `no_rows` 409, `invalid_upload` 422, `invalid_input` 422. Another user's forms and uploads answer `404 not_found`.
*   **Download links:** short-lived MinIO links built on `MINIO_PUBLIC_URL` (the address a browser can reach), not the in-Docker host.

## Credits rules

| Event | Amount | Ledger key | Enforced by |
| --- | --- | --- | --- |
| Sign-up | `start_credits` (20) | `signup:<user>` | unique key |
| Download | − `price_download` | `download:<user>:<survey>` | unique key (pays once, downloads again free); `409 no_rows` if `data_level ≠ rows` and `409 not_ready` while `download_path` is empty, both with no charge; `balance >= 0` |
| Upload published | `reward_upload` | `upload:<file_hash>` | unique key: the same file earns once, whoever uploads it |
| Form answers published | `reward_publish` | `publish:<form_id>` | unique key; only if at least `min_publish_n` answers were paid to other users |
| Request respondents | − `n_wanted × credits_each`; raising `n_wanted` while open: − `(new − old) × credits_each` | `hold:<form_id>:<n_wanted>` | unique key; `balance >= 0`; a closed request is final |
| Answer a form | `round(credits_each × quality_rules)` | `answer:<form_id>:<user_id>` | `form_responses` UNIQUE (form_id, user_id); `sync_form` skips the owner and non-users; below `min_quality`, or a payout that rounds to 0, gives no credit and uses no slot; answers submitted before the request opened are stored but not paid; the slot step below; `credit()` cap |
| Close request | −(sum of `hold` amounts) − (sum of `answer` amounts) over `ref = form_id` (holds are negative, answers positive); a refund of 0 writes no row | `refund:<form_id>` | unique key; close and refund in one transaction that locks the form row; a request closes itself when `n_paid = n_wanted`, or the owner closes it |
| Curation vote | `reward_curation` | `curation:<user>:<pair>` | unique key; only while the pair is `suggested`; `credit()` cap |

*   `ref` per reason: `signup` → user id; `download` → survey id; `upload` → upload id; `publish`, `hold`, `refund`, `answer` → form id; `curation` → the pair.
*   Answers from the owner and from non-users are stored and scored but never paid; they are published only if consented.
*   For each answer the worker does, in one transaction: insert the response → score it → take a slot (`UPDATE forms SET n_paid = n_paid + 1 WHERE id = … AND request_status = 'open' AND n_paid < n_wanted` must change a row) → `credit()`. A `capped` or below-minimum answer releases its slot, and its share stays in the request (returned at close).

## Google Forms

*   One platform Google account owns all forms. Its scopes: `forms.body`, `forms.responses.readonly`, `drive.file`; the api and the worker both use its token. The OAuth app is set to "In production", so its refresh token does not expire after 7 days. Users only sign in with `openid email profile`.
*   Creating a form: the api has the `draft` row already, then calls the Forms API to create the form with the questions, a required consent item ("I agree", `role = consent`, only when `publish_to_library`) and one attention-check item, sets `emailCollectionType = VERIFIED`, publishes it with `forms.setPublishSettings`, and shares it with the owner as editor. It saves the Google ids on the same row, so a retry reuses it instead of making a second form.
*   Question kinds map to Google item types: `single` → multiple choice, `multi` → checkboxes, `numeric` → short answer with a number check, `text` → paragraph, `date` → date. V1 makes every question its own item (no grids). Only options with `is_missing = false` go on the form; labels must be unique per question, otherwise the api refuses the question (`422 invalid_input`).
*   Google returns answers keyed by `questionId`, with the option **label**; the worker maps the label back to the option `code`.
*   The consent item says the answers may join the library anonymously and that the form owner sees respondents' emails in Google. An answer is "consented" when that item is answered "I agree".
*   `sync_form` polls `forms.responses.list` from `last_synced_at` (the latest `lastSubmittedTime` seen, compared with `>=`; it advances after the batch commits), skips known response ids, and matches the verified email to a user by `lower(email)`.
*   One close rule: closing a request (when full, by the worker, or by the owner, through the api) sets `request_status = closed` and `forms.status = closed`, and stops the form on Google with `setPublishSettings` (`isAcceptingResponses = false`).
*   Day-1 test before anything else: create, publish, answer from a second account, read the answers back with the email, the `questionId`s, and the consent and check items.

## Spark Gold job

*   Runs `local[*]` in one container. A small loop claims `build_gold` jobs with `claim_job()` and extends the lease while it runs.
*   Reads Silver Parquet and writes Gold:
    *   `gold/counts_diff/`: counts recomputed from rows, compared with the stored counts on non-missing codes only (GSS missing answers exist only in counts). It is a check; spark never writes counts to Postgres.
    *   `gold/quality_features/`: one row per response, with the features defined in `contract/quality_rules.md`; `score_model` computes the same features for new answers.
    *   `gold/downloads/<survey_id as path>.zip` for `data_level = rows` surveys only. It sets `surveys.download_path` only if the survey's `updated_at` is at or before the build start; otherwise the next run rebuilds it.
*   It never runs on a user request; uploads and form answers become searchable through the worker first.

## Risks

| Risk | Mitigation |
| --- | --- |
| The Forms API does not behave as documented (publishing, verified emails, item mapping) | Day-1 test before anything is built on it |
| OpenSearch hybrid search with grouping does not work as planned | Pin the version; test one hybrid query on day 1 |
| The OpenSearch copy drifts from Postgres | `index_sync` full rebuild from Postgres and `gold/embeddings/` |
| Credit farming | Unique ledger keys, `daily_earn_cap`, `upload:<file_hash>`, `min_publish_n` |
| Small uploads or forms identify people | Privacy flags block publishing; dates only; `min_publish_n`; random respondent numbers |
| Form owners see respondents' emails in Google | Said in the consent notice |
| Raw personal data stays in Bronze | Only the worker and spark can read Bronze; it is never downloadable |
| Free-text answers in `form_answers` | Used only for quality features; `publish_form` runs the upload privacy rules on text answers before publishing |

## Data work needed before the freeze

1.  Write Parquet in the lake layout above (one part per survey) instead of CSV, with types from `contract/lake_tables.sql` and the migrations.
2.  For `single` and `multi` questions, add an option for every code found in counts: `.` ("Not asked") and `(blank)` ("No answer"), `is_missing = true`, for every source; GSS counts whose label matched no code get the label's option, for `single`, `multi` and `numeric` questions.
3.  Split battery `stem` and `item` for ESS, GSS and Sikt (Stack Overflow and Twin-2K already copy them from the old Silver).
4.  Carry `abstract` and `keywords` from Bronze for ESS and Sikt.
5.  `old_silver.convert` takes the old prefix (`so`, to read the old files) and the new one (`stackoverflow`) separately; Twin-2K passes `twin2k` twice. Keep `attention_check` items as `is_check = true` (lost in the old Silver); every other question gets `is_check = false`.
6.  Stop writing `questions.language` and `surveys.data_file` (not in the contract; `download_path` is set by spark), and leave the 6 columns listed in Part 2 out of Silver. Remove `old_silver.convert`'s `data_file` parameter and its callers' lambdas, and `vector` from `contract.py` `TYPES`.

## Files this contract becomes

| File | Holds |
| --- | --- |
| `contract/migrations/001_users_library.sql` … `005_jobs.sql` | The 14 tables, `credit()` and `claim_job()` (not written yet) |
| `contract/lake_tables.sql` | The 3 lake-only tables (never applied by dbmate) |
| `contract/lake.md` | Paths, file-name rule, type map, zip layout |
| `contract/search/questions.json`, `surveys.json` | OpenSearch mappings |
| `contract/jobs.md` | The 8 job types and their payloads |
| `contract/quality_rules.md` | The answer-quality rules and features (ML) |
| `contract/counting.md`, `contract/examples/counting_cases.json` | How counts are built, with shared test cases (Data) |
| `contract/api.ts`, `contract/examples/` | API types, one example per call and per error |

## Change log

*   22 Nov 2026: first version, from the design doc after review rounds 1-4.
*   22 Nov 2026: `settings` became one typed row instead of name/value pairs, so the database checks every value.
*   23 Nov 2026: D6, Google sign-in only, recorded.
*   23 Nov 2026: `contract/api.ts` (types, 26 calls, `ROUTES`) and `contract/examples/` (17 examples, 8 errors) written; part 4 says where paths and examples live.
*   23 Nov 2026: `search` always returns `surveys` and `groups`; the page shows surveys with data first (author's search order). `createForm.json` got its own draft id.
*   26 Nov 2026 (proposal, needs Backend and Data to agree): `api.ts` has 30 calls (new: `saveSettings`, `markNoticesSeen`, `saveOwnQuestion`, `addFormQuestions`; `setFormQuestions` takes a version) and `examples/` has 20 examples and 8 errors, from `docs/frontend.md`. Still to write here: the new `users` and `forms` columns, the own-question rules and the `cleanup_drafts` job (9 job types).
