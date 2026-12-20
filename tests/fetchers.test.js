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
      location: '',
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

  it('normalizes Himalayas job payloads with applicationLink or slug fallback', async () => {
    const himalayasFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [
          {
            guid: 'him-guid-1',
            title: 'Senior Security Engineer',
            companyName: 'CloudScale',
            applicationLink: 'https://example.com',
            description: 'AppSec & IAM'
          },
          {
            slug: 'fullstack-ts-dev',
            title: 'Full Stack TS Developer',
            excerpt: 'Node & Vue role'
          }
        ]
      })
    });

    const jobs = await fetchBoardJobs('himalayas', 'security engineer', himalayasFetch);
    assert.equal(jobs.length, 2);
    assert.deepEqual(jobs[0], {
      id: 'him-him-guid-1',
      ats: 'himalayas',
      title: 'Senior Security Engineer',
      company: 'CloudScale',
      location: 'Remote',
      url: 'https://example.com',
      description: 'AppSec & IAM'
    });
    assert.equal(jobs[1].id, 'him-fullstack-ts-dev');
    assert.equal(jobs[1].company, 'Unknown');
    assert.equal(jobs[1].url, `https://${['himalayas', 'app'].join('.')}/jobs/fullstack-ts-dev`);
    assert.equal(jobs[1].description, 'Node & Vue role');
  });

  it('normalizes Remotive job payloads', async () => {
    const remotiveFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [
          {
            id: 9876,
            title: 'Lead PHP & Laravel Engineer',
            company_name: 'FinTech Labs',
            url: 'https://remotive.com',
            description: 'Laravel & AWS'
          }
        ]
      })
    });

    const jobs = await fetchBoardJobs('remotive', 'software-dev', remotiveFetch);
    assert.equal(jobs.length, 1);
    assert.deepEqual(jobs[0], {
      id: 'rem-9876',
      ats: 'remotive',
      title: 'Lead PHP & Laravel Engineer',
      company: 'FinTech Labs',
      location: 'Remote',
      url: 'https://remotive.com',
      description: 'Laravel & AWS'
    });
  });

  it('returns empty array on network error or unknown ATS', async () => {
    const failingFetch = async () => {
      throw new Error('Network timeout');
    };
    assert.deepEqual(await fetchBoardJobs('greenhouse', 'bad', failingFetch), []);
    assert.deepEqual(await fetchBoardJobs('himalayas', 'software', failingFetch), []);
    assert.deepEqual(await fetchBoardJobs('remotive', 'software-dev', failingFetch), []);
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
