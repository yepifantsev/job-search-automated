import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSalaryRange } from './core/filters.js';
import { scoreJobWithGemini } from './core/scorer.js';
import { buildApplicationDocs } from './outputs/documents.js';
import { sendDiscordAlert } from './outputs/discord.js';
import { getStorage } from './storage/index.js';

const TRACKING_PARAMS = new Set([
  'jobsite',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gh_src',
  'lever-source',
  'ref',
  'source',
]);

function parseArgs(argv) {
  const args = argv.slice(2);
  let url = '';
  let userId = process.env.DEFAULT_TENANT_ID || 'oleg';
  let forceDocs = false;
  let noDocs = false;
  let sendDiscord = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--tenant' || arg === '-t') {
      userId = args[++i] || userId;
    } else if (arg === '--force') {
      forceDocs = true;
    } else if (arg === '--no-docs') {
      noDocs = true;
    } else if (arg === '--discord') {
      sendDiscord = true;
    } else if (!arg.startsWith('-') && !url) {
      url = arg;
    }
  }

  return { url, userId, forceDocs, noDocs, sendDiscord };
}

export function normalizeUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  for (const key of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }
  return parsed.toString();
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function htmlToPlainText(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function findJobPostingJsonLd(node) {
  if (!node || typeof node !== 'object') return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJobPostingJsonLd(item);
      if (found) return found;
    }
    return null;
  }

  const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
  if (types.includes('JobPosting')) return node;

  if (node['@graph']) {
    return findJobPostingJsonLd(node['@graph']);
  }

  return null;
}

function formatJsonLdSalary(baseSalary) {
  if (!baseSalary) return null;
  if (typeof baseSalary === 'string') return baseSalary;

  const val = baseSalary.value || baseSalary;
  const min = val.minValue ?? val.value;
  const max = val.maxValue;
  if (!min && !max) return null;

  const fmt = (n) => (Number(n) >= 1000 ? `$${Math.round(Number(n) / 1000)}k` : `$${n}`);
  if (min && max && min !== max) return `${fmt(min)}–${fmt(max)}`;
  return fmt(min || max);
}

function formatJsonLdLocation(jobLocation, jobLocationType) {
  const parts = [];
  if (jobLocationType === 'TELECOMMUTE') parts.push('Remote');

  const locs = Array.isArray(jobLocation) ? jobLocation : jobLocation ? [jobLocation] : [];
  for (const loc of locs) {
    const addr = loc?.address;
    if (typeof addr === 'string') {
      parts.push(addr);
    } else if (addr && typeof addr === 'object') {
      const cityState = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
        .filter(Boolean)
        .join(', ');
      if (cityState) parts.push(cityState);
    }
  }

  return [...new Set(parts)].join(' | ') || 'Unknown';
}

export function extractFromJsonLd(html) {
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const jp = findJobPostingJsonLd(parsed);
      if (!jp) continue;

      const company =
        typeof jp.hiringOrganization === 'string'
          ? jp.hiringOrganization
          : jp.hiringOrganization?.name || '';

      return {
        title: decodeHtmlEntities(jp.title || '').trim(),
        company: decodeHtmlEntities(company).trim(),
        location: formatJsonLdLocation(jp.jobLocation, jp.jobLocationType),
        salary: formatJsonLdSalary(jp.baseSalary),
        description: htmlToPlainText(jp.description || ''),
      };
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return null;
}

function findNextDataJob(node) {
  if (!node || typeof node !== 'object') return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNextDataJob(item);
      if (found) return found;
    }
    return null;
  }

  // Rippling & Next.js ATS pages typically expose title/name + description/descriptionHtml
  const title = node.title || node.jobTitle || node.name;
  const rawDesc =
    node.descriptionHtml ||
    node.description?.body ||
    (typeof node.description === 'string' ? node.description : '');

  if (typeof title === 'string' && typeof rawDesc === 'string' && rawDesc.length > 250) {
    const company =
      node.companyName ||
      node.company?.name ||
      node.organization?.name ||
      node.boardName ||
      '';
    return {
      title: decodeHtmlEntities(title).trim(),
      company: decodeHtmlEntities(String(company)).trim(),
      location:
        node.location?.name ||
        (typeof node.location === 'string' ? node.location : '') ||
        'Unknown',
      salary: null,
      description: htmlToPlainText(rawDesc),
    };
  }

  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      const found = findNextDataJob(val);
      if (found) return found;
    }
  }

  return null;
}

export function extractFromNextData(html) {
  const match = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;

  try {
    const parsed = JSON.parse(match[1].trim());
    return findNextDataJob(parsed);
  } catch {
    return null;
  }
}

async function extractWithGeminiFallback(cleanUrl, plainText, maxRetries = 4) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Structured metadata not found on page and GEMINI_API_KEY is missing.');
  }

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const endpoint = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

  const prompt = `
    Extract structured job posting fields from the webpage text below.
    Return ONLY valid JSON:
    {
      "company": "Company name",
      "title": "Exact job title",
      "location": "Location or Remote status",
      "salary": "Normalized salary range like $150k-$190k or null if not listed",
      "description": "Clean full job description preserving requirements, responsibilities, and tech stack"
    }

    URL: ${cleanUrl}
    Page Text:
    ${plainText.slice(0, 14000)}
  `;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return JSON.parse(raw);
    }

    const retryable = res.status === 503 || res.status === 429;
    if (!retryable || attempt === maxRetries) {
      throw new Error(`Gemini extraction fallback failed (HTTP ${res.status})`);
    }

    const backoffMs = 3000 * Math.pow(2, attempt) + Math.floor(Math.random() * 1000);
    console.warn(`Gemini extraction ${res.status}; retrying in ${backoffMs}ms...`);
    await new Promise((r) => setTimeout(r, backoffMs));
  }
}

async function fetchAndParseJob(rawUrl) {
  const cleanUrl = normalizeUrl(rawUrl);

  const res = await fetch(cleanUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cache-Control': 'no-cache',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Upgrade-Insecure-Requests': '1',
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch URL (HTTP ${res.status}): ${cleanUrl}`);
  }

  const html = await res.text();
  let extracted = extractFromJsonLd(html) || extractFromNextData(html);

  if (!extracted || !extracted.title || !extracted.company || extracted.description.length < 150) {
    console.log('Structured metadata incomplete or missing; using Gemini extraction fallback...');
    const plainText = htmlToPlainText(html);
    extracted = await extractWithGeminiFallback(cleanUrl, plainText);
  } else {
    console.log('Extracted job metadata directly from page JSON.');
  }

  const hash = crypto.createHash('sha1').update(cleanUrl).digest('hex').slice(0, 10);

  const job = {
    id: `manual-${hash}`,
    ats: 'manual',
    company: String(extracted.company || '').trim(),
    title: String(extracted.title || '').trim(),
    location: String(extracted.location || 'Unknown').trim(),
    url: cleanUrl,
    salary: extracted.salary || null,
    description: String(extracted.description || '').trim(),
  };

  if (!job.salary) {
    job.salary = extractSalaryRange(job);
  }

  return job;
}

async function run() {
  const { url, userId, forceDocs, noDocs, sendDiscord } = parseArgs(process.argv);

  if (!url) {
    console.error('Usage: node scripts/ingest-url.js <job-url> [--tenant <userId>] [--force] [--no-docs] [--discord]');
    process.exitCode = 1;
    return;
  }

  const storage = getStorage();
  console.log(`Storage mode: ${storage.mode}`);

  const user = await storage.getTenantByUserId(userId);
  if (!user) {
    console.error(`Tenant not found: ${userId}`);
    process.exitCode = 1;
    return;
  }

  console.log(`Fetching job posting: ${url}`);
  const job = await fetchAndParseJob(url);

  if (!job.company || !job.title || !job.description) {
    console.error('Could not extract required fields (company, title, description) from page.');
    process.exitCode = 1;
    return;
  }

  console.log(`\nParsed Job:`);
  console.log(`  ID:       ${job.id}`);
  console.log(`  Company:  ${job.company}`);
  console.log(`  Title:    ${job.title}`);
  console.log(`  Location: ${job.location}`);
  console.log(`  Salary:   ${job.salary || 'Not listed'}`);

  console.log(`\nScoring against ${user.userId}'s profile with Gemini...`);
  const evaluation = await scoreJobWithGemini(job, user.resumeSummary);

  if (evaluation.error) {
    console.error('Scoring failed:', evaluation.reason);
    process.exitCode = 1;
    return;
  }

  const isMatch = evaluation.score >= (Number(user.minScore ?? 0));
  console.log(`\nMatch Score: ${evaluation.score}% (threshold: ${Number(user.minScore ?? 0)}%)`);
  console.log(`Reason:      ${evaluation.reason}`);

  let docs = null;
  const shouldBuildDocs = !noDocs && (isMatch || forceDocs);

  if (shouldBuildDocs) {
    console.log('\nCompiling tailored LaTeX PDFs & scrubbing metadata...');
    docs = await buildApplicationDocs(user, job);
    if (docs?.resumePdf) console.log(`  Resume PDF:       ${docs.resumePdf}`);
    if (docs?.coverPdf) console.log(`  Cover Letter PDF: ${docs.coverPdf}`);
  } else {
    console.log('\nSkipping PDF generation (below minScore or --no-docs set).');
  }

  const status = isMatch || forceDocs ? 'matched' : 'seen';
  const docsGenerated = Boolean(docs?.resumePdf || docs?.coverPdf);

  await storage.recordJob(user, {
    jobId: job.id,
    source: 'manual',
    company: job.company,
    title: job.title,
    url: job.url,

    score: evaluation.score,
    salary: job.salary,
    reason: evaluation.reason,
    status,
    matchedAt: status === 'matched' ? new Date().toISOString() : null,
    docsGenerated,
    description: job.description,
  });

  console.log(`\nSaved to ${storage.mode} with status="${status}" (docs_generated=${docsGenerated}).`);

  if (sendDiscord && status === 'matched') {
    await sendDiscordAlert(user, job, evaluation, docs);
    console.log('Discord alert processed.');
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  run().catch((err) => {
    console.error('Ingest failed:', err.message);
    process.exitCode = 1;
  });
}
