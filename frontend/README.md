# frontend

The `web` service: every page of OpenForm, built against [`contract/api.ts`](../contract/api.ts). Pages are described in [`docs/frontend.md`](../docs/frontend.md).

## Run

Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # checks every example in contract/examples against api.ts, type-checks, builds
npm run lint
```

`.env.development` sets `VITE_API=mock`: the app answers from `contract/examples/`, so it runs without the backend. Set any other value to call the real API at `/api` (proxied to `http://localhost:8000`).

## Layout

| Path | What |
| --- | --- |
| `src/api/` | `mock.ts` (contract examples), `http.ts` (real API), `index.ts` picks one |
| `src/pages/` | One file per page; `common.tsx` holds the shared pieces |
| `src/router.tsx` | Routes and the top bar |
| `scripts/check-examples.mjs` | Validates `contract/examples/` against the types in `api.ts` |
