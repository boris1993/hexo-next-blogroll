'use strict';

import { randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { guard, locked, write } from './unit-of-work.js';
import { decodeId, invalidFlow } from './security.js';

export async function newFlow(ctx, purpose, session, browser, challenge, seed, now) {
  const { orm, schema: { authFlows } } = ctx;
  const flow = randomBytes(32);
  await write(ctx, orm.insert(authFlows).values({
    flowId: flow, adminId: 1, purpose, sessionHash: session, browserHash: browser,
    challenge: challenge && Buffer.from(challenge, 'base64url'), pendingSecretEncrypted: seed,
    expiresAt: new Date(now + 300000),
  }));
  return flow.toString('base64url');
}

export async function boundFlow(ctx, purpose, value, session, browser, now) {
  const { orm, schema: { authFlows } } = ctx;
  const id = decodeId(value);
  if (!id) throw invalidFlow();
  const [flow] = await locked(ctx, orm.select().from(authFlows).where(and(
    eq(authFlows.flowId, id), eq(authFlows.purpose, purpose), gt(authFlows.expiresAt, new Date(now)),
  )));
  if (!flow || (session && !flow.sessionHash?.equals(session)) || (browser && !flow.browserHash?.equals(browser))) throw invalidFlow();
  guard(ctx, sql`EXISTS (SELECT 1 FROM auth_flows WHERE flow_id = ${sql.param(id, authFlows.flowId)} AND expires_at > ${now})`);
  return flow;
}
