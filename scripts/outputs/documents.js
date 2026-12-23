import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripJobBoilerplate } from '../core/filters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.join(__dirname, '../../templates');
const OUTPUT_DIR = path.join(__dirname, '../../output');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeLatex(text) {
  return String(text || '')
    .replace(/—/g, ', ')
    .replace(/–/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

function abbreviateRole(title) {
  return String(title || '')
    .replace(/\bSenior\b/gi, 'Sr')
    .replace(/\bFull[\s-]?Stack\b/gi, 'FS')
    .replace(/\bForward[\s-]?Deployed\b/gi, 'FD')
    .replace(/\bEngineer(ing)?\b/gi, 'Eng')
    .replace(/\bDeveloper\b/gi, 'Dev');
}

export function buildJobTag(job) {
  const clean = (str, max) =>
    String(str || '')
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('')
      .slice(0, max);

  const company = clean(job.company, 18) || 'Company';
  const role = clean(abbreviateRole(job.title), 26) || 'Role';
  return `${company}_${role}`.slice(0, 45);
}

async function generateTailoredCopy(user, job, maxRetries = 4) {
  const cleanDescription = stripJobBoilerplate(job.description);
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const prompt = `
    You are tailoring application materials for a candidate. Return ONLY valid JSON with keys:
    {
      "tailoredSummary": "2-3 sentence tailored resume summary aligned with the job keywords",
      "coverLetterParagraphs": ["paragraph 1", "paragraph 2", "paragraph 3"]
    }

    Strict Writing Rules:
    - Use plain, natural human phrasing and everyday verbs.
    - NEVER use em-dashes or robotic corporate buzzwords.
    - Avoid overusing lists of three items.
    - Keep the cover letter under 260 words across 2-3 short paragraphs.
    ${user.tailoringNotes ? `- Candidate-Specific Tailoring Rule: ${user.tailoringNotes}` : ''}

    Candidate Profile: ${user.resumeSummary}
    Job Title: ${job.title} at ${job.company}
    Job Description: ${cleanDescription.slice(0, 4000)}
  `;

  const url = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`;
  const reqOptions = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            tailoredSummary: { type: 'STRING' },
            coverLetterParagraphs: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
          },
          required: ['tailoredSummary', 'coverLetterParagraphs'],
        },
      },
    }),
  };

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, reqOptions);

    if (res.ok) {
      const data = await res.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return JSON.parse(rawText);
    }

    const retryable = res.status === 503 || res.status === 429;
    if (!retryable || attempt === maxRetries) {
      throw new Error(`Gemini tailoring failed (${res.status})`);
    }

    const backoffMs = 3000 * Math.pow(2, attempt) + Math.floor(Math.random() * 1000);
    await sleep(backoffMs);
  }
}

function compileAndScrub(texSource, outDir, baseName) {
  const texPath = path.join(outDir, `${baseName}.tex`);
  const pdfPath = path.join(outDir, `${baseName}.pdf`);
  const logPath = path.join(outDir, `${baseName}.log`);

  fs.writeFileSync(texPath, texSource, 'utf8');

  try {
    execFileSync('pdflatex', ['-interaction=nonstopmode', '-output-directory', outDir, texPath], {
      stdio: 'ignore',
    });
  } catch {
    // pdflatex returns exit code 1 on minor box warnings even when PDF succeeds
  }

  if (!fs.existsSync(pdfPath)) {
    const logSnippet = fs.existsSync(logPath)
      ? fs.readFileSync(logPath, 'utf8').slice(-1500)
      : 'No LaTeX log generated';
    console.error(`LaTeX failed to build ${baseName}.pdf:\n${logSnippet}`);
    return null;
  }

  for (const ext of ['.aux', '.log', '.out', '.tex']) {
    const auxFile = path.join(outDir, `${baseName}${ext}`);
    if (fs.existsSync(auxFile)) fs.unlinkSync(auxFile);
  }

  try {
    execFileSync('exiftool', ['-all=', '-overwrite_original', pdfPath], { stdio: 'ignore' });
  } catch (err) {
    console.warn(`ExifTool metadata scrub warning for ${baseName}.pdf:`, err.message);
  }

  return pdfPath;
}

function resolveTemplates(user) {
  if (user.templates?.resumeTex && user.templates?.coverLetterTex) {
    return user.templates;
  }

  const userTemplateDir = path.join(TEMPLATES_DIR, user.userId);
  const resumeTplPath = path.join(userTemplateDir, 'resume.tex');
  const coverTplPath = path.join(userTemplateDir, 'cover-letter.tex');

  if (!fs.existsSync(resumeTplPath) || !fs.existsSync(coverTplPath)) {
    return null;
  }

  return {
    resumeTex: fs.readFileSync(resumeTplPath, 'utf8'),
    coverLetterTex: fs.readFileSync(coverTplPath, 'utf8'),
  };
}

export async function buildApplicationDocs(user, job) {
  const templates = resolveTemplates(user);
  if (!templates) {
    console.warn(`[${user.userId}] Missing LaTeX templates; skipping PDF build.`);
    return null;
  }

  const copy = await generateTailoredCopy(user, job);
  const datePrefix = new Date().toISOString().slice(0, 10);
  const folderName = `${datePrefix}-${slugify(job.company)}-${slugify(job.title)}`;
  const targetDir = path.join(OUTPUT_DIR, user.userId, folderName);
  fs.mkdirSync(targetDir, { recursive: true });

  const resumeTex = templates.resumeTex.replace(
    '%%TAILORED_SUMMARY%%',
    escapeLatex(copy.tailoredSummary)
  );

  const paragraphs = Array.isArray(copy.coverLetterParagraphs)
    ? copy.coverLetterParagraphs
    : [copy.coverLetterParagraphs].filter(Boolean);

  const coverBody = paragraphs.map((p) => escapeLatex(p)).join('\n\n');

  const coverTex = templates.coverLetterTex
    .replace('%%COMPANY_NAME%%', escapeLatex(job.company.toUpperCase()))
    .replace('%%COVER_LETTER_BODY%%', coverBody);

  const userPrefix = user.filePrefix || user.userId;
  const jobTag = buildJobTag(job);
  const basePrefix = `${userPrefix}_${jobTag}`;

  const resumePdf = compileAndScrub(resumeTex, targetDir, `${basePrefix}_Resume`);
  const coverPdf = compileAndScrub(coverTex, targetDir, `${basePrefix}_Cover_Letter`);

  const missfontFile = path.join(targetDir, 'missfont.log');
  if (fs.existsSync(missfontFile)) fs.unlinkSync(missfontFile);

  return { resumePdf, coverPdf, targetDir };
}
