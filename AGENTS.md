# Project Architecture & AI Agent Guide

## Core Pattern: 3-Stage Job Pipeline
Keep the pipeline strictly separated so scrapers, scoring logic, and output generators can be tested and modified independently without hitting live APIs or LLM endpoints:

1. **Fetch Layer (`scripts/fetchers/*.fetcher.js`)**
   - **Responsibility:** Queries external ATS JSON endpoints - Greenhouse, Lever, Ashby, Himalayas, Remotive, and Workday (tenant|wdX|site) - and normalizes raw postings into a unified job schema (`{ id, ats, title, company, location, url, description }`).
   - **Rules:** Do NOT put LLM prompts, scoring thresholds, or user-specific filters here. Handle network errors gracefully per board so one failing company slug does not crash the run.

2. **Filter, Storage & Scoring Layer (`scripts/core/*.js` & `scripts/storage/*.js`)**
   - **Responsibility:** Loads active tenant configurations, LaTeX templates, seen job IDs, and match records via `scripts/storage/index.js` (Supabase PostgreSQL when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, falling back to local `users/*.json` and `data/` otherwise). Filters out seen job IDs, excluded title/body keywords, and out-of-area locations/work modes (`allowedLocations`, `workModes`), strips EEO/legal boilerplate (`stripJobBoilerplate`), and evaluates fresh postings via the Gemini API.
   - **Rules:** Keep tenant state isolated per `userId` (`tenant_id` in Postgres). Never hardcode user-specific company lists, state names, resume summaries, tailoring notes, or API keys in source files.

3. **Output & Notification Layer (`scripts/outputs/*.js`)**
   - **Responsibility:** Generates tailored LaTeX resumes/cover letters, compiles PDFs, scrubs metadata, logs matches, and dispatches alerts (Telegram/Discord/Email).
   - **Rules:** Must fail safely if optional outputs (e.g., webhook URLs) are unconfigured for a tenant.

## JavaScript & Node.js Standards (Node 20+ ESM)
- **Module System:** Use native ES Modules (`"type": "module"` in `package.json`) with explicit `.js` file extensions on all relative imports.
- **Zero-Dependency First:** Prefer built-in Node.js APIs (`fetch`, `fs/promises`, `path`, `node:test`, `node:assert`) before adding third-party `npm` packages.
- **Security & Privacy:** Never log API keys, webhook URLs, or full personal resume text to stdout (GitHub Actions logs). Keep `users/*.json` and `data/` strictly private.

## LLM Tailoring & Output Rules
- **Structured Responses:** Enforce `responseMimeType: 'application/json'` for scoring calls and validate parsed keys before acting on scores.
- **Writing Style:** Generated resume bullets and cover letters must use plain, direct language, avoid robotic buzzwords, and never use em-dashes (`—`).

## Verification & Quality Gates
Before finishing any task or committing changes, run and pass:
1. `npm test` (using Node's built-in `node --test` runner against fixture payloads)
2. `npm run lint` (if configured)

## Checklist: Adding or Updating Features
- Adding a new job board or ATS? -> Create `scripts/fetchers/<ats>.fetcher.js` and register it in the fetcher map.
- Changing scoring prompts or match thresholds? -> Edit scripts/core/scorer.js or the tenants table in Supabase (or users/<tenant>.json in local mode).
- Adding a new alert channel or PDF template? -> Add a handler in `scripts/outputs/`.

