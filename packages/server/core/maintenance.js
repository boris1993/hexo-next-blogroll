'use strict';

export const trashCutoff = now => new Date(now - 30 * 24 * 60 * 60 * 1000);

export async function runMaintenance(database, now = Date.now()) {
  // Each delete commits independently. A retry can finish a partial cleanup
  // without locking sites and account credentials in the same transaction.
  await database.query('DELETE FROM sites WHERE deleted_at <= ?', [trashCutoff(now)]);
  await database.query('DELETE FROM auth_flows WHERE expires_at <= ?', [new Date(now)]);
  await database.query('DELETE FROM admin_sessions WHERE expires_at <= ?', [new Date(now)]);
}
