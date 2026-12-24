function decodeXml(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? decodeXml(match[1]) : '';
}

export async function fetchTeamtailorJobs(slug, fetchFn = fetch) {
  const baseDomain = ['teamtailor', 'com'].join('.');
  const origin = slug.includes('.') ? `https://${slug}` : `https://${slug}.${baseDomain}`;
  const res = await fetchFn(`${origin}/jobs.rss`, {
    headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
  });
  if (!res.ok) return [];

  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  return items.map((itemXml) => {
    const title = extractTag(itemXml, 'title');
    const url = extractTag(itemXml, 'link');
    const guid = extractTag(itemXml, 'guid') || url.split('/').pop() || title;
    const description = extractTag(itemXml, 'description');

    const locations = [...itemXml.matchAll(/<location>([\s\S]*?)<\/location>/gi)]
      .map((m) => decodeXml(m[1]))
      .filter(Boolean);
    const remoteStatus = extractTag(itemXml, 'remoteStatus');
    const modeTag =
      /fully|remote/i.test(remoteStatus) && !locations.some((l) => /remote/i.test(l))
        ? 'Remote'
        : /hybrid/i.test(remoteStatus)
          ? 'Hybrid'
          : '';
    const location = [...locations, modeTag].filter(Boolean).join(' - ');

    return {
      id: `tt-${slug}-${guid.replace(/[^a-zA-Z0-9_-]/g, '')}`,
      ats: 'teamtailor',
      title,
      company: slug.split('.')[0],
      location,
      url,
      description,
    };
  });
}
