'use strict';

import { and, eq } from 'drizzle-orm';
import { isIP } from 'node:net';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { noContent, HttpError } from '../http.js';
import { locked, returningId, write } from './unit-of-work.js';
import { passkeyName } from './passkey-name.js';
import { newFlow, boundFlow } from './flows.js';
import { decodeId, digest, opaque, cookie, cookieToken, invalidFlow, invalidCredentials, notFound, textField } from './security.js';

const flowCookie = 'blogroll_flow';

export async function passkeyOptions(ctx, enrollment) {
  const { origin } = ctx;
  const rpID = new URL(origin).hostname;
  if (isIP(rpID.replace(/^\[|\]$/g, ''))) throw new HttpError(503, 'PASSKEY_UNAVAILABLE', 'Passkeys require a domain name or localhost.');
  const { orm, schema: { passkeys }, admin, session, now } = ctx;
  const rows = await orm.select({ credentialId: passkeys.credentialId, transports: passkeys.transports }).from(passkeys)
    .where(eq(passkeys.adminId, 1)).orderBy(passkeys.id);
  const descriptors = rows.map(row => ({ id: row.credentialId.toString('base64url'), transports: row.transports }));
  const publicKey = enrollment
    ? await generateRegistrationOptions({
      rpName: 'Blogroll', rpID, userID: new Uint8Array(admin.webauthnUserHandle),
      userName: admin.username, excludeCredentials: descriptors, timeout: 300000,
      authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    })
    : await generateAuthenticationOptions({ rpID, allowCredentials: descriptors, userVerification: 'required', timeout: 300000 });
  const browser = enrollment ? null : opaque();
  const flowId = await newFlow(ctx, enrollment ? 'passkey_register' : 'passkey_login',
    enrollment ? session : null, browser && digest(browser), publicKey.challenge, null, now);
  const result = Response.json({ flowId, publicKey });
  if (browser) result.headers.append('set-cookie', cookie(flowCookie, browser, origin, 300));
  return result;
}

async function registerPasskey(ctx, body) {
  const { orm, schema: { passkeys, authFlows }, session, now, origin } = ctx;
  const customName = body.name === undefined ? undefined : textField(body, 'name', 1, 32768, true);
  const flow = await boundFlow(ctx, 'passkey_register', body.flowId, session, null, now);
  const verification = await verifyRegistrationResponse({
    response: body.credential, expectedChallenge: flow.challenge.toString('base64url'),
    expectedOrigin: origin, expectedRPID: new URL(origin).hostname, requireUserVerification: true,
  }).catch(() => null);
  if (!verification?.verified) throw invalidFlow();
  const { aaguid, credential, userVerified, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const suggestedName = passkeyName(aaguid, ctx.request.headers, body.locale);
  const name = customName ?? suggestedName;
  const id = decodeId(credential.id, 0);
  if (!id || id.length > 1023) throw invalidFlow();
  try {
    if (ctx.batch) {
      const [existing] = await orm.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.credentialId, id));
      if (existing) throw new HttpError(409, 'PASSKEY_EXISTS', 'This passkey is already enrolled.');
    }
    const insert = orm.insert(passkeys).values({
      adminId: 1, name, credentialId: id, publicKey: Buffer.from(credential.publicKey),
      signCount: BigInt(credential.counter), uvInitialized: userVerified, backupEligible: credentialDeviceType === 'multiDevice',
      backupState: credentialBackedUp, transports: credential.transports ?? [],
    });
    const response = await returningId(ctx, insert, passkeys, savedId => Response.json({ id: savedId, name }, { status: 201 }));
    await write(ctx, orm.delete(authFlows).where(eq(authFlows.flowId, flow.flowId)));
    return response;
  } catch (failure) {
    const error = failure.cause ?? failure;
    if (error.code === '23505' || error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'PASSKEY_EXISTS', 'This passkey is already enrolled.');
    throw error;
  }
}

export async function authenticatePasskey(ctx, body) {
  const { orm, schema: { passkeys, authFlows }, request, now, origin, admin } = ctx;
  const browser = cookieToken(request, flowCookie);
  if (!browser) throw invalidCredentials();
  let flow;
  try {
    flow = await boundFlow(ctx, 'passkey_login', body.flowId, null, browser, now);
  } catch (error) {
    if (error.code === 'INVALID_FLOW') throw invalidCredentials();
    throw error;
  }
  const id = decodeId(body.credential?.id, 0);
  if (!id || id.length > 1023) throw invalidCredentials();
  const [key] = await locked(ctx, orm.select().from(passkeys).where(and(eq(passkeys.adminId, 1), eq(passkeys.credentialId, id))));
  const handle = body.credential.response?.userHandle;
  if (!key || (handle != null && handle !== admin.webauthnUserHandle.toString('base64url'))) throw invalidCredentials();
  const result = await verifyAuthenticationResponse({
    response: body.credential, expectedChallenge: flow.challenge.toString('base64url'), expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname, requireUserVerification: true,
    credential: { id: id.toString('base64url'), publicKey: new Uint8Array(key.publicKey), counter: Number(key.signCount), transports: key.transports },
  }).catch(() => null);
  if (!result?.verified) throw invalidCredentials();
  const { newCounter, credentialDeviceType, credentialBackedUp } = result.authenticationInfo;
  if (Boolean(key.backupEligible) !== (credentialDeviceType === 'multiDevice')) throw invalidCredentials();
  await write(ctx, orm.update(passkeys).set({ signCount: BigInt(newCounter), backupState: credentialBackedUp }).where(eq(passkeys.id, key.id)));
  await write(ctx, orm.delete(authFlows).where(eq(authFlows.flowId, flow.flowId)));
  return cookie(flowCookie, '', origin, 0);
}

export async function passkeySettings(ctx, route, body) {
  const { orm, schema: { passkeys } } = ctx;
  if (route === 'GET /passkeys') {
    return Response.json(await orm.select({ id: passkeys.id, name: passkeys.name }).from(passkeys).orderBy(passkeys.id));
  }
  if (route === 'POST /passkeys/options') return passkeyOptions(ctx, true);
  if (route === 'POST /passkeys') return registerPasskey(ctx, body);
  if (/^(?:PATCH|DELETE) \/passkeys\/[1-9]\d*$/.test(route)) {
    const id = Number(route.split('/').at(-1));
    if (!Number.isSafeInteger(id) || id > 2147483647) throw notFound();
    const [key] = await locked(ctx, orm.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.id, id)));
    if (!key) throw notFound();
    if (ctx.request.method === 'PATCH') {
      const name = textField(body, 'name', 1, 32768, true);
      await write(ctx, orm.update(passkeys).set({ name }).where(eq(passkeys.id, id)));
      return Response.json({ id, name });
    }
    await write(ctx, orm.delete(passkeys).where(eq(passkeys.id, id)));
    return noContent();
  }
  throw notFound();
}
