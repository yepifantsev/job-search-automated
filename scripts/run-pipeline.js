import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBoardJobs } from './fetchers/index.js';
import { shouldEvaluateJob } from './core/filters.js';
import { scoreJobWithGemini, sleep } from './core/scorer.js';
import { sendDiscordAlert } from './outputs/discord.js';
import { buildApplicationDocs } from './outputs/documents.js';
import { appendMatchToCsv } from './outputs/tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_DIR = path.join(__dirname, '../users');
const DATA_DIR = path.join(__dirname, '../data');
const SEEN_FILE = path.join(DATA_DIR, 'seen-jobs.json');

const isSeedOnly = process.env.SEED_ONLY === 'true';
const isTestDiscord = process.env.TEST_DISCORD === 'true';
const isTestDocs = process.env.TEST_DOCS === 'true';
const isTestRun = isSeedOnly || isTestDiscord || isTestDocs;

let seenJobs = fs.existsSync(SEEN_FILE)
  ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8'))
  : {};

async function run() {
  const userFiles = fs.readdirSync(USERS_DIR).filter((f) => f.endsWith('.json'));

  for (const file of userFiles) {
    const user = JSON.parse(fs.readFileSync(path.join(USERS_DIR, file), 'utf8'));
    if (!seenJobs[user.userId]) seenJobs[user.userId] = [];

    console.log(`\n--- Scanning for tenant: ${user.userId} (seedOnly=${isSeedOnly}) ---`);

    for (const [ats, slugs] of Object.entries(user.targets || {})) {
      for (const slug of slugs) {
        const jobs = await fetchBoardJobs(ats, slug);

        for (const job of jobs) {
          if (seenJobs[user.userId].includes(job.id)) continue;

          if (isSeedOnly || !shouldEvaluateJob(job, user)) {
            seenJobs[user.userId].push(job.id);
            continue;
          }

          const evaluation = await scoreJobWithGemini(job, user.resumeSummary);
          await sleep(2000);

          if (evaluation.error) continue;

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

            if (!isTestRun) {
              await appendMatchToCsv(
                user.userId,
                {
                  id: job.id,
                  matchedAt: new Date().toISOString(),
                  score: evaluation.score,
                  company: job.company,
                  title: job.title,
                  source: job.ats || ats,
                  url: job.url,
                },
                DATA_DIR
              );
            }
          }
        }
      }
    }

    console.log(`Done scanning for ${user.userId}. Total tracked jobs: ${seenJobs[user.userId].length}`);

    if (isTestDiscord || isTestDocs) {
      const sampleJob = {
        ats: 'test',
        company: 'Acme Cloud Security',
        title: 'Senior Full-Stack & Security Engineer',
        url: 'https://github.com',
        description:
          'We are seeking a Senior Full-Stack & Security Engineer experienced with TypeScript, Node.js, PHP/Laravel, Vue 3, AWS, OAuth 2.0, JWT, CI/CD pipelines, GitHub Actions, and automated testing to build real-time security telemetry and monitoring dashboards.'
      };

      let docs = null;
      if (isTestDocs) {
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

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SEEN_FILE, JSON.stringify(seenJobs, null, 2));
}

run();
