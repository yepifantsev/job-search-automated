function stripHtml(html) {
  return String(html || '')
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

export async function fetchBambooHrJobs(slug, fetchFn = fetch, options = {}) {
  const host = `${slug}.${['bamboohr', 'com'].join('.')}`;
  const origin = `https://${host}`;
  const listRes = await fetchFn(`${origin}/careers/list`, {
    headers: { Accept: 'application/json' },
  });
  if (!listRes.ok) return [];

  const listData = await listRes.json();
  const postings = listData.result || listData.jobs || [];
  const results = [];

  for (const item of postings) {
    const jobId = `bhr-${slug}-${item.id}`;
    const cityState = [item.location?.city, item.location?.state].filter(Boolean).join(', ');
    const modeTag =
      item.isRemote || String(item.locationType || '').toLowerCase() === 'remote' ? 'Remote' : '';
    const location = [cityState || item.location?.name || '', modeTag].filter(Boolean).join(' - ');

    let description = '';
    if (!options.seenIds?.has(jobId)) {
      try {
        const detailRes = await fetchFn(`${origin}/careers/${item.id}/detail`, {
          headers: { Accept: 'application/json' },
        });
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          const rawDesc =
            detailData.result?.jobOpening?.description ||
            detailData.jobOpening?.description ||
            detailData.description ||
            '';
          description = stripHtml(rawDesc);
        }
      } catch {
        // Fall back to empty description if detail endpoint is unavailable
      }
    }

    results.push({
      id: jobId,
      ats: 'bamboohr',
      title: item.jobOpeningName || item.title || '',
      company: slug,
      location,
      url: `${origin}/careers/${item.id}`,
      description,
    });
  }

  return results;
}
