'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { startServer } from '../../index.js';
import { bindApplication } from '../../core/application.js';
import { adminUnit } from '../../core/admin/unit-of-work.js';
import { importSites } from '../../core/admin/site-import.js';
import { freshDatabase } from '../../test-support/database.js';
import { freshD1 } from '../../test-support/d1.js';

const env = { TURNSTILE_SECRET_KEY: 'test' };
const dependencies = { fetch: async () => Response.json({ success: true, action: 'blogroll_submit' }) };
const grid = paths => ({
  source: ['{% linkgrid %}', ...paths.map(path =>
    `Site | https://example.org/${path} | Description | https://example.org/favicon`), '{% endlinkgrid %}'].join('\n'),
});

async function verifyImport(database, clients) {
  const credentials = { username: 'Owner', password: 'password' };
  const send = (client, path, body, headers) => client.fetch(new Request(client.origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { origin: client.origin, 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const owner = clients[0];
  const endpoint = '/api/admin/v1/sites/import';
  const [{ secret }] = await database.query('SELECT build_secret AS secret FROM installation_secrets');
  assert.equal((await send(owner, '/api/v1/register', credentials)).status, 201);
  const login = await send(owner, '/api/v1/login', { ...credentials, method: 'password' });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const post = (paths, client = owner) => send(client, endpoint, grid(paths), { cookie });
  const revision = async () => Number((await database.query('SELECT sites_revision AS revision FROM settings'))[0].revision);
  const published = async client => {
    const res = await send(client, '/api/v1/sites', undefined, { authorization: 'Bearer ' + secret });
    assert.equal(res.status, 200);
    return (await res.json()).map(site => new URL(site.siteUrl).pathname.slice(1));
  };

  assert.equal((await send(owner, endpoint, {})).status, 401);
  assert.equal((await send(owner, endpoint, {}, { cookie, origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await send(owner, endpoint, { source: 'not a linkgrid' }, { cookie })).status, 400);
  for (const client of clients) assert.deepEqual(await published(client), []);
  const paths = Array.from({ length: 25 }, (_, index) => 'Case' + index);
  const response = await post(paths);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { changedCount: paths.length, approvedListChanged: true, skipped: [] });
  for (const client of clients) assert.deepEqual(await published(client), paths);
  assert.equal(await revision(), 1);

  await database.withConnection(async ({ orm, schema: { sites } }) => {
    const existing = { siteName: 'Existing', siteDescription: 'Description', faviconUrl: 'https://example.org/icon' };
    await orm.insert(sites).values([
      { ...existing, siteUrl: 'https://example.org/pending' },
      { ...existing, siteUrl: 'https://example.org/trash', deletedAt: new Date() },
    ]);
  });
  const skipped = paths => paths.map(path => ({ siteName: 'Site', siteUrl: 'https://example.org/' + path }));
  const mixed = await post(['pending', 'fresh', 'trash', 'fresh', paths[0], 'fresh']);
  assert.equal(mixed.status, 201);
  assert.deepEqual(await mixed.json(), { changedCount: 1, approvedListChanged: true, skipped: skipped(['pending', 'trash', 'fresh', paths[0], 'fresh']) });
  assert.equal(await revision(), 2);
  const all = await post(['pending', 'trash', 'fresh']);
  assert.equal(all.status, 200);
  assert.deepEqual(await all.json(), { changedCount: 0, approvedListChanged: false, skipped: skipped(['pending', 'trash', 'fresh']) });
  assert.equal(await revision(), 2);
  const invalid = await send(owner, endpoint, { source: '{% lg %}\nName | /valid\nBad |\n{% endlg %}' }, { cookie });
  assert.equal(invalid.status, 400);
  assert.deepEqual((await invalid.json()).error, { code: 'REQUIRED', field: 'siteUrl', line: 3, message: 'This field is required.' });

  const outcomes = await Promise.all(clients.map(client => post(['case0'], client)));
  assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 201]);
  for (const client of clients) assert.deepEqual(await published(client), [...paths, 'fresh', 'case0']);
  assert.equal(await revision(), 3);

  // Simulate a database constraint outside the URL uniqueness rule.
  if (database.dialect === 'd1') {
    await database.query("CREATE TRIGGER reject_import BEFORE INSERT ON sites WHEN NEW.site_name = 'Rejected' BEGIN SELECT RAISE(ABORT, 'rejected'); END");
  } else {
    await database.query("ALTER TABLE sites ADD CONSTRAINT reject_import CHECK (site_name <> 'Rejected')");
  }
  const failed = await send(owner, endpoint, {
    source: '{% lg %}\nEarlier | /rollback\nRejected | /rejected\n{% endlg %}',
  }, { cookie });
  assert.equal(failed.status, 500);
  assert.deepEqual((await failed.json()).error, { code: 'INTERNAL_ERROR', message: 'Internal server error.' });
  assert.deepEqual(await database.query("SELECT id FROM sites WHERE site_url IN ('/valid', '/rollback', '/rejected')"), []);
  assert.equal(await revision(), 3);

  const raceSite = { siteName: 'Visitor', siteUrl: 'https://example.org/race', faviconUrl: 'https://example.org/icon', siteDescription: 'Description' };
  const [publicResult, ownerResult] = await Promise.all([
    send(clients[1], '/api/v1/submit', { ...raceSite, turnstileToken: 'token' }), post(['race']),
  ]);
  const imported = publicResult.status === 409;
  assert.equal(publicResult.status, imported ? 409 : 201);
  assert.equal(ownerResult.status, imported ? 201 : 200);
  assert.deepEqual(await ownerResult.json(), { changedCount: Number(imported), approvedListChanged: imported, skipped: imported ? [] : skipped(['race']) });
  assert.equal(await revision(), 3 + Number(imported));

  const siteName = 'An existing blog with a name longer than twenty characters';
  const siteDescription = '🌍'.repeat(101);
  const literal = await send(owner, endpoint, {
    source: [
      '{% lg %}',
      `${siteName} | http://EXAMPLE.org/Raw | ${siteDescription} | ./favicon.ico`,
      'No optional fields | https://example.org/blank',
      '{% endlg %}',
    ].join('\n'),
  }, { cookie });
  assert.equal(literal.status, 201, await literal.clone().text());
  const res = await send(clients[1], '/api/v1/sites', undefined, { authorization: 'Bearer ' + secret });
  assert.deepEqual((await res.json()).slice(-2), [
    { siteName, siteDescription, siteUrl: 'http://EXAMPLE.org/Raw', faviconUrl: './favicon.ico' },
    { siteName: 'No optional fields', siteDescription: '', siteUrl: 'https://example.org/blank', faviconUrl: '' },
  ]);
}

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} imports approved links atomically over HTTP and updates warmed instances`, { skip: !source }, async t => {
    const { env: dbEnv } = await freshDatabase(t, source);
    const config = { ...dbEnv, ...env };
    const owner = await startServer(config, dependencies);
    let peer;
    try {
      peer = await startServer(config, dependencies);
      await verifyImport(owner.database, [owner, peer].map(({ server }) => ({
        fetch, origin: 'http://127.0.0.1:' + server.address().port,
      })));
    } finally {
      await peer?.close();
      await owner.close();
    }
  });
}

test('D1 imports approved links in one atomic batch and updates warmed instances', { skip: !process.env.TEST_WRANGLER }, async t => {
  const { database } = await freshD1(t);
  const clients = Array.from({ length: 2 }, () => ({
    origin: 'https://blogroll.example', fetch: bindApplication(database, env, dependencies).fetch,
  }));
  await verifyImport(database, clients);
});

test('D1 rechecks which exact URLs exist when a concurrent change preserves the match count', { skip: !process.env.TEST_WRANGLER }, async t => {
  const { database } = await freshD1(t);
  await database.query("INSERT INTO sites (site_name, site_url, site_description, favicon_url) VALUES ('Old', '/A', '', '')");
  let batches = 0;
  const racing = {
    ...database,
    withConnection: work => database.withConnection(connection => {
      const orm = Object.create(connection.orm);
      orm.batch = async queries => {
        if (++batches === 1) {
          // Between the pre-read and commit, cleanup removes A and a public submission claims B.
          await database.query("DELETE FROM sites WHERE site_url = '/A'");
          await database.query("INSERT INTO sites (site_name, site_url, site_description, favicon_url) VALUES ('Visitor', '/B', '', '')");
        }
        return connection.orm.batch(queries);
      };
      return work({ ...connection, orm });
    }),
  };
  const result = await adminUnit(racing, ctx => importSites(ctx, {
    source: '{% lg %}\nFirst | /A\nSecond | /B\nThird | /A\n{% endlg %}',
  }));
  assert.equal(batches, 2);
  assert.deepEqual(result, {
    changedCount: 1, approvedListChanged: true,
    skipped: [{ siteName: 'Second', siteUrl: '/B' }, { siteName: 'Third', siteUrl: '/A' }],
  });
  assert.deepEqual(await database.query('SELECT site_name, is_approved FROM sites ORDER BY id'), [
    { site_name: 'Visitor', is_approved: 0 }, { site_name: 'First', is_approved: 1 },
  ]);
});
