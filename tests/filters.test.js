import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldEvaluateJob, stripJobBoilerplate, extractSalaryRange } from '../scripts/core/filters.js';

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

describe('shouldEvaluateJob location and work mode filtering', () => {
  const baseUser = {
    includeTitleKeywords: ['software engineer', 'full stack'],
    excludeTitleKeywords: [],
    excludeKeywords: [],
    allowedLocations: ['Jacksonville, FL'],
    workModes: ['remote', 'hybrid', 'onsite'],
  };

  it('rejects Ashby onsite/hybrid roles in non-allowed cities like San Francisco', () => {
    const sfOnsiteJob = {
      title: 'Software Engineer, Full Stack',
      location: 'San Francisco, California - OnSite',
      description: 'Join our team in our San Francisco office.',
    };

    assert.equal(shouldEvaluateJob(sfOnsiteJob, baseUser), false);
  });

  it('rejects roles explicitly labeled Not Remote even if remote is in workModes', () => {
    const notRemoteJob = {
      title: 'Senior Full Stack Software Engineer',
      location: 'San Francisco, CA (Not Remote)',
      description: 'In-office role in SF.',
    };

    assert.equal(shouldEvaluateJob(notRemoteJob, baseUser), false);
  });

  it('allows remote roles regardless of city when remote is enabled', () => {
    const remoteJob = {
      title: 'Senior Full Stack Software Engineer',
      location: 'United States - Remote',
      description: 'Work from anywhere in the US.',
    };

    assert.equal(shouldEvaluateJob(remoteJob, baseUser), true);
  });

  it('allows onsite/hybrid roles matching allowedLocations', () => {
    const localHybridJob = {
      title: 'Senior Software Engineer',
      location: 'Jacksonville, Florida - Hybrid',
      description: 'Hybrid schedule in Jacksonville.',
    };

    assert.equal(shouldEvaluateJob(localHybridJob, baseUser), true);
  });

  it('requires remote mention in description when location is empty and workModes is remote-only', () => {
    const remoteOnlyUser = { ...baseUser, workModes: ['remote'] };
    const blankLocNoRemote = {
      title: 'Senior Software Engineer',
      location: '',
      description: 'Join our engineering team.',
    };
    const blankLocWithRemote = {
      title: 'Senior Software Engineer',
      location: '',
      description: 'This is a 100% remote engineering position.',
    };

    assert.equal(shouldEvaluateJob(blankLocNoRemote, remoteOnlyUser), false);
    assert.equal(shouldEvaluateJob(blankLocWithRemote, remoteOnlyUser), true);
  });

  it('rejects Hybrid roles in non-allowed cities or countries like Vienna or London', () => {
    const viennaHybrid = {
      title: 'Senior Full Stack Engineer',
      location: 'Vienna, Austria - Hybrid',
      description: 'Hybrid role in our Vienna office.',
    };
    const londonHybrid = {
      title: 'Senior Software Engineer',
      location: 'United Kingdom - London Local - Hybrid',
      description: 'Hybrid role in London.',
    };

    assert.equal(shouldEvaluateJob(viennaHybrid, baseUser), false);
    assert.equal(shouldEvaluateJob(londonHybrid, baseUser), false);
  });

  it('rejects Hybrid out-of-state roles even if the title mentions Remote', () => {
    const nycHybridWithRemoteTitle = {
      title: 'Full Stack Engineer (Remote)',
      location: 'New York City Office - Hybrid',
      description: 'Flexible hybrid schedule in NYC.',
    };
    const sfHqHybrid = {
      title: 'Senior Full Stack Software Engineer',
      location: 'San Francisco HQ - Hybrid',
      description: 'Hybrid in San Francisco.',
    };

    assert.equal(shouldEvaluateJob(nycHybridWithRemoteTitle, baseUser), false);
    assert.equal(shouldEvaluateJob(sfHqHybrid, baseUser), false);
  });

  it('allows Hybrid roles located in allowedLocations', () => {
    const jacksonvilleHybrid = {
      title: 'Senior Full Stack Engineer',
      location: 'Jacksonville, FL - Hybrid',
      description: 'Hybrid schedule in Jacksonville.',
    };

    assert.equal(shouldEvaluateJob(jacksonvilleHybrid, baseUser), true);
  });

  it('rejects remote roles restricted to non-US regions like India, EMEA, UK, or Canada', () => {
    const indiaRemote = {
      title: 'Senior Full Stack Software Engineer (India)',
      location: 'Remote',
      description: 'Remote role for candidates based in India.',
    };
    const emeaRemote = {
      title: 'Senior Software Engineer (EMEA)',
      location: 'Remote - Europe',
      description: 'Work remotely across EMEA.',
    };
    const canadaRemote = {
      title: 'Full Stack Engineer',
      location: 'Remote - Canada',
      description: 'Remote within Canada.',
    };

    assert.equal(shouldEvaluateJob(indiaRemote, baseUser), false);
    assert.equal(shouldEvaluateJob(emeaRemote, baseUser), false);
    assert.equal(shouldEvaluateJob(canadaRemote, baseUser), false);
  });

  it('allows US remote roles and does not confuse Indiana with India', () => {
    const usRemote = {
      title: 'Senior Full Stack Software Engineer (US Remote)',
      location: 'Remote - United States',
      description: 'Remote across the US.',
    };
    const indianaRemote = {
      title: 'Senior Software Engineer',
      location: 'Remote - Indiana, USA',
      description: 'Remote role in Indiana.',
    };

    assert.equal(shouldEvaluateJob(usRemote, baseUser), true);
    assert.equal(shouldEvaluateJob(indianaRemote, baseUser), true);
  });
});

describe('extractSalaryRange', () => {
  it('extracts and normalizes shorthand k ranges like $180k–$220k', () => {
    const job = {
      description: 'Base compensation for this role is $180k–$220k plus equity.',
    };
    assert.equal(extractSalaryRange(job), '$180k–$220k');
  });

  it('normalizes full dollar amounts like $180,000 - $220,000 into $180k–$220k', () => {
    const job = {
      description: 'Salary range: $180,000 - $220,000 USD depending on experience.',
    };
    assert.equal(extractSalaryRange(job), '$180k–$220k');
  });

  it('handles ranges written with "to" and missing second dollar sign', () => {
    const job = {
      description: 'Expected pay is $150K to 190K annually.',
    };
    assert.equal(extractSalaryRange(job), '$150k–$190k');
  });

  it('prefers explicit job.salary field when provided by the fetcher', () => {
    const job = {
      salary: '$165k - $195k',
      description: 'Other text without numbers.',
    };
    assert.equal(extractSalaryRange(job), '$165k - $195k');
  });

  it('returns null when no compensation range is mentioned', () => {
    const job = {
      description: 'Competitive salary and full benefits package.',
    };
    assert.equal(extractSalaryRange(job), null);
  });
});
