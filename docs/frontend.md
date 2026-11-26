# OpenForm V1: frontend pages and flows

*   **Author:** Ayoub Erraouy
*   **Status:** Proposed (23 Nov 2026). Phases A and B are built (26 Nov 2026); the contract changes still need the team's agreement by 29 Nov.
*   **Date:** 2026-11-23

--------------------------------------------------------------------------------

## Overview

This document is the design for the pages of the OpenForm web app: what each page shows, what the user can do there, and which API call it uses. It builds on four sources:

*   `docs/design.md` (the design doc): the product, its decisions and the eight user journeys.
*   `contract/CONTRACT.md`: the shared tables, jobs and rules.
*   `contract/api.ts`: the TypeScript type of every API call and its path (`ROUTES`).
*   `contract/examples/`: one example answer per call. The app (`frontend/`) runs on these until the real API exists.

OpenForm is an open library of survey data. Users share data to unlock data. A user searches a topic and gets, in this order: full surveys with their data (download for credits), surveys with answer counts only or questions only, then single questions to build a new survey from. The new survey is sent as a Google Form. Users earn credits by uploading surveys, answering other users' forms and confirming similar questions. They spend credits on downloads and respondents.

**Priorities** used below: **Must** (needed for the January demo), **Should** (planned, cut first if late), **Could** (only if time is left).

### Words used in this document

| Word | Meaning |
| --- | --- |
| Data level | What a survey shares: **Full data** (every answer, downloadable), **Answer counts only** (how many people gave each answer; called "Results only" in the code today), **Questions only** (the wording). |
| Draft survey | A survey the user is building in the survey builder. It becomes a Google Form when the user clicks "Create Google Form". One draft makes one form. |
| Own question | A question the user writes in the survey builder, as opposed to one taken from the library. |
| `created` survey | A survey made from a form's answers when the owner adds them to the library. Its origin is `created`; public sources are `public`, uploads are `upload`. |
| Vote | "Same meaning: yes or no" on a pair of similar questions. Earns curation credits. |
| Respondent request | The owner holds N × C credits (N answers wanted, C credits each). Each good answer pays its respondent; the rest comes back when the request closes. |
| Attention check | One question OpenForm adds to every form to catch careless answers. |
| Codebook | A CSV that describes the columns of an uploaded data file. |
| Privacy flag | A column the upload check thinks may identify people (names, emails, phone numbers). The uploader keeps or drops it before publishing. |
| Stem and item | A battery question has a shared intro (stem, "How much do you trust each of these…") and a short part (item, "the police"). |
| D5, D6 | Design doc decisions. **D5:** a form's consented answers can join the library as a `created` survey. **D6:** sign-in is with Google only; form answers are matched to users by their Google email. |

### Page names

| Name | Path | Top bar |
| --- | --- | --- |
| Search | `/` | Search |
| Question page | `/questions/<id>` | |
| Survey page | `/surveys/<id>` | |
| Compare | `/compare` | (from the survey page) |
| Share data | `/upload`, `/upload/<id>` | Share data |
| Build a survey (list) | `/forms` | Build a survey |
| Survey builder | `/forms/<id>` | |
| Request respondents | `/forms/<id>/request` | |
| Earn | `/earn` | Earn |
| Profile | `/profile` | account button |
| Sign in | `/signin` | Sign in button |

### The eight user journeys (design doc CUJ 1-8)

1.  Find a survey with data (signed out is fine).
2.  Download a dataset for credits (signed in).
3.  Upload a survey with its data (signed in).
4.  Build a survey, create its Google Form, request respondents (signed in).
5.  Answer someone's form and earn (signed in).
6.  Add a form's answers to the library (signed in, owner).
7.  Compare two surveys (signed out is fine).
8.  Confirm similar questions (signed in).

## The Problem

More people share and reuse survey data only if the app is easy to follow. Today it is not:

1.  **There is no account page.** Credits live on `/wallet`, notices on `/signin`, uploads on `/upload` and surveys on `/forms`. The user cannot change any setting.
2.  **A survey can only reuse library questions.** A real survey needs the user's own questions, plus questions from other surveys that fit. A survey of only own questions must also be possible.
3.  **The app is hard to use** (the author's judgement after using it: 4/10).
    *   Question texts are walls of text. The 4 example list questions are 170-241 characters long. In `ess:11/trstplc`, 211 of the 225 characters are the shared stem; the item is "the police".
    *   Pages do too much. The question page has 8 blocks; the search results show three survey lists, a question list and filters at once.
    *   There are six top-bar links, and no page says what the site is for in one sentence.
4.  **The pages were never checked journey by journey** (see Journeys today).

## Goals

1.  Each CUJ 1-8 can be completed from its Given to its Then, in the sign-in state it names, except steps marked Should. When signed out, every action that needs an account shows "Sign in to …", and after Google sign-in the user returns to the same page.
2.  A **Profile** page holds, in this order: Account, Credits, Activity, Notices, Settings. `/wallet` goes away.
3.  The **survey builder** mixes own questions and library questions in any order. A survey of only own questions works.
4.  A question can be added to the draft from: search results, the question page (its "Other versions" list included), the survey page, Compare, and the survey builder's suggestions. Earn is excluded: there the user judges pairs, not builds.
5.  Every page has the states in the page-state table.
6.  A question in any list shows its short part first, in at most 2 lines. Each page has the one main action in the main-action table.

## Non-Goals

See also the design doc's Non-Goals (no LLM-written questions, English only, local demo).

*   **Real backend calls:** the app runs on `contract/examples/` until the API exists.
*   **A new visual style:** the current dark style stays; this is about content and flows.
*   **Editing a form after its Google Form exists:** the owner is an editor in Google Forms, but edits there are not supported (see Risks).
*   **No owner display name:** respondents see only the platform Google account, which owns every form.
*   **Email notifications:** there is no email sender in the architecture; notices stay in the app.
*   **Delete my account:** the ledger, held credits and published surveys depend on the user row, and re-signing up would grant 20 new credits.
*   **Intro text on the Google Form:** it needs a new input and column, and the consent notice already opens every form.
*   **Search inside one survey:** the survey page's "+ Add" covers it.

## Pages today (code read on 23 Nov 2026)

| Page | What it does now | Gaps |
| --- | --- | --- |
| Search | Hero, search, numbers, topics. Results: surveys by data level, then questions with "+ Add". | Filters cannot be clicked; no paging; full question texts. |
| Question page | Wording, answer format, add, similar (add, vote), same wording, distribution, download, survey card. | 8 blocks. |
| Survey page | Title, abstract, sections with questions, licence, download, a "Compare with another survey" link that fills A only. | Questions cannot be added. |
| Compare | Two typed id fields; shared, only A, only B. | No survey picker; no answer scales side by side (CUJ 7). |
| Share data | Send CSV (and codebook), review columns, privacy flags, publish. | The review has no URL of its own; no link to the new survey after publishing; the CSV templates do not exist yet (planned in the design doc, item 13). |
| Build a survey | Name a topic; list of the user's surveys. | - |
| Survey builder | Draft: suggestions, add, remove, reorder, create Google Form. Published: answers, respondents. | No own questions. "Add the answers to the library" is always enabled and never links to the result. |
| Request respondents | Hold N × C credits; close and refund. | - |
| Earn | Forms to answer, pairs to vote on. | Shows the user's own and already answered forms; empty lists show nothing. |
| Wallet | Balance, history, unlocked datasets. | Becomes the Credits section of the profile. |
| Sign in | Google button; when signed in, notices and sign out. | Notices are only here. |

## Journeys today

| CUJ | Where it breaks today | Fix |
| --- | --- | --- |
| 1 Find | Long question texts; too many blocks per page. | P5. |
| 2 Download | `not_enough_credits` shows a raw error code. | Shared message: "You need N more credits", with links to Earn and Share data. |
| 3 Upload | After publishing, no link to the new survey. | Link to `/surveys/<surveyId>`. |
| 4 Build | "+ Add" with no draft sends the user to `/forms` and loses the question. With several drafts, the first is used without saying so. | No draft: create one and add (P3). Several: "+ Add" names the target draft, with a menu to switch. |
| 5 Answer | Earn lists the user's own and already answered forms. | The API leaves them out (an answer counts after the next sync, a few minutes later). |
| 6 Publish | The button is always enabled and never links to the result. | The button follows `publish.state` and shows `publish.reason` (P4); then a link to the new survey. |
| 7 Compare | No picker; no answer scales. | Picker (Must); both option lists for shared questions (Should). |
| 8 Confirm | Voting works on Earn and on the question page. | Earn only (P5). |
| Any | After Google sign-in the user lands on Search. | `signIn(returnTo)` (P4). |

## Proposed Architecture

*   Pages talk only to `api` (`frontend/src/api/`), which is the mock on `contract/examples/` or the HTTP client, chosen by `VITE_API`. No page calls `fetch` itself.
*   **The API holds all user data:** drafts, own questions, settings, notices and their "seen" time, and publish state.
*   **The browser keeps only two things:**
    *   the remembered target draft for "+ Add", in `localStorage` key `addTarget` (forgotten when that form is no longer a draft);
    *   the half-typed text of the own-question editor, in `sessionStorage` key `ownDraft:<formId>`, which survives a data refresh.
*   **Sign-in return:** a page that needs an account calls `signIn(location path)`. The API sends the user to Google with `next=<path>` and, after sign-in, redirects to `next` if it is a same-site path (P4), otherwise to `/profile`.
*   **Shared pieces in `common.tsx`:**
    *   `QuestionText`: item first, stem muted, 2-line clamp.
    *   `AddToSurvey`: target draft, auto draft, `addFormQuestions`.
    *   `Failed` / `Show`: one message per error code, including `not_signed_in` and `not_enough_credits`.

## Proposed changes

### P1: Profile page (`/profile`) replaces `/wallet` (Must)

The page reads `me()`, `wallet()`, `listUploads()` and `listForms()`, and writes with `saveSettings()` and `markNoticesSeen()`.

1.  **Account:** name and email from Google (read only, D6), and Sign out.
2.  **Credits** (`#credits`): the balance; earned and spent, computed from the ledger; the last 20 history rows with "Show all". Unlocked datasets, each with "Download again" (fetches a fresh short-lived link; no new charge).
3.  **Activity:** "3 uploads · 2 surveys", each linking to its page. An upload opens at `/upload/<id>`.
4.  **Notices:** the list from `me()`. A dot on the account button shows unread notices; opening the profile calls `markNoticesSeen()`.
5.  **Settings:** two settings:
    *   "Let consented answers join the library": the default for that checkbox when creating a Google Form.
    *   Which notices to show, with three switches: answers received, respondent request closed, upload published.

All links to `/wallet` go to `/profile`: the top-bar link, the account button, the credits badge (to `#credits`) and the button on `/signin`. `/wallet` redirects to `/profile#credits`. A signed-in user opening `/signin` goes to `/profile`.

**Contract impact:**
*   On signed-in `Me`: `settings: { shareAnswersByDefault: boolean; notices: { answers: boolean; requests: boolean; uploads: boolean } }`.
*   `Notice.type: "answers" | "requests" | "uploads"`. The API builds notices when `me()` runs, from rows that already exist (ledger `answer` rows, closed requests, published uploads), leaving out the types switched off. `read` compares each notice's date with `users.notices_seen_at`. No notices table.
*   New calls `saveSettings(settings)` and `markNoticesSeen()`.
*   Typed columns on `users`: the settings and `notices_seen_at`.

### P2: Own questions in the survey builder (Should)

*   "Write a question" opens a small editor. It asks for the question text, the answer type (One choice, Several choices, Number, Free text, Date) and, for choice types, the options (add and remove).
*   Saving calls `saveOwnQuestion(formId, {id?, text, kind, options})`. The API stores it as a question of the form's own survey, with `var_name` `own001`, `own002`, … (the `CONTRACT.md` Ids table is amended for this), and options coded `1..n` in the order shown. It returns a `QuestionRef`, and the question joins the draft's list like any other.
*   The draft stays a list of question ids, so own and library questions mix and reorder together. A survey of only own questions works. "Create Google Form" needs at least one question.
*   **Limits:**
    *   text up to 300 characters, options up to 100 characters;
    *   choice types need 2-20 options with unique labels (`invalid_input` otherwise);
    *   at most 60 questions per survey;
    *   at most 10 drafts per user (`invalid_input`).
*   An own question can be edited or removed until the Google Form is created. Removing only takes it out of the list; the row goes with the draft cleanup.

**Life cycle of the form's own survey.** One survey row per form. Its id is the form id itself, `frm:<uuid>` (CONTRACT.md: the created survey id equals the form id).

1.  The first own question creates the row: `status = draft`, `origin = created`, `data_level = none`, `source = openform`, `title` = the form title. A form with no own questions gets the row at publish time.
2.  `publish_form` sets it to `published`, adds the counts and rows, and sets `searchable = true` on its own questions. Each library question used in the form is copied in as a question of this survey (same wording, new id), linked to the original as a `same_wording` pair.
3.  `FormPage.form.surveyId` is non-null only once this survey is published.
4.  If the owner never publishes, the survey stays a draft. Draft forms not changed for 30 days are deleted nightly with their draft survey, questions and options (drafts are never embedded, so there are no vectors or links to delete).

**Privacy of own questions while the survey is a draft:**
*   own questions have `searchable = false` and belong to a survey with `status = draft`;
*   `embed_new`, `question_links` and the wording-key match skip unsearchable questions and draft surveys, so a draft question never appears in another user's search, similar list or same-wording list;
*   `getQuestion` returns `404 not_found` to anyone but the owner, and `getForm` is owner-only;
*   `addFormQuestions` and `saveOwnQuestion` accept only searchable ids or ids of the caller's own form; any other id gets `404 not_found`.

In lists, an own question shows as plain text, not a link. Library pages mark questions of `created` surveys as "written by a user". The quality rules skip the battery checks (same answer across a battery) for own questions, and the form keeps its one attention check.

**Contract impact:** the new call `saveOwnQuestion`; the API writes `surveys`, `questions` and `options` rows of draft surveys; the privacy rules above; `publish_form` as above; a `cleanup_drafts` job.

### P3: Add questions from every place (Must)

*   "+ Add" appears in each place named in Goal 4. The survey page also has "Add all" per section.
*   Every add uses the new call `addFormQuestions(id, questionIds)`. The API appends the ids and skips duplicates, so adds are never lost. It returns `409 conflict` if the form is no longer a draft.
*   At the 60-question limit, the API adds up to 60, and the page says "Survey limit reached (60)".
*   **The target draft:**
    *   "+ Add" names the draft it adds to ("+ Add to Exam stress"), with a small menu to switch drafts. The choice is remembered in the browser.
    *   With no draft, the first "+ Add" creates one, named after the search text, else the survey title, else "My survey", and adds the question.
*   The survey builder keeps `setFormQuestions(id, ids, version)` for reorder and remove. `FormPage.form.version` goes up with every change. A save from an out-of-date page is refused with `409 conflict`; the builder reloads and says "This survey changed in another tab". A stale reorder or remove is refused, never applied.

**Contract impact:** the new call `addFormQuestions`; `version` on `FormPage.form` and on `setFormQuestions`.

### P4: Smaller fixes

| Fix | Priority | Contract impact |
| --- | --- | --- |
| Search filters can be clicked (source, answer type, data level). `page` pages the question list. "Show all N" on a survey group runs `search` with that `dataLevel`. The address keeps the filters and page. | Should | None (`SearchParams` has them). |
| Compare: a survey picker on `/compare`. | Must | None (`search({tab: "surveys"})`). |
| Compare: both option lists for shared questions. | Should | `optionsA`, `optionsB` on each shared pair. |
| Share data: links to `upload_sample.csv` and `codebook_template.csv`, kept in `contract/templates/` and copied to `frontend/public/`. | Could | Two new files (not in `examples/`, so `check:examples` ignores them). |
| Share data: the review has its own URL, `/upload/<id>`; after publishing, a link to the new survey. | Must | None (`UploadPage.surveyId`). |
| Earn: the user's own and already answered forms are left out. | Must | API rule. |
| Survey builder: the publish button follows `FormPage.form.publish`. The API computes it from the request status, consented answers vs `min_publish_n`, and the queued `publish_form` job. "Running" blocks a second click. | Must | `publish: { state: "blocked" \| "ready" \| "running" \| "done"; reason: string \| null }`. |
| Survey builder: a published form warns "Editing questions in Google Forms stops the answers joining the library". | Must | None. |
| One shared message for `not_signed_in` ("Sign in to …") and `not_enough_credits` (links to Earn and Share data). | Must | None. |
| Sign-in returns the user to the same page. `next` must start with a single `/`, with no `//`, no `\` and no scheme; anything else goes to `/profile`. | Must | `signIn(returnTo)`; `?next=` on the API path; one API test for the rule. |

### P5: Clearer pages (Must)

*   **Short questions first.** In every list, a battery question shows its item as the main line ("…the police?") and its stem as one muted line under it. Other questions are clamped to 2 lines with "More". The full wording stays on the question page.
*   **Question page layout:**
    1.  Top: the question (item large, stem small), its answer format, and "+ Add to my survey".
    2.  Below: "Other versions", one list merging similar and same-wording questions, each with "+ Add".
    3.  Then "How people answered" (folded on phones).
    4.  Then the survey card with download. Voting moves to Earn.
*   **Search results:** each survey group shows its top 3, with "Show all N". Questions use the short form. Filters fold into one "Filter" button on phones.
*   **Top bar:** Search · Build a survey · Share data · Earn, plus the account button (Profile) or Sign in. Compare is reached from the survey page.
*   **Search home** says what the site is in three steps: Find a survey → Reuse its questions → Share your data, earn credits.
*   **Labels:**
    *   "Results only" becomes "Answer counts only".
    *   Answer types are "One choice", "Several choices", "Number", "Free text", "Date".
    *   Buttons are a verb plus an object ("Download data", "Create Google Form").

| Page | Main action |
| --- | --- |
| Search | Search |
| Question page | + Add to my survey |
| Survey page | Download data (or + Add all, if not downloadable) |
| Compare | Pick two surveys |
| Share data | Send the file / Publish |
| Build a survey | Start a survey |
| Survey builder | Create Google Form (draft) / Request respondents (published) |
| Request respondents | Open the request |
| Earn | Answer a form |
| Profile | (none; a place to check) |

**Contract impact:** `QuestionRef` gets `stem: string | null` and `item: string | null` (already in `questions`; Silver fills them, see `CONTRACT.md` data work).

## Page states

| Page | Loading | Empty | Error | Signed out |
| --- | --- | --- | --- | --- |
| Search | skeleton | "No match. Try a shorter topic." | shared message | public |
| Question page, survey page | skeleton | - | "Not found" or shared message | public; "+ Add" shows "Sign in to add" |
| Compare | skeleton | "Pick two surveys" | "Not found" or shared message | public |
| Share data | skeleton | "No uploads yet." | shared message | "Sign in to share data" |
| Upload review | "Reading your file…" while profiling | - | the upload's own error, with "Try another file" | "Sign in to share data" |
| Build a survey | skeleton | "No surveys yet. Name a topic to start." | shared message | "Sign in to build a survey" |
| Survey builder | skeleton | "No questions yet. Add some from the suggestions." | "Not found" (another user's form) or shared message | "Sign in to build a survey" |
| Request respondents | skeleton | "No request yet." | shared message | "Sign in to build a survey" |
| Earn | skeleton | "Nothing to answer right now." / "No pairs to check." | shared message | "Sign in to earn credits" |
| Profile | skeleton | each section has its own empty text | shared message | "Sign in to see your profile" |

## Alternatives Considered

### Keep `/wallet` and add a separate `/profile`
*   **Pros:** no route change.
*   **Cons:** account data stays split over two pages, which is Problem 1.
*   **Rejected because:** it keeps the problem.

### Profile with tabs or sub-pages
*   **Pros:** shorter screens.
*   **Cons:** more routes and clicks.
*   **Rejected because:** five short sections fit one page, and anchors (`#credits`) give direct links.

### No settings in V1
*   **Pros:** no call and no columns.
*   **Cons:** the notice switches and the library default cannot be changed; the profile has nothing to edit.
*   **Rejected because:** the two settings cost one call and four columns, and nothing else changes.

### Settings only in the browser (`localStorage`)
*   **Pros:** no contract change.
*   **Cons:** lost on another laptop; the API cannot filter notices by them.
*   **Rejected because:** notice filtering needs them on the server.

### Cut own questions from V1 (owners edit in Google Forms)
*   **Pros:** no new call, no privacy rules.
*   **Cons:** edits in Google break the answer mapping (Risks); own questions never reach the library; the author asked for own questions (Problem 2).
*   **Rejected because:** it leaves Problem 2 open.

### Own questions as a separate list, a `FormItem` union or a `forms.items` column
*   **Pros:** the API never writes library tables for drafts.
*   **Cons:** the draft stops being a list of ids. Google Form creation, reading answers by option code and publishing would each need a second path.
*   **Rejected because:** as draft questions with privacy rules, own questions use the paths that exist.

### Ask before creating a draft on the first "+ Add"
*   **Pros:** no draft the user did not name.
*   **Cons:** an extra dialog at the moment the user wants to keep searching.
*   **Rejected because:** the draft is named after the search and can be renamed later; unused drafts are cleaned up.

### A global basket drawer on every page
*   **Pros:** the selection is always visible.
*   **Cons:** a second basket next to the survey builder.
*   **Rejected because:** "+ Add" with a named target draft does the same with less UI.

### Return page in a cookie instead of `?next=`
*   **Pros:** no parameter to check.
*   **Cons:** the API must set and clear a cookie before the Google redirect, and a cookie can go stale in another tab.
*   **Rejected because:** a checked `next` path is simpler and stateless.

### Split stem and item in the browser
*   **Pros:** no contract change.
*   **Cons:** each source writes batteries differently (ESS `...`, Sikt ` ... C.`, GSS `READ EACH ITEM`). Silver already splits them.
*   **Rejected because:** the split belongs where the data is cleaned; the browser only clamps text when `item` is empty.

### Keep "similar" and "same wording" as two lists, with voting on the question page
*   **Pros:** more context for votes; matches design doc CUJ 1 and 8 as written.
*   **Cons:** three kinds of action on a page meant for reuse (Problem 3).
*   **Rejected because:** a clear question page matters more than in-context votes (see Risks).

## Risks & Mitigations

| Risk | Impact | Mitigation | Owner |
| --- | --- | --- | --- |
| A draft own question leaks to other users | Privacy | Privacy rules in P2 (`searchable = false`, owner-only reads, id checks) and one API test per rule | API, worker, ML |
| Own-question text holds personal data or spam | Bad library data | No automatic check on question wording. Guards: private until published, `min_publish_n` paid answers, the "written by a user" label, length and draft limits | API |
| The owner edits the form in Google Forms | Answers no longer match option codes | Warning in the survey builder. Sync compares the form's `revisionId` with the one saved at creation; `publish_form` refuses a changed form with `409 conflict`. The Google day-1 test checks that `revisionId` does not change on publish and share. | Worker (Data) |
| A stale reorder in another tab | A question is lost | `version` check; stale saves are refused | API |
| `next` sends users to another site | Phishing after a real sign-in | Same-site path rule and its test | API |
| Stem and item not filled by Silver in time | P5's short questions fail | Fallback: 2-line clamp with "More" | Data |
| Fewer votes once voting leaves the question page | Slower "verified" pairs | Accepted for the demo | - |
| Contract changes miss the 29 Nov freeze | Frontend and API disagree | Each change has a fallback (below) | Author |
| Long credit history | Slow profile | Accepted for the local demo (the page shows 20 rows) | - |

## Contract changes and sign-off

Each change must be agreed by **29 Nov 2026**. Calls go from 26 to 30 (`saveSettings`, `markNoticesSeen`, `saveOwnQuestion`, `addFormQuestions`). The count is updated in `contract/api.ts`, `contract/CONTRACT.md` and the design doc.

| Change | Type | Parts involved | Fallback if not agreed |
| --- | --- | --- | --- |
| `Me.settings`, `saveSettings`, settings columns on `users` | call, columns | Backend | Profile without Settings |
| `Notice.type`, notices built in `me()`, `notices_seen_at`, `markNoticesSeen` | field, call, rule | Backend | Notices without switches or unread dot |
| `saveOwnQuestion`; API writes draft `surveys`, `questions`, `options` | call | Backend, Data | No own questions (P2 is Should) |
| Own-question privacy: `embed_new` sweep, links, wording match, owner-only reads, id checks | rules | Backend, Data, ML | No own questions |
| `publish_form` for own questions and copied library questions | worker rule | Data | No own questions |
| `cleanup_drafts` job | job | Data | Drafts kept |
| Quality rules skip battery checks for own questions | rule | ML | Battery checks run (harmless) |
| `addFormQuestions` | call | Backend | The page reads the draft and sets the list (adds can collide) |
| `FormPage.form.version`, `version` on `setFormQuestions` | field | Backend | Last save wins |
| `FormPage.form.publish`, `FormPage.form.surveyId` | fields | Backend | Button always enabled; error message on refusal |
| `forms.revision_id`; `publish_form` refuses a changed form | column, rule | Data | Warning text only |
| `QuestionRef.stem`, `QuestionRef.item` | fields | Backend, Data | 2-line clamp |
| `signIn(returnTo)`, `?next=` rule | parameter, rule | Backend | Return to Search after sign-in |
| Earn leaves out own and answered forms | API rule | Backend | Earn shows all forms |
| "Written by a user" label on `created` questions | API rule | Backend | No label |
| `ComparePage.shared` `optionsA`, `optionsB` | fields | Backend | No scales (Should) |
| ROUTES, examples and the `CONTRACT.md` endpoint list for all of the above | files | Backend | - |
| `contract/templates/*.csv` | files | Data | No template links |

**Ships alone (no agreement needed):** page states, the shared error message, filters and paging, the compare picker, the upload URL and its link, the P5 layout (with the clamp fallback), the profile page without Settings.

## Changes to the design doc

`docs/design.md` gets these edits when this design is agreed:

*   **CUJ 1:** the question page shows other versions with "+ Add"; no voting there.
*   **CUJ 4:** own questions.
*   **CUJ 8:** voting on Earn.
*   **Call count:** 30.
*   **Web item:** profile page; own questions.

## Decisions taken (23 Nov 2026, by the author)

*   **Settings:** the two in P1. Display name, email and delete account are Non-Goals.
*   **Own questions:** stored as draft questions of the form's own survey, with the privacy rules in P2. Not stored as a separate list.
*   **UX:** the P5 changes, from the author's own use of the app.

## Detailed Implementation Plan

The frontend is coded against the agreed contract shape. If a change is not agreed by 29 Nov, its fallback (Contract changes table) replaces that step. The types of Should items ship in Phase A anyway, because they are cheap. If a Should item is cut, only its page work is cut.

Each phase ends with `npm run build` and `npm run lint` passing in `frontend/`.

| Phase | What | Done when |
| --- | --- | --- |
| A | Contract types, every example, the `TYPES` map, the mock and http, all in one change | build and lint pass, with the pages unchanged except for the call sites in A3 |
| B | Must pages | Must checks in Verification pass |
| C | Should: own questions, filters and paging, Compare option lists | Should checks pass |
| D | Could: CSV templates | links download the files |

### Phase A: contract and API client

**A1. `contract/api.ts` (Modify; done 26 Nov).** The exact types, plus the "the 26 calls" comment changed to 30:

```ts
export type NoticeType = "answers" | "requests" | "uploads";
export interface Notice { id: string; type: NoticeType; text: string; href: string; read: boolean }
export interface Settings { shareAnswersByDefault: boolean; notices: Record<NoticeType, boolean> }
// Me (signed in) gains: settings: Settings

export interface QuestionRef { id: string; text: string; stem: string | null; item: string | null; kind: Kind; survey: SurveySummary }
export interface ComparePage { /* … */ shared: { a: QuestionRef; b: QuestionRef; link: "same_wording" | "similar"; optionsA: Option[]; optionsB: Option[] }[]; /* … */ }

export type OwnKind = Kind; // "single" | "multi" | "numeric" | "text" | "date"
export interface OwnQuestionInput { id?: string; text: string; kind: OwnKind; options: string[] } // options: labels in order, coded 1..n
export interface PublishState { state: "blocked" | "ready" | "running" | "done"; reason: string | null }
export interface FormQuestionsResult { version: number; added: number }
// FormPage.form gains: version: number; publish: PublishState; surveyId: string | null

signIn(returnTo?: string): void;
saveSettings(settings: Settings): Promise<void>;
markNoticesSeen(): Promise<void>;
saveOwnQuestion(formId: string, question: OwnQuestionInput): Promise<QuestionRef>;
addFormQuestions(id: string, questionIds: string[]): Promise<FormQuestionsResult>;
setFormQuestions(id: string, questionIds: string[], version: number): Promise<FormQuestionsResult>;
```

`ROUTES` gains these paths:
*   `saveSettings: PUT /api/me/settings`
*   `markNoticesSeen: POST /api/me/notices/seen`
*   `saveOwnQuestion: POST /api/forms/{id}/own-questions`
*   `addFormQuestions: POST /api/forms/{id}/questions`

`signIn` keeps its path; `http.ts` adds `?next=<encoded returnTo>`. Each signature stays on one line, so the `check-examples.mjs` guard regex matches it.

**A2. `contract/examples/` (Modify, plus one Create).**

| File | Change |
| --- | --- |
| `search.json`, `getSurvey.json`, `earn.json` | `stem` and `item` on every `QuestionRef`: ESS `trstplc`/`trstprl` filled with stem and item; GSS and Sikt `null` |
| `getQuestion.json` | the same on `similar[].question` and `sameWording[]`; its own `question` object is unchanged |
| `compare.json` | `stem`/`item` on each ref; `optionsA`/`optionsB` from the two questions' options |
| `getForm.json` | `stem`/`item` on each ref; `version: 3`; `publish: {state: "ready", reason: null}`; `surveyId: null` (the published example) |
| `me.json` | `settings` (all `true`); `type` on each notice |
| `saveOwnQuestion.json` (Create) | one own question: id `frm:5d2a8c17-6e3f-4b1a-9c0d-7f2e4a6b8c31/own001`, text "How many hours do you sleep before an exam?", kind `single`, survey = the draft's summary (`origin: "created"`, `source: "openform"`, `dataLevel: "none"`) |
| `addFormQuestions.json`, `setFormQuestions.json` (Create) | `{ "version": 4, "added": 1 }` and `{ "version": 4, "added": 0 }` |

**A3. `frontend/scripts/check-examples.mjs` (Modify).** `TYPES` gains three entries, one per example file, as the guard expects:
*   `saveOwnQuestion: 'QuestionRef'`
*   `addFormQuestions: 'FormQuestionsResult'`
*   `setFormQuestions: 'FormQuestionsResult'`

The other new calls return `void` and need no entry.

**A4. `frontend/src/api/http.ts` (Modify).**
*   `signIn(returnTo)`: `location.assign(ROUTES.signIn.path + (returnTo ? '?next=' + encodeURIComponent(returnTo) : ''))`.
*   `setFormQuestions` sends `{questionIds, version}`.
*   The four new calls are added.

**A5. `frontend/src/api/mock.ts` (Modify).**
*   **Drafts:** a list in `localStorage` key `mockDrafts` (shared between tabs). `mockError` and `mockSignedOut` stay in `sessionStorage`.
*   **`createForm`:** adds a draft with `version: 1`, `publish: {state: "blocked", reason: "Create the Google Form first"}` and `surveyId: null`. It returns `invalid_input` past 10 drafts.
*   **`setFormQuestions` and `addFormQuestions`:**
    *   `setFormQuestions` returns `conflict` if `version` is stale.
    *   `addFormQuestions` skips duplicates, stops at 60 and returns `conflict` on a non-draft.
    *   Both bump `version` and return `{version, added}`.
    *   Unknown ids → `not_found`.
*   **`saveOwnQuestion`:** builds a `QuestionRef` (`frm:<uuid>/ownNNN`) and adds it to `known`.
*   **`createGoogleForm`:** sets `publish` to `{state: "blocked", reason: "Close the respondent request first"}`.
*   **`publishForm`:** sets `running`, then `done` with `surveyId` = the form id.
*   **`saveSettings` and `markNoticesSeen`:** stored in `sessionStorage` and reflected by `me()`.
*   **`signIn(returnTo)`:** clears `mockSignedOut`, then `location.assign(returnTo ?? '/')`.
*   **Signed out:** with `mockSignedOut` set, every call except `me`, `home`, `search`, `getQuestion`, `getSurvey` and `compare` throws `not_signed_in`.
*   **`search`:** filters the example questions by `source`, `kind` and `dataLevel`, pages them 2 per page, and recounts the facets from the filtered list.

**A6. Call sites that change in Phase A (Modify):**
*   `frontend/src/pages/signin.tsx:32` uses `api.signIn(location.pathname)`.
*   `frontend/src/pages/form-builder.tsx:34` sends and keeps `version`.
*   `frontend/src/pages/common.tsx:105`: `AddToSurvey` switches to `addFormQuestions`.

### Phase B: Must pages

| # | File | Label | Change |
| --- | --- | --- | --- |
| B1 | `frontend/src/pages/common.tsx` | Modify | **New pieces:** `KIND_LABEL` map ("One choice", …); `LEVEL.counts` = "Answer counts only"; `QuestionText` (item as "…item?", stem as one muted line, else a 2-line clamp).<br>**`QuestionLink`:** renders `QuestionText` inside its link, and plain text for own draft questions (rule: `survey.origin === 'created'` and `survey.id` is one of the user's draft form ids from `listForms`); its 8 call sites stay.<br>**`AddToSurvey`:** props `{questionIds: string[]; searchText?: string; surveyTitle?: string; label?: string}`; target from `localStorage` `addTarget`, else the first draft; a native `<select>` when there are several drafts; with no draft, creates one (name: `searchText`, else `surveyTitle`, else "My survey"), with the button disabled while creating; shows "Survey limit reached (60)" when `added` is smaller than asked.<br>**`Failed`/`Show`:** take `signInTo?: string` and show "Sign in to {signInTo}" with a button calling `api.signIn(location.pathname)` for `not_signed_in`; every other code shows the API `message`.<br>**`AccessBlock`:** button "Download data". |
| B2 | `frontend/src/pages/question.tsx` | Modify | P5 layout. "Other versions" = same wording first, then similar by score, deduplicated by id, at most 10, with a "verified" tag. `SimilarRow`, the votes and their unused imports are removed. `AddToSurvey` gets the survey title. |
| B3 | `frontend/src/pages/search.tsx` | Modify | Search home shows the three steps. Each survey group shows its top 3 plus "Show all N", which runs `search({q, tab: 'surveys', dataLevel})`. Questions use `QuestionLink`. `AddToSurvey` gets `searchText = q`. WAYS labels: "Share data", "Build a survey". |
| B4 | `frontend/src/pages/survey.tsx` | Modify | "+ Add" per question and "+ Add all" per section, both through `AddToSurvey` with the survey title. |
| B5 | `frontend/src/pages/compare.tsx` | Modify | Picker: two search boxes using `search({tab: 'surveys'})`; picking one sets `a` or `b` in the URL. "+ Add" on shared, only-A and only-B questions. |
| B6 | `frontend/src/pages/profile.tsx` | Create | The five sections. Port `REASON`, the totals and the history table from `wallet.tsx`. **Earned** = the sum of positive rows except `refund`; **spent** = the sum of negative rows minus refunds. The last 20 rows, then "Show all". "Surveys" = the `listForms` count. Settings save on change through `saveSettings`. Opening the page calls `markNoticesSeen`. Both then invalidate `me`. |
| B7 | `frontend/src/pages/wallet.tsx` | Move | Done 26 Nov: replaced by `profile.tsx` (the old file is kept locally). |
| B8 | `frontend/src/pages/upload.tsx` | Modify | Two components: `/upload` (send the file, the list of uploads) and `/upload/$id` (the review).<br>• After `createUpload`, navigate to `/upload/<id>`; the list's "Review" buttons become links.<br>• Poll every 3 s while the status is `uploaded` or `profiling` ("Reading your file…").<br>• On `failed`, "Try another file" links to `/upload`.<br>• "Open the new survey" appears when `surveyId` is non-null.<br>• Eyebrow "Share data". |
| B9 | `frontend/src/pages/form-builder.tsx` | Modify | The suggestion "+ Add" uses `addFormQuestions` and keeps the returned `version`. On `conflict`, reload with "This survey changed in another tab". The publish button follows `publish.state` and shows `reason`, with a link to `/surveys/<surveyId>` when `done`. A published form shows the Google edit warning. |
| B10 | `frontend/src/pages/forms.tsx`, `request.tsx`, `earn.tsx` | Modify | The empty and signed-out texts from the page-state table. |
| B11 | `frontend/src/pages/signin.tsx` | Modify | A signed-in visitor goes to `/profile`; the notices move to the profile. |
| B12 | `frontend/src/router.tsx` | Modify | **Routes:** add `/profile` and `/upload/$id`; `/wallet` becomes `beforeLoad: () => { throw redirect({ to: '/profile', hash: 'credits' }) }`; the `WalletPage` import goes.<br>**`/`:** `validateSearch` returns `{q: string; source?: string; kind?: Kind; dataLevel?: DataLevel; page?: number}` (the existing links keep working).<br>**Top bar:** Search · Build a survey · Share data · Earn. The account button goes to `/profile` and shows a dot when a notice has `read: false`. The credits badge goes to `/profile` with `hash: 'credits'`. Signed-out users see Sign in. |
| B13 | `frontend/src/styles.css` | Modify | 2-line clamp; muted stem line; the notice dot; below 640 px, `<details>` folds "How people answered" and the filters. |

### Phase C: Should

| # | File | Label | Change |
| --- | --- | --- | --- |
| C1 | `frontend/src/pages/form-builder.tsx` | Modify | The own-question editor: text, answer type, options. Limits checked before saving. The typed text is kept in `sessionStorage` `ownDraft:<formId>`. Editing and removing are allowed while the form is a draft. |
| C2 | `frontend/src/pages/search.tsx` | Modify | Filters are links that set one value per facet, plus "Clear". Paging links. A changed filter resets `page`. Query key `['search', q, source, kind, dataLevel, page]`. |
| C3 | `frontend/src/pages/compare.tsx` | Modify | `optionsA` and `optionsB` side by side for shared questions. |

### Phase D: Could

| # | File | Label | Change |
| --- | --- | --- | --- |
| D1 | `contract/templates/upload_sample.csv`, `codebook_template.csv` | Create | The two upload formats from the design doc (item 13). |
| D2 | `frontend/public/upload_sample.csv`, `codebook_template.csv` | Create (manual copy of D1) | Linked from `/upload`. |

### Contract documents (with Phase A; owners as in the sign-off table)

| File | Label | Change |
| --- | --- | --- |
| `contract/CONTRACT.md` | Modify | **`users` columns:** `share_answers_by_default boolean`, `notice_answers boolean`, `notice_requests boolean`, `notice_uploads boolean`, `notices_seen_at timestamptz`.<br>**`forms` columns:** `version int`, `revision_id text`.<br>**Ids table:** `own###` for own questions; the survey id equals the form id.<br>**Own questions:** written by the API, with the privacy rules from P2.<br>**`publish_form`:** the P2 changes, and `409` on a changed `revision_id`.<br>**Earn filter;** the `next` rule.<br>**Counts:** the endpoint list (30 calls), "8 job types" → 9, the change-log counts. |
| `contract/jobs.md` | Modify (row only, Data) | `cleanup_drafts`: the worker inserts it nightly with dedupe key `cleanup_drafts:<date>` and no payload. It deletes draft forms whose `updated_at` is older than 30 days, with their draft survey, questions and options. |
| `contract/quality_rules.md` | Modify (row only, ML) | The battery checks skip questions whose `var_name` starts with `own`. |
| `docs/design.md` | Modify | The edits in "Changes to the design doc". |

### API tests (Backend; file chosen with the API language)

| Test | Setup | Expected |
| --- | --- | --- |
| `next` keeps a site path | `next=/profile`; `next=/questions/ess:11/trstplc?x=1` | redirect to the same path |
| `next` refuses others | `//evil.com`, `/\evil.com`, `https://evil.com`, empty, `/%2F%2Fevil.com` | redirect to `/profile` |
| Draft question hidden | user A saves an own question | absent from search, similar and same-wording lists for user B |
| Owner-only reads | user B asks `getQuestion` and `getForm` for A's draft | `404 not_found` |
| Foreign ids refused | user B calls `addFormQuestions` or `saveOwnQuestion` with A's draft question id | `404 not_found` |
| Own-question limits | text 301 characters; option 101 characters; 1 or 21 options; duplicate labels | `422 invalid_input` |
| Survey and draft limits | a 61st question; an 11th draft | `added` stops at 60; `invalid_input` for the 11th draft |
| Non-draft form | `addFormQuestions` on a published form | `409 conflict` |
| Version | `setFormQuestions` with a stale version, then with the fresh one | `409 conflict`, then `200` with `version + 1` |

### Verification

In the browser on the mock API (`npm run dev`), after `npm run build` and `npm run lint`.

**Must (Phase B):**
1.  Search "trust in police": surveys come first, then questions. "…the police?" shows with one muted stem line.
2.  No list question is taller than 2 lines, at 1280 px and at 375 px.
3.  At 375 px (mobile size), no page scrolls sideways.
4.  Question page: the question, its answer format and "+ Add to my survey" are on top; "Other versions" lists at most 10, with no votes.
5.  With no draft, "+ Add" on search creates "trust in police" and adds the question. A second "+ Add" names that draft.
6.  Two fast "+ Add" clicks on different questions: both are in the survey builder.
7.  With two drafts, the target menu switches the draft and is remembered after a reload.
8.  Survey page: "+ Add all" on a section adds its questions; past 60, it says "Survey limit reached (60)".
9.  A change in tab A, then a reorder in tab B: tab B shows "This survey changed in another tab".
10. Survey builder: the publish button shows each `publish.state` with its reason; after `done`, it links to the new survey. A published form shows the edit warning.
11. Profile: five sections; earned and spent match the ledger; switching a setting persists after a reload; the notice dot disappears after opening the profile.
12. `/wallet` lands on `/profile#credits`; a signed-in `/signin` lands on `/profile`.
13. Signed out (sign out on the profile): "+ Add" says "Sign in to add"; Build a survey, Share data, Earn and Profile show their sign-in texts. "Sign in" returns to the same page.
14. `?mockError=not_enough_credits` on a download shows the API message; `?mockError=off` clears it.
15. Upload: after sending, the page is `/upload/<id>`; after publishing, "Open the new survey" works.
16. Earn: empty lists show their texts.

**Should (Phase C):**

17. Write an own question, then make a survey of only own questions; "Create Google Form" is enabled.
18. Mix own and library questions, reorder, reload: the order holds.
19. Filters change the URL and the results; "Clear" resets them; the paging links work.
20. Compare shows both option lists for shared questions.
