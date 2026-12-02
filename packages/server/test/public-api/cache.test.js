'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { approvedSites } from '../../core/public-api/sites.js';

const request = new Request('https://service.example/api/v1/sites', { headers: { authorization: 'Bearer build' } });
function connectionFor(callback, readSites, secretRows = [{ secret: 'build' }]) {
  const settings = { id: 1, sitesRevision: 'revision' };
  return callback({
    orm: {
      select: () => ({
        from: table => table === settings
          ? { where: readSites, leftJoin: () => ({ where: () => ({ orderBy: readSites }) }) }
          : { where: () => secretRows },
      }),
    },
    schema: { installationSecrets: { id: 1, buildSecret: 'build' }, settings, sites: {} },
  });
}
const row = name => ({
  id: 1, siteName: name, siteDescription: 'about', siteUrl: 'https://example.com/', faviconUrl: 'https://example.com/icon',
});

test('an older concurrent fill cannot evict a newer cached revision', async () => {
  const firstFill = Promise.withResolvers();
  let reads = 0;
  const database = {
    withConnection: callback => connectionFor(callback, () => {
      reads++;
      if (reads === 1) return firstFill.promise;
      if (reads === 2) return [{ ...row('New'), revision: 9007199254740993n }];
      return [{ revision: 9007199254740993n }];
    }),
  };
  const list = approvedSites(database, {});
  const old = list(request);
  assert.equal((await (await list(request)).json())[0].siteName, 'New');
  firstFill.resolve([{ ...row('Old'), revision: 9007199254740992n }]);
  assert.equal((await (await old).json())[0].siteName, 'Old');
  assert.equal((await (await list(request)).json())[0].siteName, 'New');
  assert.equal(reads, 3);
});

test('authenticated quota renews after a minute, missing configuration fails closed', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1 });
  const database = { withConnection: callback => connectionFor(callback, () => [{ id: null, revision: 0n }]) };
  const list = approvedSites(database, { BLOGROLL_SITES_LIMIT_PER_MINUTE: 1 });
  assert.equal((await list(request)).status, 200);
  await assert.rejects(list(request), { status: 429 });
  t.mock.timers.tick(60000);
  assert.equal((await list(request)).status, 200);
  assert.equal((await approvedSites({ withConnection: callback => connectionFor(callback, undefined, []) }, {})(request)).status, 401);
  assert.throws(() => approvedSites(database, { BLOGROLL_SITES_LIMIT_PER_MINUTE: 0 }));
});
