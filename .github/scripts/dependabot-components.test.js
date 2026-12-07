import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./dependabot-components.rb', import.meta.url));

function detect(t, { file, editLock }) {
  const repo = mkdtempSync(join(tmpdir(), 'dependabot-components-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Workflow Test', '-c', 'user.email=workflow@example.com',
    '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: repo });
  const boot = { lockfileVersion: '9.0', importers: { '.': { packageManagerDependencies: {} } } };
  const lock = {
    lockfileVersion: '9.0',
    importers: {
      docs: { devDependencies: { renderer: { version: '1.0.0' } } },
      'packages/plugin': { dependencies: { hexo: { version: '1.0.0' } } },
      'packages/server': { dependencies: { server: { version: '1.0.0' } } },
      'packages/server/cloudflare': { dependencies: { wrangler: { version: '1.0.0' } } },
    },
    packages: {
      'renderer@1.0.0': {}, 'hexo@1.0.0': {}, 'server@1.0.0': {}, 'wrangler@1.0.0': {},
      'parser@1.0.0': {}, 'parser@2.0.0': {},
    },
    snapshots: {
      'renderer@1.0.0': { dependencies: { parser: '1.0.0' } },
      'hexo@1.0.0': {},
      'server@1.0.0': {},
      'wrangler@1.0.0': { optionalDependencies: { parser: '1.0.0' } },
      'parser@1.0.0': {}, 'parser@2.0.0': {},
    },
  };
  const writeLock = () => writeFileSync(join(repo, 'pnpm-lock.yaml'),
    `---\n${JSON.stringify(boot)}\n---\n${JSON.stringify(lock)}\n`);

  git('init', '-q');
  writeLock();
  git('add', '.');
  git('commit', '-qm', 'Base');
  if (file) {
    const path = join(repo, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '{}\n');
  }
  if (editLock) {
    editLock(lock);
    writeLock();
  }
  git('add', '.');
  git('commit', '-qm', 'Dependency update');

  const result = spawnSync('ruby', [script, 'HEAD^1', 'HEAD'], { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('a plugin manifest change selects only the plugin', t => {
  assert.deepEqual(detect(t, { file: 'packages/plugin/package.json' }), ['plugin']);
});

test('a lockfile-only transitive change selects only the affected renderer importer', t => {
  assert.deepEqual(detect(t, {
    editLock: lock => { lock.snapshots['renderer@1.0.0'].dependencies.parser = '2.0.0'; },
  }), ['docs']);
});

test('a shared tarball change selects docs and the server wrapper that consume it', t => {
  assert.deepEqual(detect(t, {
    editLock: lock => { lock.packages['parser@1.0.0'].resolution = { integrity: 'changed' }; },
  }), ['docs', 'server']);
});

test('a deployment workflow update selects workflow linting', t => {
  assert.deepEqual(detect(t, { file: '.github/workflows/deploy-docs.yml' }), ['workflows']);
});

test('a workflow update and a plugin dependency update select both checks', t => {
  assert.deepEqual(detect(t, {
    file: '.github/workflows/deploy-docs.yaml',
    editLock: lock => { lock.packages['hexo@1.0.0'].resolution = { integrity: 'changed' }; },
  }), ['plugin', 'workflows']);
});

test('shared workspace changes stay out of component auto-merge', t => {
  assert.deepEqual(detect(t, { editLock: lock => { lock.settings = { autoInstallPeers: false }; } }), []);
});
