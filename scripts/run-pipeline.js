const fs = require('fs');
const path = require('path');

const USERS_DIR = path.join(__dirname, '../users');
const SEEN_FILE = path.join(__dirname, '../data/seen-jobs.json');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Load or initialize seen-jobs tracker
let seenJobs = fs.existsSync(SEEN_FILE)
  ? JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8'))
  : {};

async function fetchBoardJobs(ats, slug) {
  try {
    if (ats === 'greenhouse') {
      const res = await fetch(`https://${'boards-api.greenhouse.io'}/v1/boards/${slug}/jobs?content=true`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).map(j => ({
        id: `gh-${slug}-${j.id}`,
        title: j.title,
        company: slug,
        url: j.absolute_url,
        description: j.content || ''
      }));
    }
    if (ats === 'lever') {
      const res = await fetch(`https://${'api.lever.co'}/v0/postings/${slug}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data || []).map(j => ({
        id: `lv-${slug}-${j.id}`,
        title: j.text,
        company: slug,
        url: j.hostedUrl,
        description: j.descriptionPlain || ''
      }));
    }
    if (ats === 'ashby') {
      const res = await fetch(`https://${'ashbyhq.com'}/posting-api/job-board/${slug}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).map(j => ({
        id: `ash-${slug}-${j.id}`,
        title: j.title,
        company: slug,
        url: j.jobUrl,
        description: j.descriptionPlain || ''
      }));
    }
  } catch (err) {
    console.error(`Error fetching ${ats}/${slug}:`, err.message);
  }
  return [];
}

async function scoreJobWithGemini(job, resumeSummary) {
  const prompt = `
    Compare this candidate profile to the job description. Return ONLY valid JSON: {"score": number (0-100), "reason": "one short plain sentence"}.
    Candidate: ${resumeSummary}
    Job Title: ${job.title} at ${job.company}
    Description: ${job.description.slice(0, 4000)}
  `;

  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const res = await fetch(
    `https://${host}/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    }
  );

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{"score": 0, "reason": "API error"}';
  return JSON.parse(text);
}

async function run() {
  const userFiles = fs.readdirSync(USERS_DIR).filter(f => f.endsWith('.json'));

  for (const file of userFiles) {
    const user = JSON.parse(fs.readFileSync(path.join(USERS_DIR, file), 'utf8'));
    if (!seenJobs[user.userId]) seenJobs[user.userId] = [];

    console.log(`\n--- Scanning for tenant: ${user.userId} ---`);

    for (const [ats, slugs] of Object.entries(user.targets)) {
      for (const slug of slugs) {
        const jobs = await fetchBoardJobs(ats, slug);

        for (const job of jobs) {
          if (seenJobs[user.userId].includes(job.id)) continue;
          seenJobs[user.userId].push(job.id);

          // Quick keyword blocklist check
          const textToCheck = `${job.title} ${job.description}`.toLowerCase();
          if (user.excludeKeywords.some(kw => textToCheck.includes(kw.toLowerCase()))) {
            continue;
          }

          // Score fresh job via LLM
          const evaluation = await scoreJobWithGemini(job, user.resumeSummary);
          console.log(`[${evaluation.score}%] ${job.company} - ${job.title}: ${evaluation.reason}`);

          if (evaluation.score >= user.minScore) {
            console.log(`   >>> MATCH! URL: ${job.url}`);
            // Next step: Trigger LaTeX generation & Telegram/Email alert here
          }
        }
      }
    }
  }

  fs.mkdirSync(path.dirname(SEEN_FILE), { recursive: true });
  fs.writeFileSync(SEEN_FILE, JSON.stringify(seenJobs, null, 2));
}

run();
