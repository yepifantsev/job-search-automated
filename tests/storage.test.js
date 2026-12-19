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
});
