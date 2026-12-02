'use strict';

import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openD1Database } from '../core/database/d1-adapter.js';

const exec = promisify(execFile);
const require = createRequire(new URL('../cloudflare/package.json', import.meta.url));
export const wranglerConfig = fileURLToPath(new URL('../cloudflare/wrangler.json', import.meta.url));
export const wranglerEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false' };

export async function freshD1(t, { migrated = true, proxy = true } = {}) {
  const state = await mkdtemp(join(tmpdir(), 'blogroll-d1-'));
  let platform;
  t.after(async () => {
    await platform?.dispose();
    await rm(state, { recursive: true, force: true });
  });
  const migrate = () => exec(process.env.TEST_WRANGLER, [
    'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state, '--config', wranglerConfig,
  ], { env: wranglerEnv, timeout: 30000 });
  if (migrated) await migrate();
  if (!proxy) return { state, migrate };
  const { getPlatformProxy } = require('wrangler');
  platform = await getPlatformProxy({
    configPath: wranglerConfig, persist: { path: join(state, 'v3') }, remoteBindings: false, envFiles: [],
  });
  const { DB: binding } = platform.env;
  return { database: openD1Database(binding), binding, state, migrate };
}
