'use strict';

import { HttpError, invalidField } from '../http.js';
import { notFound, textField } from './security.js';
import { noContent } from './account.js';

function parseTarget(value) {
  const url = URL.parse(value);
  const authority = /^https:\/\/([^/?#\\]+)/i.exec(value)?.[1];
  if (!authority || !url || url.protocol !== 'https:' || !url.hostname || url.username || url.password
    || authority.includes('@') || /[#\\\r\n\t]/.test(value) || Buffer.byteLength(url.href) > 65535) {
    throw invalidField('url', 'Enter an absolute HTTPS URL without credentials or a fragment.');
  }
  return url;
}

function summary(row) {
  return { id: row.id, name: row.name, hostname: parseTarget(row.url).hostname };
}

export async function webhookSettings({ query, dialect }, method, endpoint, body) {
  if (endpoint === '/settings/webhooks' && method === 'PATCH') {
    if (typeof body.webhooksEnabled !== 'boolean') throw invalidField('webhooksEnabled', 'Choose whether webhooks are enabled.');
    await query('UPDATE settings SET webhooks_enabled = ? WHERE id = 1', [body.webhooksEnabled]);
    return Response.json({ webhooksEnabled: body.webhooksEnabled });
  }
  if (endpoint === '/webhooks') {
    if (method === 'GET') return Response.json((await query('SELECT * FROM webhooks ORDER BY id')).map(summary));
    if (method !== 'POST') throw notFound();
    const name = textField(body, 'name', 1, 32768, true);
    const url = parseTarget(textField(body, 'url', 1, 32768, true));
    const sql = 'INSERT INTO webhooks (name, url) VALUES (?, ?)';
    const result = await query(dialect === 'postgres' ? sql + ' RETURNING id' : sql, [name, url.href]);
    const id = dialect === 'postgres' ? result[0].id : result.insertId;
    return Response.json({ id, name, hostname: url.hostname }, { status: 201 });
  }
  const match = /^\/webhooks\/([1-9]\d*)$/.exec(endpoint);
  const id = Number(match?.[1]);
  if (!match || id > 2147483647 || !['PATCH', 'DELETE'].includes(method)) throw notFound();
  const [row] = await query('SELECT * FROM webhooks WHERE id = ? FOR UPDATE', [id]);
  if (!row) throw notFound();
  if (method === 'DELETE') {
    await query('DELETE FROM webhooks WHERE id = ?', [id]);
    return noContent();
  }
  if (body.name === undefined && body.url === undefined) throw invalidField('name', 'Supply a name or URL to update.');
  if (body.name !== undefined) row.name = textField(body, 'name', 1, 32768, true);
  if (body.url !== undefined) row.url = parseTarget(textField(body, 'url', 1, 32768, true)).href;
  await query('UPDATE webhooks SET name = ?, url = ? WHERE id = ?', [row.name, row.url, id]);
  return Response.json(summary(row));
}

export async function deploymentTargets(query, body) {
  if (Object.keys(body).length) throw invalidField('body', 'Send an empty object.');
  const [settings] = await query('SELECT webhooks_enabled FROM settings WHERE id = 1');
  if (!settings.webhooks_enabled) throw new HttpError(409, 'WEBHOOKS_DISABLED', 'Deployment webhooks are disabled.');
  const targets = await query('SELECT id, name, url FROM webhooks ORDER BY id');
  if (!targets.length) throw new HttpError(409, 'NO_WEBHOOKS', 'Add a deployment webhook first.');
  return targets;
}

async function deliver({ id, name, url }, fetch) {
  const signal = AbortSignal.timeout(5000);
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
