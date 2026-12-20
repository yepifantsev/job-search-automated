export async function fetchAshbyJobs(slug, fetchFn = fetch) {
  const host = ['api', 'ashbyhq', 'com'].join('.');
  const res = await fetchFn(`https://${host}/posting-api/job-board/${slug}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    id: `ash-${slug}-${j.id}`,
    ats: 'ashby',
    title: j.title,
    company: slug,
    location: j.location?.name || '',
    url: j.jobUrl,
    description: j.descriptionPlain || ''
  }));
}
