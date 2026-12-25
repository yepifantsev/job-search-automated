import { buildApplicationDocs } from './outputs/documents.js';
import { sendDiscordAlert } from './outputs/discord.js';
import { getStorage } from './storage/index.js';

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function fetchJobRecord(tenantId, jobId) {
  const url = `${SUPABASE_URL}/rest/v1/job_records?tenant_id=eq.${encodeURIComponent(tenantId)}&job_id=eq.${encodeURIComponent(jobId)}&limit=1`;
  const res = await fetch(url, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
  });
  if (!res.ok) throw new Error(`Failed to fetch job record (${res.status})`);
  const rows = await res.json();
  return rows?.[0] || null;
}

async function markDocsGenerated(tenantId, jobId) {
  const url = `${SUPABASE_URL}/rest/v1/job_records?tenant_id=eq.${encodeURIComponent(tenantId)}&job_id=eq.${encodeURIComponent(jobId)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ docs_generated: true }),
  });
  if (!res.ok) throw new Error(`Failed to update docs_generated (${res.status})`);
}

async function run() {
  const tenantId = process.env.TENANT_ID?.trim();
  const jobId = process.env.JOB_ID?.trim();

  if (!tenantId || !jobId) {
    throw new Error('TENANT_ID and JOB_ID environment variables are required.');
  }

  const storage = getStorage();
  const tenants = await storage.getActiveTenants();
  const user = tenants.find((t) => String(t.id) === String(tenantId));
  if (!user) throw new Error(`Active tenant not found: ${tenantId}`);

  const record = await fetchJobRecord(tenantId, jobId);
  if (!record) throw new Error(`Job record not found: ${jobId}`);
  if (!record.description) throw new Error(`Job ${jobId} has no saved description for tailoring.`);

  const job = {
    id: record.job_id,
    ats: record.source || 'manual',
    company: record.company,
    title: record.title,
    url: record.url,
    description: record.description,
  };

  console.log(`Building PDFs for ${job.title} at ${job.company} (${user.userId})...`);
  const docs = await buildApplicationDocs(user, job);

  if (!docs || (!docs.resumePdf && !docs.coverPdf)) {
    throw new Error('LaTeX PDF compilation failed.');
  }

  await markDocsGenerated(tenantId, jobId);
  console.log('Updated docs_generated=true in Supabase.');

  await sendDiscordAlert(
    user,
    job,
    { score: record.score ?? 0, reason: record.reason || '' },
    docs
  );
  console.log('Sent PDFs to Discord.');
}

run().catch((err) => {
  console.error('Build docs failed:', err.message);
  process.exitCode = 1;
});
