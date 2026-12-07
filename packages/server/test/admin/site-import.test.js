'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { startServer } from '../../index.js';
import { bindApplication } from '../../core/application.js';
import { freshDatabase } from '../../test-support/database.js';
import { freshD1 } from '../../test-support/d1.js';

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
  assert.deepEqual(await response.json(), { changedCount: paths.length, approvedListChanged: true });
  for (const client of clients) assert.deepEqual(await published(client), paths);
  assert.equal(await revision(), 1);

  await database.withConnection(async ({ orm, schema: { sites } }) => {
    const existing = { siteName: 'Existing', siteDescription: 'Description', faviconUrl: 'https://example.org/icon' };
    await orm.insert(sites).values([
      { ...existing, siteUrl: 'https://example.org/pending' },
      { ...existing, siteUrl: 'https://example.org/trash', deletedAt: new Date() },
    ]);
  });
  const freshPaths = paths.map(path => 'new' + path);
  // The last row collides after D1 has executed its first insert statement.
  for (const duplicate of ['pending', 'trash', paths[0], freshPaths[0]]) {
    const conflict = await post([...freshPaths, duplicate]);
    const error = await conflict.json();
    assert.equal(conflict.status, 409, JSON.stringify(error));
    assert.equal(error.error.code, 'SITE_URL_EXISTS');
  }
  assert.equal(Number((await database.query('SELECT count(*) AS total FROM sites'))[0].total), paths.length + 2);
  assert.equal(await revision(), 1);
  for (const client of clients) assert.deepEqual(await published(client), paths);

  const outcomes = await Promise.all(clients.map(client => post(['case0'], client)));
  assert.deepEqual(outcomes.map(result => result.status).sort(), [201, 409]);
  for (const client of clients) assert.deepEqual(await published(client), [...paths, 'case0']);
  assert.equal(await revision(), 2);

  const siteName = 'An existing blog with a name longer than twenty characters';
  const siteDescription = 'An existing description that exceeds the public form limit';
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
    const { env } = await freshDatabase(t, source);
    const owner = await startServer(env);
    let peer;
    try {
      peer = await startServer(env);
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
    origin: 'https://blogroll.example', fetch: bindApplication(database, {}).fetch,
  }));
  await verifyImport(database, clients);
});
