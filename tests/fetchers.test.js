import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchBoardJobs } from '../scripts/fetchers/index.js';
import { scoreJobWithGemini } from '../scripts/core/scorer.js';
import { fetchHnJobs } from '../scripts/fetchers/hn.fetcher.js';
import { fetchAshbyJobs } from '../scripts/fetchers/ashby.fetcher.js';
import { fetchLeverJobs } from '../scripts/fetchers/lever.fetcher.js';
import { fetchGreenhouseJobs } from '../scripts/fetchers/greenhouse.fetcher.js';
import { fetchBambooHrJobs } from '../scripts/fetchers/bamboohr.fetcher.js';
import { fetchTeamtailorJobs } from '../scripts/fetchers/teamtailor.fetcher.js';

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
      description: 'IAM role',
      salary: '',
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

describe('fetchHnJobs', () => {
  const sampleSearchResponse = {
    hits: [{ objectID: '420001', title: 'Ask HN: Who is hiring? (December 2026)' }],
  };

  const sampleThreadResponse = {
    id: 420001,
    children: [
      {
        id: 420010,
        text: 'Acme Security | Senior Full-Stack Engineer | Remote (US) | Full-time<p>Building TypeScript &amp; Node.js security tools.</p>',
      },
      {
        id: 420011,
        text: 'Beta Labs | Product Owner | Onsite NYC<p>Leading roadmap for fintech platform.</p>',
      },
      {
        id: 420012,
        deleted: true,
        text: 'Deleted Corp | Engineer | Remote',
      },
      {
        id: 420013,
        dead: true,
        text: 'Dead Corp | Engineer | Remote',
      },
    ],
  };

  it('parses latest Who is Hiring thread comments and skips deleted/dead items', async () => {
    const calledUrls = [];
    const mockFetch = async (url) => {
      calledUrls.push(url);
      if (url.includes('/api/v1/search_by_date')) {
        return { ok: true, json: async () => sampleSearchResponse };
      }
      if (url.includes('/api/v1/items/420001')) {
        return { ok: true, json: async () => sampleThreadResponse };
      }
      return { ok: false, status: 404 };
    };

    const jobs = await fetchHnJobs('whoishiring', mockFetch);

    assert.equal(calledUrls.length, 2);
    assert.equal(jobs.length, 2);

    assert.equal(jobs[0].id, 'hn-420010');
    assert.equal(jobs[0].ats, 'hn');
    assert.equal(jobs[0].company, 'Acme Security');
    assert.equal(jobs[0].title, 'Senior Full-Stack Engineer');
    assert.equal(jobs[0].location, 'Remote (US)');
    assert.match(jobs[0].url, /\/item\?id=420010$/);
    assert.equal(
      jobs[0].description,
      'Acme Security | Senior Full-Stack Engineer | Remote (US) | Full-time\nBuilding TypeScript & Node.js security tools.'
    );

    assert.equal(jobs[1].id, 'hn-420011');
    assert.equal(jobs[1].company, 'Beta Labs');
    assert.equal(jobs[1].title, 'Product Owner');
    assert.equal(jobs[1].location, 'Onsite NYC');
  });

  it('filters comments by keyword when a custom slug is provided', async () => {
    const mockFetch = async (url) => {
      if (url.includes('/api/v1/search_by_date')) {
        return { ok: true, json: async () => sampleSearchResponse };
      }
      return { ok: true, json: async () => sampleThreadResponse };
    };

    const jobs = await fetchHnJobs('typescript', mockFetch);

    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].id, 'hn-420010');
  });

  it('returns empty array when no thread is found', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({ hits: [] }),
    });

    const jobs = await fetchHnJobs('whoishiring', mockFetch);
    assert.deepEqual(jobs, []);
  });

  it('throws on non-OK HTTP response', async () => {
    const mockFetch = async () => ({ ok: false, status: 503 });

    await assert.rejects(() => fetchHnJobs('whoishiring', mockFetch), /HN search HTTP 503/);
  });
});

describe('fetchAshbyJobs', () => {
  it('parses string locations and appends workplaceType or Remote', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [
          {
            id: '101',
            title: 'Senior Full Stack Engineer',
            location: 'San Francisco, California',
            workplaceType: 'OnSite',
            isRemote: false,
            jobUrl: 'https://ashbyhq.com',
            descriptionPlain: 'Build fintech APIs.',
          },
          {
            id: '102',
            title: 'Staff Backend Engineer',
            location: 'United States',
            isRemote: true,
            jobUrl: 'https://ashbyhq.com',
            descriptionPlain: 'Remote role.',
          },
        ],
      }),
    });

    const jobs = await fetchAshbyJobs('plaid', mockFetch);

    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].id, 'ash-plaid-101');
    assert.equal(jobs[0].location, 'San Francisco, California - OnSite');
    assert.equal(jobs[1].location, 'United States - Remote');
  });

  it('returns an empty array when the board request fails', async () => {
    const mockFetch = async () => ({ ok: false, status: 404 });

    const jobs = await fetchAshbyJobs('unknown-board', mockFetch);
    assert.deepEqual(jobs, []);
  });

  it('prefers workplaceType Hybrid over isRemote true so hybrid office roles are not mislabeled Remote', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [
          {
            id: '103',
            title: 'Senior Full Stack Engineer',
            location: 'Vienna, Austria',
            workplaceType: 'Hybrid',
            isRemote: true,
            jobUrl: 'https://ashbyhq.com',
            descriptionPlain: 'Hybrid schedule in Vienna.',
          },
          {
            id: '104',
            title: 'Staff Full Stack Engineer',
            location: 'New York City Office',
            workplaceType: 'Hybrid',
            isRemote: true,
            jobUrl: 'https://ashbyhq.com',
            descriptionPlain: 'Hybrid schedule in NYC.',
          },
        ],
      }),
    });

    const jobs = await fetchAshbyJobs('example', mockFetch);

    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].location, 'Vienna, Austria - Hybrid');
    assert.equal(jobs[1].location, 'New York City Office - Hybrid');
  });
});

describe('fetchLeverJobs', () => {
  it('extracts categories.location and appends workplaceType', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => [
        {
          id: 'lv-1',
          text: 'Senior Full Stack Engineer',
          categories: { location: 'New York, NY' },
          workplaceType: 'hybrid',
          hostedUrl: 'https://lever.co',
          descriptionPlain: 'Hybrid role in NYC.',
        },
        {
          id: 'lv-2',
          text: 'Backend Engineer',
          categories: { location: 'United States' },
          workplaceType: 'unspecified',
          hostedUrl: 'https://lever.co',
          descriptionPlain: 'Backend role.',
        },
      ],
    });

    const jobs = await fetchLeverJobs('example', mockFetch);
    assert.equal(jobs[0].location, 'New York, NY - hybrid');
    assert.equal(jobs[1].location, 'United States');
  });
});

describe('fetchGreenhouseJobs', () => {
  it('appends Workplace Type metadata to location.name when present', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        jobs: [
          {
            id: 501,
            title: 'Senior Software Engineer',
            location: { name: 'San Francisco, CA' },
            metadata: [{ name: 'Workplace Type', value: 'Hybrid' }],
            absolute_url: 'https://greenhouse.io',
            content: 'Hybrid schedule in SF.',
          },
        ],
      }),
    });

    const jobs = await fetchGreenhouseJobs('example', mockFetch);
    assert.equal(jobs[0].location, 'San Francisco, CA - Hybrid');
  });
});

describe('fetchBambooHrJobs', () => {
  it('fetches job listings, formats location/remote tags, and skips detail requests for seenIds', async () => {
    const calledUrls = [];
    const mockFetch = async (url) => {
      calledUrls.push(url);
      if (url.endsWith('/careers/list')) {
        return {
          ok: true,
          json: async () => ({
            result: [
              {
                id: '10',
                jobOpeningName: 'Senior Full Stack Engineer',
                location: { city: 'Jacksonville', state: 'FL' },
                isRemote: true,
              },
              {
                id: '11',
                jobOpeningName: 'Backend Engineer',
                location: { city: 'Jacksonville', state: 'FL' },
                isRemote: false,
              },
            ],
          }),
        };
      }
      if (url.endsWith('/careers/10/detail')) {
        return {
          ok: true,
          json: async () => ({
            result: { jobOpening: { description: '<p>Build Node.js &amp; Vue apps.</p>' } },
          }),
        };
      }
      return { ok: false, status: 404 };
    };

    const seenIds = new Set(['bhr-mosai-11']);
    const jobs = await fetchBambooHrJobs('mosai', mockFetch, { seenIds });

    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].id, 'bhr-mosai-10');
    assert.equal(jobs[0].location, 'Jacksonville, FL - Remote');
    assert.equal(jobs[0].description, 'Build Node.js & Vue apps.');
    assert.equal(jobs[1].id, 'bhr-mosai-11');
    assert.equal(jobs[1].description, '');
    assert.equal(calledUrls.some((u) => u.endsWith('/careers/11/detail')), false);
  });
});

describe('fetchTeamtailorJobs', () => {
  it('parses RSS items, location tags, and remoteStatus', async () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>Full Stack Developer</title>
            <link>https://teamtailor.com</link>
            <guid>4501</guid>
            <description><![CDATA[<p>TypeScript and cloud engineering role.</p>]]></description>
            <location>Jacksonville</location>
            <remoteStatus>fully</remoteStatus>
          </item>
        </channel>
      </rss>`;

    const mockFetch = async () => ({
      ok: true,
      text: async () => sampleRss,
    });

    const jobs = await fetchTeamtailorJobs('medius', mockFetch);

    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].id, 'tt-medius-4501');
    assert.equal(jobs[0].title, 'Full Stack Developer');
    assert.equal(jobs[0].location, 'Jacksonville - Remote');
    assert.equal(jobs[0].description, 'TypeScript and cloud engineering role.');
  });
});
