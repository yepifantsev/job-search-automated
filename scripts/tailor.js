import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { scoreJobWithGemini } from './core/scorer.js';
import { buildApplicationDocs } from './outputs/documents.js';
import { getStorage } from './storage/index.js';

async function readMultilineDescription(rl) {
  console.log('\nPaste the job description below. Type END on a new line when finished:');
  const lines = [];
  while (true) {
    const line = await rl.question('');
    if (line.trim() === 'END') break;
    lines.push(line);
  }
  return lines.join('\n').trim();
}

async function runTailorCli() {
  const rl = readline.createInterface({ input, output });
  const storage = getStorage();

  try {
    console.log(`Storage mode: ${storage.mode}`);
    const defaultUser = process.argv[2]?.trim() || 'example';
    const userIdInput = (await rl.question(`Tenant userId [${defaultUser}]: `)).trim() || defaultUser;
    const user = await storage.getTenantByUserId(userIdInput);

    if (!user) {
      console.error(`Tenant not found: ${userIdInput}`);
      process.exitCode = 1;
      return;
    }

    const company = (await rl.question('Company name: ')).trim();
    const title = (await rl.question('Job title: ')).trim();
    const url = (await rl.question('Job URL (optional): ')).trim();
    const description = await readMultilineDescription(rl);

    if (!company || !title || !description) {
      console.error('Company, title, and job description are required.');
      process.exitCode = 1;
      return;
    }

    const hash = crypto
      .createHash('sha1')
      .update(`${company.toLowerCase()}|${title.toLowerCase()}|${url}`)
      .digest('hex')
      .slice(0, 10);

    const job = {
      id: `manual-${hash}`,
      ats: 'manual',
      company,
      title,
      url,
      description,
    };

    console.log('\nScoring job with Gemini...');
    const evaluation = await scoreJobWithGemini(job, user.resumeSummary);

    if (evaluation.error) {
      console.error('Scoring failed:', evaluation.error);
      process.exitCode = 1;
      return;
    }

    console.log(`\nMatch Score: ${evaluation.score}%`);
    console.log(`Reason: ${evaluation.reason}`);

    const proceed = (await rl.question('\nGenerate tailored PDFs and log to tracker? [Y/n]: ')).trim().toLowerCase();
    if (proceed === 'n' || proceed === 'no') {
      console.log('Aborted.');
      return;
    }

    console.log('Compiling LaTeX PDFs & scrubbing metadata...');
    const docs = await buildApplicationDocs(user, job);

    if (!docs || (!docs.resumePdf && !docs.coverPdf)) {
      console.error('Document compilation failed. Check the LaTeX error output above.');
      process.exitCode = 1;
      return;
    }

    console.log(`\nOutput directory: ${docs.targetDir}`);
    if (docs.resumePdf) console.log(`Resume PDF:       ${docs.resumePdf}`);
    if (docs.coverPdf) console.log(`Cover Letter PDF: ${docs.coverPdf}`);

    await storage.recordJob(user, {
      jobId: job.id,
      source: 'manual',
      company: job.company,
      title: job.title,
      url: job.url,
      score: evaluation.score,
      reason: evaluation.reason,
      status: 'matched',
      matchedAt: new Date().toISOString(),
    });

    console.log(`Logged to tracker (${storage.mode}).`);
  } finally {
    rl.close();
  }
}

runTailorCli();
