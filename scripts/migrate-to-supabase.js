import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSupabaseStorage } from './storage/supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

async function sbUpsert(tablePath, body, prefer = 'resolution=merge-duplicates,return=representation') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${tablePath}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: prefer,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Upsert ${tablePath} failed (${res.status}): ${await res.text()}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function migrate() {
  const storage = createSupabaseStorage();
  const userArg = process.argv[2] || 'users/example.json';
  const userPath = path.isAbsolute(userArg) ? userArg : path.join(ROOT, userArg);

  if (!fs.existsSync(userPath)) {
    console.error(`User config not found: ${userPath}`);
    console.error('Usage: node --env-file-if-exists=.env scripts/migrate-to-supabase.js [path/to/user.json]');
    process.exit(1);
  }

  const user = JSON.parse(fs.readFileSync(userPath, 'utf8'));

  console.log(`1. Upserting tenant: ${user.userId} (from ${userArg})...`);
  const webhookUrl = user.discordWebhookSecret
    ? process.env[user.discordWebhookSecret] || null
    : user.discordWebhookUrl || null;

  const [tenantRow] = await sbUpsert('tenants?on_conflict=user_id', {
    user_id: user.userId,
    file_prefix: user.filePrefix || 'Jane_Doe',
    min_score: user.minScore ?? 75,
    resume_summary: user.resumeSummary,
    targets: user.targets || {},
    include_title_keywords: user.includeTitleKeywords || [],
    exclude_title_keywords: user.excludeTitleKeywords || [],
    exclude_keywords: user.excludeKeywords || [],
    allowed_locations: user.allowedLocations || [],
    work_modes: user.workModes || [],
    tailoring_notes: user.tailoringNotes || null,
    discord_webhook_url: webhookUrl,
    is_active: true,
  });

  console.log(`   Tenant UUID: ${tenantRow.id}`);

  const resumeTpl = path.join(ROOT, `templates/${user.userId}/resume.tex`);
  const coverTpl = path.join(ROOT, `templates/${user.userId}/cover-letter.tex`);
  if (fs.existsSync(resumeTpl) && fs.existsSync(coverTpl)) {
    console.log('2. Uploading LaTeX templates...');
    await sbUpsert('tenant_templates?on_conflict=tenant_id', {
      tenant_id: tenantRow.id,
      resume_tex: fs.readFileSync(resumeTpl, 'utf8'),
      cover_letter_tex: fs.readFileSync(coverTpl, 'utf8'),
      updated_at: new Date().toISOString(),
    });
  }

  const seenPath = path.join(ROOT, 'data/seen-jobs.json');
  if (fs.existsSync(seenPath)) {
    const seenData = JSON.parse(fs.readFileSync(seenPath, 'utf8'));
    const ids = seenData[user.userId] || [];
    console.log(`3. Bulk importing ${ids.length} seen job IDs...`);
    await storage.bulkSeedSeenJobs({ id: tenantRow.id }, ids);
  }

  const csvPath = path.join(ROOT, `data/matches-${user.userId}.csv`);
  if (fs.existsSync(csvPath)) {
    const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
    console.log(`4. Importing ${lines.length} matched job rows from CSV...`);
    for (const line of lines) {
      const cols = line.match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g)?.map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')) || [];
      if (!cols[0]) continue;
      await storage.recordJob(
        { id: tenantRow.id },
        {
          jobId: cols[0],
          matchedAt: cols[1] || new Date().toISOString(),
          score: cols[2] ? Number(cols[2]) : null,
          company: cols[3] || '',
          title: cols[4] || '',
          source: cols[5] || 'manual',
          url: cols[6] || null,
          status: cols[7] || 'matched',
        }
      );
    }
  }

  console.log('\nMigration complete! Check your tables in Supabase Table Editor.');
}

migrate();
