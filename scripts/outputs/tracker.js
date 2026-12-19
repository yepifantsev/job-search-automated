import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CSV_HEADERS = [
  'job_id',
  'matched_at',
  'score',
  'company',
  'title',
  'source',
  'url',
  'status',
  'applied_at',
  'notes',
];

function escapeCsvField(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export async function appendMatchesToCsv(userId, matches, dataDir = 'data') {
  if (!matches || matches.length === 0) return { added: 0, filePath: null };

  await mkdir(dataDir, { recursive: true });
  const filePath = path.join(dataDir, `matches-${userId}.csv`);

  let existingContent = '';
  try {
    existingContent = await readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const existingIds = new Set();
  const lines = existingContent.split(/\r?\n/).filter(Boolean);

  if (lines.length > 0) {
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols[0]) existingIds.add(cols[0]);
    }
  }

  const newRows = [];
  const nowIso = new Date().toISOString();

  for (const job of matches) {
    const id = String(job.id);
    if (existingIds.has(id)) continue;
    existingIds.add(id);

    const row = [
      id,
      job.matchedAt || nowIso,
      job.score ?? '',
      job.company ?? '',
      job.title ?? '',
      job.source ?? '',
      job.url ?? '',
      'matched',
      '',
      '',
    ].map(escapeCsvField);

    newRows.push(row.join(','));
  }

  if (newRows.length === 0) {
    return { added: 0, filePath };
  }

  const outputLines =
    lines.length === 0
      ? [CSV_HEADERS.join(','), ...newRows]
      : [...lines, ...newRows];

  await writeFile(filePath, `${outputLines.join('\n')}\n`, 'utf8');
  return { added: newRows.length, filePath };
}

export async function appendMatchToCsv(userId, job, dataDir = 'data') {
  return appendMatchesToCsv(userId, [job], dataDir);
}
