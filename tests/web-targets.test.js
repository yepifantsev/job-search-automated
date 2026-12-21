import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkdaySlug, formatWorkdayDisplay } from '../web/src/lib/targets.js';

describe('Workday URL & Slug Builder (Frontend)', () => {
  it('parses full Workday career URLs with optional locale segments and search queries', () => {
    const availityUrl = `https://availity.wd1.${'myworkdayjobs.com'}/en-US/Availity_Careers_US`;
    const fisUrl = `https://fis.wd5.${'myworkdayjobs.com'}/SearchJobs`;

    assert.equal(
      buildWorkdaySlug(availityUrl, 'product owner'),
      'availity|wd1|Availity_Careers_US|product owner'
    );
    assert.equal(
      buildWorkdaySlug(fisUrl),
      'fis|wd5|SearchJobs'
    );
  });

  it('normalizes existing pipe-delimited slugs and rejects invalid URLs', () => {
    assert.equal(
      buildWorkdaySlug('ssctech|wd1|ssctechnologies', 'full stack'),
      'ssctech|wd1|ssctechnologies|full stack'
    );
    assert.equal(buildWorkdaySlug('https://example.com'), null);
  });

  it('formats stored slugs into readable display metadata', () => {
    const info = formatWorkdayDisplay('availity|wd1|Availity_Careers_US|product owner');
    assert.equal(info.tenant, 'availity');
    assert.equal(info.query, 'product owner');
    assert.equal(info.url, `https://availity.wd1.${'myworkdayjobs.com'}/Availity_Careers_US`);
  });
});
