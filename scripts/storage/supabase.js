const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function headers(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function sbFetch(path, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${path}`;
  const res = await fetch(url, {
    ...options,
    headers: headers(options.headers),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase API ${options.method || 'GET'} ${path} failed (${res.status}): ${body}`);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function createSupabaseStorage() {
  return {
    mode: 'supabase',

    async getActiveTenants() {
      const rows = await sbFetch(
        'tenants?is_active=eq.true&select=*,tenant_templates(resume_tex,cover_letter_tex)'
      );

      return (rows || []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        filePrefix: row.file_prefix,
        minScore: row.min_score,
        resumeSummary: row.resume_summary,
        targets: row.targets || {},
        includeTitleKeywords: row.include_title_keywords || [],
        excludeTitleKeywords: row.exclude_title_keywords || [],
        excludeKeywords: row.exclude_keywords || [],
        allowedLocations: row.allowed_locations || [],
        workModes: row.work_modes || [],
        tailoringNotes: row.tailoring_notes || null,
        discordWebhookUrl: row.discord_webhook_url,
        templates: row.tenant_templates
          ? {
              resumeTex: row.tenant_templates.resume_tex,
              coverLetterTex: row.tenant_templates.cover_letter_tex,
            }
          : null,
      }));
    },

    async getTenantByUserId(userId) {
      const rows = await sbFetch(
        `tenants?user_id=eq.${encodeURIComponent(userId)}&select=*,tenant_templates(resume_tex,cover_letter_tex)&limit=1`
      );
      if (!rows || rows.length === 0) return null;
      const row = rows[0];
      return {
        id: row.id,
        userId: row.user_id,
        filePrefix: row.file_prefix,
        minScore: row.min_score,
        resumeSummary: row.resume_summary,
        targets: row.targets || {},
        includeTitleKeywords: row.include_title_keywords || [],
        excludeTitleKeywords: row.exclude_title_keywords || [],
        excludeKeywords: row.exclude_keywords || [],
        allowedLocations: row.allowed_locations || [],
        workModes: row.work_modes || [],
        tailoringNotes: row.tailoring_notes || null,
        discordWebhookUrl: row.discord_webhook_url,
        templates: row.tenant_templates
          ? {
              resumeTex: row.tenant_templates.resume_tex,
              coverLetterTex: row.tenant_templates.cover_letter_tex,
            }
          : null,
      };
    },

    async getSeenJobIds(tenant) {
      // PostgREST caps single responses at 1,000 rows by default; paginate cleanly
      const seen = new Set();
      const pageSize = 1000;
      let offset = 0;

      while (true) {
        const rows = await sbFetch(
          `job_records?tenant_id=eq.${tenant.id}&select=job_id&order=id.asc&limit=${pageSize}&offset=${offset}`
        );
        if (!rows || rows.length === 0) break;
        for (const r of rows) seen.add(r.job_id);
        if (rows.length < pageSize) break;
        offset += pageSize;
      }

      return seen;
    },

    async recordJob(tenant, record) {
      const payload = {
        tenant_id: tenant.id,
        job_id: String(record.jobId),
        source: record.source || 'unknown',
        company: record.company || '',
        title: record.title || '',
        url: record.url || null,
        score: record.score ?? null,
        salary: record.salary ?? null,
        reason: record.reason || null,
        status: record.status || 'seen',
        matched_at: record.matchedAt || null,
        docs_generated: Boolean(record.docsGenerated),
        description: record.description ?? null,
      };

      await sbFetch('job_records?on_conflict=tenant_id,job_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(payload),
      });
    },

    async bulkSeedSeenJobs(tenant, jobIds) {
      const uniqueIds = [...new Set(jobIds.map(String))];
      const chunkSize = 500;

      for (let i = 0; i < uniqueIds.length; i += chunkSize) {
        const chunk = uniqueIds.slice(i, i + chunkSize).map((jobId) => ({
          tenant_id: tenant.id,
          job_id: jobId,
          source: 'seed',
          company: '',
          title: '',
          status: 'seen',
        }));

        await sbFetch('job_records?on_conflict=tenant_id,job_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify(chunk),
        });
      }

      return uniqueIds.length;
    },

    async listMatchedJobs(tenant, options = {}) {
      const limit = options.limit || 25;
      const statusFilter = options.status
        ? `status=eq.${encodeURIComponent(options.status)}`
        : 'status=neq.seen';

      const rows = await sbFetch(
        `job_records?tenant_id=eq.${tenant.id}&${statusFilter}&order=matched_at.desc.nullslast,id.desc&limit=${limit}`
      );

      return (rows || []).map((r) => ({
        id: r.id,
        jobId: r.job_id,
        source: r.source,
        company: r.company,
        title: r.title,
        url: r.url,
        score: r.score,
        reason: r.reason,
        status: r.status,
        matchedAt: r.matched_at,
        appliedAt: r.applied_at,
        notes: r.notes || '',
      }));
    },

    async updateJobStatus(tenant, jobId, updates) {
      const payload = {
        status: updates.status,
      };
      if (updates.appliedAt !== undefined) payload.applied_at = updates.appliedAt;
      if (updates.notes !== undefined) payload.notes = updates.notes;

      await sbFetch(
        `job_records?tenant_id=eq.${tenant.id}&job_id=eq.${encodeURIComponent(jobId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(payload),
        }
      );
    },

  };
}
