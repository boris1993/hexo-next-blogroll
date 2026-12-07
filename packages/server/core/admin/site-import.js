'use strict';

import { eq, sql } from 'drizzle-orm';
import { parseLinkgridImport } from './linkgrid-import.js';
import { guard, write } from './unit-of-work.js';

async function insertMySql({ orm, schema: { sites } }, records) {
  const inserted = new Set();
  for (const record of records) {
    try {
      await orm.insert(sites).values(record);
      inserted.add(record.siteUrl);
    } catch (failure) {
      if ((failure.cause ?? failure).code !== 'ER_DUP_ENTRY') throw failure;
      // A locking read sees a concurrent public submission even under repeatable read.
      const [existing] = await orm.select({ id: sites.id }).from(sites).where(eq(sites.siteUrl, record.siteUrl)).for('update');
      if (!existing) throw failure;
    }
  }
  return inserted;
}

async function insertD1(ctx, records) {
  const { orm, schema: { sites } } = ctx;
  const membership = urls => sql`${sites.siteUrl} IN (SELECT value FROM json_each(${JSON.stringify(urls)}))`;
  const rows = await orm.select({ url: sites.siteUrl }).from(sites).where(membership(records.map(record => record.siteUrl)));
  const existing = new Set(rows.map(row => row.url));
  const fresh = records.filter(record => !existing.has(record.siteUrl));
  const inserted = new Set(fresh.map(record => record.siteUrl));
  // Public submissions and cleanup run outside the admin revision protocol.
  // Verify both halves of the snapshot before the batch writes or reports a skip.
  if (existing.size) guard(ctx, sql`(SELECT count(*) FROM ${sites} WHERE ${membership([...existing])}) = ${existing.size}`);
  if (fresh.length) guard(ctx, sql`NOT EXISTS (SELECT 1 FROM ${sites} WHERE ${membership([...inserted])})`);
  // Five bound columns per row, at most 100 parameters per D1 statement.
  for (let i = 0; i < fresh.length; i += 20) {
    await write(ctx, orm.insert(sites).values(fresh.slice(i, i + 20)));
  }
  return inserted;
}

export async function importSites(ctx, body) {
  const { orm, schema: { sites, settings } } = ctx;
  const rows = parseLinkgridImport(body);
  const candidates = new Map();
  for (const site of rows) {
    if (!candidates.has(site.siteUrl)) candidates.set(site.siteUrl, { ...site, isApproved: true });
  }
  const records = [...candidates.values()];
  let inserted;
  if (ctx.dialect === 'd1') inserted = await insertD1(ctx, records);
  else if (ctx.dialect === 'mysql') inserted = await insertMySql(ctx, records);
  else {
    const saved = await orm.insert(sites).values(records).onConflictDoNothing({ target: sites.siteUrl }).returning({ url: sites.siteUrl });
    inserted = new Set(saved.map(row => row.url));
  }
  const changedCount = inserted.size;
  const skipped = [];
  for (const { siteName, siteUrl } of rows) {
    if (!inserted.delete(siteUrl)) skipped.push({ siteName, siteUrl });
  }
  if (changedCount) {
    await write(ctx, orm.update(settings).set({ sitesRevision: sql`${settings.sitesRevision} + 1` }).where(eq(settings.id, 1)));
  }
  return { changedCount, approvedListChanged: changedCount > 0, skipped };
}
