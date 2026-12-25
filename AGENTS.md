# Project Architecture & AI Agent Guide

## Core Pattern: 3-Stage Job Pipeline + Web Dashboard
Keep the pipeline strictly separated so scrapers, scoring logic, output generators, and frontend/Edge surfaces can be tested and modified independently without hitting live APIs or LLM endpoints:

1. **Fetch & Ingestion Layer (`scripts/fetchers/*.fetcher.js` & `scripts/ingest-url.js`)**
   - **Responsibility:** Queries external ATS JSON endpoints — Greenhouse, Lever, Ashby, Workday (`tenant|wdX|site`), BambooHR, Teamtailor, Hacker News Hiring (`hn`), Himalayas, and Remotive — plus arbitrary single URLs (`ingest-url.js` via JSON-LD, `__NEXT_DATA__`, or Gemini extraction fallback), normalizing raw postings into a unified job schema (`{ id, ats, title, company, location, url, salary, description }`).
   - **Rules:** Do NOT put LLM scoring prompts, match thresholds, or user-specific filters inside board fetchers. Handle network errors gracefully per board so one failing company slug does not crash the run. Guard CLI entrypoints (`fileURLToPath(import.meta.url) === process.argv[1]`) so helper functions can be imported cleanly by `node --test`.

2. **Filter, Storage & Scoring Layer (`scripts/core/*.js` & `scripts/storage/*.js`)**
   - **Responsibility:** Loads active tenant configurations, LaTeX templates, seen job IDs, and match records via `scripts/storage/index.js` (Supabase PostgreSQL when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, falling back to local `users/*.json` and `data/` otherwise). Filters out seen job IDs, excluded title/body keywords, and out-of-area locations/work modes (`allowedLocations`, `workModes`), strips EEO/legal boilerplate (`stripJobBoilerplate`), and evaluates fresh postings via the Gemini API (`temperature: 0.1`, retrying transient `429`/`503` responses with exponential backoff).
   - **Rules:** Keep tenant state isolated per `userId` (`tenant_id` in Postgres). Never hardcode user-specific company lists, state names, resume summaries, tailoring notes, match thresholds, or API keys in source files.

3. **Output & Notification Layer (`scripts/outputs/*.js` & `scripts/build-job-docs.js`)**
   - **Responsibility:** Generates tailored LaTeX resumes/cover letters, compiles PDFs (`pdflatex`), scrubs metadata (`exiftool`), logs matches and telemetry (`pipeline_runs`), and dispatches Discord alerts (`discord.js`).
   - **Rules:** Must fail safely if optional outputs (e.g., `discordWebhookUrl`) are unconfigured for a tenant.

4. **Frontend & Edge Layer (`web/` & `supabase/functions/`)**
   - **Responsibility:** Vue 3 + Vite dashboard (`MatchesTab.vue`, `SettingsTab.vue`, `StatsTab.vue`) communicating directly with Supabase Postgres under Row-Level Security (RLS) and invoking Deno Edge Functions (`ingest-job-url`, `trigger-build-docs`, `draft-application-answer`) for server-side Gemini calls and GitHub `workflow_dispatch` triggers.
   - **Rules:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `GITHUB_PAT` in `web/`. Edge Functions must verify `supabaseUser.auth.getUser()` and enforce tenant ownership via RLS.

## JavaScript & Node.js Standards (Node 20+ ESM)
- **Module System:** Use native ES Modules (`"type": "module"` in `package.json`) with explicit `.js` file extensions on all relative imports.
- **Zero-Dependency Backend:** Prefer built-in Node.js APIs (`fetch`, `crypto`, `fs/promises`, `path`, `node:test`, `node:assert`) in `scripts/` and `tests/` before adding third-party `npm` packages.
- **Security & Privacy:** Never log API keys, webhook URLs, or full personal resume text to stdout (GitHub Actions logs). Keep `users/*.json` and `data/` strictly private.

## LLM Tailoring & Output Rules
- **Structured Responses:** Enforce `responseMimeType: 'application/json'` and low temperature (`0.1`) for scoring calls, and validate parsed keys before acting on scores.
- **Writing Style:** Generated resume bullets, cover letters, and Q&A drafts must use plain, direct language, avoid robotic buzzwords, and never use em-dashes (`—`).

## Verification & Quality Gates
Before finishing any task or committing changes, run and pass:
1. `npm test` (using Node's built-in `node --test` runner against fixture payloads)
2. `cd web && npm run build` (when modifying frontend components in `web/`)

## Checklist: Adding or Updating Features
- Adding a new job board or ATS? -> Create `scripts/fetchers/<ats>.fetcher.js`, register it in `scripts/fetchers/index.js`, and add its key to `TargetsSection.vue`.
- Changing scoring prompts or match thresholds? -> Edit `scripts/core/scorer.js` (and keep `supabase/functions/ingest-job-url/index.ts` aligned) or update `min_score` in the `tenants` table via Settings.
- Adding a new Edge Function? -> Create `supabase/functions/<name>/index.ts` + `deno.json` and deploy with `supabase functions deploy <name> --no-verify-jwt`.
