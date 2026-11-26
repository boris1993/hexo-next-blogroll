'use strict';

import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { readAsset } from './assets.js';
import { createApplication } from './core/application.js';

export async function startServer(env = process.env, dependencies) {
  const app = await createApplication(env, { readAsset, ...dependencies });
  const server = createServer(async (incoming, outgoing) => {
    try {
      const request = new Request(new URL(incoming.url, 'http://localhost'), {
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
    } catch {
      outgoing.writeHead(500, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      outgoing.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }));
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
