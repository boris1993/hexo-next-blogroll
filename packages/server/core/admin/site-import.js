'use strict';

import { eq, sql } from 'drizzle-orm';
import { HttpError } from '../http.js';
import { parseLinkgridImport } from './linkgrid-import.js';
import { write } from './unit-of-work.js';

export function mapImportError(failure) {
  for (let error = failure; error; error = error.cause) {
    if (error.code === 'ER_DUP_ENTRY' || (error.code === '23505' && error.constraint === 'sites_site_url_key')
      || /^(?:D1_ERROR: )?UNIQUE constraint failed: sites\.site_url(?:$|: SQLITE_CONSTRAINT)/i.test(error.message)) {
      return new HttpError(409, 'SITE_URL_EXISTS', 'A site URL already exists. Each site URL must be unique.');
    }
  }
  return failure;
}

export async function importSites(ctx, body) {
  const { orm, schema: { sites, settings } } = ctx;
  const records = parseLinkgridImport(body).map(site => ({ ...site, isApproved: true }));
  // Each row binds five values. D1 allows 100 parameters per statement.
  const chunkSize = ctx.batch ? 20 : records.length;
  for (let i = 0; i < records.length; i += chunkSize) {
    await write(ctx, orm.insert(sites).values(records.slice(i, i + chunkSize)));
  }
  await write(ctx, orm.update(settings).set({ sitesRevision: sql`${settings.sitesRevision} + 1` }).where(eq(settings.id, 1)));
  return { changedCount: records.length, approvedListChanged: true };
}
