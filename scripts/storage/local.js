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
  };
}
