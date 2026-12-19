export function shouldEvaluateJob(job, user) {
  const titleLower = (job.title || '').toLowerCase();

  if (
    user.includeTitleKeywords?.length &&
    !user.includeTitleKeywords.some((kw) => titleLower.includes(kw.toLowerCase()))
  ) {
    return false;
  }

  if (
    user.excludeTitleKeywords?.length &&
    user.excludeTitleKeywords.some((kw) => titleLower.includes(kw.toLowerCase()))
  ) {
    return false;
  }

  const fullTextLower = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  if (
    user.excludeKeywords?.length &&
    user.excludeKeywords.some((kw) => fullTextLower.includes(kw.toLowerCase()))
  ) {
    return false;
  }

  return true;
}

export function stripJobBoilerplate(description) {
  const text = String(description || '');
  const footerMarkers = [
    /\n\s*(?:equal\s+opportunity\s+employer|eeo\s+statement|diversity,\s*equity,?\s*(?:and|&)\s*inclusion|reasonable\s+accommodation|applicant\s+privacy\s+notice|pay\s+transparency)\b/i,
    /(?<=^|\n|\.\s+)[A-Z0-9&.,'’\s-]{2,80}\s+is\s+an\s+equal\s+opportunity\s+employer\b/i,
  ];

  let cutoff = text.length;
  for (const pattern of footerMarkers) {
    const match = text.match(pattern);
    if (match && match.index < cutoff) {
      cutoff = match.index;
    }
  }

  return text.slice(0, cutoff).trim();
}

