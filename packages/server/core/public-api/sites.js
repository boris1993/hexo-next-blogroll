'use strict';

import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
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
    const [row] = bearer ? await database.transaction(({ orm, schema: { installationSecrets } }) =>
      orm.select({ secret: installationSecrets.buildSecret }).from(installationSecrets).where(eq(installationSecrets.id, 1))) : [];
    if (!row || !timingSafeEqual(digest(row.secret), digest(bearer[1]))) {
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
      const [row] = await database.withConnection(({ orm, schema: { settings } }) =>
        orm.select({ revision: settings.sitesRevision }).from(settings).where(eq(settings.id, 1)));
      if (entry === cached && row.revision === entry.revision) return Response.json(entry.sites);
    }

    // One statement sees the revision and its members in the same committed snapshot.
    const started = generation;
    const rows = await database.withConnection(({ orm, schema: { settings, sites } }) =>
      orm.select({
        revision: settings.sitesRevision, id: sites.id, siteName: sites.siteName,
        siteDescription: sites.siteDescription, siteUrl: sites.siteUrl, faviconUrl: sites.faviconUrl,
      }).from(settings).leftJoin(sites, and(eq(sites.isApproved, true), isNull(sites.deletedAt)))
        .where(eq(settings.id, 1)).orderBy(sites.id));
    const revision = rows[0].revision;
    const sites = rows.filter(row => row.id !== null).map(row => ({
      siteName: row.siteName, siteDescription: row.siteDescription,
      siteUrl: row.siteUrl.toString(), faviconUrl: row.faviconUrl.toString(),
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
