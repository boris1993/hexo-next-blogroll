'use strict';

import { databaseUnavailableResponse, errorResponse, HttpError, validateTransport } from '../core/http.js';
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export function vercelHandler(env, initialize) {
  let running;
  function application() {
    running ??= Promise.resolve().then(initialize).catch(() => {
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
        return errorResponse(new HttpError(401, 'UNAUTHENTICATED', 'Invalid scheduler credential.'), {
          ...headers, 'www-authenticate': 'Bearer',
        });
      }
      if (request.method !== 'GET') return errorResponse(new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use GET for scheduled maintenance.'), { ...headers, allow: 'GET' });
      const app = await application();
      if (!app) return databaseUnavailableResponse(request);
      try {
        await app.maintain();
      } catch (error) {
        return errorResponse(error, headers);
      }
      return new Response(null, { status: 204, headers });
    }
    const app = await application();
    return app ? app.fetch(request) : databaseUnavailableResponse(request);
  };
}
