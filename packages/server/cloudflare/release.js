'use strict';

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const template = new URL('wrangler.json', import.meta.url);
const repositoryTemplate = new URL('../../../wrangler.json', import.meta.url);
const placeholderId = '00000000-0000-0000-0000-000000000000';
const normalizeId = value => value?.trim().toLowerCase() ?? '';
const validId = id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) && id !== placeholderId;

export function releaseConfig(mode, env, configFile = template) {
  const preview = mode === 'preview';
  const previewId = normalizeId(env.D1_PREVIEW_DATABASE_ID);
  if (preview && !previewId) return undefined;

  const config = JSON.parse(readFileSync(configFile, 'utf8'));
  const templateBinding = config.d1_databases?.find(binding => binding.binding === 'DB');
  if (!templateBinding) throw new Error('Add a D1 database binding named DB to wrangler.json.');

  const configuredId = normalizeId(templateBinding.database_id);
  const productionId = normalizeId(env.D1_DATABASE_ID) || configuredId;
  const databaseId = preview ? previewId : productionId;
  if (!validId(databaseId)) {
    const key = preview ? 'D1_PREVIEW_DATABASE_ID' : 'D1_DATABASE_ID';
    throw new Error(`Set ${key} in Workers Builds → Build variables and secrets to the D1 database ID.`);
  }
  if (previewId && [productionId, configuredId].includes(previewId)) {
    throw new Error('Set D1_PREVIEW_DATABASE_ID to a separate D1 database for previews.');
  }

  const binding = { ...templateBinding, database_id: databaseId };
  if (preview) {
    binding.database_name = 'hexo-blogroll-preview';
    delete config.d1_databases;
    config.previews = { ...config.previews, d1_databases: [binding] };
  } else {
    config.d1_databases = config.d1_databases.map(entry => entry === templateBinding ? binding : entry);
  }
  return config;
}

function run(args, cwd) {
  const result = spawnSync('wrangler', args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function release(mode, args, configFile) {
  if (!['deploy', 'preview'].includes(mode)) throw new Error('Usage: node release.js deploy|preview');
  const cwd = fileURLToPath(new URL('.', configFile));
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    return run([mode, '--help'], cwd);
  }
  const config = releaseConfig(mode, process.env, configFile);
  if (!config) {
    console.log('未配置预览 D1，跳过预览发布');
    return 0;
  }

  if (args.some(arg => /^--(?:config|cwd|env)(?:=|$)/.test(arg) || /^-[ce]/.test(arg))) {
    throw new Error('Use the Workers Builds database variables to select the deployment target.');
  }

  // Wrangler resolves entry and asset paths relative to the config file.
  const generated = new URL(`.wrangler-release-${randomUUID()}.json`, configFile);
  const configArgs = ['--config', fileURLToPath(generated)];
  // The D1 migration command reads only top-level database bindings.
  const { previews, ...mainConfig } = config;
  const migrationConfig = mode === 'preview' ? { ...mainConfig, d1_databases: previews.d1_databases } : config;
  try {
    writeFileSync(generated, JSON.stringify(migrationConfig), { mode: 0o600, flag: 'wx' });
    if (mode === 'deploy' && args.length === 1 && args[0] === '--dry-run') {
      return run(['deploy', ...configArgs, '--dry-run'], cwd);
    }
    const status = run(['d1', 'migrations', 'apply', 'DB', '--remote', '--force', ...configArgs], cwd);
    if (status !== 0) return status;
    if (mode === 'preview') writeFileSync(generated, JSON.stringify(config));
    return run([mode, ...configArgs, ...args], cwd);
  } finally {
    rmSync(generated, { force: true });
  }
}

if (import.meta.main) {
  const [mode, ...args] = process.argv.slice(2);
  const fromRepositoryRoot = args[0] === '--repository-root';
  if (fromRepositoryRoot) args.shift();
  try {
    process.exitCode = release(mode, args, fromRepositoryRoot ? repositoryTemplate : template);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
