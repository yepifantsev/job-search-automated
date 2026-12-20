import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldEvaluateJob, stripJobBoilerplate } from '../scripts/core/filters.js';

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

describe('stripJobBoilerplate', () => {
  it('removes trailing Equal Opportunity Employer paragraphs while keeping technical requirements', () => {
    const raw = `We are looking for a Senior Full-Stack Engineer with TypeScript, Node.js, and PostgreSQL experience.
Build scalable REST APIs and automated CI/CD pipelines.

Intercontinental Exchange, Inc. is an Equal Opportunity Employer. All qualified applicants will receive consideration for employment without regard to legally protected characteristics.`;

    const cleaned = stripJobBoilerplate(raw);

    assert.equal(
      cleaned,
      'We are looking for a Senior Full-Stack Engineer with TypeScript, Node.js, and PostgreSQL experience.\nBuild scalable REST APIs and automated CI/CD pipelines.'
    );
  });

  it('cuts at the earliest footer marker when multiple legal sections exist', () => {
    const raw = `Core Stack: Vue 3, PHP 8, Docker, AWS.

Reasonable Accommodation
If you need assistance during the application process, contact HR.

Equal Opportunity Employer
We celebrate diversity and are committed to creating an inclusive environment.`;

    const cleaned = stripJobBoilerplate(raw);

    assert.equal(cleaned, 'Core Stack: Vue 3, PHP 8, Docker, AWS.');
  });

  it('returns the full description unchanged when no boilerplate markers are present', () => {
    const raw = 'Senior Security Engineer working on OAuth 2.0, OIDC, and JWT services.';
    assert.equal(stripJobBoilerplate(raw), raw);
  });

  it('handles empty or nullish input safely', () => {
    assert.equal(stripJobBoilerplate(''), '');
    assert.equal(stripJobBoilerplate(null), '');
    assert.equal(stripJobBoilerplate(undefined), '');
  });
});
