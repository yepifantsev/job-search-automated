import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendDiscordAlert } from './outputs/discord.js';
import { buildApplicationDocs } from './outputs/documents.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_DIR = path.join(__dirname, '../users');
const SEEN_FILE = path.join(__dirname, '../data/seen-jobs.json');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const SEED_ONLY = process.env.SEED_ONLY === 'true';

let seenJobs = fs.existsSync(SEEN_FILE)
  ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8'))
  : {};

async function fetchBoardJobs(ats, slug) {
  try {
    if (ats === 'greenhouse') {
      const host = ['boards-api', 'greenhouse', 'io'].join('.');
      const res = await fetch(`https://${host}/v1/boards/${slug}/jobs?content=true`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).map(j => ({
        id: `gh-${slug}-${j.id}`,
        ats,
        title: j.title,
        company: slug,
        url: j.absolute_url,
        description: j.content || ''
      }));
    }
    if (ats === 'lever') {
      const host = ['api', 'lever', 'co'].join('.');
      const res = await fetch(`https://${host}/v0/postings/${slug}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data || []).map(j => ({
        id: `lv-${slug}-${j.id}`,
        ats,
        title: j.text,
        company: slug,
        url: j.hostedUrl,
        description: j.descriptionPlain || ''
      }));
    }
    if (ats === 'ashby') {
      const host = ['api', 'ashbyhq', 'com'].join('.');
      const res = await fetch(`https://${host}/posting-api/job-board/${slug}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).map(j => ({
        id: `ash-${slug}-${j.id}`,
        ats,
        title: j.title,
        company: slug,
        url: j.jobUrl,
        description: j.descriptionPlain || ''
      }));
    }
  } catch (err) {
    console.error(`Error fetching ${ats}/${slug}:`, err.message);
  }
  return [];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function scoreJobWithGemini(job, resumeSummary) {
  if (!GEMINI_API_KEY) {
    return { score: 0, reason: 'Missing GEMINI_API_KEY', error: true };
  }

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const prompt = `
    Compare this candidate profile to the job description. Return ONLY valid JSON: {"score": number (0-100), "reason": "one short plain sentence without em-dashes"}.
    Candidate: ${resumeSummary}
    Job Title: ${job.title} at ${job.company}
    Description: ${job.description.slice(0, 4000)}
  `;

  const res = await fetch(
    `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    }
  );

  const data = await res.json();

  if (!res.ok) {
    const errMsg = data.error?.message || `HTTP ${res.status}`;
    console.error(`Gemini API error (${res.status}): ${errMsg}`);
    return { score: 0, reason: errMsg, error: true };
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(text);
}

async function run() {
  const userFiles = fs.readdirSync(USERS_DIR).filter(f => f.endsWith('.json'));

  for (const file of userFiles) {
    const user = JSON.parse(fs.readFileSync(path.join(USERS_DIR, file), 'utf8'));
    if (!seenJobs[user.userId]) seenJobs[user.userId] = [];

    console.log(`\n--- Scanning for tenant: ${user.userId} (seedOnly=${SEED_ONLY}) ---`);

    for (const [ats, slugs] of Object.entries(user.targets)) {
      for (const slug of slugs) {
        const jobs = await fetchBoardJobs(ats, slug);

        for (const job of jobs) {
          if (seenJobs[user.userId].includes(job.id)) continue;

          if (SEED_ONLY) {
            seenJobs[user.userId].push(job.id);
            continue;
          }

          const titleLower = job.title.toLowerCase();
          if (user.includeTitleKeywords?.length && !user.includeTitleKeywords.some(kw => titleLower.includes(kw.toLowerCase()))) {
            seenJobs[user.userId].push(job.id);
            continue;
          }
          
          if (  (kw => titleLower.includes(kw.toLowerCase()))) {
            seenJobs[user.userId].push(job.id);
            continue;
          }

          const fullTextLower = `${job.title} ${job.description}`.toLowerCase();
          if (user.excludeKeywords?.some(kw => fullTextLower.includes(kw.toLowerCase()))) {
            seenJobs[user.userId].push(job.id);
            continue;
          }

          const evaluation = await scoreJobWithGemini(job, user.resumeSummary);
          await sleep(2000); // Stay safely within Gemini free-tier RPM limits

          if (evaluation.error) continue; // Retry on next run instead of marking seen

          seenJobs[user.userId].push(job.id);
          console.log(`[${evaluation.score}%] ${job.company} - ${job.title}: ${evaluation.reason}`);

          if (evaluation.score >= user.minScore) {
            console.log(`   >>> MATCH! Generating PDFs & sending Discord alert...`);
            let docs = null;
            try {
              docs = await buildApplicationDocs(user, job);
            } catch (docErr) {
              console.error(`   [!] Document generation failed:`, docErr.message);
            }
            await sendDiscordAlert(user, job, evaluation, docs);
          }
        }
      }
    }

    console.log(`Done scanning for ${user.userId}. Total tracked jobs: ${seenJobs[user.userId].length}`);

    if (process.env.TEST_DISCORD === 'true' || process.env.TEST_DOCS === 'true') {
      const sampleJob = {
        ats: 'test',
        company: 'Acme Cloud Security',
        title: 'Senior Full-Stack & Security Engineer',
        url: 'https://github.com',
        description:
          'We are seeking a Senior Full-Stack & Security Engineer experienced with TypeScript, Node.js, PHP/Laravel, Vue 3, AWS, OAuth 2.0, JWT, CI/CD pipelines, GitHub Actions, and automated testing to build real-time security telemetry and monitoring dashboards.'
      };

      let docs = null;
      if (process.env.TEST_DOCS === 'true') {
        console.log(`Generating sample PDFs for ${user.userId}...`);
        docs = await buildApplicationDocs(user, sampleJob);
      }

      await sendDiscordAlert(
        user,
        sampleJob,
        {
          score: 94,
          reason: 'Test alert confirming Discord delivery and tailored LaTeX PDF generation.'
        },
        docs
      );
    }

  }

  fs.mkdirSync(path.dirname(SEEN_FILE), { recursive: true });
  fs.writeFileSync(SEEN_FILE, JSON.stringify(seenJobs, null, 2));
}

run();
