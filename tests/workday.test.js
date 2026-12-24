import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWorkdayJobs, sendWorkdayRequest } from '../scripts/fetchers/workday.fetcher.js';

describe('fetchWorkdayJobs', () => {
  it('fetches Workday postings and hydrates job descriptions', async () => {
    const baseHost = 'availity.wd1.myworkdayjobs.com';
    const expectedListUrl = `https://${baseHost}/wday/cxs/availity/Availity_Careers_US/jobs`;
    const expectedDetailUrl = `https://${baseHost}/wday/cxs/availity/Availity_Careers_US/job/Jacksonville-FL/Senior-Software-Engineer_R12345`;
    const expectedPublicUrl = `https://${baseHost}/en-US/Availity_Careers_US/job/Jacksonville-FL/Senior-Software-Engineer_R12345`;

    const mockFetch = async (url, options) => {
      if (options?.method === 'POST') {
        assert.equal(url, expectedListUrl);
        return new Response(
          JSON.stringify({
            jobPostings: [
              {
                title: 'Senior Software Engineer',
                externalPath: '/job/Jacksonville-FL/Senior-Software-Engineer_R12345',
                locationsText: 'Jacksonville, FL',
                bulletFields: ['R12345'],
              },
            ],
          }),
          { status: 200 }
        );
      }

      assert.equal(url, expectedDetailUrl);
      return new Response(
        JSON.stringify({
          jobPostingInfo: {
            location: 'Jacksonville, FL',
            jobDescription: '<p>Build <strong>TypeScript</strong> and AWS healthcare APIs.</p>',
          },
        }),
        { status: 200 }
      );
    };

    const jobs = await fetchWorkdayJobs('availity|wd1|Availity_Careers_US', mockFetch);
    assert.equal(jobs.length, 1);
    assert.deepEqual(jobs[0], {
      id: 'wd-availity-R12345',
      ats: 'workday',
      title: 'Senior Software Engineer',
      company: 'AVAILITY',
      location: 'Jacksonville, FL',
      url: expectedPublicUrl,
      description: 'Build TypeScript and AWS healthcare APIs.',
    });
  });

  it('returns an empty array for malformed Workday slugs', async () => {
    const jobs = await fetchWorkdayJobs('invalid-slug-without-pipes');
    assert.deepEqual(jobs, []);
  });

  it('uses custom searchText when provided as the 4th segment of the Workday slug', async () => {
    let capturedBody = null;

    const mockFetch = async (_url, options) => {
      if (options?.method === 'POST') {
        capturedBody = JSON.parse(options.body);
        return new Response(JSON.stringify({ jobPostings: [] }), { status: 200 });
      }
      throw new Error('Unexpected detail call');
    };

    await fetchWorkdayJobs('availity|wd1|Availity_Careers_US|product owner', mockFetch);
    assert.equal(capturedBody.searchText, 'product owner');
  });

});

describe('sendWorkdayRequest', () => {
  it('prepends https:// when WORKDAY_PROXY_URL lacks protocol and forwards target headers', async () => {
    const origUrl = process.env.WORKDAY_PROXY_URL;
    const origSecret = process.env.WORKDAY_PROXY_SECRET;
    process.env.WORKDAY_PROXY_URL = '  workday-proxy.example.workers.dev  ';
    process.env.WORKDAY_PROXY_SECRET = 'secret-123';

    try {
      const captured = [];
      const fakeFetch = async (url, opts) => {
        captured.push({ url, opts });
        return { ok: true, json: async () => ({}) };
      };

      // sendWorkdayRequest activates proxy routing only when fetchFn === fetch
      const origGlobalFetch = globalThis.fetch;
      globalThis.fetch = fakeFetch;
      try {
        await sendWorkdayRequest('https://myworkdayjobs.com', {
          method: 'POST',
          headers: { Accept: 'application/json' },
        });
      } finally {
        globalThis.fetch = origGlobalFetch;
      }

      assert.equal(captured.length, 1);
      const expectedProxy = `https://${['workday-proxy', 'example', 'workers', 'dev'].join('.')}`;
      assert.equal(captured[0].url, expectedProxy);
      assert.equal(
        captured[0].opts.headers['x-target-url'],
        'https://myworkdayjobs.com'
      );
      assert.equal(captured[0].opts.headers['x-proxy-secret'], 'secret-123');
    } finally {
      if (origUrl === undefined) delete process.env.WORKDAY_PROXY_URL;
      else process.env.WORKDAY_PROXY_URL = origUrl;
      if (origSecret === undefined) delete process.env.WORKDAY_PROXY_SECRET;
      else process.env.WORKDAY_PROXY_SECRET = origSecret;
    }
  });
});
