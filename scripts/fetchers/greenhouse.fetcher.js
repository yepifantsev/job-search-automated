export async function fetchGreenhouseJobs(slug, fetchFn = fetch) {
  const host = ['boards-api', 'greenhouse', 'io'].join('.');
  const res = await fetchFn(`https://${host}/v1/boards/${slug}/jobs?content=true`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    id: `gh-${slug}-${j.id}`,
    ats: 'greenhouse',
    title: j.title,
    company: slug,
    location: j.location?.name || '',
    url: j.absolute_url,
    description: j.content || ''
  }));
}
