# OpenForm

An open library of survey data at the question level. Find a survey on your topic, reuse its questions in your own survey, send it as a Google Form, and share your data to earn credits.

## Structure

| Folder | Service | What it does |
| --- | --- | --- |
| [`contract/`](contract/) | shared | The agreement every service builds against: tables, lake, search, jobs, API types and examples. Start here. |
| [`frontend/`](frontend/) | `web` | The web app (React, Vite, TypeScript) |
| [`backend/`](backend/) | `api` | Sign-in, credits, forms, search and download endpoints |
| [`pipeline/`](pipeline/) | `worker`, `spark` | Data collection, cleaning, background jobs, the Gold batch job |
| [`ml/`](ml/) | `ml-worker` | Embeddings, similar questions, the answer-quality model |
| [`docs/`](docs/) | | [Product and architecture](docs/design.md), [frontend pages](docs/frontend.md) |

Services share data only through Postgres, MinIO and OpenSearch, never by importing each other's code.

## Run

```bash
docker compose up -d        # Postgres, MinIO, OpenSearch
cd frontend && npm install && npm run dev
```

Each folder's README has its own setup. Copy `.env.example` to `.env` first.

## Data

Used only for a local university demo. Sources keep their own terms: ESS, GSS (NORC), Sikt, Stack Overflow Developer Survey (ODbL), Twin-2K-500 (CC BY 4.0).
