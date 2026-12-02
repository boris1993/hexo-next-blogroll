'use strict';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { releaseConfig } from '../../cloudflare/release.js';

const wrapper = fileURLToPath(new URL('../../cloudflare/', import.meta.url));
const productionId = 'a'.repeat(32);
const previewId = 'b'.repeat(32);

function run(script, variables, ...args) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.HYPERDRIVE_ID;
  delete env.HYPERDRIVE_PREVIEW_ID;
  return spawnSync('pnpm', ['run', script, ...args], {
    cwd: wrapper,
    env: { ...env, ...variables },
    encoding: 'utf8',
  });
}

test('the Workers Builds deploy command requires a real ID before migration', () => {
  const result = run('deploy', {}, '--dry-run');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Set HYPERDRIVE_ID/);
  assert.doesNotMatch(result.stderr, /Set DATABASE_URL/);
  assert.throws(() => releaseConfig('deploy', { HYPERDRIVE_ID: '0'.repeat(32) }), /Set HYPERDRIVE_ID/);
});

test('the Workers Builds deploy command stops at migration when DATABASE_URL is missing', () => {
  const result = run('deploy', { HYPERDRIVE_ID: productionId }, '--dry-run');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Set DATABASE_URL in the production build environment/);
  assert.doesNotMatch(result.stdout, /Total Upload/);
});

test('the Workers Builds preview command reaches Wrangler without production migration credentials', () => {
  const result = run('preview', { HYPERDRIVE_PREVIEW_ID: previewId }, '--help');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Create a Preview deployment/);
});

test('each release mode sets only its own Hyperdrive binding and preserves relative asset paths', () => {
  const env = { HYPERDRIVE_ID: productionId, HYPERDRIVE_PREVIEW_ID: previewId };
  const production = releaseConfig('deploy', env);
  assert.equal(production.limits?.cpu_ms, undefined);
  assert.deepEqual(production.hyperdrive, [{ binding: 'HYPERDRIVE', id: productionId }]);
  assert.equal(production.previews, undefined);
  const preview = releaseConfig('preview', env);
  assert.equal(preview.limits?.cpu_ms, undefined);
  assert.deepEqual(preview.previews.hyperdrive, [{ binding: 'HYPERDRIVE', id: previewId }]);
  assert.equal(preview.hyperdrive, undefined);
  assert.equal(preview.assets.directory, production.assets.directory);
  assert.throws(() => releaseConfig('preview', { HYPERDRIVE_ID: productionId }), /Set HYPERDRIVE_PREVIEW_ID/);
  assert.throws(() => releaseConfig('preview', { ...env, HYPERDRIVE_PREVIEW_ID: productionId }), /separate Hyperdrive/);
});
