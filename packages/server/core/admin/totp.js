'use strict';

import { and, eq } from 'drizzle-orm';
import { noContent, HttpError, invalidField } from '../http.js';
import { write } from './unit-of-work.js';
import { boundFlow, newFlow } from './flows.js';
import { equal, invalidCredentials, notFound, newAuthenticator, encryptSecret, verifyStep, recovery } from './security.js';

const totpDisabled = () => new HttpError(409, 'TOTP_DISABLED', 'Authenticator verification is disabled.');
const alreadyEnabled = () => new HttpError(409, 'TOTP_ALREADY_ENABLED', 'Authenticator verification is already enabled.');
const invalidTotp = () => new HttpError(400, 'INVALID_TOTP', 'Enter a fresh verification code.');

async function totpKey({ orm, schema: { installationSecrets } }) {
  const [row] = await orm.select({ key: installationSecrets.totpEncryptionKey }).from(installationSecrets)
    .where(eq(installationSecrets.id, 1));
  return row.key;
}

function clearPendingTotp(ctx) {
  const { orm, schema: { authFlows } } = ctx;
  return write(ctx, orm.delete(authFlows).where(and(eq(authFlows.adminId, 1), eq(authFlows.purpose, 'totp_setup'))));
}

export async function verifySecondFactor(ctx, body) {
  const { orm, schema: { adminTotp }, now } = ctx;
  const [totp] = await orm.select().from(adminTotp).where(eq(adminTotp.adminId, 1));
  if (!totp) return false;
  if (body.totpCode === undefined && body.recoveryCode === undefined) {
    throw new HttpError(401, 'SECOND_FACTOR_REQUIRED', 'Enter an authenticator or recovery code.');
  }
  if (body.totpCode !== undefined && body.recoveryCode !== undefined) throw invalidCredentials();
  if (body.recoveryCode !== undefined) {
    if (typeof body.recoveryCode !== 'string' || !equal(body.recoveryCode, totp.recoveryCode)) throw invalidCredentials();
    await write(ctx, orm.update(adminTotp).set({ recoveryCode: recovery() }).where(eq(adminTotp.adminId, 1)));
    return true;
  }
  const step = verifyStep(totp.secretEncrypted, body.totpCode, now, Number(totp.lastUsedStep), await totpKey(ctx));
  if (step === null) throw invalidCredentials();
  await write(ctx, orm.update(adminTotp).set({ lastUsedStep: BigInt(step) }).where(eq(adminTotp.adminId, 1)));
  return false;
}

export async function totpSettings(ctx, route, body) {
  const { orm, schema: { adminTotp }, admin, session, now } = ctx;
  if (route === 'GET /totp') {
    const [row] = await orm.select({ id: adminTotp.adminId }).from(adminTotp).where(eq(adminTotp.adminId, 1));
    return Response.json({ totpEnabled: Boolean(row) });
  }
  const [totp] = await orm.select().from(adminTotp).where(eq(adminTotp.adminId, 1));
  if (route === 'POST /totp/setup') {
    if (totp) throw alreadyEnabled();
    const otp = newAuthenticator(admin.username);
    const flowId = await newFlow(ctx, 'totp_setup', session, null, null, encryptSecret(otp.secret.base32, await totpKey(ctx)), now);
    return Response.json({ flowId, otpauthUri: otp.toString() });
  }
  if (route === 'POST /totp/confirm') {
    if (totp) throw alreadyEnabled();
    const flow = await boundFlow(ctx, 'totp_setup', body?.flowId, session, null, now);
    const step = verifyStep(flow.pendingSecretEncrypted, body?.totpCode, now, -1, await totpKey(ctx));
    if (step === null) throw invalidTotp();
    const recoveryCode = recovery();
    await write(ctx, orm.insert(adminTotp).values({
      adminId: 1, secretEncrypted: flow.pendingSecretEncrypted, lastUsedStep: BigInt(step), recoveryCode,
    }));
    await clearPendingTotp(ctx);
    return Response.json({ recoveryCode });
  }
  if (route === 'POST /totp/disable') {
    if (!totp) throw totpDisabled();
    if (body?.totpCode === undefined) throw invalidField('totpCode', 'REQUIRED', 'Enter your current verification code.');
    if (verifyStep(totp.secretEncrypted, body.totpCode, now, Number(totp.lastUsedStep), await totpKey(ctx)) === null) throw invalidTotp();
    await write(ctx, orm.delete(adminTotp).where(eq(adminTotp.adminId, 1)));
    await clearPendingTotp(ctx);
    return noContent();
  }
  if (['POST /totp/recovery-code', 'GET /totp/recovery-code'].includes(route)) {
    if (!totp) throw totpDisabled();
    if (route.startsWith('GET')) return Response.json({ recoveryCode: totp.recoveryCode });
    const recoveryCode = recovery();
    await write(ctx, orm.update(adminTotp).set({ recoveryCode }).where(eq(adminTotp.adminId, 1)));
    return Response.json({ recoveryCode });
  }
  throw notFound();
}
