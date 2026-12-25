# job-search-automated
**Live Dashboard:** [View Live Site](https://yepifantsev.github.io/job-search-automated/)

A zero-dependency, multi-tenant Node.js (ESM) job discovery, AI fit-scoring, and LaTeX application tailoring pipeline paired with a Vue 3 web dashboard—powered by GitHub Actions, Gemini, Supabase (PostgreSQL + Edge Functions), and Discord.

## Features
- **Multi-Source ATS & Job Board Fetchers:** Native `fetch()` adapters for Greenhouse, Lever, Ashby, Workday (`tenant|wdX|site`), BambooHR, Teamtailor, Hacker News Hiring, Himalayas, and Remotive.
- **Smart Pre-Filtering:** Filters by title/body keywords, normalized US `"City, ST"` locations, and work modes (`remote`, `hybrid`, `onsite`) while stripping EEO/legal boilerplate before LLM evaluation.
- **AI Scoring & Tailored LaTeX PDFs:** Scores postings against each tenant's profile via Gemini, compiles single-page resume and cover letter PDFs (`pdflatex`), scrubs PDF metadata (`exiftool`), and delivers matches to Discord.
- **Manual URL Ingestion (CLI & Web UI):** Paste any external job posting URL (`scripts/ingest-url.js` or the dashboard URL bar) to parse metadata via JSON-LD / `__NEXT_DATA__` / Gemini fallback, score fit, and persist to Supabase.
- **On-Demand PDF Builds from the Dashboard:** Trigger `.github/workflows/build-docs.yml` directly from `⚠️ No PDF` rows in the web UI to compile tailored PDFs and send them to Discord.
- **Web Dashboard (`web/`):** Vue 3 + Vite SPA featuring match tracking, application Q&A drafting (`JobQaModal`), target slug management (`TargetsSection`), LaTeX template editing (`TemplatesEditor`), and pipeline telemetry (`StatsTab`).
- **Dual Storage Adapter:** Uses Supabase Postgres (`tenants`, `tenant_templates`, `job_records`, `job_qa`, `pipeline_runs`) in production with an automatic local JSON/CSV fallback for offline development and testing.

## Quick Start

### 1. Prerequisites
- Node.js 20+
- `pdflatex` (TeX Live) and `exiftool` (for local PDF generation)
- A [Supabase](https://supabase.com) project (with Supabase CLI for Edge Functions) and a Google Gemini API key

### 2. Local Setup
1. Copy `users/example.json` and `templates/example/` to customize a local tenant, or configure your tenant in Supabase.
2. Create a `.env` file in the project root:
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   SUPABASE_URL=https://supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```
3. Run the unit test suite:
   ```bash
   npm test
   ```

### 3. CLI Commands
- **Run full scheduled scan:** `npm run scan`
- **Ingest & score a single external job URL:** `node --env-file=.env scripts/ingest-url.js "<url>" [--tenant <userId>] [--force] [--no-docs] [--discord]`
- **Build PDFs & send Discord alert for an existing DB job:** `TENANT_ID="<uuid>" JOB_ID="<jobId>" node --env-file=.env scripts/build-job-docs.js`
- **Tailor a pasted job description interactively:** `npm run tailor`
- **Seed existing board postings for a tenant:** `npm run seed-tenant -- <userId>`
- **Migrate local tenant files to Supabase:** `node --env-file-if-exists=.env scripts/migrate-to-supabase.js users/<userId>.json`

### 4. Web Dashboard (`web/`)
```bash
cd web
npm install
npm run dev
```
Configure `web/.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## GitHub Actions & Supabase Configuration

### GitHub Actions Secrets
Add these three secrets under **Settings → Secrets and variables → Actions**:
- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Workflows:
- **`.github/workflows/scan-jobs.yml`**: Runs hourly on weekdays and supports manual `workflow_dispatch` triggers (`test_discord`, `test_docs`, `seed_only`).
- **`.github/workflows/build-docs.yml`**: Dispatched on demand by `trigger-build-docs` to compile LaTeX PDFs for a single `tenant_id` + `job_id` and post them to Discord.

### Supabase Edge Functions (`supabase/functions/`)
Deploy Edge Functions with `--no-verify-jwt` (each function validates the user's Supabase Auth JWT and RLS tenant ownership internally):
- `ingest-job-url` — Fetches, extracts, scores, and saves pasted external job URLs.
- `trigger-build-docs` — Dispatches `.github/workflows/build-docs.yml` via GitHub's REST API.
- `draft-application-answer` — Generates tailored answers for job application questions in `JobQaModal.vue`.

Set required Edge Function secrets:
```bash
supabase secrets set GEMINI_API_KEY=... GITHUB_PAT=... GITHUB_REPO=owner/repo
supabase functions deploy ingest-job-url --no-verify-jwt
supabase functions deploy trigger-build-docs --no-verify-jwt
supabase functions deploy draft-application-answer --no-verify-jwt
```
