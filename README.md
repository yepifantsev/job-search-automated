# job-search-automated

A zero-dependency, multi-tenant Node.js (ESM) job discovery, AI fit-scoring, and LaTeX application tailoring pipeline powered by GitHub Actions, Gemini, Supabase (PostgreSQL), and Discord.

## Features
- **Multi-Source ATS & Job Board Fetchers:** Native `fetch()` adapters for Greenhouse, Lever, Ashby, Workday (`tenant|wdX|site`), Himalayas, and Remotive.
- **Smart Pre-Filtering:** Filters by title/body keywords, normalized US `"City, ST"` locations, and work modes (`remote`, `hybrid`, `onsite`) while stripping EEO/legal boilerplate before LLM evaluation.
- **AI Scoring & Tailored LaTeX PDFs:** Scores postings against each tenant's profile via Gemini, compiles single-page resume and cover letter PDFs (`pdflatex`), and scrubs PDF metadata (`exiftool`).
- **Dual Storage Adapter:** Uses Supabase Postgres (`tenants`, `tenant_templates`, `job_records`) in production with an automatic local JSON/CSV fallback for offline development and testing.
- **CLI Utilities:** Interactive tailoring (`npm run tailor`), per-tenant backlog seeding (`npm run seed-tenant`), and one-time JSON/CSV migration (`scripts/migrate-to-supabase.js`).

## Quick Start

### 1. Prerequisites
- Node.js 20+
- `pdflatex` (TeX Live) and `exiftool` (for local PDF generation)
- A [Supabase](https://supabase.com) project and a Google Gemini API key

### 2. Local Setup
1. Copy `users/example.json` and `templates/example/` to customize a local tenant, or seed your Supabase database.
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
- **Run full scan:** `npm run scan`
- **Tailor a manual job posting:** `npm run tailor`
- **Seed existing board postings for a tenant:** `npm run seed-tenant -- <userId>`
- **Migrate local tenant files to Supabase:** `node --env-file-if-exists=.env scripts/migrate-to-supabase.js users/<userId>.json`

## GitHub Actions Configuration
Add these three secrets under **Settings → Secrets and variables → Actions**:
- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The workflow (`.github/workflows/scan-jobs.yml`) runs hourly on weekdays and supports manual `workflow_dispatch` triggers (`test_discord`, `test_docs`, `seed_only`).
