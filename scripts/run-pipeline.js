import { fetchBoardJobs } from './fetchers/index.js';
import { shouldEvaluateJob } from './core/filters.js';
import { scoreJobWithGemini, sleep } from './core/scorer.js';
import { sendDiscordAlert } from './outputs/discord.js';
import { buildApplicationDocs } from './outputs/documents.js';
import { getStorage } from './storage/index.js';

const isSeedOnly = process.env.SEED_ONLY === 'true';
const isTestDiscord = process.env.TEST_DISCORD === 'true';
const isTestDocs = process.env.TEST_DOCS === 'true';
const isTestRun = isSeedOnly || isTestDiscord || isTestDocs;

async function fetchBoardJobsCached(ats, slug, cache) {
  const normalizedSlug = String(slug || '').trim();
  const key = `${ats}:${normalizedSlug}`;

  if (cache.has(key)) {
    return cache.get(key);
  }

  const jobs = await fetchBoardJobs(ats, normalizedSlug);
  cache.set(key, jobs);
  return jobs;
}

async function run() {
  const storage = getStorage();
  const tenants = await storage.getActiveTenants();
  const fetchCache = new Map();

  console.log(`Storage mode: ${storage.mode} | Active tenants: ${tenants.length}`);

  for (const user of tenants) {
    const seenIds = await storage.getSeenJobIds(user);
    console.log(`\n--- Scanning for tenant: ${user.userId} (seen=${seenIds.size}, seedOnly=${isSeedOnly}) ---`);

    for (const [ats, slugs] of Object.entries(user.targets || {})) {
      for (const slug of slugs) {
        const jobs = await fetchBoardJobsCached(ats, slug, fetchCache);

        for (const job of jobs) {
          if (seenIds.has(job.id)) continue;

          if (isSeedOnly || !shouldEvaluateJob(job, user)) {
            seenIds.add(job.id);
            await storage.recordJob(user, {
              jobId: job.id,
              source: job.ats || ats,
              company: job.company,
              title: job.title,
              url: job.url,
              status: 'seen',
            });
            continue;
          }

          const evaluation = await scoreJobWithGemini(job, user.resumeSummary);
          await sleep(2000);

          if (evaluation.error) continue;

          seenIds.add(job.id);
          console.log(`[${evaluation.score}%] ${job.company} - ${job.title}: ${evaluation.reason}`);

          const isMatch = evaluation.score >= user.minScore;

          if (isMatch) {
            console.log(`   >>> MATCH! Generating PDFs & sending Discord alert...`);
            let docs = null;
            try {
              docs = await buildApplicationDocs(user, job);
            } catch (docErr) {
              console.error(`   [!] Document generation failed:`, docErr.message);
            }
            await sendDiscordAlert(user, job, evaluation, docs);
          }

          if (!isTestRun) {
            await storage.recordJob(user, {
              jobId: job.id,
              source: job.ats || ats,
              company: job.company,
              title: job.title,
              url: job.url,
              score: evaluation.score,
              reason: evaluation.reason,
              status: isMatch ? 'matched' : 'seen',
              matchedAt: isMatch ? new Date().toISOString() : null,
            });
          }
        }
      }
    }

    console.log(`Done scanning for ${user.userId}. Total tracked jobs: ${seenIds.size}`);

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
}

run();
