/**
 * Workday career portals require three pieces of routing info:
 * - the tenant slug,
 * - the Workday shard (wd1, wd5, etc.),
 * - and the career site path
 * A clean string format "tenant|wdX|sitePath" or "tenant|wdX|sitePath|searchText"
 */
function parseWorkdaySlug(slug) {
  const parts = String(slug || '').split('|').map((s) => s.trim());
  if (parts.length < 3 || parts.length > 4) return null;

  const [tenant, shard, site, query = ''] = parts;
  if (!tenant || !shard || !site) return null;

  return { tenant, shard, site, query };
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Safari/605.1.15';

function buildWorkdayHeaders(origin, site, { isPost = false, session = null } = {}) {
  const headers = {
    Accept: 'application/json',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: origin,
    Referer: `${origin}/${site}`,
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'User-Agent': USER_AGENT,
  };
  if (isPost) {
    headers['Content-Type'] = 'application/json';
  }
  if (session?.cookieHeader) {
    headers.Cookie = session.cookieHeader;
  }
  if (session?.csrfToken) {
    headers['X-Calypso-Csrf-Token'] = session.csrfToken;
  }
  return headers;
}

const hostLastRequest = new Map();
const sessionCache = new Map();
const DEFAULT_MIN_HOST_GAP_MS = 900;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function throttleHost(host, minGapMs = DEFAULT_MIN_HOST_GAP_MS) {
  if (minGapMs <= 0) return;
  const now = Date.now();
  const last = hostLastRequest.get(host) ?? 0;
  const jitter = Math.floor(Math.random() * 1200);
  const waitMs = Math.max(0, last + minGapMs + jitter - now);
  if (waitMs > 0) await sleep(waitMs);
  hostLastRequest.set(host, Date.now());
}

async function initWorkdaySession(origin, site, { fetchFn = fetch, minGapMs = DEFAULT_MIN_HOST_GAP_MS } = {}) {
  const { host } = new URL(origin);
  await throttleHost(host, minGapMs);

  const res = await sendWorkdayRequest(`${origin}/${site}`, {
    method: 'GET',
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'User-Agent': USER_AGENT,
    },
  }, fetchFn);

  const setCookies =
    typeof res.headers?.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers?.get?.('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];

  const cookiePairs = setCookies.map((c) => c.split(';')[0].trim()).filter(Boolean);
  const csrfEntry = cookiePairs.find((c) => c.startsWith('CALYPSO_CSRF_TOKEN='));
  const csrfToken = csrfEntry ? decodeURIComponent(csrfEntry.slice('CALYPSO_CSRF_TOKEN='.length)) : '';

  return {
    cookieHeader: cookiePairs.join('; '),
    csrfToken,
  };
}

async function getWorkdaySession(origin, site, { fetchFn = fetch, minGapMs = DEFAULT_MIN_HOST_GAP_MS, forceRefresh = false } = {}) {
  const cacheKey = `${origin}/${site}`;
  if (!forceRefresh && sessionCache.has(cacheKey)) {
    return sessionCache.get(cacheKey);
  }

  try {
    const session = await initWorkdaySession(origin, site, { fetchFn, minGapMs });
    sessionCache.set(cacheKey, session);
    return session;
  } catch {
    return null;
  }
}

async function fetchWorkdayJson(
  url,
  buildReqOptions,
  { fetchFn = fetch, maxRetries = 3, minGapMs = DEFAULT_MIN_HOST_GAP_MS, origin = '', site = '', warmSession = false } = {}
) {
  const { host } = new URL(url);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const session =
      warmSession && origin && site
        ? await getWorkdaySession(origin, site, { fetchFn, minGapMs, forceRefresh: attempt > 0 })
        : null;

    await throttleHost(host, minGapMs);

    const res = await sendWorkdayRequest(url, buildReqOptions(session), fetchFn);
    if (res.ok) return res.json();

    const retryable = res.status === 429 || res.status === 503;
    if (!retryable || attempt === maxRetries) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }

    const retryAfterSec = Number(res.headers?.get?.('retry-after'));
    const backoffMs =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? retryAfterSec * 1000
        : 4000 * Math.pow(2, attempt) + Math.floor(Math.random() * 1500);

    await sleep(backoffMs);
  }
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
  const limit = options.limit ?? 20;
  const isLiveFetch = fetchFn === fetch;
  const minGapMs = options.throttleMs ?? (isLiveFetch ? DEFAULT_MIN_HOST_GAP_MS : 0);
  const maxRetries = options.maxRetries ?? (isLiveFetch ? 3 : 0);
  const warmSession = options.warmSession ?? isLiveFetch;

  const host = `${tenant}.${shard}.myworkdayjobs.com`;
  const origin = `https://${host}`;
  const baseApi = `${origin}/wday/cxs/${tenant}/${site}`;
  const listUrl = `${baseApi}/jobs`;
  const payload = {
    appliedFacets: {},
    limit,
    offset: 0,
    searchText,
  };

  let listData;
  try {
    listData = await fetchWorkdayJson(
      listUrl,
      (session) => ({
        method: 'POST',
        headers: buildWorkdayHeaders(origin, site, { isPost: true, session }),
        body: JSON.stringify(payload),
      }),
      { fetchFn, maxRetries, minGapMs, origin, site, warmSession }
    );
  } catch (err) {
    console.warn(`Workday list fetch failed for ${slug} (${err.status ?? err.message})`);
    return [];
  }

  const postings = listData.jobPostings || [];
  const results = [];

  for (const item of postings) {
    const externalPath = item.externalPath;
    if (!externalPath) continue;

    const reqId = item.bulletFields?.[0] || externalPath.split('/').pop();
    const jobId = `wd-${tenant}-${reqId}`;
    let description = '';
    let location = item.locationsText || '';

    if (!options.seenIds?.has(jobId)) {
      const detailUrl = `${baseApi}${externalPath}`;
      try {
        const detailData = await fetchWorkdayJson(
          detailUrl,
          (session) => ({
            method: 'GET',
            headers: buildWorkdayHeaders(origin, site, { isPost: false, session }),
          }),
          { fetchFn, maxRetries: 0, minGapMs, origin, site, warmSession }
        );
        const info = detailData.jobPostingInfo || {};
        description = stripHtml(info.jobDescription || '');
        if (info.location) location = info.location;
      } catch {
        // Fall back to listing metadata if detail request fails
      }
    }

    results.push({
      id: jobId,
      ats: 'workday',
      title: item.title || '',
      company: tenant.toUpperCase(),
      location,
      url: `${origin}/en-US/${site}${externalPath}`,
      description,
    });
  }

  return results;
}

export function sendWorkdayRequest(url, reqOptions = {}, fetchFn = fetch) {
  const rawProxy = fetchFn === fetch ? String(process.env.WORKDAY_PROXY_URL || '').trim() : '';
  const proxySecret = String(process.env.WORKDAY_PROXY_SECRET || '').trim();

  if (!rawProxy) {
    return fetchFn(url, reqOptions);
  }

  const proxyUrl = /^https?:\/\//i.test(rawProxy) ? rawProxy : `https://${rawProxy}`;

  return fetchFn(proxyUrl, {
    ...reqOptions,
    headers: {
      ...(reqOptions.headers || {}),
      'x-target-url': url,
      'x-proxy-secret': proxySecret,
    },
  });
}
