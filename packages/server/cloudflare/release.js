'use strict';

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const wrapper = fileURLToPath(new URL('.', import.meta.url));
const template = new URL('wrangler.json', import.meta.url);

export function releaseConfig(mode, env) {
  const config = JSON.parse(readFileSync(template, 'utf8'));
  const preview = mode === 'preview';
  const key = preview ? 'HYPERDRIVE_PREVIEW_ID' : 'HYPERDRIVE_ID';
  const id = env[key]?.trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(id ?? '') || id === config.hyperdrive[0].id || id === '00000000000000000000000000000001') {
    throw new Error(`Set ${key} in Workers Builds → Build variables and secrets to the Hyperdrive configuration ID.`);
  }
  if (preview && id === env.HYPERDRIVE_ID?.trim().toLowerCase()) {
    throw new Error('Set HYPERDRIVE_PREVIEW_ID to a separate Hyperdrive configuration for previews.');
  }

  const binding = { ...config.hyperdrive[0], id };
  if (preview) {
    delete config.hyperdrive;
    config.previews = { ...config.previews, hyperdrive: [binding] };
  } else {
    config.hyperdrive = [binding];
  }
  return config;
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: wrapper, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function release(mode, args) {
  if (!['deploy', 'preview'].includes(mode)) throw new Error('Usage: node release.js deploy|preview');
  const config = releaseConfig(mode, process.env);
  if (mode === 'deploy') {
    const status = run('pnpm', ['--dir', '..', 'run', 'db:migrate', '--deploy']);
    if (status !== 0) return status;
  }

  // Wrangler resolves entry and asset paths relative to the config file.
  const generated = new URL(`.wrangler-release-${randomUUID()}.json`, import.meta.url);
  try {
    writeFileSync(generated, JSON.stringify(config), { mode: 0o600, flag: 'wx' });
    return run('wrangler', [mode, '--config', fileURLToPath(generated), ...args]);
  } finally {
    rmSync(generated, { force: true });
  }
}

if (import.meta.main) {
  const [mode, ...args] = process.argv.slice(2);
  try {
    process.exitCode = release(mode, args);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
