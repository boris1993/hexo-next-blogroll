'use strict';

import { bindApplication } from '../core/service.js';
import { openD1Database, assertD1Ready } from '../core/database/d1-adapter.js';
import { databaseUnavailableResponse } from '../core/http.js';

const applications = new WeakMap();

async function getApplication(env) {
  const existing = applications.get(env);
  if (existing) return existing;
  const database = openD1Database(env.DB);
  await assertD1Ready(database);
  // Cache only ready applications. A cold request performs its own D1 I/O.
  const concurrent = applications.get(env);
  if (concurrent) return concurrent;
  const app = bindApplication(database, env, {
    async readAsset(path) {
      const response = await env.ASSETS.fetch(new Request('https://assets.internal/' + path));
      return response.ok ? new Response(response.body, response) : null;
    },
  });
  applications.set(env, app);
  return app;
}

export default {
  async fetch(request, env) {
    try {
      const app = await getApplication(env);
      return await app.fetch(request);
    } catch {
      console.error('Cloudflare D1 is unavailable. Check the DB binding and deployment migrations.');
      return databaseUnavailableResponse(request);
    }
  },
  async scheduled(event, env) {
    const app = await getApplication(env);
    await app.maintain();
  },
};
