import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { netlifyBuild } from '../netlify-build.mjs';

async function repo(t) {
  const repoRoot = await mkdtemp(path.join(os.tmpdir(), 'spotivity-netlify-build-'));
  t.after(() => rm(repoRoot, { recursive: true, force: true }));
  await mkdir(path.join(repoRoot, 'scripts'));
  await writeFile(path.join(repoRoot, 'scripts/seo-public-catalog.json'), '{"committed":true}\n');
  return repoRoot;
}

test('a successful refresh regenerates the pages before the public build', async t => {
  const repoRoot = await repo(t), calls = [];
  const result = await netlifyBuild({ repoRoot, log: () => {},
    refresh: async options => { calls.push(['refresh', options.repoRoot]); await writeFile(path.join(repoRoot, 'scripts/seo-public-catalog.json'), '{"fresh":true}\n'); return { courts: 3, bases: 1 }; },
    generate: async options => { calls.push(['generate', options.repoRoot]); },
    build: async options => { calls.push(['build', options.repoRoot]); return { files: [] }; } });
  assert.deepEqual(calls.map(([name]) => name), ['refresh', 'generate', 'build']);
  assert.ok(calls.every(([, root]) => root === repoRoot));
  assert.deepEqual(result, { files: [] });
  assert.equal(await readFile(path.join(repoRoot, 'scripts/seo-public-catalog.json'), 'utf8'), '{"fresh":true}\n');
});

test('a failed refresh or regeneration restores the committed snapshot and still builds', async t => {
  for (const failing of ['refresh', 'generate']) {
    const repoRoot = await repo(t), calls = [];
    let generated = 0;
    await netlifyBuild({ repoRoot, log: () => {},
      refresh: async () => {
        await writeFile(path.join(repoRoot, 'scripts/seo-public-catalog.json'), '{"half-written":true}\n');
        if (failing === 'refresh') throw new Error('offline');
        return { courts: 0, bases: 0 };
      },
      generate: async () => { calls.push('generate'); if (failing === 'generate' && generated++ === 0) throw new Error('bad catalog'); },
      build: async () => { calls.push('build'); return { files: [] }; } });
    assert.equal(await readFile(path.join(repoRoot, 'scripts/seo-public-catalog.json'), 'utf8'), '{"committed":true}\n', failing);
    assert.equal(calls.at(-1), 'build', failing);
  }
});
