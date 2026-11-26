'use strict';

import { isIP } from 'node:net';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { HttpError } from '../http.js';
import { newFlow, boundFlow } from './flows.js';
import { decodeId, digest, opaque, cookie, cookieToken, invalidFlow, invalidCredentials, textField } from './security.js';

const flowCookie = 'blogroll_flow';

export async function passkeyOptions(ctx, enrollment) {
  const { query, admin, session, now, origin } = ctx;
  const rpID = new URL(origin).hostname;
  if (isIP(rpID.replace(/^\[|\]$/g, ''))) throw new HttpError(503, 'PASSKEY_UNAVAILABLE', 'Passkeys require a domain name or localhost.');
  const rows = await query('SELECT credential_id, transports FROM passkeys WHERE admin_id = 1 ORDER BY id');
  const descriptors = rows.map(row => ({ id: row.credential_id.toString('base64url'), transports: row.transports }));
  const publicKey = enrollment
    ? await generateRegistrationOptions({
      rpName: 'Blogroll', rpID, userID: new Uint8Array(admin.webauthn_user_handle),
      userName: admin.username, excludeCredentials: descriptors, timeout: 300000,
      authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    })
    : await generateAuthenticationOptions({ rpID, allowCredentials: descriptors, userVerification: 'required', timeout: 300000 });
  const browser = enrollment ? null : opaque();
  const flowId = await newFlow(query, enrollment ? 'passkey_register' : 'passkey_login',
    enrollment ? session : null, browser && digest(browser), publicKey.challenge, null, now);
  const result = Response.json({ flowId, publicKey });
  if (browser) result.headers.append('set-cookie', cookie(flowCookie, browser, origin, 300));
  return result;
}

export async function registerPasskey(ctx, body) {
  const { query, session, now, origin } = ctx;
  const name = textField(body, 'name', 1, 32768, true);
  const flow = await boundFlow(query, 'passkey_register', body.flowId, session, null, now);
  const verification = await verifyRegistrationResponse({
    response: body.credential, expectedChallenge: flow.challenge.toString('base64url'),
    expectedOrigin: origin, expectedRPID: new URL(origin).hostname, requireUserVerification: true,
  }).catch(() => null);
  if (!verification?.verified) throw invalidFlow();
  const { credential, userVerified, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const id = decodeId(credential.id, 0);
  if (!id || id.length > 1023) throw invalidFlow();
  try {
    await query(`INSERT INTO passkeys (admin_id, name, credential_id, public_key, sign_count, uv_initialized,
      backup_eligible, backup_state, transports) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, id, Buffer.from(credential.publicKey), credential.counter, userVerified, credentialDeviceType === 'multiDevice',
      credentialBackedUp, JSON.stringify(credential.transports ?? [])]);
  } catch (error) {
    if (error.code === '23505' || error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'PASSKEY_EXISTS', 'This passkey is already enrolled.');
    throw error;
  }
  await query('DELETE FROM auth_flows WHERE flow_id = ?', [flow.flow_id]);
  const [saved] = await query('SELECT id, name FROM passkeys WHERE credential_id = ?', [id]);
  return Response.json(saved, { status: 201 });
}

export async function authenticatePasskey(ctx, body) {
  const { query, request, now, origin, admin } = ctx;
  const browser = cookieToken(request, flowCookie);
  if (!browser) throw invalidCredentials();
  let flow;
  try {
    flow = await boundFlow(query, 'passkey_login', body.flowId, null, browser, now);
  } catch (error) {
    if (error.code === 'INVALID_FLOW') throw invalidCredentials();
    throw error;
  }
  const id = decodeId(body.credential?.id, 0);
  if (!id || id.length > 1023) throw invalidCredentials();
  const [key] = await query('SELECT * FROM passkeys WHERE admin_id = 1 AND credential_id = ? FOR UPDATE', [id]);
  const handle = body.credential.response?.userHandle;
  if (!key || (handle != null && handle !== admin.webauthn_user_handle.toString('base64url'))) throw invalidCredentials();
  const result = await verifyAuthenticationResponse({
    response: body.credential, expectedChallenge: flow.challenge.toString('base64url'), expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname, requireUserVerification: true,
    credential: { id: id.toString('base64url'), publicKey: new Uint8Array(key.public_key), counter: Number(key.sign_count), transports: key.transports },
  }).catch(() => null);
  if (!result?.verified) throw invalidCredentials();
  const { newCounter, credentialDeviceType, credentialBackedUp } = result.authenticationInfo;
  if (Boolean(key.backup_eligible) !== (credentialDeviceType === 'multiDevice')) throw invalidCredentials();
  await query('UPDATE passkeys SET sign_count = ?, backup_state = ? WHERE id = ?', [newCounter, credentialBackedUp, key.id]);
  await query('DELETE FROM auth_flows WHERE flow_id = ?', [flow.flow_id]);
  return cookie(flowCookie, '', origin, 0);
}
