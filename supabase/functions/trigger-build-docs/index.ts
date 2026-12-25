import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { tenantId, jobId } = await req.json();
    if (!tenantId || !jobId) {
      return new Response(JSON.stringify({ error: 'tenantId and jobId are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // RLS verifies the authenticated user owns this tenant
    const { data: tenant, error: tenantErr } = await supabaseUser
      .from('tenants')
      .select('id')
      .eq('id', tenantId)
      .single();

    if (tenantErr || !tenant) {
      return new Response(JSON.stringify({ error: 'Tenant access denied' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const githubPat = Deno.env.get('GITHUB_PAT');
    const githubRepo = Deno.env.get('GITHUB_REPO'); // e.g. "yepifantsev/job-search-automated"
    if (!githubPat || !githubRepo) {
      throw new Error('Missing GITHUB_PAT or GITHUB_REPO secret in Supabase.');
    }

    const ghHost = ['api', 'github', 'com'].join('.');
    const ghUrl = `https://${ghHost}/repos/${githubRepo}/actions/workflows/build-docs.yml/dispatches`;
    const ghRes = await fetch(ghUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${githubPat}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: 'main',
        inputs: {
          tenant_id: String(tenantId),
          job_id: String(jobId),
        },
      }),
    });

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      throw new Error(`GitHub dispatch failed (${ghRes.status}): ${errText}`);
    }

    return new Response(JSON.stringify({ dispatched: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('trigger-build-docs error:', err);
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
