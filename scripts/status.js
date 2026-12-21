import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { getStorage } from './storage/index.js';

const VALID_STATUSES = ['matched', 'applied', 'interview', 'rejected', 'skipped'];

async function runStatusCli() {
  const rl = readline.createInterface({ input, output });
  const storage = getStorage();

  try {
    console.log(`Storage mode: ${storage.mode}`);
    const defaultUser = process.argv[2]?.trim() || 'example';
    const userId = (await rl.question(`Tenant userId [${defaultUser}]: `)).trim() || defaultUser;

    const tenant = await storage.getTenantByUserId(userId);
    if (!tenant) {
      console.error(`Tenant not found: ${userId}`);
      process.exitCode = 1;
      return;
    }

    const filterInput = (
      await rl.question('Filter by status [all / matched / applied / interview / rejected]: ')
    )
      .trim()
      .toLowerCase();
    const statusFilter = VALID_STATUSES.includes(filterInput) ? filterInput : null;

    const jobs = await storage.listMatchedJobs(tenant, { status: statusFilter, limit: 25 });

    if (jobs.length === 0) {
      console.log('\nNo matching job records found.');
      return;
    }

    console.log('\n#  | Score | Status    | Date       | Company — Title');
    console.log('---+-------+-----------+------------+---------------------------------------------');
    jobs.forEach((job, idx) => {
      const num = String(idx + 1).padEnd(2);
      const score = `${job.score ?? '--'}%`.padEnd(5);
      const status = String(job.status || 'matched').padEnd(9);
      const date = (job.matchedAt || '').slice(0, 10).padEnd(10);
      console.log(`${num} | ${score} | ${status} | ${date} | ${job.company} — ${job.title}`);
    });

    const pickStr = (await rl.question('\nEnter row # to update (or press Enter to exit): ')).trim();
    if (!pickStr) return;

    const pickIdx = Number(pickStr) - 1;
    if (Number.isNaN(pickIdx) || pickIdx < 0 || pickIdx >= jobs.length) {
      console.error('Invalid selection.');
      process.exitCode = 1;
      return;
    }

    const selected = jobs[pickIdx];
    console.log(`\nSelected: ${selected.company} — ${selected.title} (${selected.url || 'no URL'})`);
    if (selected.notes) console.log(`Current notes: ${selected.notes}`);

    const newStatus = (
      await rl.question(`New status (${VALID_STATUSES.join(' / ')}): `)
    )
      .trim()
      .toLowerCase();

    if (!VALID_STATUSES.includes(newStatus)) {
      console.error(`Invalid status "${newStatus}".`);
      process.exitCode = 1;
      return;
    }

    const noteInput = (await rl.question('Notes (press Enter to keep existing): ')).trim();
    const updates = {
      status: newStatus,
      ...(newStatus === 'applied' && !selected.appliedAt
        ? { appliedAt: new Date().toISOString() }
        : {}),
      ...(noteInput ? { notes: noteInput } : {}),
    };

    await storage.updateJobStatus(tenant, selected.jobId, updates);
    console.log(`Updated "${selected.company} — ${selected.title}" to [${newStatus}].`);
  } finally {
    rl.close();
  }
}

runStatusCli();
