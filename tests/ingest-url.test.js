import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUrl,
  htmlToPlainText,
  extractFromJsonLd,
  extractFromNextData,
} from '../scripts/ingest-url.js';

describe('ingest-url helpers', () => {
  describe('normalizeUrl', () => {
    it('strips known tracking query parameters while preserving functional ones', () => {
      const url = new URL('/widewail/jobs/03960d55-972e-4907-bb66-3fb5686bd7f7', 'https://rippling.com');
      url.searchParams.set('jobSite', 'LinkedIn');
      url.searchParams.set('utm_source', 'newsletter');
      url.searchParams.set('gh_jid', '12345');

      const expected = new URL('/widewail/jobs/03960d55-972e-4907-bb66-3fb5686bd7f7', 'https://rippling.com');
      expected.searchParams.set('gh_jid', '12345');

      assert.equal(normalizeUrl(url.toString()), expected.toString());
    });

    it('leaves clean URLs unchanged', () => {
      const clean = new URL('/careers/senior-engineer', 'https://example.com').toString();
      assert.equal(normalizeUrl(clean), clean);
    });
  });

  describe('htmlToPlainText', () => {
    it('strips scripts/styles, converts block tags to newlines, and decodes entities', () => {
      const html = `
        <style>.hidden { display: none; }</style>
        <script>window.__INIT__ = true;</script>
        <div><h2>Responsibilities</h2><ul><li>Build &amp; ship APIs</li><li>Own CI/CD</li></ul></div>
      `;
      const text = htmlToPlainText(html);

      assert.ok(!text.includes('display: none'));
      assert.ok(!text.includes('__INIT__'));
      assert.ok(text.includes('Responsibilities'));
      assert.ok(text.includes('- Build & ship APIs'));
      assert.ok(text.includes('- Own CI/CD'));
    });
  });

  describe('extractFromJsonLd', () => {
    it('extracts title, company, salary, location, and description from a JobPosting block', () => {
      const html = `
        <html><head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          "title": "Staff Backend Engineer &amp; Architect",
          "hiringOrganization": {
            "@type": "Organization",
            "name": "Acme Cloud"
          },
          "jobLocationType": "TELECOMMUTE",
          "jobLocation": {
            "@type": "Place",
            "address": {
              "@type": "PostalAddress",
              "addressLocality": "Jacksonville",
              "addressRegion": "FL",
              "addressCountry": "US"
            }
          },
          "baseSalary": {
            "@type": "MonetaryAmount",
            "currency": "USD",
            "value": {
              "@type": "QuantitativeValue",
              "minValue": 160000,
              "maxValue": 195000,
              "unitText": "YEAR"
            }
          },
          "description": "<p>Design distributed Node.js and TypeScript services with automated testing.</p>"
        }
        </script>
        </head><body></body></html>
      `;

      const job = extractFromJsonLd(html);

      assert.ok(job);
      assert.equal(job.title, 'Staff Backend Engineer & Architect');
      assert.equal(job.company, 'Acme Cloud');
      assert.equal(job.location, 'Remote | Jacksonville, FL, US');
      assert.equal(job.salary, '$160k–$195k');
      assert.equal(
        job.description,
        'Design distributed Node.js and TypeScript services with automated testing.'
      );
    });

    it('extracts JobPosting nested inside an @graph array', () => {
      const html = `
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", "name": "Careers" },
            {
              "@type": "JobPosting",
              "title": "Senior Platform Engineer",
              "hiringOrganization": "GraphCorp",
              "description": "Build resilient cloud infrastructure."
            }
          ]
        }
        </script>
      `;

      const job = extractFromJsonLd(html);

      assert.ok(job);
      assert.equal(job.title, 'Senior Platform Engineer');
      assert.equal(job.company, 'GraphCorp');
      assert.equal(job.location, 'Unknown');
      assert.equal(job.salary, null);
    });

    it('returns null when no JobPosting JSON-LD is present', () => {
      const html = '<html><body><h1>Careers</h1></body></html>';
      assert.equal(extractFromJsonLd(html), null);
    });
  });

  describe('extractFromNextData', () => {
    it('extracts nested job fields from __NEXT_DATA__ hydration JSON', () => {
      const longDescription =
        '<p>We are seeking a Senior Engineer experienced with Node.js, Vue 3, PostgreSQL, and CI/CD automation to lead core platform services across distributed teams.</p>' +
        '<p>You will design APIs, write comprehensive automated tests, and collaborate across engineering and product.</p>';

      const nextPayload = {
        props: {
          pageProps: {
            initialState: {
              jobDetail: {
                title: 'Senior Full-Stack Engineer',
                companyName: 'NextGen Systems',
                location: { name: 'Remote (US)' },
                descriptionHtml: longDescription,
              },
            },
          },
        },
      };

      const html = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
        nextPayload
      )}</script></body></html>`;

      const job = extractFromNextData(html);

      assert.ok(job);
      assert.equal(job.title, 'Senior Full-Stack Engineer');
      assert.equal(job.company, 'NextGen Systems');
      assert.equal(job.location, 'Remote (US)');
      assert.ok(job.description.includes('Node.js, Vue 3, PostgreSQL'));
    });

    it('returns null when __NEXT_DATA__ is absent or lacks job data', () => {
      const html = '<html><body><script id="__NEXT_DATA__">{"props":{}}</script></body></html>';
      assert.equal(extractFromNextData(html), null);
    });
  });
});
