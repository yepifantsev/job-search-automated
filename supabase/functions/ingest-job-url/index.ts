import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const TRACKING_PARAMS = new Set([
  'jobsite', 'utm_source', 'utm_medium', 'utm_campaign',
  'utm_term', 'utm_content', 'gh_src', 'lever-source', 'ref', 'source',
]);

function normalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  for (const key of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }
  return parsed.toString();
}

async function sha1Short(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 10);
}

function decodeHtmlEntities(str: string): string {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function findJobPostingJsonLd(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJobPostingJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const types = Array.isArray(obj['@type']) ? obj['@type'] : [obj['@type']];
  if (types.includes('JobPosting')) return obj;
  if (obj['@graph']) return findJobPostingJsonLd(obj['@graph']);
  return null;
}

function formatJsonLdSalary(baseSalary: unknown): string | null {
  if (!baseSalary) return null;
  if (typeof baseSalary === 'string') return baseSalary;
  const obj = baseSalary as Record<string, unknown>;
  const val = (obj.value || obj) as Record<string, unknown>;
  const min = val.minValue ?? val.value;
  const max = val.maxValue;
  if (!min && !max) return null;
  const fmt = (n: unknown) => (Number(n) >= 1000 ? `$${Math.round(Number(n) / 1000)}k` : `$${n}`);
  if (min && max && min !== max) return `${fmt(min)}–${fmt(max)}`;
  return fmt(min || max);
}

function extractFromJsonLd(html: string) {
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const jp = findJobPostingJsonLd(parsed);
      if (!jp) continue;
      const org = jp.hiringOrganization as Record<string, unknown> | string | undefined;
      const company = typeof org === 'string' ? org : String(org?.name || '');
      return {
        title: decodeHtmlEntities(String(jp.title || '')).trim(),
        company: decodeHtmlEntities(company).trim(),
        salary: formatJsonLdSalary(jp.baseSalary),
        description: htmlToPlainText(String(jp.description || '')),
      };
    } catch {
      // skip invalid JSON-LD
    }
  }
  return null;
}

function findNextDataJob(node: unknown): Record<string, string | null> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNextDataJob(item);
      if (found) return found;
    }
    return null;
  }

  const obj = node as Record<string, unknown>;
  const title = obj.title || obj.jobTitle || obj.name;
  const descObj = obj.description as Record<string, unknown> | string | undefined;
  const rawDesc =
    obj.descriptionHtml ||
    (typeof descObj === 'object' ? descObj?.body : descObj) ||
    '';

  if (typeof title === 'string' && typeof rawDesc === 'string' && rawDesc.length > 250) {
    const companyObj = obj.company as Record<string, unknown> | undefined;
    const orgObj = obj.organization as Record<string, unknown> | undefined;
    const company = obj.companyName || companyObj?.name || orgObj?.name || obj.boardName || '';

    return {
      title: decodeHtmlEntities(title).trim(),
      company: decodeHtmlEntities(String(company)).trim(),
      salary: null,
      description: htmlToPlainText(rawDesc),
    };
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = findNextDataJob(val);
      if (found) return found;
    }
  }
  return null;
}

function extractFromNextData(html: string) {
  const match = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return findNextDataJob(JSON.parse(match[1].trim()));
  } catch {
    return null;
  }
}

async function callGeminiJson(apiKey: string, prompt: string) {
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const endpoint = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return JSON.parse(text);
    }
    if ((res.status === 503 || res.status === 429) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
      continue;
    }
    throw new Error(`Gemini error (${res.status})`);
  }
}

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

    const { url: rawUrl, tenantId } = await req.json();
    if (!rawUrl || !tenantId) {
      return new Response(JSON.stringify({ error: 'url and tenantId are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: tenant, error: tenantErr } = await supabaseUser
      .from('tenants')
      .select('id, resume_summary, min_score')
      .eq('id', tenantId)
      .single();

    if (tenantErr || !tenant) {
      return new Response(JSON.stringify({ error: 'Tenant access denied' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanUrl = normalizeUrl(rawUrl.trim());
    const pageRes = await fetch(cleanUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Upgrade-Insecure-Requests': '1',
      },
    });

    if (!pageRes.ok) {
      throw new Error(`Failed to fetch job URL (HTTP ${pageRes.status})`);
    }

    const html = await pageRes.text();
    const geminiKey = Deno.env.get('GEMINI_API_KEY')!;
    let extracted = extractFromJsonLd(html) || extractFromNextData(html);

    if (
      !extracted ||
      !extracted.title ||
      !extracted.company ||
      (extracted.description?.length ?? 0) < 150
    ) {
      const plainText = htmlToPlainText(html);
      extracted = await callGeminiJson(
        geminiKey,
        `Extract structured job fields from this posting. Return ONLY JSON:
        {"company":"...","title":"...","salary":"$150k-$190k or null","description":"Full clean description"}
        URL: ${cleanUrl}
        Text: ${plainText.slice(0, 14000)}`
      );
    }

    const evalResult = await callGeminiJson(
      geminiKey,
      `Compare this candidate profile to the job description. Return ONLY valid JSON: {"score": number (0-100), "reason": "one short plain sentence without em-dashes"}.
      
      Scoring Rules:
      - Focus strictly on required technical skills, programming languages, frameworks, cloud/security architecture, and core engineering responsibilities.
      - Compare the required skills list directly against the candidate's demonstrated technical stack and experience.
      - Completely ignore Equal Opportunity Employer (EEO) statements, legal disclaimers, benefits text, and generic HR boilerplate.

      Candidate: ${tenant.resume_summary}
      Job Title: ${extracted.title} at ${extracted.company}
      Description: ${String(extracted.description || '').slice(0, 4000)}`
    );

    const jobId = `manual-${await sha1Short(cleanUrl)}`;
    const score = Number(evalResult.score) || 0;
    const reason = String(evalResult.reason || '').replace(/—/g, ', ');
    const minScore = Number(tenant.min_score ?? 0);
    const isMatch = score >= minScore;
    const status = isMatch ? 'matched' : 'seen';

    const { data: savedRow, error: upsertErr } = await supabaseUser
      .from('job_records')
      .upsert(
        {
          tenant_id: tenant.id,
          job_id: jobId,
          source: 'manual',
          company: extracted.company,
          title: extracted.title,
          url: cleanUrl,
          score,
          salary: extracted.salary || null,
          reason,
          status,
          matched_at: isMatch ? new Date().toISOString() : null,
          docs_generated: false,
          description: extracted.description,
        },
        { onConflict: 'tenant_id,job_id' }
      )
      .select()
      .single();

    if (upsertErr) throw upsertErr;

    return new Response(JSON.stringify({ job: savedRow, matched: isMatch, minScore }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
