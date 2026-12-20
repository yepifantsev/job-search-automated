import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { seedTenant } from '../scripts/seed-tenant.js';

describe('seedTenant CLI helper', () => {
  const silentLogger = { log: () => {}, error: () => {} };

  it('seeds new job IDs exclusively for the requested tenant without affecting other tenants', async () => {
    const tenants = {
      oleg: { id: 'uuid-oleg', userId: 'oleg', targets: { greenhouse: ['rfsmart'] } },
      sean: { id: 'uuid-sean', userId: 'sean', targets: { greenhouse: ['cloudflare'], lever: ['sectigo'] } },
    };

    const seenByTenant = {
      'uuid-oleg': new Set(['gh-oleg-1']),
      'uuid-sean': new Set(['gh-cf-existing']),
    };

    const bulkCalls = [];

    const mockStorage = {
      mode: 'mock',
      async getTenantByUserId(userId) {
        return tenants[userId] || null;
      },
      async getSeenJobIds(tenant) {
        return new Set(seenByTenant[tenant.id] || []);
      },
      async bulkSeedSeenJobs(tenant, jobIds) {
        bulkCalls.push({ tenantId: tenant.id, jobIds });
        for (const id of jobIds) seenByTenant[tenant.id].add(id);
        return jobIds.length;
      },
    };

    const mockFetchBoardJobs = async (ats, slug) => {
      if (ats === 'greenhouse' && slug === 'cloudflare') {
        return [
          { id: 'gh-cf-existing', title: 'Old Role' },
          { id: 'gh-cf-new-1', title: 'Product Owner' },
        ];
      }
      if (ats === 'lever' && slug === 'sectigo') {
        return [{ id: 'lever-sec-1', title: 'Solutions Engineer' }];
      }
      throw new Error(`Unexpected fetch for ${ats}/${slug}`);
    };

    const result = await seedTenant('sean', {
      storage: mockStorage,
      fetchBoardJobs: mockFetchBoardJobs,
      logger: silentLogger,
    });

    assert.equal(result.error, undefined);
    assert.equal(result.seeded, 2);
    assert.equal(result.totalSeen, 3);

    // Verify bulkSeedSeenJobs was called strictly for Sean's UUID
    assert.equal(bulkCalls.length, 1);
    assert.equal(bulkCalls[0].tenantId, 'uuid-sean');
    assert.deepEqual(bulkCalls[0].jobIds, ['gh-cf-new-1', 'lever-sec-1']);

    // Verify Oleg's seen set remained completely untouched
    assert.deepEqual([...seenByTenant['uuid-oleg']], ['gh-oleg-1']);
  });

  it('exits gracefully without crashing when the tenant is not onboarded yet', async () => {
    let bulkCalled = false;

    const mockStorage = {
      mode: 'mock',
      async getTenantByUserId() {
        return null;
      },
      async bulkSeedSeenJobs() {
        bulkCalled = true;
      },
    };

    const result = await seedTenant('unregistered-user', {
      storage: mockStorage,
      fetchBoardJobs: async () => {
        throw new Error('Should not fetch boards for missing tenant');
      },
      logger: silentLogger,
    });

    assert.equal(result.error, 'tenant_not_found');
    assert.equal(result.seeded, 0);
    assert.equal(bulkCalled, false);
  });

  it('handles missing userId argument gracefully', async () => {
    const result = await seedTenant('', {
      storage: { mode: 'mock' },
      logger: silentLogger,
    });

    assert.equal(result.error, 'missing_user_id');
    assert.equal(result.seeded, 0);
  });
});
