import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWorkdayJobs } from '../scripts/fetchers/workday.fetcher.js';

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
