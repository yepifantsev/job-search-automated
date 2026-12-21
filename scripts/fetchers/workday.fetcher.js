/**
 * Workday career portals require three pieces of routing info:
 * - the tenant slug, 
 * - the Workday shard (wd1, wd5, etc.),
 * - and the career site path
 * A clean string format "tenant|wdX|sitePath"
 */
function parseWorkdaySlug(slug) {
  const parts = String(slug || '').split('|').map((s) => s.trim());
  if (parts.length < 3 || parts.length > 4) return null;

  const [tenant, shard, site, query = ''] = parts;
  if (!tenant || !shard || !site) return null;

  return { tenant, shard, site, query };
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchWorkdayJobs(slug, fetchFn = fetch, options = {}) {
  const parsed = parseWorkdaySlug(slug);
  if (!parsed) {
    console.warn(`Invalid Workday slug "${slug}". Expected format: "tenant|wdX|site" or "tenant|wdX|site|searchText"`);
    return [];
  }

  const { tenant, shard, site, query } = parsed;
  const searchText = options.searchText ?? (query || 'software engineer');
  const host = `${tenant}.${shard}.myworkdayjobs.com`;
  const baseApi = `https://${host}/wday/cxs/${tenant}/${site}`;

  const listRes = await fetchFn(`${baseApi}/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      appliedFacets: {},
      limit: 20,
      offset: 0,
      searchText,
    }),
  });

  if (!listRes.ok) {
    console.warn(`Workday list fetch failed for ${slug} (${listRes.status})`);
    return [];
  }

  const listData = await listRes.json();
  const postings = listData.jobPostings || [];
  const results = [];

  for (const item of postings) {
    const externalPath = item.externalPath;
    if (!externalPath) continue;

    let description = '';
    let location = item.locationsText || '';

    try {
      const detailRes = await fetchFn(`${baseApi}${externalPath}`, {
        headers: { Accept: 'application/json' },
      });
      if (detailRes.ok) {
        const detailData = await detailRes.json();
        const info = detailData.jobPostingInfo || {};
        description = stripHtml(info.jobDescription || '');
        if (info.location) location = info.location;
      }
    } catch {
      // Fall back to listing metadata if detail request fails
    }

    const reqId = item.bulletFields?.[0] || externalPath.split('/').pop();
    results.push({
      id: `wd-${tenant}-${reqId}`,
      ats: 'workday',
      title: item.title || '',
      company: tenant.toUpperCase(),
      location,
      url: `https://${host}/en-US/${site}${externalPath}`,
      description,
    });
  }

  return results;
}
