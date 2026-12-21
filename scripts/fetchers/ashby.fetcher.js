export async function fetchAshbyJobs(slug, fetchFn = fetch) {
  const host = ['api', 'ashbyhq', 'com'].join('.');
  const res = await fetchFn(`https://${host}/posting-api/job-board/${slug}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => {
    const rawLocation =
      typeof j.location === 'string' ? j.location : j.location?.name || '';
    const modeTag = j.isRemote
      ? 'Remote'
      : j.workplaceType && !rawLocation.toLowerCase().includes(j.workplaceType.toLowerCase())
        ? j.workplaceType
        : '';
    const location = [rawLocation, modeTag].filter(Boolean).join(' - ');

    return {
      id: `ash-${slug}-${j.id}`,
      ats: 'ashby',
      title: j.title,
      company: slug,
      location,
      url: j.jobUrl,
      description: j.descriptionPlain || '',
    };
  });
}
