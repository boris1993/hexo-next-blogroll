'use strict';

import { HttpError, invalidField } from '../http.js';
import { trashCutoff } from '../maintenance.js';
import { notFound } from './security.js';

function positiveInteger(raw, field) {
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw invalidField(field, 'Enter a positive integer.');
  return Number(raw);
}

export async function listSites({ query, now, request }) {
  const params = new URL(request.url).searchParams;
  const status = params.get('status') ?? 'all';
  const page = positiveInteger(params.get('page') ?? '1', 'page');
  const limit = positiveInteger(params.get('limit') ?? '10', 'limit');
  if (limit > 100) throw invalidField('limit', 'Choose a page size from 1 to 100.');
  if (!['all', 'pending', 'approved', 'deleted'].includes(status)) throw invalidField('status', 'Choose a valid site status.');
  const terms = [];
  const values = [];
  if (status === 'deleted') {
    terms.push('deleted_at > ?');
    values.push(trashCutoff(now));
  } else {
    terms.push('deleted_at IS NULL');
    if (status !== 'all') {
      terms.push('is_approved = ?');
      values.push(status === 'approved');
    }
  }
  const needle = (params.get('q') ?? '').trim();
  const predicate = terms.join(' AND ');
  const offset = BigInt(page - 1) * BigInt(limit);
  let rows;
  let total;
  if (needle) {
    // Database case folding depends on the installation locale. Apply Unicode
    // simple folding to one ordered snapshot so both adapters give the same page.
    const pattern = new RegExp(RegExp.escape(needle), 'iu');
    const candidates = await query(`SELECT * FROM sites WHERE ${predicate} ORDER BY id DESC`, values);
    const matches = candidates.filter(row => [row.site_name, row.site_description, row.site_url.toString()].some(value => pattern.test(value)));
    total = matches.length;
    rows = offset >= BigInt(total) ? [] : matches.slice(Number(offset), Number(offset) + limit);
  } else {
    // Both count and page see the same snapshot, including when the page is empty.
    const pageRows = await query(`WITH filtered AS (SELECT * FROM sites WHERE ${predicate}),
      page_rows AS (SELECT * FROM filtered ORDER BY id DESC LIMIT ${limit} OFFSET ${offset})
      SELECT totals.total, page_rows.* FROM (SELECT COUNT(*) AS total FROM filtered) totals
      LEFT JOIN page_rows ON TRUE ORDER BY page_rows.id DESC`, values);
    total = Number(pageRows[0].total);
    rows = pageRows.filter(row => row.id !== null);
  }
  const items = rows.map(row => {
    const isApproved = Boolean(row.is_approved);
    return {
      id: row.id, siteName: row.site_name, siteDescription: row.site_description,
      siteUrl: row.site_url.toString(), faviconUrl: row.favicon_url.toString(), isApproved,
      deletedAt: row.deleted_at?.toISOString() ?? null, status: row.deleted_at ? 'deleted' : isApproved ? 'approved' : 'pending',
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
    || new Set(ids).size !== ids.length) throw invalidField('ids', 'Provide a nonempty list of distinct positive IDs.');
  if (ids.some(id => id > 2147483647)) throw notFound();
  return { action, ids: ids.toSorted((a, b) => a - b) };
}

export async function moderateSites({ query, now }, { action, ids }) {
  const marks = values => values.map(() => '?').join(', ');
  const rows = await query(`SELECT id, is_approved, deleted_at FROM sites
    WHERE id IN (${marks(ids)}) AND (deleted_at IS NULL OR deleted_at > ?) ORDER BY id FOR UPDATE`, [...ids, trashCutoff(now)]);
  if (rows.length !== ids.length) throw notFound();
  if (action === 'approve' && rows.some(row => row.deleted_at)) throw new HttpError(409, 'SITE_DELETED', 'Restore the site before approving it.');
  const changed = rows.filter(row => {
    if (action === 'approve') return !row.is_approved;
    return action === 'restore' ? row.deleted_at !== null : row.deleted_at === null;
  });
  const changedCount = changed.length;
  if (!changedCount) return { changedCount, approvedListChanged: false };
  const changedIds = changed.map(row => row.id);
  const assignment = { approve: 'is_approved = TRUE', restore: 'deleted_at = NULL', delete: 'deleted_at = ?' }[action];
  const values = action === 'delete' ? [new Date(now), ...changedIds] : changedIds;
  await query(`UPDATE sites SET ${assignment} WHERE id IN (${marks(changedIds)})`, values);
  const approvedListChanged = action === 'approve' || changed.some(row => row.is_approved);
  if (approvedListChanged) await query('UPDATE settings SET sites_revision = sites_revision + 1 WHERE id = 1');
  return { changedCount, approvedListChanged };
}
