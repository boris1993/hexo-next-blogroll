'use strict';

import { and, count, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { HttpError, invalidField } from '../http.js';
import { guard, locked, write } from './unit-of-work.js';
import { trashCutoff } from '../maintenance.js';
import { notFound } from './security.js';

function positiveInteger(raw, field) {
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw invalidField(field, 'INVALID_FORMAT', 'Enter a positive integer.');
  return Number(raw);
}

export async function listSites({ orm, schema: { sites }, now, request }) {
  const params = new URL(request.url).searchParams;
  const status = params.get('status') ?? 'all';
  const page = positiveInteger(params.get('page') ?? '1', 'page');
  const rawLimit = params.get('limit') ?? '10';
  if (!/^(?:0|-?[1-9]\d*)$/.test(rawLimit)) throw invalidField('limit', 'INVALID_FORMAT', 'Enter an integer.');
  const limit = Number(rawLimit);
  if (limit < 1 || limit > 100) throw invalidField('limit', 'OUT_OF_RANGE', 'Choose a page size from 1 to 100.', { min: 1, max: 100 });
  if (!['all', 'pending', 'approved', 'deleted'].includes(status)) throw invalidField('status', 'INVALID_FORMAT', 'Choose a valid site status.');
  const predicate = status === 'deleted' ? gt(sites.deletedAt, trashCutoff(now))
    : and(isNull(sites.deletedAt), status === 'all' ? undefined : eq(sites.isApproved, status === 'approved'));
  const needle = (params.get('q') ?? '').trim();
  // Site IDs are positive signed integers, so no page can start past this bound.
  const offset = Math.min(2147483647, (page - 1) * limit);
  let rows;
  let total;
  if (needle) {
    // Database case folding depends on the installation locale. Apply Unicode
    // simple folding to one ordered snapshot so all adapters give the same page.
    const pattern = new RegExp(RegExp.escape(needle), 'iu');
    const candidates = await orm.select().from(sites).where(predicate).orderBy(desc(sites.id));
    const matches = candidates.filter(row => [row.siteName, row.siteDescription, row.siteUrl.toString()].some(value => pattern.test(value)));
    total = matches.length;
    rows = matches.slice(offset, offset + limit);
  } else {
    // Both count and page see the same snapshot, including when the page is empty.
    const totals = orm.select({ total: count().as('total') }).from(sites).where(predicate).as('totals');
    const pageRows = orm.select().from(sites).where(predicate).orderBy(desc(sites.id)).limit(limit).offset(offset).as('site');
    const results = await orm.select().from(totals).leftJoin(pageRows, sql`true`).orderBy(desc(pageRows.id));
    total = results[0].totals.total;
    rows = results.map(row => row.site).filter(Boolean);
  }
  const items = rows.map(row => {
    const isApproved = Boolean(row.isApproved);
    return {
      id: row.id, siteName: row.siteName, siteDescription: row.siteDescription,
      siteUrl: row.siteUrl.toString(), faviconUrl: row.faviconUrl.toString(), isApproved,
      deletedAt: row.deletedAt?.toISOString() ?? null, status: row.deletedAt ? 'deleted' : isApproved ? 'approved' : 'pending',
    };
  });
  return Response.json({ items, page, limit, total });
}

export function moderationTargets(method, path, request, body) {
  const match = /^\/site(?:\/(approve|restore))?(?:\/([^/]+))?$/.exec(path);
  if (!match) throw notFound();
  const [, action = 'delete', rawId] = match;
  const single = rawId !== undefined;
  const expected = action === 'approve' ? (single ? 'PATCH' : 'POST') : action === 'restore' ? 'PATCH' : 'DELETE';
  if (method !== expected) throw notFound();
  let ids;
  if (single) ids = [positiveInteger(rawId, 'id')];
  else if (action === 'delete') ids = new URL(request.url).searchParams.getAll('ids').map(raw => positiveInteger(raw, 'ids'));
  else ids = body?.ids;
  if (!Array.isArray(ids) || !ids.length || !ids.every(id => Number.isSafeInteger(id) && id > 0)
    || new Set(ids).size !== ids.length) throw invalidField('ids', 'INVALID_FORMAT', 'Provide a nonempty list of distinct positive IDs.');
  if (ids.some(id => id > 2147483647)) throw notFound();
  return { action, ids: ids.toSorted((a, b) => a - b) };
}

function idList(ctx, column, ids) {
  // D1 limits the number of parameters per statement. Bind the entire validated array once.
  return ctx.dialect === 'd1' ? sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))` : inArray(column, ids);
}

export async function moderateSites(ctx, { action, ids }) {
  const { orm, schema: { sites, settings }, now } = ctx;
  const eligible = and(idList(ctx, sites.id, ids), or(isNull(sites.deletedAt), gt(sites.deletedAt, trashCutoff(now))));
  const rows = await locked(ctx, orm.select({ id: sites.id, isApproved: sites.isApproved, deletedAt: sites.deletedAt }).from(sites)
    .where(eligible).orderBy(sites.id));
  if (rows.length !== ids.length) throw notFound();
  if (action === 'approve' && rows.some(row => row.deletedAt)) throw new HttpError(409, 'SITE_DELETED', 'Restore the site before approving it.');
  guard(ctx, sql`(SELECT count(*) FROM ${sites} WHERE ${eligible}) = ${ids.length}`);
  const changed = rows.filter(row => {
    if (action === 'approve') return !row.isApproved;
    return action === 'restore' ? row.deletedAt !== null : row.deletedAt === null;
  });
  const changedCount = changed.length;
  if (!changedCount) return { changedCount, approvedListChanged: false };
  const changedIds = changed.map(row => row.id);
  const changes = action === 'approve' ? { isApproved: true } : { deletedAt: action === 'delete' ? new Date(now) : null };
  await write(ctx, orm.update(sites).set(changes).where(idList(ctx, sites.id, changedIds)));
  const approvedListChanged = action === 'approve' || changed.some(row => row.isApproved);
  if (approvedListChanged) {
    await write(ctx, orm.update(settings).set({ sitesRevision: sql`${settings.sitesRevision} + 1` }).where(eq(settings.id, 1)));
  }
  return { changedCount, approvedListChanged };
}
