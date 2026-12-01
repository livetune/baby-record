# CODEBUDDY.md This file provides guidance to CodeBuddy when working with code in this repository.

## Overview

`baby-record`（宝宝记录）is a mobile-first H5 web app for tracking baby feeding (formula), diaper, medicine, and sleep, with AI-assisted natural-language entry. It is a full-stack application deployed entirely on Cloudflare.

| Layer | Stack |
|---|---|
| Frontend | React 18 + TypeScript + Vite + React Router (hand-written mobile CSS, no UI library) |
| Backend | Cloudflare Pages Functions + Hono + Zod |
| Database | Cloudflare D1 (SQLite) |
| AI | Cloudflare Workers AI |
| Auth | Cloudflare Access (Zero Trust email allowlist) |
| CI/CD | GitHub Actions → D1 migration + Pages deploy |

## Commands

```bash
npm install                 # install dependencies
npm run dev                 # Vite dev server (frontend, http://localhost:5173); proxies /api to :8788
npm run dev:api             # wrangler pages dev (API, http://127.0.0.1:8788); run alongside `dev`
npm run build               # tsc -b && vite build → emits ./dist
npm run typecheck           # tsc -b only (type-check without building)
npm run preview             # vite preview (serve built ./dist locally)
npm run db:migrate:local    # apply migrations/ to local D1
npm run db:migrate:remote   # apply migrations/ to remote D1
npm run deploy              # npm run build && wrangler pages deploy
npx wrangler login          # authenticate with Cloudflare (needed for local AI + remote D1)
npx wrangler d1 create baby-record   # create the D1 DB (first-time setup)
```

There are no test or lint scripts configured in this project. There is no test runner and no ESLint config; code quality relies on `tsc -b` (`noUnusedLocals`, `noUnusedParameters`, `strict`) plus hand-checking.

Local development requires two terminals: `npm run dev:api` (API on :8788) and `npm run dev` (frontend on :5173). `npm run build` must run at least once first, because `wrangler pages dev` serves the built `./dist` directory. Local AI parsing calls the live Workers AI, so it needs `wrangler login` and consumes free quota.

## Architecture

### Single package, two TypeScript projects

There is one `package.json` but two compile targets, referenced from the root `tsconfig.json`:

- `tsconfig.app.json` — includes `src/` + `shared/`, `types: ["vite/client"]`, DOM libs. Covers the frontend.
- `tsconfig.worker.json` — includes `server/` + `functions/` + `shared/`, `types: ["@cloudflare/workers-types"]`. Covers the Cloudflare Worker/Pages Functions runtime.

`shared/` is compiled into both projects, which is what enables shared types/schemas across the frontend/backend boundary.

### Shared types are the contract

`shared/types.ts` is the single source of truth for the data model. It defines the four record types (`RECORD_TYPES = ['feed', 'diaper', 'medicine', 'sleep']`) and Zod schemas for each (`feedDataSchema`, `diaperDataSchema`, `medicineDataSchema`, `sleepDataSchema`), combined into `recordInputSchema` via `z.discriminatedUnion('type', ...)`. The backend validates incoming JSON with these schemas (`zValidator` in Hono); the frontend imports the inferred types (`RecordInput`, `BabyRecord`, `Medicine`, etc.) to stay in sync. When you add a field to a record type, edit `shared/types.ts` first, then both sides see the change.

### Backend: Hono app behind Cloudflare Pages Functions

- `server/app.ts` is a Hono application mounted at base path `/api`. It declares the environment bindings it expects: `DB` (D1), `AI` (Workers AI), and optional vars `AI_MODEL` / `AI_REASONING_EFFORT`.
- `functions/api/[[route]].ts` is the Cloudflare Pages Functions entry point; it imports the Hono app and exports `onRequest = handle(app)` (from `hono/cloudflare-pages`). All `onRequest`-style Pages Functions live under `functions/`, and `/api/*` requests are routed here.
- Bindings are configured in `wrangler.toml`: the D1 `[[d1_databases]]` binding `DB` (with a real `database_id` already set), and the `[ai]` binding `AI`. `[vars]` holds `AI_MODEL` and `AI_REASONING_EFFORT`. To switch AI models, edit `wrangler.toml`'s `AI_MODEL`.

The API is organized into resource groups in `server/app.ts`:

- `/api/me` — returns the authenticated email.
- `/api/records` (GET list, POST create), `/api/records/latest` (latest record per type), `/api/records/batch` (bulk insert for AI confirm), `/api/records/:id` (PUT update), `/api/records/:id` (DELETE = soft delete), `/api/records/:id/restore` (POST undo).
- `/api/medicines` CRUD.
- `/api/ai/parse` — AI parsing (read-only; never writes).
- `/api/settings` GET / PUT (key-value store).

All Zod-validated inputs use `@hono/zod-validator`'s `zValidator`. Errors are normalized by `app.onError` to `{ error: string }` with a 500 status. The frontend relies on that `error` field for user-facing messages.

### Data model (D1 / SQLite)

`migrations/` holds numbered SQL files applied sequentially by `wrangler d1 migrations apply` (local or remote). Important conventions:

- `records` is a single table for all record types. Per-type fields are stored as a JSON string in the `data` column (e.g. `{"amount_ml":120}`, `{"kind":"poop","color":"yellow"}`, `{"kind":"asleep","end_at":...}`). The backend serializes `input.data` with `JSON.stringify` and parses it back with `JSON.parse` in `toRecord`.
- Timestamps (`occurred_at`, `created_at`, `updated_at`, `deleted_at`) are epoch **milliseconds** as integers.
- Deletion is soft: `deleted_at` is set instead of removing the row; list queries filter `deleted_at IS NULL`, and restore clears it. The "undo delete" feature depends on this.
- `source_text` on `records` stores the raw user sentence when a record was created via AI (added in migration `0003`).
- `medicines` holds user-managed common medicines; seeded with D3/AD/DHA in `0002`.
- `settings` is a generic key-value table for baby profile (`baby_name`, `baby_birthday`).

Note the `type` column had a `CHECK` constraint; adding `sleep` required recreating the table (see `0004_add_sleep_type.sql`). SQLite cannot alter a CHECK constraint in place, so future new record types must follow that table-rebuild pattern.

### AI parsing flow

`server/ai.ts` contains the prompt, output JSON schema, and result validation for natural-language parsing. Key details:

- `buildSystemPrompt(medicines)` injects the current medicine list so the model can map colloquial names (e.g. "维D" → "D3").
- The model is called via `ai.run(model, params)` with `response_format: { type: 'json_schema', ... }` on the first attempt; if that fails, it retries without structured output (some models reject the parameter).
- The loose model output is coerced into strict `RecordInput` via `toRecordInput`, which re-validates against `recordInputSchema`; invalid records are dropped and reported back via `question`.
- All times are interpreted in **Beijing time** (+8). `fmtBeijing` / `parseBeijing` convert between UTC epoch ms and a Beijing-formatted string, but the stored `occurred_at` is always UTC epoch ms. The "current time" is passed to the model in the user message.

The frontend flow (`src/components/AiInput.tsx`) is: parse → show draft cards → user can edit/remove/nudge each → confirm → `POST /api/records/batch`. The parse endpoint never persists anything.

### Frontend structure

- `src/main.tsx` wraps the app in `StrictMode` → `BrowserRouter` → `AppProvider` (from `src/context.tsx`) → `App`.
- `src/App.tsx` renders a bottom tab bar (React Router `NavLink`s) and routes for `Home`, `History`, `Stats`, `Settings`.
- `src/api.ts` is the single API client: a thin `request<T>()` wrapper around `fetch('/api' + path)` that sets `Content-Type: application/json` and throws `Error` with the backend's `error` string on non-2xx. All endpoints are typed.
- `src/context.tsx` provides a global `toast()` plus a `version`/`refresh()` mechanism. Pages read `version` and re-fetch data whenever it increments, so a mutation in any component just calls `refresh()` and every mounted page reloads. This is the app's primary data-invalidation signal — there is no server cache or state library.
- `src/utils.ts` holds all formatting, summary, and time helpers. Two non-obvious pieces worth understanding:
  - `summarize()` aggregates a day's records into counts/volumes, but sleep is excluded there and handled separately.
  - `sleepMinutesByDay()` pairs unpaired "asleep" (入睡) and "awake" (醒来) events into sleep intervals, attributing each interval to the day of its end time. `anchorTime()` returns the "display day" of a record — for sleep it uses the end/wake time, for everything else `occurred_at`. History/Stats always pull one extra prior day of records precisely so cross-midnight sleep intervals can be paired.

### Components

- `Sheet.tsx` — a bottom-sheet modal (locks body scroll).
- `RecordForm.tsx` — the manual entry form, reused for all four types. It has two modes: normal (create/edit against the API) and `draft` mode (`onDraftChange`), used by `AiInput` to edit a parsed record without saving.
- `useRecordEditor.tsx` — hook that owns the create/edit `Sheet` state and renders `RecordForm` inside it. Pages call `editor.create(type)` / `editor.edit(record)` and render `editor.element`.
- `RecordList.tsx` — timeline list; `Chips.tsx` — chip selector; `AiInput.tsx` — AI entry card.

### Auth

There is no login code in the app itself. Cloudflare Access sits in front of the Pages deployment and injects the header `Cf-Access-Authenticated-User-Email` on every request. The backend reads it via `userOf()` in `server/app.ts` and stores it as `records.created_by`. Local development has no Access proxy, so the email is `null` locally. The README strongly recommends enabling Access before sharing the URL.

### Deployment / CI

`.github/workflows/deploy.yml` runs on push to `main`: `npm ci` → `npm run build` → `wrangler d1 migrations apply baby-record --remote` → `wrangler pages deploy --project-name=baby-record --branch=main`. It requires two GitHub repo secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Because CI performs the migration and deploy, do not connect the Pages project to Git in the Cloudflare dashboard (would double-deploy).

### Other notes

- PWA assets live in `public/` (`manifest.webmanifest`, `icon.svg`, `icons/`); `scripts/generate-icons.mjs` generates the icon set.
- Vite dev proxies `/api` to `http://127.0.0.1:8788` (see `vite.config.ts`); the frontend always calls relative `/api/*` paths.
- All timestamps are epoch ms; the only place timezone is explicitly handled is Beijing time inside AI parsing (`server/ai.ts`). The frontend uses the browser's local time for display.
