'use strict';

import { lte } from 'drizzle-orm';

export const trashCutoff = now => new Date(now - 30 * 24 * 60 * 60 * 1000);

export async function runMaintenance(database, now = Date.now()) {
  // Each delete commits independently. A retry can finish a partial cleanup
  // without locking sites and account credentials in the same transaction.
  await database.withConnection(async ({ orm, schema: { sites, authFlows, adminSessions } }) => {
    await orm.delete(sites).where(lte(sites.deletedAt, trashCutoff(now)));
    await orm.delete(authFlows).where(lte(authFlows.expiresAt, new Date(now)));
    await orm.delete(adminSessions).where(lte(adminSessions.expiresAt, new Date(now)));
  });
}
