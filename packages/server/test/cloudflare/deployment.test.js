'use strict';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { releaseConfig } from '../../cloudflare/release.js';

const wrapper = fileURLToPath(new URL('../../cloudflare/', import.meta.url));
const repository = fileURLToPath(new URL('../../../../', import.meta.url));
const productionId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const previewId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const placeholderId = '00000000-0000-0000-0000-000000000000';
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
  return runFrom(t, wrapper, script, variables, ...args);
}

function runFrom(t, cwd, script, variables, ...args) {
  const stubDir = mkdtempSync(join(tmpdir(), 'blogroll-wrangler-'));
  t.after(() => rmSync(stubDir, { recursive: true, force: true }));
  const logPath = join(stubDir, 'calls.jsonl');
  writeFileSync(join(stubDir, 'wrangler'), `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const args = process.argv.slice(2);
const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : null;
const config = configPath ? JSON.parse(readFileSync(configPath, 'utf8')) : null;
appendFileSync(process.env.BLOGROLL_WRANGLER_LOG, JSON.stringify({ args, configPath, config, cwd: process.cwd() }) + '\\n');
if (args[0] === 'd1') process.exitCode = Number(process.env.BLOGROLL_WRANGLER_MIGRATION_STATUS || 0);
`, { mode: 0o755 });

  const env = { ...process.env };
  delete env.D1_DATABASE_ID;
  delete env.D1_PREVIEW_DATABASE_ID;
  delete env.BLOGROLL_WRANGLER_MIGRATION_STATUS;
  const result = spawnSync(process.execPath, ['release.js', script, ...args], {
    cwd,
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

function rootCheckout(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'blogroll-cloudflare-checkout-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const releaseDirectory = join(root, 'packages/server/cloudflare');
  mkdirSync(releaseDirectory, { recursive: true });
  for (const file of ['release.js', 'wrangler.json', 'package.json']) {
    copyFileSync(join(wrapper, file), join(releaseDirectory, file));
  }
  const configPath = join(root, 'wrangler.json');
  const config = JSON.parse(readFileSync(join(repository, 'wrangler.json'), 'utf8'));
  config.name = 'my-friends';
  const database = config.d1_databases.find(({ binding }) => binding === 'DB');
  Object.assign(database, { database_id: productionId, database_name: 'my-friends-db' });
  writeFileSync(configPath, JSON.stringify(config));

  return {
    config,
    configPath,
    root,
    run: (script, variables, ...args) => runFrom(t, releaseDirectory, script, variables, '--repository-root', ...args),
  };
}

function configPaths(cwd, config) {
  return {
    worker: resolve(cwd, config.main),
    assets: resolve(cwd, config.assets.directory),
    migrations: resolve(cwd, config.d1_databases.find(({ binding }) => binding === 'DB').migrations_dir),
  };
}

test('the Workers Builds deploy command requires a D1 database ID before calling Wrangler', (t) => {
  const result = run(t, 'deploy', {});
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Set D1_DATABASE_ID/);
  assert.deepEqual(result.calls, []);

  assert.throws(() => releaseConfig('deploy', { D1_DATABASE_ID: placeholderId }), /Set D1_DATABASE_ID/);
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

test('the repository-root deploy uses the D1 binding Cloudflare provisions and preserves its names', (t) => {
  const checkout = rootCheckout(t);
  const result = checkout.run('deploy', {});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 2);
  const [migration, upload] = result.calls;
  assert.deepEqual(migration.args, ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', migration.configPath]);
  assert.deepEqual(upload.args, ['deploy', '--config', upload.configPath]);
  assert.deepEqual(migration.config.d1_databases, checkout.config.d1_databases);
  assert.equal(migration.config.name, 'my-friends');
  assert.deepEqual(upload.config, migration.config);

  const wrapperConfig = releaseConfig('deploy', { D1_DATABASE_ID: productionId });
  const expectedPaths = configPaths(join(checkout.root, 'packages/server/cloudflare'), wrapperConfig);
  for (const call of result.calls) {
    assert.equal(call.cwd, checkout.root);
    assert.equal(dirname(call.configPath), checkout.root);
    assert.deepEqual(configPaths(call.cwd, call.config), expectedPaths);
  }
  assert.deepEqual(JSON.parse(readFileSync(checkout.configPath, 'utf8')), checkout.config);
});

test('the repository-root deploy validates explicit overrides before falling back to its binding', (t) => {
  const checkout = rootCheckout(t);
  const result = checkout.run('deploy', { D1_DATABASE_ID: ` ${previewId.toUpperCase()} ` });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 2);
  for (const call of result.calls) {
    assert.deepEqual(call.config.d1_databases, [{ ...checkout.config.d1_databases[0], database_id: previewId }]);
  }

  for (const id of ['invalid', placeholderId]) {
    const failure = checkout.run('deploy', { D1_DATABASE_ID: id });
    assert.equal(failure.status, 1, failure.stderr);
    assert.match(failure.stderr, /D1_DATABASE_ID/);
    assert.deepEqual(failure.calls, []);
  }
});

test('the repository-root deploy requires a DB binding and a provisioned database ID', (t) => {
  const checkout = rootCheckout(t);
  const [database] = checkout.config.d1_databases;
  for (const [d1Databases, variables, error] of [
    [[{ ...database, database_id: placeholderId }], {}, /Set D1_DATABASE_ID/],
    [[{ ...database, binding: 'OTHER' }], { D1_DATABASE_ID: productionId }, /binding named DB/],
  ]) {
    writeFileSync(checkout.configPath, JSON.stringify({ ...checkout.config, d1_databases: d1Databases }));
    const result = checkout.run('deploy', variables);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, error);
    assert.deepEqual(result.calls, []);
  }
});

test('the repository-root preview skips without an ID and rejects the provisioned production ID', (t) => {
  const checkout = rootCheckout(t);
  const skipped = checkout.run('preview', { D1_PREVIEW_DATABASE_ID: ' ' });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.match(skipped.stdout, /未配置预览 D1，跳过预览发布/);
  assert.deepEqual(skipped.calls, []);

  for (const variables of [
    { D1_PREVIEW_DATABASE_ID: ` ${productionId.toUpperCase()} ` },
    { D1_DATABASE_ID: previewId, D1_PREVIEW_DATABASE_ID: productionId },
    { D1_DATABASE_ID: previewId, D1_PREVIEW_DATABASE_ID: previewId },
  ]) {
    const shared = checkout.run('preview', variables);
    assert.equal(shared.status, 1, shared.stderr);
    assert.match(shared.stderr, /separate D1 database/);
    assert.deepEqual(shared.calls, []);
  }

  const result = checkout.run('preview', { D1_PREVIEW_DATABASE_ID: previewId });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 2);
  const [migration, upload] = result.calls;
  assert.deepEqual(migration.args, ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', '--config', migration.configPath]);
  assert.equal(migration.config.d1_databases[0].database_id, previewId);
  assert.equal(migration.config.previews, undefined);
  assert.deepEqual(upload.args, ['preview', '--config', upload.configPath]);
  assert.equal(upload.config.d1_databases, undefined);
  assert.deepEqual(upload.config.previews.d1_databases, migration.config.d1_databases);
  assert.equal(upload.config.name, 'my-friends');
});

test('the repository-root release stops before uploading when migration fails', (t) => {
  const checkout = rootCheckout(t);
  for (const mode of ['deploy', 'preview']) {
    const result = checkout.run(mode, {
      D1_PREVIEW_DATABASE_ID: previewId,
      BLOGROLL_WRANGLER_MIGRATION_STATUS: '7',
    });
    assert.equal(result.status, 7, result.stderr);
    assert.deepEqual(result.calls.map(({ args }) => args[0]), ['d1']);
  }
});
