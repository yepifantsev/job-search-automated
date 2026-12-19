import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchBoardJobs } from '../scripts/fetchers/index.js';
import { scoreJobWithGemini } from '../scripts/core/scorer.js';

describe('fetchBoardJobs', () => {
  it('normalizes Greenhouse job payloads', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [{ id: 101, title: 'Security Engineer', absolute_url: 'https://example.com', content: 'IAM role' }]
      })
    });

    const jobs = await fetchBoardJobs('greenhouse', 'stripe', mockFetch);
    assert.equal(jobs.length, 1);
    assert.deepEqual(jobs[0], {
      id: 'gh-stripe-101',
      ats: 'greenhouse',
      title: 'Security Engineer',
      company: 'stripe',
      url: 'https://example.com',
      description: 'IAM role'
    });
  });

  it('normalizes Lever and Ashby job payloads', async () => {
    const leverFetch = async () => ({
      ok: true,
      json: async () => [{ id: 'abc', text: 'Backend Dev', hostedUrl: 'https://lever.co', descriptionPlain: 'Node' }]
    });
    const ashbyFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [{ id: 'xyz', title: 'Full Stack Engineer', jobUrl: 'https://ashby.com', descriptionPlain: 'TS' }]
      })
    });

    const leverJobs = await fetchBoardJobs('lever', 'spotify', leverFetch);
    const ashbyJobs = await fetchBoardJobs('ashby', 'linear', ashbyFetch);

    assert.equal(leverJobs[0].id, 'lv-spotify-abc');
    assert.equal(ashbyJobs[0].id, 'ash-linear-xyz');
  });

  it('returns empty array on network error or unknown ATS', async () => {
    const failingFetch = async () => {
      throw new Error('Network timeout');
    };
    assert.deepEqual(await fetchBoardJobs('greenhouse', 'bad', failingFetch), []);
    assert.deepEqual(await fetchBoardJobs('workday', 'acme'), []);
  });
});

describe('scoreJobWithGemini', () => {
  it('parses valid Gemini JSON and strips em-dashes', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"score": 88, "reason": "Strong fit — matches Node and security"}' }] } }]
      })
    });

    const result = await scoreJobWithGemini({ title: 'Engineer', company: 'Acme', description: 'Desc' }, 'Resume', {
      apiKey: 'test-key',
      fetchFn: mockFetch
    });

    assert.equal(result.score, 88);
    assert.equal(result.reason, 'Strong fit ,  matches Node and security');
  });
});
