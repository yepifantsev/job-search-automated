import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildJobTag } from '../scripts/outputs/documents.js';

describe('buildJobTag', () => {
  it('abbreviates common senior/full-stack/forward-deployed engineering titles', () => {
    assert.equal(
      buildJobTag({ company: 'The Smyth Group', title: 'Senior Full-Stack Software Engineer' }),
      'TheSmythGroup_SrFSSoftwareEng'
    );
    assert.equal(
      buildJobTag({ company: 'Sentry', title: 'Forward Deployed Engineer' }),
      'Sentry_FDEng'
    );
  });

  it('caps combined company and role tag at 45 characters', () => {
    const tag = buildJobTag({
      company: 'VeryLongEnterpriseSoftwareCorp',
      title: 'Senior Principal Full Stack Platform Developer',
    });
    assert.ok(tag.length <= 45, `Expected <= 45 chars, got ${tag.length}: ${tag}`);
  });
});
