import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getStorage } from '../scripts/storage/index.js';
import { createSupabaseStorage } from '../scripts/storage/supabase.js';

describe('Storage Adapter Factory & Supabase Client', () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    if (originalUrl !== undefined) process.env.SUPABASE_URL = originalUrl;
    else delete process.env.SUPABASE_URL;

    if (originalKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    globalThis.fetch = originalFetch;
  });

  it('defaults to local storage mode when Supabase env vars are absent', () => {
    const storage = getStorage();
    assert.equal(storage.mode, 'local');
  });

  it('switches to supabase storage mode when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set', () => {
    process.env.SUPABASE_URL = 'https://supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';

    const storage = getStorage();
    assert.equal(storage.mode, 'supabase');
  });

  it('maps Supabase tenant rows and nested templates into camelCase domain objects', async () => {
    process.env.SUPABASE_URL = 'https://supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';

    globalThis.fetch = async (url) => {
      assert.match(String(url), /\/rest\/v1\/tenants\?is_active=eq\.true/);
      return new Response(
        JSON.stringify([
          {
            id: 'uuid-123',
            user_id: 'tenant1',
            file_prefix: 'Jane_Doe',
            min_score: 80,
            resume_summary: 'Experienced engineer',
            targets: { greenhouse: ['acme'] },
            include_title_keywords: ['Senior'],
            exclude_title_keywords: ['Intern'],
            exclude_keywords: ['Clearance'],
            discord_webhook_url: 'https://discord.com',
            tenant_templates: {
              resume_tex: '\\documentclass{article}',
              cover_letter_tex: '\\documentclass{letter}',
            },
          },
        ]),
        { status: 200 }
      );
    };

    const storage = createSupabaseStorage();
    const tenants = await storage.getActiveTenants();

    assert.equal(tenants.length, 1);
    assert.equal(tenants[0].userId, 'tenant1');
    assert.equal(tenants[0].filePrefix, 'Jane_Doe');
    assert.equal(tenants[0].minScore, 80);
    assert.equal(tenants[0].templates.resumeTex, '\\documentclass{article}');
  });

  it('paginates getSeenJobIds cleanly across 1000-row PostgREST pages', async () => {
    process.env.SUPABASE_URL = 'https://supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      const isFirstPage = String(url).includes('offset=0');
      const rows = isFirstPage
        ? Array.from({ length: 1000 }, (_, i) => ({ job_id: `job-${i}` }))
        : [{ job_id: 'job-1000' }, { job_id: 'job-1001' }];

      return new Response(JSON.stringify(rows), { status: 200 });
    };

    const storage = createSupabaseStorage();
    const seen = await storage.getSeenJobIds({ id: 'uuid-123' });

    assert.equal(calls.length, 2);
    assert.equal(seen.size, 1002);
    assert.equal(seen.has('job-0'), true);
    assert.equal(seen.has('job-1001'), true);
  });

  it('lists matched jobs with optional status filtering and camelCase mapping', async () => {
    process.env.SUPABASE_URL = 'https://supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';

    let requestedUrl = '';
    globalThis.fetch = async (url) => {
      requestedUrl = String(url);
      return new Response(
        JSON.stringify([
          {
            id: 42,
            job_id: 'manual-abc123',
            source: 'manual',
            company: 'Acme Corp',
            title: 'Senior Full-Stack Engineer',
            url: 'https://example.com',
            score: 92,
            reason: 'Strong Node.js and security match',
            status: 'applied',
            matched_at: '2026-12-20T10:00:00.000Z',
            applied_at: '2026-12-20T12:00:00.000Z',
            notes: 'Submitted via referral',
          },
        ]),
        { status: 200 }
      );
    };

    const storage = createSupabaseStorage();
    const jobs = await storage.listMatchedJobs({ id: 'uuid-123' }, { status: 'applied', limit: 10 });

    assert.match(requestedUrl, /tenant_id=eq\.uuid-123/);
    assert.match(requestedUrl, /status=eq\.applied/);
    assert.match(requestedUrl, /limit=10/);

    assert.equal(jobs.length, 1);
    assert.deepEqual(jobs[0], {
      id: 42,
      jobId: 'manual-abc123',
      source: 'manual',
      company: 'Acme Corp',
      title: 'Senior Full-Stack Engineer',
      url: 'https://example.com',
      score: 92,
      reason: 'Strong Node.js and security match',
      status: 'applied',
      matchedAt: '2026-12-20T10:00:00.000Z',
      appliedAt: '2026-12-20T12:00:00.000Z',
      notes: 'Submitted via referral',
    });
  });

  it('sends a PATCH request with status, applied_at, and notes in updateJobStatus', async () => {
    process.env.SUPABASE_URL = 'https://supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';

    let capturedUrl = '';
    let capturedOptions = null;

    globalThis.fetch = async (url, options) => {
      capturedUrl = String(url);
      capturedOptions = options;
      return new Response(null, { status: 204 });
    };

    const storage = createSupabaseStorage();
    await storage.updateJobStatus(
      { id: 'uuid-123' },
      'manual-abc123',
      {
        status: 'applied',
        appliedAt: '2026-12-20T15:30:00.000Z',
        notes: 'Applied on company portal',
      }
    );

    assert.match(capturedUrl, /\/rest\/v1\/job_records\?tenant_id=eq\.uuid-123&job_id=eq\.manual-abc123/);
    assert.equal(capturedOptions.method, 'PATCH');
    assert.deepEqual(JSON.parse(capturedOptions.body), {
      status: 'applied',
      applied_at: '2026-12-20T15:30:00.000Z',
      notes: 'Applied on company portal',
    });
  });

});
