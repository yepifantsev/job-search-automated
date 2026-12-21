import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendMatchToCsv } from '../outputs/tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_DIR = path.join(__dirname, '../../users');
const TEMPLATES_DIR = path.join(__dirname, '../../templates');
const DATA_DIR = path.join(__dirname, '../../data');
const SEEN_FILE = path.join(DATA_DIR, 'seen-jobs.json');

function loadTemplates(userId) {
  const dir = path.join(TEMPLATES_DIR, userId);
  const resumePath = path.join(dir, 'resume.tex');
  const coverPath = path.join(dir, 'cover-letter.tex');
  if (!fs.existsSync(resumePath) || !fs.existsSync(coverPath)) return null;
  return {
    resumeTex: fs.readFileSync(resumePath, 'utf8'),
    coverLetterTex: fs.readFileSync(coverPath, 'utf8'),
  };
}

export function createLocalStorage() {
  let seenCache = fs.existsSync(SEEN_FILE)
    ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8'))
    : {};

  return {
    mode: 'local',

    async getActiveTenants() {
      const files = fs.readdirSync(USERS_DIR).filter((f) => f.endsWith('.json') && f !== 'example.json');
      return files.map((file) => {
        const user = JSON.parse(fs.readFileSync(path.join(USERS_DIR, file), 'utf8'));
        return {
          ...user,
          filePrefix: user.filePrefix || user.userId,
          allowedLocations: user.allowedLocations || [],
          workModes: user.workModes || [],
          tailoringNotes: user.tailoringNotes || null,
          discordWebhookUrl: user.discordWebhookSecret ? process.env[user.discordWebhookSecret] : user.discordWebhookUrl,
          templates: loadTemplates(user.userId),
        };
      });
    },

    async getTenantByUserId(userId) {
      const filePath = path.join(USERS_DIR, `${userId}.json`);
      if (!fs.existsSync(filePath)) return null;
      const user = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return {
        ...user,
        filePrefix: user.filePrefix || user.userId,
        allowedLocations: user.allowedLocations || [],
        workModes: user.workModes || [],
        tailoringNotes: user.tailoringNotes || null,
        discordWebhookUrl: user.discordWebhookSecret ? process.env[user.discordWebhookSecret] : user.discordWebhookUrl,
        templates: loadTemplates(user.userId),
      };
    },

    async getSeenJobIds(tenant) {
      return new Set(seenCache[tenant.userId] || []);
    },

    async recordJob(tenant, record) {
      if (!seenCache[tenant.userId]) seenCache[tenant.userId] = [];
      if (!seenCache[tenant.userId].includes(record.jobId)) {
        seenCache[tenant.userId].push(record.jobId);
      }
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SEEN_FILE, JSON.stringify(seenCache, null, 2));

      if (record.status === 'matched') {
        await appendMatchToCsv(
          tenant.userId,
          {
            id: record.jobId,
            matchedAt: record.matchedAt || new Date().toISOString(),
            score: record.score,
            company: record.company,
            title: record.title,
            source: record.source,
            url: record.url,
          },
          DATA_DIR
        );
      }
    },

        async listMatchedJobs(tenant, options = {}) {
      const csvPath = path.join(DATA_DIR, `matches-${tenant.userId}.csv`);
      if (!fs.existsSync(csvPath)) return [];

      const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
      const jobs = lines
        .map((line) => {
          const cols =
            line
              .match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g)
              ?.map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')) || [];
          return {
            jobId: cols[0] || '',
            matchedAt: cols[1] || '',
            score: cols[2] ? Number(cols[2]) : null,
            company: cols[3] || '',
            title: cols[4] || '',
            source: cols[5] || '',
            url: cols[6] || '',
            status: cols[7] || 'matched',
            appliedAt: cols[8] || null,
            notes: cols[9] || '',
          };
        })
        .filter((j) => j.jobId && (!options.status || j.status === options.status))
        .reverse();

      return jobs.slice(0, options.limit || 25);
    },

    async updateJobStatus(tenant, jobId, updates) {
      const csvPath = path.join(DATA_DIR, `matches-${tenant.userId}.csv`);
      if (!fs.existsSync(csvPath)) return;

      const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean);
      const header = lines[0];
      const updatedLines = [header];

      const escapeCsv = (val) => {
        const s = String(val ?? '');
        return s.includes(',') || s.includes('"') || s.includes('\n')
          ? `"${s.replace(/"/g, '""')}"`
          : s;
      };

      for (let i = 1; i < lines.length; i++) {
        const cols =
          lines[i]
            .match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g)
            ?.map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')) || [];
        if (cols[0] === jobId) {
          cols[7] = updates.status ?? cols[7];
          if (updates.appliedAt !== undefined) cols[8] = updates.appliedAt || '';
          if (updates.notes !== undefined) cols[9] = updates.notes || '';
        }
        updatedLines.push(cols.map(escapeCsv).join(','));
      }

      fs.writeFileSync(csvPath, `${updatedLines.join('\n')}\n`, 'utf8');
    },

  };
}
