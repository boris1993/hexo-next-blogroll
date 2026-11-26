'use strict';

import { errorResponse, validateTransport } from '../core/http.js';
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export function vercelHandler(env, initialize) {
  let running;
  function application() {
    running ??= initialize().catch(error => {
      running = undefined;
      throw error;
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
      await (await application()).maintain();
      return new Response(null, { status: 204, headers });
    }
    return (await application()).fetch(request);
  };
}
