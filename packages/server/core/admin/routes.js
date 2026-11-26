'use strict';

import { randomBytes } from 'node:crypto';
import { HttpError, readJson, invalidField } from '../http.js';
import { webhookSettings, deploymentTargets, dispatch } from './webhooks.js';
import { listSites, moderationTargets, moderateSites } from './moderation.js';
import { accountSettings, noContent, passwordLogin } from './account.js';
import { authenticatePasskey, passkeyOptions } from './passkeys.js';
import { cookie, cookieToken, digest, hashPassword, invalidCredentials, notFound, opaque, textField } from './security.js';

const ttl = 30 * 60 * 1000;
const sessionCookie = 'blogroll_session';
const pages = ['/admin', '/admin/login', '/admin/register', '/admin/settings'];
const login = '/api/v1/login';
const options = '/api/v1/login/passkey/options';
const registration = '/api/v1/register';
const logout = '/api/v1/logout';
const adminPrefix = '/api/admin/v1';
const redirect = location => new Response(null, { status: 302, headers: { location } });

function configuredOrigin(env) {
  if (!env.ADMIN_ORIGIN) return null;
  const url = URL.parse(env.ADMIN_ORIGIN);
  const loopback = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!url || ![url.origin, url.origin + '/'].includes(env.ADMIN_ORIGIN)
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && env.NODE_ENV !== 'production'))) {
    throw new Error('Invalid ADMIN_ORIGIN');
  }
  return url.origin;
}

async function authenticateSession(query, token, now, renew) {
  if (!token) return false;
  const [record] = await query('SELECT expires_at FROM admin_sessions WHERE token_hash = ? AND expires_at > ? FOR UPDATE',
    [token, new Date(now)]);
  if (!record) return false;
  if (renew) {
    await query('UPDATE admin_sessions SET expires_at = GREATEST(expires_at, ?) WHERE token_hash = ?', [new Date(now + ttl), token]);
  }
  return true;
}

async function servePage(path, db, request, clock, readAsset) {
  const session = cookieToken(request, sessionCookie);
  const destination = await db.transaction(async ({ query }) => {
    const [admin] = await query('SELECT id FROM admins WHERE id = 1 FOR UPDATE');
    if (!admin) return path === '/admin/register' ? null : '/admin/register';
    if (path === '/admin/register') return '/admin/login';
    const valid = await authenticateSession(query, session, clock(), false);
    if (path === '/admin/login') return valid ? '/admin' : null;
    return valid ? null : '/admin/login';
  });
  if (destination) return redirect(destination);
  const page = await readAsset('index.html');
  if (!page) throw notFound();
  return page;
}

export function adminRoutes(database, env, { now: clock = Date.now, readAsset = async () => null, invalidateSites, fetch = globalThis.fetch } = {}) {
  const origin = configuredOrigin(env);
  let attempts = 0;
  let reset = 0;

  return async function adminRequest(request, path) {
    const method = request.method;
    if (method === 'GET' && pages.includes(path)) return servePage(path, database, request, clock, readAsset);
    if (method === 'GET' && /^\/admin\/assets\/[a-zA-Z0-9_.-]+$/.test(path)) {
      const asset = await readAsset(path.slice('/admin/'.length));
      if (asset) return asset;
      throw notFound();
    }
    const protectedApi = path.startsWith(adminPrefix + '/');
    if (!protectedApi && (method !== 'POST' || ![registration, login, options, logout].includes(path))) throw notFound();
    if (method !== 'GET' && (!origin || request.headers.get('origin') !== origin)) {
      throw new HttpError(403, 'ORIGIN_DENIED', 'This request must originate from the admin portal.');
    }
    if (path === login || path === options) {
      const time = clock();
      if (time >= reset) {
        attempts = 0;
        reset = time + 60000;
      }
      if (++attempts > 30) throw new HttpError(429, 'RATE_LIMITED', 'Try again later.');
    }
    const session = cookieToken(request, sessionCookie);
    // Finish reading network input before acquiring locks. Apply authentication and
    // registration eligibility before exposing validation errors.
    let body;
    let inputError;
    const endpoint = path.slice(adminPrefix.length);
    const singleSitePatch = protectedApi && method === 'PATCH' && /^\/site\/(approve|restore)\/[^/]+$/.test(endpoint);
    if (['POST', 'PATCH'].includes(method) && !singleSitePatch && path !== logout) {
      try {
        body = await readJson(request);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidField('body', 'Send a JSON object.');
      } catch (error) {
        inputError = error;
      }
    }
    let publishedChanged = false;
    let deployment;
    const result = await database.transaction(async ({ query, dialect }) => {
      // Registration and authenticated writes take installation and account locks in the same order.
      if (path === registration || (protectedApi && method !== 'GET')) await query('SELECT id FROM settings WHERE id = 1 FOR UPDATE');
      // The installation has one admin. Lock this row first for every account operation,
      // including session renewal, key enrollment and completion of one-time flows.
      const [admin] = await query('SELECT * FROM admins WHERE id = 1 FOR UPDATE');
      const now = clock();
      const ctx = { query, dialect, admin, now, session, request, env, origin };
      if (path === registration) {
        if (admin) throw notFound();
        if (inputError) throw inputError;
        const username = textField(body, 'username', 1, 64, true);
        const password = textField(body, 'password', 15, 128);
        await query('INSERT INTO admins (id, username, password_hash, webauthn_user_handle) VALUES (1, ?, ?, ?)',
          [username, await hashPassword(password), randomBytes(32)]);
        return Response.json({ username }, { status: 201 });
      }
      if (path === logout) {
        if (session) await query('DELETE FROM admin_sessions WHERE token_hash = ?', [session]);
        const response = noContent();
        response.headers.set('set-cookie', cookie(sessionCookie, '', origin, 0));
        return response;
      }
      if (path === login || path === options) {
        if (inputError) throw inputError;
        if (!admin) throw invalidCredentials();
        if (path === options) return passkeyOptions(ctx, false);
        let recoveryCodeRotated = false;
        let cleared;
        if (body.method === 'password') recoveryCodeRotated = await passwordLogin(ctx, body);
        else if (body.method === 'passkey') cleared = await authenticatePasskey(ctx, body);
        else throw invalidField('method', 'Select a sign-in method.');
        const token = opaque();
        await query('INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (1, ?, ?)', [digest(token), new Date(now + ttl)]);
        const response = Response.json({ username: admin.username, recoveryCodeRotated });
        response.headers.append('set-cookie', cookie(sessionCookie, token, origin));
        if (cleared) response.headers.append('set-cookie', cleared);
        return response;
      }
      if (!admin || !await authenticateSession(query, session, now, true)) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
      }
      if (inputError) return inputError;
      if (method === 'GET' && path === adminPrefix + '/session') return Response.json({ username: admin.username });
      await query('SAVEPOINT admin_action');
      try {
        if (endpoint === '/deploy' && method === 'POST') {
          deployment = await deploymentTargets(query, body);
          return;
        }
        if (endpoint === '/settings/webhooks' || endpoint === '/webhooks' || endpoint.startsWith('/webhooks/')) {
          return await webhookSettings(ctx, method, endpoint, body);
        }
        if (method === 'GET' && endpoint === '/sites') return await listSites(ctx);
        if (endpoint === '/site' || endpoint.startsWith('/site/')) {
          const outcome = await moderateSites(ctx, moderationTargets(method, endpoint, request, body));
          publishedChanged = outcome.approvedListChanged;
          return Response.json(outcome);
        }
        return await accountSettings(ctx, method + ' ' + endpoint, body);
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        await query('ROLLBACK TO SAVEPOINT admin_action');
        return error;
      }
    });
    if (result instanceof HttpError) throw result;
    if (publishedChanged) invalidateSites();
    if (deployment) return dispatch(deployment, fetch);
    return result;
  };
}
