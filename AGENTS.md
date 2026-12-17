# Project Architecture & AI Agent Guide

## Core Pattern: 3-Stage Job Pipeline
Keep the pipeline strictly separated so scrapers, scoring logic, and output generators can be tested and modified independently without hitting live APIs or LLM endpoints:

1. **Fetch Layer (`scripts/fetchers/*.fetcher.js`)**
   - **Responsibility:** Queries external ATS JSON endpoints (Greenhouse, Lever, Ashby) and normalizes raw postings into a unified job schema (`{ id, title, company, url, description }`).
   - **Rules:** Do NOT put LLM prompts, scoring thresholds, or user-specific filters here. Handle network errors gracefully per board so one failing company slug does not crash the run.

2. **Filter & Scoring Layer (`scripts/core/*.js`)**
   - **Responsibility:** Loads tenant configs (`users/*.json`), filters out seen job IDs (`data/seen-jobs.json`) and excluded keywords, and evaluates fresh postings via the LLM API.
   - **Rules:** Keep tenant state isolated per `userId`. Never hardcode user-specific company lists, resume summaries, or API keys in source files.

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
- Changing scoring prompts or match thresholds? -> Edit `scripts/core/scorer.js` or `users/<tenant>.json`.
- Adding a new alert channel or PDF template? -> Add a handler in `scripts/outputs/`.

