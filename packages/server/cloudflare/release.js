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
  const productionId = env.D1_DATABASE_ID?.trim().toLowerCase() ?? '';
  const previewId = env.D1_PREVIEW_DATABASE_ID?.trim().toLowerCase() ?? '';
  const databaseId = preview ? previewId : productionId;
  if (preview && !databaseId) return undefined;

  const [templateBinding] = config.d1_databases;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(databaseId) || databaseId === templateBinding.database_id) {
    const key = preview ? 'D1_PREVIEW_DATABASE_ID' : 'D1_DATABASE_ID';
    throw new Error(`Set ${key} in Workers Builds → Build variables and secrets to the D1 database ID.`);
  }
  if (productionId === previewId) {
    throw new Error('Set D1_PREVIEW_DATABASE_ID to a separate D1 database for previews.');
  }

  const binding = { ...templateBinding, database_id: databaseId };
  if (preview) {
    binding.database_name = 'hexo-blogroll-preview';
    delete config.d1_databases;
    config.previews = { ...config.previews, d1_databases: [binding] };
  } else {
    config.d1_databases = [binding];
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
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    return run('wrangler', [mode, '--help']);
  }
  const config = releaseConfig(mode, process.env);
  if (!config) {
    console.log('未配置预览 D1，跳过预览发布');
    return 0;
  }

  if (args.some(arg => /^--(?:config|cwd|env)(?:=|$)/.test(arg) || /^-[ce]/.test(arg))) {
    throw new Error('Use the Workers Builds database variables to select the deployment target.');
  }

  // Wrangler resolves entry and asset paths relative to the config file.
  const generated = new URL(`.wrangler-release-${randomUUID()}.json`, import.meta.url);
  const configArgs = ['--config', fileURLToPath(generated)];
  // The D1 migration command reads only top-level database bindings.
  const { previews, ...mainConfig } = config;
  const migrationConfig = previews ? { ...mainConfig, d1_databases: previews.d1_databases } : config;
  try {
    writeFileSync(generated, JSON.stringify(migrationConfig), { mode: 0o600, flag: 'wx' });
    if (mode === 'deploy' && args.length === 1 && args[0] === '--dry-run') {
      return run('wrangler', ['deploy', ...configArgs, '--dry-run']);
    }
    const status = run('wrangler', ['d1', 'migrations', 'apply', 'DB', '--remote', '--force', ...configArgs]);
    if (status !== 0) return status;
    if (mode === 'preview') writeFileSync(generated, JSON.stringify(config));
    return run('wrangler', [mode, ...configArgs, ...args]);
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
