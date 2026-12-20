export async function fetchLeverJobs(slug, fetchFn = fetch) {
  const host = ['api', 'lever', 'co'].join('.');
  const res = await fetchFn(`https://${host}/v0/postings/${slug}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((j) => ({
    id: `lv-${slug}-${j.id}`,
    ats: 'lever',
    title: j.text,
    company: slug,
    location: j.location?.name || '',
    url: j.hostedUrl,
    description: j.descriptionPlain || ''
  }));
}
