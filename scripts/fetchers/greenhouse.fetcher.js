export async function fetchGreenhouseJobs(slug, fetchFn = fetch) {
  const host = ['boards-api', 'greenhouse', 'io'].join('.');
  const res = await fetchFn(`https://${host}/v1/boards/${slug}/jobs?content=true`);
  if (!res.ok) return [];

  const data = await res.json();
  return (data.jobs || []).map((j) => {
    const rawLocation = j.location?.name || '';
    const workplaceMeta = (j.metadata || []).find((m) =>
      /workplace|location\s*type|remote/i.test(m.name || '')
    )?.value;
    const metaStr = Array.isArray(workplaceMeta)
      ? workplaceMeta.join(', ')
      : String(workplaceMeta || '').trim();
    const modeTag =
      metaStr && !rawLocation.toLowerCase().includes(metaStr.toLowerCase()) ? metaStr : '';
    const location = [rawLocation, modeTag].filter(Boolean).join(' - ');
    const salaryMeta = (j.metadata || []).find((m) =>
      /salary|compensation|pay\s*range/i.test(m.name || '')
    )?.value;
    const salary = Array.isArray(salaryMeta)
      ? salaryMeta.join(' - ')
      : String(salaryMeta || '').trim();

    return {
      id: `gh-${slug}-${j.id}`,
      ats: 'greenhouse',
      title: j.title,
      company: slug,
      location,
      url: j.absolute_url,
      description: j.content || '',
      salary,
    };
  });
}
