'use strict';

import { databaseUnavailableResponse, errorResponse, validateTransport } from '../core/http.js';
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export function vercelHandler(env, initialize) {
  let running;
  function application() {
    running ??= Promise.resolve().then(() => {
      if (env.BLOGROLL_MIGRATION_DATABASE_URL !== undefined) {
        console.error('Remove BLOGROLL_MIGRATION_DATABASE_URL from the Vercel Function environment. Supply it to the build only.');
        return null;
      }
      return initialize();
    }).catch(() => {
      running = undefined;
      console.error('Vercel database is unavailable. Check the deployment migration status.');
      return null;
    });
    return running;
  }

  return async function fetch(request) {
    const headers = { 'cache-control': 'no-store' };
    const url = new URL(request.url);
    if (url.pathname === '/api/maintenance') {
      try {
        validateTransport(url, env);
      } catch (error) {
        const response = errorResponse(error);
        response.headers.set('cache-control', 'no-store');
        return response;
      }
      const expected = env.CRON_SECRET;
      if (!expected || !timingSafeEqual(digest('Bearer ' + expected), digest(request.headers.get('authorization') ?? ''))) {
        return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid scheduler credential.' } }, {
          status: 401, headers: { ...headers, 'www-authenticate': 'Bearer' },
        });
      }
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
      const app = await application();
      if (!app) return databaseUnavailableResponse(request);
      await app.maintain();
      return new Response(null, { status: 204, headers });
    }
    const app = await application();
    return app ? app.fetch(request) : databaseUnavailableResponse(request);
  };
}
