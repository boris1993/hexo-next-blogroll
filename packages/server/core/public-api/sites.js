'use strict';

import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../http.js';

const digest = value => createHash('sha256').update(value).digest();

export function approvedSites(database, env) {
  const limit = Number(env.BLOGROLL_SITES_LIMIT_PER_MINUTE ?? 60);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid BLOGROLL_SITES_LIMIT_PER_MINUTE');
  let resetAt = 0;
  let count = 0;
  let cached;
  let generation = 0;

  async function list(request) {
    const bearer = /^Bearer +([^\s]+)$/i.exec(request.headers.get('authorization') ?? '');
    // Hyperdrive bypasses its shared read cache inside a transaction.
    const [row] = bearer ? await database.transaction(({ query }) =>
      query('SELECT build_secret FROM installation_secrets WHERE id = 1')) : [];
    if (!row || !timingSafeEqual(digest(row.build_secret), digest(bearer[1]))) {
      return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'A valid build secret is required.' } }, {
        status: 401, headers: { 'www-authenticate': 'Bearer' },
      });
    }
    const now = Date.now();
    if (now >= resetAt) {
      resetAt = now + 60_000;
      count = 0;
    }
    if (count >= limit) throw new HttpError(429, 'RATE_LIMITED', 'Try again later.');
    count++;
    const entry = cached;
    if (entry) {
      const [row] = await database.query('SELECT sites_revision FROM settings WHERE id = 1');
      if (entry === cached && BigInt(row.sites_revision) === entry.revision) return Response.json(entry.sites);
    }

    // One statement sees the revision and its members in the same committed snapshot.
    const started = generation;
    const rows = await database.query(`SELECT settings.sites_revision, s.id, s.site_name, s.site_description, s.site_url, s.favicon_url
      FROM settings LEFT JOIN sites s ON s.is_approved = TRUE AND s.deleted_at IS NULL
      WHERE settings.id = 1 ORDER BY s.id ASC`);
    const revision = BigInt(rows[0].sites_revision);
    const sites = rows.filter(row => row.id !== null).map(row => ({
      siteName: row.site_name, siteDescription: row.site_description,
      siteUrl: row.site_url.toString(), faviconUrl: row.favicon_url.toString(),
    }));
    if (started === generation && (!cached || revision >= cached.revision)) cached = { revision, sites };
    return Response.json(sites);
  }
  list.invalidate = () => {
    generation++;
    cached = undefined;
  };
  return list;
}
