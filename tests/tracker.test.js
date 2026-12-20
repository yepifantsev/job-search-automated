import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { appendMatchesToCsv, appendMatchToCsv } from '../scripts/outputs/tracker.js';

describe('Application Match Tracker (CSV)', () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'job-tracker-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('creates a per-tenant CSV with headers on the first match', async () => {
    const result = await appendMatchToCsv(
      'tenant1',
      {
        id: 'gh-101',
        matchedAt: '2026-12-18T12:00:00.000Z',
        score: 88,
        company: 'Acme Security',
        title: 'Senior Backend Engineer',
        source: 'greenhouse',
        url: 'https://greenhouse.io',
      },
      tempDir
    );

    assert.equal(result.added, 1);
    assert.equal(result.filePath, path.join(tempDir, 'matches-tenant1.csv'));

    const content = await readFile(result.filePath, 'utf8');
    const lines = content.trim().split('\n');

    assert.equal(lines.length, 2);
    assert.equal(
      lines[0],
      'job_id,matched_at,score,company,title,source,url,status,applied_at,notes'
    );
    assert.equal(
      lines[1],
      'gh-101,2026-12-18T12:00:00.000Z,88,Acme Security,Senior Backend Engineer,greenhouse,https://greenhouse.io,matched,,'
    );
  });

  it('properly escapes commas, double quotes, and newlines in fields', async () => {
    await appendMatchToCsv(
      'tenant1',
      {
        id: 'lever-202',
        matchedAt: '2026-12-18T13:00:00.000Z',
        score: 91,
        company: 'Cloud, Inc.',
        title: 'Staff "Platform" Engineer, Security',
        source: 'lever',
        url: 'https://lever.co',
      },
      tempDir
    );

    const content = await readFile(path.join(tempDir, 'matches-tenant1.csv'), 'utf8');
    const lines = content.trim().split('\n');

    assert.equal(
      lines[1],
      'lever-202,2026-12-18T13:00:00.000Z,91,"Cloud, Inc.","Staff ""Platform"" Engineer, Security",lever,https://lever.co,matched,,'
    );
  });

  it('skips duplicate job_ids across subsequent runs and batches', async () => {
    const firstJob = {
      id: 'ashby-303',
      matchedAt: '2026-12-18T14:00:00.000Z',
      score: 82,
      company: 'Orbit Systems',
      title: 'Full-Stack TypeScript Engineer',
      source: 'ashby',
      url: 'https://ashbyhq.com',
    };

    const firstRes = await appendMatchToCsv('tenant1', firstJob, tempDir);
    assert.equal(firstRes.added, 1);

    const secondRes = await appendMatchesToCsv(
      'tenant1',
      [
        firstJob,
        {
          id: 'ashby-304',
          matchedAt: '2026-12-18T15:00:00.000Z',
          score: 79,
          company: 'Orbit Systems',
          title: 'Security Software Engineer',
          source: 'ashby',
          url: 'https://ashbyhq.com',
        },
      ],
      tempDir
    );

    assert.equal(secondRes.added, 1);

    const content = await readFile(path.join(tempDir, 'matches-tenant1.csv'), 'utf8');
    const lines = content.trim().split('\n');
    assert.equal(lines.length, 3);
  });

  it('isolates CSV files per tenant userId', async () => {
    await appendMatchToCsv(
      'tenant1',
      { id: 'job-1', company: 'Alpha', title: 'Engineer', score: 85, source: 'greenhouse', url: 'https://example.com' },
      tempDir
    );
    await appendMatchToCsv(
      'tenant2',
      { id: 'job-1', company: 'Alpha', title: 'Engineer', score: 80, source: 'greenhouse', url: 'https://example.com' },
      tempDir
    );

    const tenant1Csv = await readFile(path.join(tempDir, 'matches-tenant1.csv'), 'utf8');
    const tenant2Csv = await readFile(path.join(tempDir, 'matches-tenant2.csv'), 'utf8');

    assert.equal(tenant1Csv.trim().split('\n').length, 2);
    assert.equal(tenant2Csv.trim().split('\n').length, 2);
  });
});
