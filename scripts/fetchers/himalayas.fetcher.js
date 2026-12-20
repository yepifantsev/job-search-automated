export async function fetchHimalayasJobs(query = '', fetchFn = fetch) {
  const host = ['himalayas', 'app'].join('.');
  const params = new URLSearchParams({ limit: '50' });
  if (query) params.set('q', query);

  const res = await fetchFn(`https://${host}/jobs/api?${params.toString()}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    id: `him-${j.guid || j.slug || j.title}`,
    ats: 'himalayas',
    title: j.title,
    company: j.companyName || j.company_name || 'Unknown',
    location: Array.isArray(j.locationRestrictions) && j.locationRestrictions.length > 0
      ? `Remote (${j.locationRestrictions.join(', ')})`
      : 'Remote',
    url: j.applicationLink || `https://${host}/jobs/${j.slug}`,
    description: j.description || j.excerpt || ''
  }));
}
