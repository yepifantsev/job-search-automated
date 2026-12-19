import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldEvaluateJob } from '../scripts/core/filters.js';

const mockUser = {
  includeTitleKeywords: ['engineer', 'developer', 'security'],
  excludeTitleKeywords: ['analog', 'hardware', 'program manager'],
  excludeKeywords: ['staffing', 'clearance required']
};

describe('shouldEvaluateJob', () => {
  it('accepts matching software engineering roles', () => {
    const job = { title: 'Senior Full-Stack Software Engineer', description: 'Node.js and TypeScript role.' };
    assert.equal(shouldEvaluateJob(job, mockUser), true);
  });

  it('rejects titles outside includeTitleKeywords', () => {
    const job = { title: 'Enterprise Account Executive', description: 'SaaS sales role.' };
    assert.equal(shouldEvaluateJob(job, mockUser), false);
  });

  it('rejects titles matching excludeTitleKeywords', () => {
    const job = { title: 'Analog Design Engineer', description: 'Silicon design role.' };
    assert.equal(shouldEvaluateJob(job, mockUser), false);
  });

  it('allows jobs mentioning excluded title words inside description only', () => {
    const job = { title: 'Senior Backend Engineer', description: 'Works closely with hardware teams.' };
    assert.equal(shouldEvaluateJob(job, mockUser), true);
  });

  it('rejects descriptions matching excludeKeywords', () => {
    const job = { title: 'Security Engineer', description: 'Top secret clearance required.' };
    assert.equal(shouldEvaluateJob(job, mockUser), false);
  });
});
