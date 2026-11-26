# backend

The `api` service. Not started yet; the language is still to be chosen.

## What it owns

From [`contract/CONTRACT.md`](../contract/CONTRACT.md):

*   Google sign-in and the session cookie; creating the user and the welcome credits.
*   Every endpoint in [`contract/api.ts`](../contract/api.ts) (`ROUTES` gives each method and path), answering in the shape of [`contract/examples/`](../contract/examples/).
*   Credits through the `credit()` SQL function, download links, curation votes.
*   Forms: drafts, creating and publishing the Google Form, respondent requests.
*   Inserting jobs for the workers (`claim_job()`), never running them.

## Reads and writes

Postgres (app tables, jobs), MinIO (`bronze/uploads/` writes, download links), OpenSearch (search queries). It never reads Bronze and never imports another service's code.

## Test against the contract

One test per method in `api.ts`: call it on seed data and compare the answer with its example file. The JSON Schemas that `frontend/scripts/check-examples.mjs` generates from `api.ts` can be reused for this.
