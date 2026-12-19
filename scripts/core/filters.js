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
