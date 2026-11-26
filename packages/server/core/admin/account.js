'use strict';

import { and, eq, ne } from 'drizzle-orm';
import { HttpError, invalidField } from '../http.js';
import { boundFlow, newFlow } from './flows.js';
import { passkeyOptions, registerPasskey } from './passkeys.js';
import { equal, hashPassword, invalidCredentials, notFound, verifyPassword, newPassword, newAuthenticator,
  encryptSecret, verifyStep, recovery, opaque } from './security.js';

const totpDisabled = () => new HttpError(409, 'TOTP_DISABLED', 'Authenticator verification is disabled.');
const alreadyEnabled = () => new HttpError(409, 'TOTP_ALREADY_ENABLED', 'Authenticator verification is already enabled.');
const invalidTotp = () => new HttpError(400, 'INVALID_TOTP', 'Enter a fresh verification code.');
export const noContent = () => new Response(null, { status: 204 });

async function totpKey({ orm, schema: { installationSecrets } }) {
  const [row] = await orm.select({ key: installationSecrets.totpEncryptionKey }).from(installationSecrets)
    .where(eq(installationSecrets.id, 1));
  return row.key;
}

function clearPendingTotp({ orm, schema: { authFlows } }) {
  return orm.delete(authFlows).where(and(eq(authFlows.adminId, 1), eq(authFlows.purpose, 'totp_setup')));
}

export async function passwordLogin(ctx, body) {
  const { orm, schema: { adminTotp }, admin, now } = ctx;
  if (typeof body.username !== 'string' || body.username.trim() !== admin.username
    || !await verifyPassword(body.password, admin.passwordHash)) throw invalidCredentials();
  const [totp] = await orm.select().from(adminTotp).where(eq(adminTotp.adminId, 1));
  if (!totp) return false;
  if (body.totpCode === undefined && body.recoveryCode === undefined) {
    throw new HttpError(401, 'SECOND_FACTOR_REQUIRED', 'Enter an authenticator or recovery code.');
  }
  if (body.totpCode !== undefined && body.recoveryCode !== undefined) throw invalidCredentials();
  if (body.recoveryCode !== undefined) {
    if (typeof body.recoveryCode !== 'string' || !equal(body.recoveryCode, totp.recoveryCode)) throw invalidCredentials();
    await orm.update(adminTotp).set({ recoveryCode: recovery() }).where(eq(adminTotp.adminId, 1));
    return true;
  }
  const step = verifyStep(totp.secretEncrypted, body.totpCode, now, Number(totp.lastUsedStep), await totpKey(ctx));
  if (step === null) throw invalidCredentials();
  await orm.update(adminTotp).set({ lastUsedStep: BigInt(step) }).where(eq(adminTotp.adminId, 1));
  return false;
}

export async function accountSettings(ctx, route, body) {
  const { orm, schema: { admins, adminSessions, adminTotp, installationSecrets, passkeys, settings }, admin, session, now } = ctx;
  if (route === 'GET /settings/build-secret') {
    const [row] = await orm.select({ secret: installationSecrets.buildSecret }).from(installationSecrets).where(eq(installationSecrets.id, 1));
    return Response.json(row);
  }
  if (route === 'POST /settings/build-secret/reset') {
    const secret = opaque();
    await orm.update(installationSecrets).set({ buildSecret: secret }).where(eq(installationSecrets.id, 1));
    return Response.json({ secret });
  }
  if (route === 'PATCH /settings/password') {
    const password = newPassword(body, 'newPassword');
    if (!await verifyPassword(body?.currentPassword, admin.passwordHash)) throw invalidCredentials();
    await orm.update(admins).set({ passwordHash: await hashPassword(password) }).where(eq(admins.id, 1));
    await orm.delete(adminSessions).where(ne(adminSessions.tokenHash, session));
    return noContent();
  }
  if (route === 'GET /settings/passkeys') {
    return Response.json(await orm.select({ id: passkeys.id, name: passkeys.name }).from(passkeys).orderBy(passkeys.id));
  }
  if (route === 'POST /settings/passkeys/options') return passkeyOptions(ctx, true);
  if (route === 'POST /settings/passkeys') return registerPasskey(ctx, body);
  if (/^DELETE \/settings\/passkeys\/[1-9]\d*$/.test(route)) {
    const id = Number(route.split('/').at(-1));
    if (!Number.isSafeInteger(id) || id > 2147483647) throw notFound();
    const [key] = await orm.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.id, id));
    if (!key) throw notFound();
    await orm.delete(passkeys).where(eq(passkeys.id, id));
    return noContent();
  }
  const [totp] = await orm.select().from(adminTotp).where(eq(adminTotp.adminId, 1));
  if (route === 'GET /settings') {
    const [row] = await orm.select({ enabled: settings.webhooksEnabled }).from(settings).where(eq(settings.id, 1));
    return Response.json({ username: admin.username, totpEnabled: !!totp, webhooksEnabled: row.enabled });
  }
  if (route === 'POST /settings/totp/setup') {
    if (totp) throw alreadyEnabled();
    const otp = newAuthenticator(admin.username);
    const flowId = await newFlow(ctx, 'totp_setup', session, null, null, encryptSecret(otp.secret.base32, await totpKey(ctx)), now);
    return Response.json({ flowId, otpauthUri: otp.toString() });
  }
  if (route === 'POST /settings/totp/confirm') {
    if (totp) throw alreadyEnabled();
    const flow = await boundFlow(ctx, 'totp_setup', body?.flowId, session, null, now);
    const step = verifyStep(flow.pendingSecretEncrypted, body?.totpCode, now, -1, await totpKey(ctx));
    if (step === null) throw invalidTotp();
    const recoveryCode = recovery();
    await orm.insert(adminTotp).values({
      adminId: 1, secretEncrypted: flow.pendingSecretEncrypted, lastUsedStep: BigInt(step), recoveryCode,
    });
    await clearPendingTotp(ctx);
    return Response.json({ recoveryCode });
  }
  if (route === 'POST /settings/totp/disable') {
    if (!totp) throw totpDisabled();
    if (body?.totpCode === undefined) throw invalidField('totpCode', 'Enter your current verification code.');
    if (verifyStep(totp.secretEncrypted, body.totpCode, now, Number(totp.lastUsedStep), await totpKey(ctx)) === null) throw invalidTotp();
    await orm.delete(adminTotp).where(eq(adminTotp.adminId, 1));
    await clearPendingTotp(ctx);
    return noContent();
  }
  if (['POST /settings/totp/recovery-code', 'GET /settings/totp/recovery-code'].includes(route)) {
    if (!totp) throw totpDisabled();
    if (route.startsWith('GET')) return Response.json({ recoveryCode: totp.recoveryCode });
    const recoveryCode = recovery();
    await orm.update(adminTotp).set({ recoveryCode }).where(eq(adminTotp.adminId, 1));
    return Response.json({ recoveryCode });
  }
  throw notFound();
}
