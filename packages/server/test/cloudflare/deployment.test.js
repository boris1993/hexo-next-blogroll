'use strict';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { releaseConfig } from '../../cloudflare/release.js';

const wrapper = fileURLToPath(new URL('../../cloudflare/', import.meta.url));
const productionId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const previewId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const productionBinding = {
  binding: 'DB',
  database_name: 'hexo-blogroll',
  database_id: productionId,
  migrations_dir: '../drizzle/d1',
};
const previewBinding = {
  ...productionBinding,
  database_name: 'hexo-blogroll-preview',
  database_id: previewId,
};

function run(t, script, variables, ...args) {
  const stubDir = mkdtempSync(join(tmpdir(), 'blogroll-wrangler-'));
  t.after(() => rmSync(stubDir, { recursive: true, force: true }));
  const logPath = join(stubDir, 'calls.jsonl');
  writeFileSync(join(stubDir, 'wrangler'), `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const args = process.argv.slice(2);
const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : null;
const config = configPath ? JSON.parse(readFileSync(configPath, 'utf8')) : null;
appendFileSync(process.env.BLOGROLL_WRANGLER_LOG, JSON.stringify({ args, configPath, config }) + '\\n');
if (args[0] === 'd1') process.exitCode = Number(process.env.BLOGROLL_WRANGLER_MIGRATION_STATUS || 0);
`, { mode: 0o755 });

  const env = { ...process.env };
  delete env.D1_DATABASE_ID;
  delete env.D1_PREVIEW_DATABASE_ID;
  delete env.BLOGROLL_WRANGLER_MIGRATION_STATUS;
  const result = spawnSync(process.execPath, ['release.js', script, ...args], {
    cwd: wrapper,
    env: {
      ...env,
      PATH: [stubDir, env.PATH].join(delimiter),
      BLOGROLL_WRANGLER_LOG: logPath,
      ...variables,
    },
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  const calls = existsSync(logPath) ? readFileSync(logPath, 'utf8').trim().split('\n').map(JSON.parse) : [];
  for (const { configPath } of calls) {
    if (configPath) assert.equal(existsSync(configPath), false);
  }
  return { ...result, calls };
}

test('the Workers Builds deploy command requires a D1 database ID before calling Wrangler', (t) => {
  const result = run(t, 'deploy', {});
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Set D1_DATABASE_ID/);
  assert.deepEqual(result.calls, []);

  const localPlaceholder = '00000000-0000-0000-0000-000000000000';
  assert.throws(() => releaseConfig('deploy', { D1_DATABASE_ID: localPlaceholder }), /Set D1_DATABASE_ID/);
  assert.throws(() => releaseConfig('deploy', { D1_DATABASE_ID: 'invalid' }), /Set D1_DATABASE_ID/);
});

test('the Workers Builds deploy command migrates the production D1 database before uploading', (t) => {
  const result = run(t, 'deploy', { D1_DATABASE_ID: productionId }, '--message', 'Test release');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 2);
  const [migration, upload] = result.calls;
  assert.deepEqual(migration.args, ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', migration.configPath]);
  assert.deepEqual(migration.config.d1_databases, [productionBinding]);
  assert.deepEqual(upload.args, ['deploy', '--config', upload.configPath, '--message', 'Test release']);
  assert.deepEqual(upload.config, migration.config);
  assert.equal(upload.config.assets.directory, '../admin/dist');
  assert.equal(upload.config.limits?.cpu_ms, undefined);
});

test('a standalone dry run and command help do not apply migrations', (t) => {
  const help = run(t, 'preview', {}, '--help');
  assert.equal(help.status, 0, help.stderr);
  assert.deepEqual(help.calls.map(({ args }) => args), [['preview', '--help']]);

  const env = { D1_DATABASE_ID: productionId, BLOGROLL_WRANGLER_MIGRATION_STATUS: '7' };
  const dryRun = run(t, 'deploy', env, '--dry-run');
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.equal(dryRun.calls.length, 1);
  assert.deepEqual(dryRun.calls[0].args, ['deploy', '--config', dryRun.calls[0].configPath, '--dry-run']);

  const deploy = run(t, 'deploy', env, '--dry-run', '--no-dry-run');
  assert.equal(deploy.status, 7, deploy.stderr);
  assert.deepEqual(deploy.calls.map(({ args }) => args[0]), ['d1']);
});

test('the Workers Builds preview command skips uploads and migrations when no preview database is configured', (t) => {
  for (const value of [undefined, '', ' ']) {
    const variables = value === undefined ? {} : { D1_PREVIEW_DATABASE_ID: value };
    const result = run(t, 'preview', variables);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /未配置预览 D1，跳过预览发布/);
    assert.deepEqual(result.calls, []);
  }
});

test('the Workers Builds preview command migrates and uploads using only the preview D1 database', (t) => {
  const result = run(t, 'preview', { D1_DATABASE_ID: productionId, D1_PREVIEW_DATABASE_ID: previewId });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 2);
  const [migration, upload] = result.calls;
  assert.deepEqual(migration.args, ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', migration.configPath]);
  assert.deepEqual(migration.config.d1_databases, [previewBinding]);
  assert.equal(migration.config.previews, undefined);
  assert.deepEqual(upload.args, ['preview', '--config', upload.configPath]);
  assert.equal(upload.config.d1_databases, undefined);
  assert.deepEqual(upload.config.previews.d1_databases, [previewBinding]);
  assert.equal(upload.config.assets.directory, migration.config.assets.directory);
});

test('migration failures stop both release modes before upload', (t) => {
  const variables = {
    D1_DATABASE_ID: productionId,
    D1_PREVIEW_DATABASE_ID: previewId,
    BLOGROLL_WRANGLER_MIGRATION_STATUS: '7',
  };
  for (const mode of ['deploy', 'preview']) {
    const result = run(t, mode, variables);
    assert.equal(result.status, 7, result.stderr);
    assert.equal(result.calls.length, 1);
    assert.equal(result.calls[0].args[0], 'd1');
  }
});

test('the preview ID must be valid and differ from the production ID when both are configured', () => {
  assert.throws(() => releaseConfig('preview', { D1_PREVIEW_DATABASE_ID: 'invalid' }), /Set D1_PREVIEW_DATABASE_ID/);
  for (const mode of ['deploy', 'preview']) {
    assert.throws(() => releaseConfig(mode, {
      D1_DATABASE_ID: productionId,
      D1_PREVIEW_DATABASE_ID: ` ${productionId.toUpperCase()} `,
    }), /separate D1 database/);
  }
});

test('preview cannot override the configuration used to migrate its database', t => {
  const variables = { D1_DATABASE_ID: productionId, D1_PREVIEW_DATABASE_ID: previewId };
  for (const args of [['--config', 'wrangler.json'], ['-cwrangler.json'], ['--cwd=other'], ['--env', 'production']]) {
    const result = run(t, 'preview', variables, ...args);
    assert.equal(result.status, 1);
    assert.deepEqual(result.calls, []);
  }
});
