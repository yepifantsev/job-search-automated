/**
 * Parses a Workday career site URL or pipe-delimited slug + search query
 * into the canonical "tenant|wdX|site|searchText" format.
 */
export function buildWorkdaySlug(urlOrSlug, searchText = '') {
  const raw = String(urlOrSlug || '').trim();
  const query = String(searchText || '').trim();
  if (!raw) return null;

  // Already in pipe-delimited format: tenant|wdX|site or tenant|wdX|site|query
  if (raw.includes('|')) {
    const parts = raw.split('|').map((p) => p.trim());
    if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const effectiveQuery = query || parts[3] || '';
    return effectiveQuery
      ? `${parts[0]}|${parts[1]}|${parts[2]}|${effectiveQuery}`
      : `${parts[0]}|${parts[1]}|${parts[2]}`;
  }

  // Parse full URL: https://<tenant>.<wdX>.myworkdayjobs.com[/en-US]/<site>[/...]
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const hostMatch = parsed.hostname.match(/^([^.]+)\.(wd\d+)\.myworkdayjobs\.com$/i);
    if (!hostMatch) return null;

    const tenant = hostMatch[1].toLowerCase();
    const shard = hostMatch[2].toLowerCase();

    // Strip optional locale segment like /en-US
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .filter((seg) => !/^[a-z]{2}-[A-Z]{2}$/i.test(seg));

    const site = segments[0];
    if (!site) return null;

    return query ? `${tenant}|${shard}|${site}|${query}` : `${tenant}|${shard}|${site}`;
  } catch {
    return null;
  }
}

export function formatWorkdayDisplay(slug) {
  const [tenant = '', shard = '', site = '', query = ''] = String(slug || '').split('|');
  const domain = ['myworkdayjobs', 'com'].join('.');
  return {
    tenant,
    shard,
    site,
    query: query || 'software engineer (default)',
    url: tenant && shard && site ? `https://${tenant}.${shard}.${domain}/${site}` : '',
  };
}
