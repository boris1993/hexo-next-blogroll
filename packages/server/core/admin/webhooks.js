'use strict';

import { eq } from 'drizzle-orm';
import { noContent, HttpError, invalidField } from '../http.js';
import { locked, returningId, write } from './unit-of-work.js';
import { notFound, textField } from './security.js';

function parseTarget(value) {
  const url = URL.parse(value);
  const authority = /^https:\/\/([^/?#\\]+)/i.exec(value)?.[1];
  if (!authority || !url || url.protocol !== 'https:' || !url.hostname || url.username || url.password
    || authority.includes('@') || /[#\\\r\n\t]/.test(value)) {
    throw invalidField('url', 'INVALID_WEBHOOK_URL', 'Enter an absolute HTTPS URL without credentials or a fragment.');
  }
  if (Buffer.byteLength(url.href) > 65535) throw invalidField('url', 'TOO_MANY_BYTES', 'The URL exceeds 65535 bytes.', { max: 65535 });
  return url;
}

function summary(row) {
  return { id: row.id, name: row.name, hostname: parseTarget(row.url).hostname };
}

export async function webhookSettings(ctx, method, endpoint, body) {
  const { orm, schema: { settings, webhooks } } = ctx;
  if (endpoint === '/webhooks/status') {
    if (method === 'GET') {
      const [row] = await orm.select({ webhooksEnabled: settings.webhooksEnabled }).from(settings).where(eq(settings.id, 1));
      return Response.json(row);
    }
    if (method !== 'PATCH') throw notFound();
    if (typeof body.webhooksEnabled !== 'boolean') throw invalidField('webhooksEnabled', 'INVALID_TYPE', 'Choose whether webhooks are enabled.');
    await write(ctx, orm.update(settings).set({ webhooksEnabled: body.webhooksEnabled }).where(eq(settings.id, 1)));
    return Response.json({ webhooksEnabled: body.webhooksEnabled });
  }
  if (endpoint === '/webhooks') {
    if (method === 'GET') return Response.json((await orm.select().from(webhooks).orderBy(webhooks.id)).map(summary));
    if (method !== 'POST') throw notFound();
    const name = textField(body, 'name', 1, 32768, true);
    const url = parseTarget(textField(body, 'url', 1, 32768, true));
    const insert = orm.insert(webhooks).values({ name, url: url.href });
    return returningId(ctx, insert, webhooks, id => Response.json({ id, name, hostname: url.hostname }, { status: 201 }));
  }
  const match = /^\/webhooks\/([1-9]\d*)$/.exec(endpoint);
  const id = Number(match?.[1]);
  if (!match || id > 2147483647 || !['PATCH', 'DELETE'].includes(method)) throw notFound();
  const [row] = await locked(ctx, orm.select().from(webhooks).where(eq(webhooks.id, id)));
  if (!row) throw notFound();
  if (method === 'DELETE') {
    await write(ctx, orm.delete(webhooks).where(eq(webhooks.id, id)));
    return noContent();
  }
  if (body.name === undefined && body.url === undefined) throw invalidField('name', 'REQUIRED', 'Supply a name or URL to update.');
  if (body.name !== undefined) row.name = textField(body, 'name', 1, 32768, true);
  if (body.url !== undefined) row.url = parseTarget(textField(body, 'url', 1, 32768, true)).href;
  await write(ctx, orm.update(webhooks).set({ name: row.name, url: row.url }).where(eq(webhooks.id, id)));
  return Response.json(summary(row));
}

export async function deploymentTargets({ orm, schema: { settings, webhooks } }, body) {
  if (Object.keys(body).length) throw invalidField('body', 'INVALID_FORMAT', 'Send an empty object.');
  const [row] = await orm.select({ enabled: settings.webhooksEnabled }).from(settings).where(eq(settings.id, 1));
  if (!row.enabled) throw new HttpError(409, 'WEBHOOKS_DISABLED', 'Deployment webhooks are disabled.');
  const targets = await orm.select().from(webhooks).orderBy(webhooks.id);
  if (!targets.length) throw new HttpError(409, 'NO_WEBHOOKS', 'Add a deployment webhook first.');
  return targets;
}

async function deliver({ id, name, url }, fetch) {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(parseTarget(url).href, {
      method: 'POST', redirect: 'manual', credentials: 'omit', signal,
    });
    // The status is the complete outcome; provider response bodies may be large or sensitive.
    response.body?.cancel().catch(() => {});
    if (response.ok) return { id, name, ok: true, httpStatus: response.status };
    return { id, name, ok: false, httpStatus: response.status, code: 'HTTP_ERROR' };
  } catch (error) {
    return { id, name, ok: false, httpStatus: null, code: signal.aborted || error?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR' };
  }
}

export async function dispatch(targets, fetch) {
  const results = new Array(targets.length);
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const index = next++;
      results[index] = await deliver(targets[index], fetch);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
  return Response.json({ results });
}
