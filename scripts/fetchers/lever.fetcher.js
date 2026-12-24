export async function fetchLeverJobs(slug, fetchFn = fetch) {
  const host = ['api', 'lever', 'co'].join('.');
  const res = await fetchFn(`https://${host}/v0/postings/${slug}`);
  if (!res.ok) return [];

  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((j) => {
    const rawLocation = j.categories?.location || j.location?.name || '';
    const wt =
      j.workplaceType && j.workplaceType !== 'unspecified' ? String(j.workplaceType).trim() : '';
    const modeTag = wt && !rawLocation.toLowerCase().includes(wt.toLowerCase()) ? wt : '';
    const location = [rawLocation, modeTag].filter(Boolean).join(' - ');
    const salary =
      j.salaryDescriptionPlain ||
      (j.salaryRange?.min && j.salaryRange?.max
        ? `$${j.salaryRange.min} - $${j.salaryRange.max}`
        : '');

    return {
      id: `lv-${slug}-${j.id}`,
      ats: 'lever',
      title: j.text,
      company: slug,
      location,
      url: j.hostedUrl,
      description: j.descriptionPlain || '',
      salary,
    };
  });
}
