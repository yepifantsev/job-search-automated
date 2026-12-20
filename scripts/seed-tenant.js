import { pathToFileURL } from 'node:url';
import { fetchBoardJobs } from './fetchers/index.js';
import { getStorage } from './storage/index.js';

export async function seedTenant(userId, options = {}) {
  const cleanUserId = userId?.trim();
  const storage = options.storage ?? getStorage();
  const fetchJobsFn = options.fetchBoardJobs ?? fetchBoardJobs;
  const log = options.logger ?? console;

  if (!cleanUserId) {
    log.error('Usage: npm run seed-tenant -- <userId>');
    return { seeded: 0, totalSeen: 0, error: 'missing_user_id' };
  }

  log.log(`Storage mode: ${storage.mode}`);

  const tenant = await storage.getTenantByUserId(cleanUserId);
  if (!tenant) {
    log.error(`Tenant not found: ${cleanUserId}`);
    return { seeded: 0, totalSeen: 0, error: 'tenant_not_found' };
  }

  const existingSeen = await storage.getSeenJobIds(tenant);
  log.log(`Seeding tenant "${tenant.userId}" (currently seen: ${existingSeen.size})...`);

  const newJobIds = [];

  for (const [ats, slugs] of Object.entries(tenant.targets || {})) {
    for (const slug of slugs) {
      const jobs = await fetchJobsFn(ats, slug);
      let addedFromBoard = 0;

      for (const job of jobs) {
        if (!existingSeen.has(job.id)) {
          existingSeen.add(job.id);
          newJobIds.push(job.id);
          addedFromBoard++;
        }
      }

      log.log(`  [${ats}/${slug}] fetched=${jobs.length}, new=${addedFromBoard}`);
    }
  }

  if (newJobIds.length === 0) {
    log.log('No new job IDs to seed.');
    return { seeded: 0, totalSeen: existingSeen.size };
  }

  if (typeof storage.bulkSeedSeenJobs === 'function') {
    await storage.bulkSeedSeenJobs(tenant, newJobIds);
  } else {
    for (const jobId of newJobIds) {
      await storage.recordJob(tenant, {
        jobId,
        source: 'seed',
        company: '',
        title: '',
        status: 'seen',
      });
    }
  }

  log.log(`\nDone! Seeded ${newJobIds.length} new job IDs for "${tenant.userId}" (total seen: ${existingSeen.size}).`);
  return { seeded: newJobIds.length, totalSeen: existingSeen.size };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await seedTenant(process.argv[2]);
  if (result.error) {
    process.exitCode = 1;
  }
}
