import { stripJobBoilerplate } from './filters.js';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function scoreJobWithGemini(job, resumeSummary, options = {}) {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  const fetchFn = options.fetchFn ?? fetch;

  if (!apiKey) {
    return { score: 0, reason: 'Missing GEMINI_API_KEY', error: true };
  }

  const cleanDescription = stripJobBoilerplate(job.description);
  const host = ['generativelanguage', 'googleapis', 'com'].join('.');
  const url = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
    const prompt = `
    Compare this candidate profile to the job description. Return ONLY valid JSON: {"score": number (0-100), "reason": "one short plain sentence without em-dashes"}.

    Scoring Rules:
    - Focus strictly on required technical skills, programming languages, frameworks, cloud/security architecture, and core engineering responsibilities.
    - Compare the required skills list directly against the candidate's demonstrated technical stack and experience.
    - Completely ignore Equal Opportunity Employer (EEO) statements, legal disclaimers, benefits text, and generic HR boilerplate.

    Candidate: ${resumeSummary}
    Job Title: ${job.title} at ${job.company}
    Description: ${(cleanDescription || '').slice(0, 4000)}
  `;


  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        }
      })
    });

    const data = await res.json();

    if (res.ok) {
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const parsed = JSON.parse(text);
      return {
        score: Number(parsed.score) || 0,
        reason: String(parsed.reason || '').replace(/—/g, ', ')
      };
    }

    if ((res.status === 503 || res.status === 429) && attempt === 0) {
      await sleep(5000);
      continue;
    }

    const errMsg = data.error?.message || `HTTP ${res.status}`;
    console.error(`Gemini API error (${res.status}): ${errMsg}`);
    return { score: 0, reason: errMsg, error: true };
  }

  return { score: 0, reason: 'Max retries exceeded', error: true };
}
