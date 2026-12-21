function stripHtml(html) {
  return String(html || '')
    .replace(/<p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x2F;|&#47;/gi, '/')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function parseHnHeader(text) {
  const firstLine = text.split('\n')[0] || '';
  const parts = firstLine
    .split('|')
    .map((p) => p.replace(/\(\s*https?:\/\/[^)]+\)/gi, '').trim())
    .filter(Boolean);

  const company = (parts[0] || 'HN Startup').slice(0, 60);
  const rest = parts.slice(1);
  const location =
    rest.find((p) => /remote|onsite|hybrid|usa|us|fl|az|ny|ca|sf/i.test(p)) ||
    'Remote / See Post';
  const rawTitle =
    rest.find((p) =>
      /engineer|developer|architect|owner|lead|security|full.?stack|backend|frontend/i.test(p)
    ) || 'Software Engineer (HN Who is Hiring)';
  const title = rawTitle.replace(/^\/\^?|\$?\/[gimuy]*$/g, '').trim() || 'Software Engineer';

  return { company, title, location };
}

export async function fetchHnJobs(slug = 'whoishiring', fetchFn = fetch) {
  const algoliaHost = ['hn', 'algolia', 'com'].join('.');
  const hnHost = ['news', 'ycombinator', 'com'].join('.');
  const query = encodeURIComponent('Ask HN: Who is hiring');
  const searchUrl = `https://${algoliaHost}/api/v1/search_by_date?query=${query}&tags=story,author_whoishiring&hitsPerPage=1`;

  const searchRes = await fetchFn(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`HN search HTTP ${searchRes.status}`);
  }
  const searchData = await searchRes.json();

  const latestThread = searchData.hits?.[0];
  if (!latestThread?.objectID) return [];

  const itemUrl = `https://${algoliaHost}/api/v1/items/${latestThread.objectID}`;
  const itemRes = await fetchFn(itemUrl);
  if (!itemRes.ok) {
    throw new Error(`HN thread HTTP ${itemRes.status}`);
  }
  const itemData = await itemRes.json();

  const normalizedSlug = String(slug || '').trim().toLowerCase();
  const keywords =
    normalizedSlug && normalizedSlug !== 'whoishiring'
      ? normalizedSlug.split(',').map((k) => k.trim()).filter(Boolean)
      : [];
  const results = [];

  for (const child of itemData.children || []) {
    if (!child.text || child.deleted || child.dead) continue;

    const cleanText = stripHtml(child.text);
    const lowerText = cleanText.toLowerCase();
    if (keywords.length > 0 && !keywords.some((kw) => lowerText.includes(kw))) continue;

    const { company, title, location } = parseHnHeader(cleanText);
    results.push({
      id: `hn-${child.id}`,
      ats: 'hn',
      title,
      company,
      location,
      url: `https://${hnHost}/item?id=${child.id}`,
      description: cleanText,
    });
  }

  return results;
}
