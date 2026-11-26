'use strict';

import { randomBytes } from 'node:crypto';
import { decodeId, invalidFlow } from './security.js';

export async function newFlow(query, purpose, session, browser, challenge, seed, now) {
  const flow = randomBytes(32);
  await query(`INSERT INTO auth_flows (flow_id, admin_id, purpose, session_hash, browser_hash, challenge, pending_secret_encrypted, expires_at)
    VALUES (?, 1, ?, ?, ?, ?, ?, ?)`, [flow, purpose, session, browser, challenge && Buffer.from(challenge, 'base64url'), seed, new Date(now + 300000)]);
  return flow.toString('base64url');
}

export async function boundFlow(query, purpose, value, session, browser, now) {
  const id = decodeId(value);
  if (!id) throw invalidFlow();
  const [flow] = await query('SELECT * FROM auth_flows WHERE flow_id = ? AND purpose = ? AND expires_at > ? FOR UPDATE',
    [id, purpose, new Date(now)]);
  if (!flow || (session && !flow.session_hash?.equals(session)) || (browser && !flow.browser_hash?.equals(browser))) throw invalidFlow();
  return flow;
}
