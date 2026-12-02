'use strict';

import { eq, ne } from 'drizzle-orm';
import { noContent } from '../http.js';
import { write } from './unit-of-work.js';
import { hashPassword, invalidCredentials, notFound, verifyPassword, newPassword, opaque } from './security.js';
import { verifySecondFactor } from './totp.js';

export async function passwordLogin(ctx, body) {
  const { admin } = ctx;
  if (typeof body.username !== 'string' || body.username.trim() !== admin.username
    || !await verifyPassword(body.password, admin.passwordHash)) throw invalidCredentials();
  return verifySecondFactor(ctx, body);
}

export async function accountSettings(ctx, route, body) {
  const { orm, schema: { admins, adminSessions, installationSecrets }, admin, session } = ctx;
  if (route === 'GET /settings/build-secret') {
    const [row] = await orm.select({ secret: installationSecrets.buildSecret }).from(installationSecrets).where(eq(installationSecrets.id, 1));
    return Response.json(row);
  }
  if (route === 'POST /settings/build-secret/reset') {
    const secret = opaque();
    await write(ctx, orm.update(installationSecrets).set({ buildSecret: secret }).where(eq(installationSecrets.id, 1)));
    return Response.json({ secret });
  }
  if (route === 'PATCH /settings/password') {
    const password = newPassword(body, 'newPassword');
    if (!await verifyPassword(body?.currentPassword, admin.passwordHash)) throw invalidCredentials();
    await write(ctx, orm.update(admins).set({ passwordHash: await hashPassword(password) }).where(eq(admins.id, 1)));
    await write(ctx, orm.delete(adminSessions).where(ne(adminSessions.tokenHash, session)));
    return noContent();
  }
  throw notFound();
}
