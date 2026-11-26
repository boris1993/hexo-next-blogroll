'use strict';

import { databaseConfig } from './database/config.js';
import { openDatabase } from './database/adapter.js';
import { migrate } from './database/migrate.js';
import { HttpError, errorResponse } from './http.js';
import { submit } from './public-api/submit.js';
import { approvedSites } from './public-api/sites.js';

export async function createApplication(env, { fetch = globalThis.fetch } = {}) {
  const database = openDatabase(databaseConfig(env));
  let list;
  try {
    list = approvedSites(database, env);
    await migrate(database);
  } catch (error) {
    await database.close();
    throw error;
  }
  return {
    database,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const submission = path === '/api/v1/submit';
      let response;
      try {
        if (submission && request.method === 'OPTIONS') {
          response = new Response(null, { status: 204, headers: {
            'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'Content-Type',
          } });
        } else if (submission && request.method === 'POST') {
          response = await submit(request, database, env, fetch);
        } else if (path === '/api/v1/sites' && request.method === 'GET') {
          response = await list(request);
        } else {
          throw new HttpError(404, 'NOT_FOUND', 'Not found.');
        }
      } catch (error) {
        response = errorResponse(error);
      }
      if (submission) response.headers.set('access-control-allow-origin', '*');
      response.headers.set('cache-control', 'no-store');
      return response;
    },
    close: database.close,
  };
}
