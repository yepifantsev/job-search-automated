const US_STATES = {
  alabama: 'al',
  alaska: 'ak',
  arizona: 'az',
  arkansas: 'ar',
  california: 'ca',
  colorado: 'co',
  connecticut: 'ct',
  delaware: 'de',
  'district of columbia': 'dc',
  florida: 'fl',
  georgia: 'ga',
  hawaii: 'hi',
  idaho: 'id',
  illinois: 'il',
  indiana: 'in',
  iowa: 'ia',
  kansas: 'ks',
  kentucky: 'ky',
  louisiana: 'la',
  maine: 'me',
  maryland: 'md',
  massachusetts: 'ma',
  michigan: 'mi',
  minnesota: 'mn',
  mississippi: 'ms',
  missouri: 'mo',
  montana: 'mt',
  nebraska: 'ne',
  nevada: 'nv',
  'new hampshire': 'nh',
  'new jersey': 'nj',
  'new mexico': 'nm',
  'new york': 'ny',
  'north carolina': 'nc',
  'north dakota': 'nd',
  ohio: 'oh',
  oklahoma: 'ok',
  oregon: 'or',
  pennsylvania: 'pa',
  'rhode island': 'ri',
  'south carolina': 'sc',
  'south dakota': 'sd',
  tennessee: 'tn',
  texas: 'tx',
  utah: 'ut',
  vermont: 'vt',
  virginia: 'va',
  washington: 'wa',
  'west virginia': 'wv',
  wisconsin: 'wi',
  wyoming: 'wy',
};

const STATE_NAME_REGEX = new RegExp(
  `\\b(${Object.keys(US_STATES).join('|')})\\b`,
  'gi'
);

export function normalizeLocation(text) {
  return String(text || '')
    .toLowerCase()
    .replace(STATE_NAME_REGEX, (match) => US_STATES[match.toLowerCase()])
    .replace(/\s+/g, ' ')
    .trim();
}

const NON_US_REGION_REGEX =
  /\b(india|emea|europe|eu|uk|united kingdom|england|canada|apac|latam|australia|brazil|germany|france|spain|singapore|japan|philippines|poland|romania|ukraine|argentina|mexico)\b/i;

function matchesLocationAndMode(job, user) {
  const allowedLocations = (user.allowedLocations || []).map(normalizeLocation).filter(Boolean);
  const workModes = (user.workModes || []).map((m) => m.toLowerCase().trim());

  if (allowedLocations.length === 0 && workModes.length === 0) return true;

  const normalizedLoc = normalizeLocation(job.location);
  const normalizedTitle = String(job.title || '').toLowerCase();
  const combined = `${normalizedLoc} ${normalizedTitle}`;

  const explicitlyOfficeBound = /\b(hybrid|on[\s-]?site|(?:not|non)[\s-]?remote)\b/.test(combined);
  const isRemoteJob = !explicitlyOfficeBound && /\bremote\b/.test(combined);

  const regionMatch = combined.match(NON_US_REGION_REGEX);
  const isRestrictedNonUsRegion =
    Boolean(regionMatch) &&
    !allowedLocations.some((loc) => loc.includes(regionMatch[1].toLowerCase()));

  if (isRemoteJob && workModes.includes('remote') && !isRestrictedNonUsRegion) {
    return true;
  }

  if (allowedLocations.length > 0 && normalizedLoc) {
    const matchesCityState = allowedLocations.some((loc) => normalizedLoc.includes(loc));
    if (matchesCityState) {
      if (workModes.length > 0 && !workModes.includes('hybrid') && !workModes.includes('onsite')) {
        return false;
      }
      return true;
    }
  }

  if (!normalizedLoc) {
    if (isRestrictedNonUsRegion) return false;
    if (workModes.length === 1 && workModes[0] === 'remote') {
      return /\bremote\b/i.test(job.description || '') && !explicitlyOfficeBound;
    }
    return true;
  }

  return false;
}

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

  if (!matchesLocationAndMode(job, user)) {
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

export function extractSalaryRange(job) {
  if (job?.salary && String(job.salary).trim()) {
    return String(job.salary).trim().slice(0, 40);
  }

  const text = String(job?.description || '');
  // Matches formats like "$180k–$220k", "$180,000 - $220,000", "$150K-$190K"
  const rangeMatch = text.match(
    /\$\s*(\d{2,3}(?:,\d{3}|\.\d+)?\s*[kK]?)\s*(?:-|–|—|to)\s*\$?\s*(\d{2,3}(?:,\d{3}|\.\d+)?\s*[kK]?)/
  );
  if (rangeMatch) {
    const normalizeAmt = (raw) => {
      const cleaned = raw.replace(/\s+/g, '');
      const num = Number(cleaned.replace(/,/g, '').replace(/k$/i, ''));
      if (!/k$/i.test(cleaned) && num >= 10000) {
        return `${Math.round(num / 1000)}k`;
      }
      return cleaned.toLowerCase();
    };
    return `$${normalizeAmt(rangeMatch[1])}–$${normalizeAmt(rangeMatch[2])}`;
  }

  return null;
}
