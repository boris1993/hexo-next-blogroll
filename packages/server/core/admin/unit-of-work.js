'use strict';

import { eq, sql } from 'drizzle-orm';
import { HttpError } from '../http.js';

// SQL servers lock the selected rows. D1 validates the observed admin revision
// and operation-specific predicates inside the same batch as every write.
export function locked(ctx, query) {
  return ctx.dialect === 'd1' ? query : query.for('update');
}

export function guard(ctx, predicate) {
  if (ctx.batch) ctx.batch.guards.push(ctx.orm.insert(ctx.schema.d1Assert).select(sql`SELECT 0 WHERE NOT (${predicate})`));
}

export function write(ctx, query, { renewal = false } = {}) {
  if (!ctx.batch) return query;
  if (!renewal) ctx.batch.modified = true;
  ctx.batch.writes.push(query);
}

// Map the generated ID from the committed insert, including on D1 where the
// insert executes after the route has finished preparing its batch.
export function returningId(ctx, insert, table, response) {
  if (ctx.batch) {
    const index = ctx.batch.writes.length;
    write(ctx, insert.returning({ id: table.id }));
    return results => response(results[index][0].id);
  }
  const query = ctx.dialect === 'postgres' ? insert.returning({ id: table.id }) : insert.$returningId();
  return query.then(([{ id }]) => response(id));
}

export async function withAction(ctx, work) {
  if (!ctx.batch) return ctx.orm.transaction(orm => work({ ...ctx, orm }));
  const { guards, writes, modified } = ctx.batch;
  const guardCount = guards.length;
  const writeCount = writes.length;
  try {
    return await work(ctx);
  } catch (error) {
    guards.length = guardCount;
    writes.length = writeCount;
    ctx.batch.modified = modified;
    throw error;
  }
}

function preconditionFailed(failure) {
  for (let error = failure; error; error = error.cause) {
    if (/CHECK constraint failed: d1_precondition/i.test(error.message)) return true;
  }
  return false;
}

export function adminUnit(database, work) {
  if (database.dialect !== 'd1') return database.transaction(work);
  return database.withConnection(async connection => {
    const { orm, schema: { settings } } = connection;
    for (let attempt = 0; attempt < 3; attempt++) {
      const [state] = await orm.select({ revision: settings.adminRevision }).from(settings).where(eq(settings.id, 1));
      const batch = { guards: [], writes: [], modified: false };
      const ctx = { ...connection, batch };
      guard(ctx, sql`EXISTS (SELECT 1 FROM settings WHERE id = 1 AND admin_revision = ${state.revision})`);
      const result = await work(ctx);
      if (batch.modified) batch.writes.push(orm.update(settings)
        .set({ adminRevision: sql`${settings.adminRevision} + 1` }).where(eq(settings.id, 1)));
      try {
        const committed = await orm.batch([...batch.guards, ...batch.writes]);
        return typeof result === 'function' ? result(committed.slice(batch.guards.length)) : result;
      } catch (error) {
        if (!preconditionFailed(error)) throw error;
      }
    }
    throw new HttpError(503, 'DATABASE_UNAVAILABLE', 'Another change is in progress. Try again.');
  });
}
