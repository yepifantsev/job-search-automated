import { fetchBoardJobs } from './fetchers/index.js';
import { shouldEvaluateJob, stripJobBoilerplate, extractSalaryRange } from './core/filters.js';
import { scoreJobWithGemini, sleep } from './core/scorer.js';
import { sendDiscordAlert } from './outputs/discord.js';
import { buildApplicationDocs } from './outputs/documents.js';
import { getStorage } from './storage/index.js';

const isSeedOnly = process.env.SEED_ONLY === 'true';
const isTestDiscord = process.env.TEST_DISCORD === 'true';
const isTestDocs = process.env.TEST_DOCS === 'true';
const isTestRun = isSeedOnly || isTestDiscord || isTestDocs;

async function fetchBoardJobsCached(ats, slug, cache, seenIds) {
  const normalizedSlug = String(slug || '').trim();
  const key = `${ats}:${normalizedSlug}`;

  if (cache.has(key)) {
    const cachedJobs = cache.get(key);
    // Reuse cache if all jobs are already seen by this user or already have descriptions
    if (cachedJobs.every((j) => seenIds.has(j.id) || j.description)) {
      return cachedJobs;
    }
  }

  const jobs = await fetchBoardJobs(ats, normalizedSlug, fetch, { seenIds });
  cache.set(key, jobs);
  return jobs;
}

async function collectTenantJobs(user, fetchCache, stats, seenIds) {
  const allJobs = [];
  for (const [ats, slugs] of Object.entries(user.targets || {})) {
    stats.byAts[ats] = stats.byAts[ats] ?? 0;

    for (const slug of slugs) {
      const jobs = await fetchBoardJobsCached(ats, slug, fetchCache, seenIds);
      stats.byAts[ats] += jobs.length;

      if (jobs.length === 0) {
        stats.emptyTargets.push(`${ats}:${String(slug || '').trim()}`);
      }

      for (const job of jobs) {
        allJobs.push({ ...job, ats: job.ats || ats });
      }
    }
  }
  return allJobs;
}

async function processJobForTenant(user, job, seenIds, storage, stats) {
  stats.fetched++;

  if (seenIds.has(job.id)) {
    stats.alreadySeen++;
    return;
  }

  if (isSeedOnly || !shouldEvaluateJob(job, user)) {
    stats.filteredOut++;
    seenIds.add(job.id);
    await storage.recordJob(user, {
      jobId: job.id,
      source: job.ats,
      company: job.company,
      title: job.title,
      url: job.url,
      status: 'seen',
    });
    return;
  }

  const evaluation = await scoreJobWithGemini(job, user.resumeSummary);
  await sleep(4500);

  if (evaluation.error) {
    stats.errors++;
    return;
  }

  stats.scored++;
  seenIds.add(job.id);
  console.log(`[${evaluation.score}%] ${job.company} - ${job.title}: ${evaluation.reason}`);

  const isMatch = evaluation.score >= user.minScore;
  let docs = null;

  if (isMatch) {
    stats.matched++;
    console.log(`   >>> MATCH! Generating PDFs & sending Discord alert...`);
    try {
      await sleep(4500);
      docs = await buildApplicationDocs(user, job);
    } catch (docErr) {
      console.error(`   [!] Document generation failed:`, docErr.message);
    }
    await sendDiscordAlert(user, job, evaluation, docs);
  }

  if (!isTestRun) {
    await storage.recordJob(user, {
      jobId: job.id,
      source: job.ats,
      company: job.company,
      title: job.title,
      url: job.url,
      score: evaluation.score,
      salary: isMatch ? extractSalaryRange(job) : null,
      reason: evaluation.reason,
      status: isMatch ? 'matched' : 'seen',
      matchedAt: isMatch ? new Date().toISOString() : null,
      docsGenerated: isMatch ? Boolean(docs?.resumePdf && docs?.coverPdf) : null,
      description: isMatch ? stripJobBoilerplate(job.description || '').slice(0, 12000) : null,
    });
  }
}

async function sendTestAlert(user) {
  const sampleJob = {
    ats: 'test',
    company: 'Acme Cloud Security',
    title: 'Senior Full-Stack & Security Engineer',
    url: 'https://github.com',
    description:
      'We are seeking a Senior Full-Stack & Security Engineer experienced with TypeScript, Node.js, PHP/Laravel, Vue 3, AWS, OAuth 2.0, JWT, CI/CD pipelines, GitHub Actions, and automated testing to build real-time security telemetry and monitoring dashboards.',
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
      reason: 'Test alert confirming Discord delivery and tailored LaTeX PDF generation.',
    },
    docs
  );
}

async function run() {
  const storage = getStorage();
  const tenants = await storage.getActiveTenants();
  const fetchCache = new Map();

  console.log(`Storage mode: ${storage.mode} | Active tenants: ${tenants.length}`);

  for (const user of tenants) {
    const seenIds = await storage.getSeenJobIds(user);
    const stats = {
      fetched: 0,
      alreadySeen: 0,
      filteredOut: 0,
      scored: 0,
      matched: 0,
      errors: 0,
      byAts: {},
      emptyTargets: [],
    };

    console.log(`\n--- Scanning for tenant: ${user.userId} (seen=${seenIds.size}, seedOnly=${isSeedOnly}) ---`);

    const jobs = await collectTenantJobs(user, fetchCache, stats, seenIds);
    for (const job of jobs) {
      await processJobForTenant(user, job, seenIds, storage, stats);
    }

    const atsSummary = Object.entries(stats.byAts)
      .map(([ats, count]) => `${ats}=${count}`)
      .join(', ');

    console.log(
      `Done scanning for ${user.userId}. Tracked=${seenIds.size} | fetched=${stats.fetched}, seen=${stats.alreadySeen}, filtered=${stats.filteredOut}, scored=${stats.scored}, matched=${stats.matched}, errors=${stats.errors}`
    );
    if (atsSummary) {
      console.log(`   ATS breakdown: ${atsSummary}`);
    }
    if (stats.emptyTargets.length > 0) {
      console.warn(`   [!] Empty boards (0 jobs): ${stats.emptyTargets.join(', ')}`);
    }

    if (isTestDiscord || isTestDocs) {
      await sendTestAlert(user);
    }
  }
}

run();
