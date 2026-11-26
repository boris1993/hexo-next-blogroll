'use strict';

import { databaseConfig } from './database/config.js';
import { openDatabase } from './database/adapter.js';
import { migrate } from './database/migrate.js';
import { errorResponse, validateTransport } from './http.js';
import { submit } from './public-api/submit.js';
import { runMaintenance } from './maintenance.js';
import { adminRoutes } from './admin/routes.js';
import { approvedSites } from './public-api/sites.js';

export async function createApplication(env, dependencies = {}) {
  const database = openDatabase(databaseConfig(env), { onPool: dependencies.onPool });
  try {
    const application = bindApplication(database, env, dependencies);
    await migrate(database, env);
    return application;
  } catch (error) {
    await database.close();
    throw error;
  }
}

export function bindApplication(database, env, dependencies = {}) {
  const { fetch = globalThis.fetch } = dependencies;
  const list = approvedSites(database, env);
  const admin = adminRoutes(database, { ...dependencies, invalidateSites: list.invalidate });
  return {
    database,
    async fetch(request) {
      const url = new URL(request.url);
      const path = url.pathname;
      const submission = path === '/api/v1/submit';
      let response;
      try {
        validateTransport(url, env);
        if (submission && request.method === 'OPTIONS') {
          response = new Response(null, { status: 204, headers: {
            'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'Content-Type',
          } });
        } else if (submission && request.method === 'POST') {
          response = await submit(request, database, env, fetch);
        } else if (path === '/api/v1/sites' && request.method === 'GET') {
          response = await list(request);
        } else {
          response = await admin(request, path);
        }
      } catch (error) {
        response = errorResponse(error);
      }
      if (submission) response.headers.set('access-control-allow-origin', '*');
      response.headers.set('cache-control', 'no-store');
      return response;
    },
    maintain: () => runMaintenance(database, dependencies.now?.() ?? Date.now()),
    close: database.close,
  };
}
