'use strict';

import { createServer } from 'node:http';
import { BlockList, isIP } from 'node:net';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { errorResponse, validateTransport } from './core/http.js';
import { createAssetReader } from './assets.js';
import { createApplication } from './core/application.js';
import { migrateDatabase } from './scripts/db-migrate.js';

const readAsset = createAssetReader(new URL('./admin/dist/', import.meta.url));

export function nodeRequestURL(env) {
  const loopback = new BlockList();
  loopback.addSubnet('127.0.0.0', 8);
  loopback.addAddress('::1', 'ipv6');
  const proxies = new BlockList();
  for (const value of (env.TRUSTED_PROXY_IPS ?? '').split(',').map(ip => ip.trim()).filter(Boolean)) {
    const family = isIP(value);
    if (!family) throw new Error('TRUSTED_PROXY_IPS must contain a comma-separated list of IP addresses');
    proxies.addAddress(value, family === 6 ? 'ipv6' : 'ipv4');
  }
  return incoming => {
    const host = incoming.headers.host;
    if (incoming.headersDistinct.host?.length !== 1 || !host
      || !/^(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::[0-9]+)?$/i.test(host)
      || !incoming.url.startsWith('/') || /[\\#]/.test(incoming.url)) return null;
    const peer = incoming.socket.remoteAddress;
    const family = isIP(peer) === 6 ? 'ipv6' : 'ipv4';
    const trusted = peer && proxies.check(peer, family);
    let scheme = incoming.socket.encrypted ? 'https' : 'http';
    if (trusted && incoming.headers['x-forwarded-proto'] !== undefined) {
      scheme = incoming.headers['x-forwarded-proto'];
      if (!['http', 'https'].includes(scheme)) return null;
    }
    const url = URL.parse(scheme + '://' + host + incoming.url);
    if (url) validateTransport(url, env, trusted || Boolean(peer && loopback.check(peer, family)));
    return url;
  };
}

export async function startServer(env = process.env, dependencies) {
  const requestURL = nodeRequestURL(env);
  if (env.BLOGROLL_AUTO_MIGRATE !== 'false') await migrateDatabase(env);
  const app = await createApplication(env, { readAsset, ...dependencies });
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = requestURL(incoming);
      if (!url) {
        incoming.resume();
        outgoing.writeHead(400, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        outgoing.end(JSON.stringify({ error: { code: 'INVALID_REQUEST', message: 'Invalid request address.' } }));
        return;
      }
      const request = new Request(url, {
        method: incoming.method,
        headers: incoming.headers,
        body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Readable.toWeb(incoming),
        duplex: 'half',
      });
      const response = await app.fetch(request);
      incoming.resume();
      const headers = Object.fromEntries(response.headers);
      if (headers['set-cookie']) headers['set-cookie'] = response.headers.getSetCookie();
      outgoing.writeHead(response.status, headers);
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      incoming.resume();
      const response = errorResponse(error);
      outgoing.writeHead(response.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      outgoing.end(await response.text());
    }
  });
  try {
    server.listen(Number(env.PORT ?? 3000), env.HOST);
    await once(server, 'listening');
  } catch (error) {
    await app.close();
    throw error;
  }
  let running;
  function maintain() {
    running ??= app.maintain().catch(() => console.error('Scheduled database cleanup failed')).finally(() => { running = null; });
    return running;
  }
  await maintain();
  const interval = setInterval(maintain, 60 * 60 * 1000);
  interval.unref();
  return {
    maintain, server, database: app.database,
    async close() {
      clearInterval(interval);
      await running;
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await app.close();
    },
  };
}

if (import.meta.main) {
  const service = await startServer();
  console.log(`Blogroll listening on port ${service.server.address().port}`);
  process.once('SIGTERM', () => service.close());
  process.once('SIGINT', () => service.close());
}
