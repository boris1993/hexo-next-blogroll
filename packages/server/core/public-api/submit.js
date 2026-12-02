'use strict';

import { HttpError, invalidField, readJson } from '../http.js';

const siteFields = ['siteName', 'siteDescription', 'siteUrl', 'faviconUrl'];
const unavailable = () => new HttpError(503, 'TURNSTILE_UNAVAILABLE', 'Verification is temporarily unavailable.');
const invalidToken = () => new HttpError(400, 'INVALID_TURNSTILE', 'Please complete verification again.');

function normalize(body) {
  const fields = {};
  for (const field of [...siteFields, 'turnstileToken']) {
    const raw = body?.[field];
    if (typeof raw !== 'string' || !raw.trim()) throw invalidField(field, 'This field is required.');
    if (raw.includes('\0') || !raw.isWellFormed()) throw invalidField(field, 'Enter valid Unicode text.');
    if (field === 'turnstileToken') {
      if ([...raw].length > 2048) throw invalidField(field, 'The verification token is too long.');
      fields[field] = raw;
      continue;
    }
    if (/[\r\n\u2028\u2029]/u.test(raw)) throw invalidField(field, 'Use a single line.');
    const value = raw.trim();
    if (field === 'siteUrl' || field === 'faviconUrl') {
      const url = URL.parse(value);
      if (!/^https:\/\//i.test(value) || !url?.hostname || url.username || url.password) {
        throw invalidField(field, 'Enter an HTTPS URL without credentials.');
      }
      if (Buffer.byteLength(url.href) > 2048) throw invalidField(field, 'The URL exceeds 2048 bytes.');
      fields[field] = url.href;
    } else {
      if ([...value].length > 20) throw invalidField(field, 'Use at most 20 characters.');
      fields[field] = value;
    }
  }
  return fields;
}

async function verify(token, secret, fetch) {
  if (!secret) throw unavailable();
  let result;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret, response: token }),
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw unavailable();
    result = await response.json();
  } catch {
    throw unavailable();
  }
  if (result?.success === false) {
    const codes = result['error-codes'] ?? [];
    if (!Array.isArray(codes) || codes.some(code => !['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate'].includes(code))) {
      throw unavailable();
    }
    throw invalidToken();
  }
  if (result?.success !== true) throw unavailable();
  if (result.action !== 'blogroll_submit') throw invalidToken();
}

export async function submit(request, db, env, fetch) {
  const site = normalize(await readJson(request));
  await verify(site.turnstileToken, env.TURNSTILE_SECRET_KEY, fetch);
  try {
    const { siteName, siteDescription, siteUrl, faviconUrl } = site;
    await db.withConnection(async ({ orm, schema: { sites } }) => {
      const insert = orm.insert(sites).values({ siteName, siteDescription, siteUrl, faviconUrl });
      if (db.dialect !== 'd1') {
        await insert;
        return;
      }
      const [saved] = await insert.onConflictDoNothing({ target: sites.siteUrl }).returning({ id: sites.id });
      if (!saved) throw new HttpError(409, 'SITE_URL_EXISTS', 'This site URL has already been submitted.');
    });
  } catch (failure) {
    const error = failure.cause ?? failure;
    // The generated ID is omitted; site_url is the only unique input.
    if (error.code === 'ER_DUP_ENTRY' || (error.code === '23505' && error.constraint === 'sites_site_url_key')) {
      throw new HttpError(409, 'SITE_URL_EXISTS', 'This site URL has already been submitted.');
    }
    // The length checks also protect writes from clients with older validation.
    for (const [column, field] of [['site_url', 'siteUrl'], ['favicon_url', 'faviconUrl']]) {
      if ((error.code === '23514' && error.constraint === `sites_${column}_check`)
        || (error.code === 'ER_DATA_TOO_LONG' && error.sqlMessage.includes(`'${column}'`))) {
        throw invalidField(field, 'The URL exceeds 2048 bytes.');
      }
    }
    throw error;
  }
  return Response.json({ status: 'pending' }, { status: 201 });
}
