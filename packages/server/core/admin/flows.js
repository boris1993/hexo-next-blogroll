'use strict';

import { randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { decodeId, invalidFlow } from './security.js';

export async function newFlow({ orm, schema: { authFlows } }, purpose, session, browser, challenge, seed, now) {
  const flow = randomBytes(32);
  await orm.insert(authFlows).values({
    flowId: flow, adminId: 1, purpose, sessionHash: session, browserHash: browser,
    challenge: challenge && Buffer.from(challenge, 'base64url'), pendingSecretEncrypted: seed,
    expiresAt: new Date(now + 300000),
  });
  return flow.toString('base64url');
}

export async function boundFlow({ orm, schema: { authFlows } }, purpose, value, session, browser, now) {
  const id = decodeId(value);
  if (!id) throw invalidFlow();
  const [flow] = await orm.select().from(authFlows).where(and(
    eq(authFlows.flowId, id), eq(authFlows.purpose, purpose), gt(authFlows.expiresAt, new Date(now)),
  )).for('update');
  if (!flow || (session && !flow.sessionHash?.equals(session)) || (browser && !flow.browserHash?.equals(browser))) throw invalidFlow();
  return flow;
}
