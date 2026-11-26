'use strict';

import { HttpError, invalidField } from '../http.js';
import { boundFlow, newFlow } from './flows.js';
import { passkeyOptions, registerPasskey } from './passkeys.js';
import { equal, hashPassword, invalidCredentials, notFound, verifyPassword, textField, newAuthenticator,
  encryptSecret, verifyStep, recovery } from './security.js';

const totpDisabled = () => new HttpError(409, 'TOTP_DISABLED', 'Authenticator verification is disabled.');
const alreadyEnabled = () => new HttpError(409, 'TOTP_ALREADY_ENABLED', 'Authenticator verification is already enabled.');
const invalidTotp = () => new HttpError(400, 'INVALID_TOTP', 'Enter a fresh verification code.');
export const noContent = () => new Response(null, { status: 204 });

export async function passwordLogin(ctx, body) {
  const { query, admin, now, env } = ctx;
  if (typeof body.username !== 'string' || body.username.trim() !== admin.username
    || !await verifyPassword(body.password, admin.password_hash)) throw invalidCredentials();
  const [totp] = await query('SELECT * FROM admin_totp WHERE admin_id = 1');
  if (!totp) return false;
  if (body.totpCode === undefined && body.recoveryCode === undefined) {
    throw new HttpError(401, 'SECOND_FACTOR_REQUIRED', 'Enter an authenticator or recovery code.');
  }
  if (body.totpCode !== undefined && body.recoveryCode !== undefined) throw invalidCredentials();
  if (body.recoveryCode !== undefined) {
    if (typeof body.recoveryCode !== 'string' || !equal(body.recoveryCode, totp.recovery_code)) throw invalidCredentials();
    await query('UPDATE admin_totp SET recovery_code = ? WHERE admin_id = 1', [recovery()]);
    return true;
  }
  const step = verifyStep(totp.secret_encrypted, body.totpCode, now, Number(totp.last_used_step), env);
  if (step === null) throw invalidCredentials();
  await query('UPDATE admin_totp SET last_used_step = ? WHERE admin_id = 1', [step]);
  return false;
}

export async function accountSettings(ctx, route, body) {
  const { query, admin, session, now, env } = ctx;
  if (route === 'PATCH /settings/password') {
    const password = textField(body, 'newPassword', 15, 128);
    if (!await verifyPassword(body?.currentPassword, admin.password_hash)) throw invalidCredentials();
    await query('UPDATE admins SET password_hash = ? WHERE id = 1', [await hashPassword(password)]);
    await query('DELETE FROM admin_sessions WHERE token_hash <> ?', [session]);
    return noContent();
  }
  if (route === 'GET /settings/passkeys') return Response.json(await query('SELECT id, name FROM passkeys ORDER BY id'));
  if (route === 'POST /settings/passkeys/options') return passkeyOptions(ctx, true);
  if (route === 'POST /settings/passkeys') return registerPasskey(ctx, body);
  if (/^DELETE \/settings\/passkeys\/[1-9]\d*$/.test(route)) {
    const id = Number(route.split('/').at(-1));
    if (!Number.isSafeInteger(id) || id > 2147483647 || !(await query('SELECT id FROM passkeys WHERE id = ?', [id])).length) throw notFound();
    await query('DELETE FROM passkeys WHERE id = ?', [id]);
    return noContent();
  }
  const [totp] = await query('SELECT * FROM admin_totp WHERE admin_id = 1');
  if (route === 'GET /settings') {
    const [settings] = await query('SELECT webhooks_enabled FROM settings WHERE id = 1');
    return Response.json({ username: admin.username, totpEnabled: !!totp, webhooksEnabled: !!settings.webhooks_enabled });
  }
  if (route === 'POST /settings/totp/setup') {
    if (totp) throw alreadyEnabled();
    const otp = newAuthenticator(admin.username);
    const flowId = await newFlow(query, 'totp_setup', session, null, null, encryptSecret(otp.secret.base32, env), now);
    return Response.json({ flowId, otpauthUri: otp.toString() });
  }
  if (route === 'POST /settings/totp/confirm') {
    if (totp) throw alreadyEnabled();
    const flow = await boundFlow(query, 'totp_setup', body?.flowId, session, null, now);
    const step = verifyStep(flow.pending_secret_encrypted, body?.totpCode, now, -1, env);
    if (step === null) throw invalidTotp();
    const recoveryCode = recovery();
    await query('INSERT INTO admin_totp (admin_id, secret_encrypted, last_used_step, recovery_code) VALUES (1, ?, ?, ?)',
      [flow.pending_secret_encrypted, step, recoveryCode]);
    await query("DELETE FROM auth_flows WHERE admin_id = 1 AND purpose = 'totp_setup'");
    return Response.json({ recoveryCode });
  }
  if (route === 'POST /settings/totp/disable') {
    if (!totp) throw totpDisabled();
    if (body?.totpCode === undefined) throw invalidField('totpCode', 'Enter your current verification code.');
    if (verifyStep(totp.secret_encrypted, body.totpCode, now, Number(totp.last_used_step), env) === null) throw invalidTotp();
    await query('DELETE FROM admin_totp WHERE admin_id = 1');
    await query("DELETE FROM auth_flows WHERE admin_id = 1 AND purpose = 'totp_setup'");
    return noContent();
  }
  if (['POST /settings/totp/recovery-code', 'GET /settings/totp/recovery-code'].includes(route)) {
    if (!totp) throw totpDisabled();
    if (route.startsWith('GET')) return Response.json({ recoveryCode: totp.recovery_code });
    const recoveryCode = recovery();
    await query('UPDATE admin_totp SET recovery_code = ? WHERE admin_id = 1', [recoveryCode]);
    return Response.json({ recoveryCode });
  }
  throw notFound();
}
