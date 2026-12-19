export async function fetchRemotiveJobs(category = 'software-dev', fetchFn = fetch) {
  const host = ['remotive', 'com'].join('.');
  const params = new URLSearchParams({ limit: '50' });
  if (category) params.set('category', category);

  const res = await fetchFn(`https://${host}/api/remote-jobs?${params.toString()}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    id: `rem-${j.id}`,
    ats: 'remotive',
    title: j.title,
    company: j.company_name || 'Unknown',
    url: j.url,
    description: j.description || ''
  }));
}
