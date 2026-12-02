'use strict';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const wrapper = fileURLToPath(new URL('../../cloudflare/', import.meta.url));

function run(script, ...args) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  return spawnSync('pnpm', ['run', script, ...args], {
    cwd: wrapper,
    env,
    encoding: 'utf8',
  });
}

test('the Workers Builds deploy command stops at migration when DATABASE_URL is missing', () => {
  const result = run('deploy', '--dry-run');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Set DATABASE_URL in the production build environment/);
  assert.doesNotMatch(result.stdout, /Total Upload/);
});

test('the Workers Builds preview command reaches Wrangler without production migration credentials', () => {
  const result = run('preview', '--help');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Create a Preview deployment/);
});
