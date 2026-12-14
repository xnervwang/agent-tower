// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the @ list's files git ignores and its folders (src/host/file-search.js): ignored files are left out while
 * the setting says so, files git tracks stay, a folder outside any repository keeps everything, and the folders the
 * files are in are listed once each, without the workspace folder itself.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createFileSearch, gitIgnored, withoutIgnored, foldersOf } = require('../../src/host/file-search');

const hasGit = (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch (_) { return false; } })();

function repo(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-at-git-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  git('init', '-q');
  for (const [f, text] of [['.gitignore', 'secret.txt\nbuild/\n*.log\n'], ['src/a.js', 'a'], ['secret.txt', 's'], ['build/out.js', 'o'], ['notes.log', 'n'], ['kept.log', 'k']]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  git('add', '-f', 'kept.log');
  return root;
}

test('git check-ignore names the files .gitignore leaves out, but not one git tracks', { skip: !hasGit && 'no git here' }, async (t) => {
  const root = repo(t);
  const got = await gitIgnored(root, ['src/a.js', 'secret.txt', 'build/out.js', 'notes.log', 'kept.log', '.gitignore']);
  assert.deepEqual([...got].sort(), ['build/out.js', 'notes.log', 'secret.txt']);
  assert.deepEqual([...await gitIgnored(root, [])], []);
  const plain = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-at-plain-')));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  assert.deepEqual([...await gitIgnored(plain, ['a.txt'])], [], 'a folder in no repository leaves its files in');
  assert.deepEqual([...await gitIgnored(root, ['secret.txt'], { spawnFn: () => { throw new Error('no git'); } })], [], 'nor does a machine without git');
});

test('the files of each workspace folder are asked about there, and one outside them is kept', { skip: !hasGit && 'no git here' }, async (t) => {
  const root = repo(t);
  const files = ['src/a.js', 'secret.txt', 'kept.log'].map((r) => ({ path: path.join(root, r), rel: r })).concat({ path: '/elsewhere/secret.txt', rel: '/elsewhere/secret.txt' });
  assert.deepEqual((await withoutIgnored(files, [root])).map((f) => f.rel), ['src/a.js', 'kept.log', '/elsewhere/secret.txt']);
});

test('the folders of the listed files, once each, stop at the workspace folder', () => {
  const root = path.join(path.sep, 'w');
  const f = (r) => ({ path: path.join(root, ...r.split('/')), rel: r });
  assert.deepEqual(foldersOf([f('src/ui/a.js'), f('src/ui/b.js'), f('src/c.js'), f('top.md')], [root]).map((d) => [d.rel, d.path, d.folder]),
    [['src/ui', path.join(root, 'src', 'ui'), true], ['src', path.join(root, 'src'), true]]);
});

test('the @ list leaves ignored files out while respectGitIgnore is on, lists them when it is off, and lists the folders', { skip: !hasGit && 'no git here' }, async (t) => {
  const root = repo(t);
  const all = ['.gitignore', 'src/a.js', 'secret.txt', 'build/out.js', 'notes.log', 'kept.log'];
  let on = true;
  let now = 0;
  const vscode = {
    Uri: { file: (p) => ({ scheme: 'file', fsPath: p, path: p }) },
    window: { visibleTextEditors: [] },
    workspace: {
      workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }],
      getConfiguration: () => ({ get: () => ({}) }),
      findFiles: async () => all.map((r) => ({ scheme: 'file', fsPath: path.join(root, r), path: path.join(root, r) })),
      asRelativePath: (u) => path.relative(root, u.fsPath).split(path.sep).join('/'),
    },
  };
  const search = createFileSearch({ vscode, ignoreGit: () => on, now: () => now });
  const rels = async () => (await search.search('', 100)).map((x) => `${x.rel}${x.folder ? '/' : ''}`).sort();
  assert.deepEqual(await rels(), ['.gitignore', 'kept.log', 'src/', 'src/a.js']);
  on = false;
  assert.deepEqual(await rels(), ['.gitignore', 'build/', 'build/out.js', 'kept.log', 'notes.log', 'secret.txt', 'src/', 'src/a.js'], 'the setting off is read at once');
  assert.deepEqual((await search.search('sr')).map((x) => x.rel).slice(0, 2), ['src', 'src/a.js'], 'a folder whose name matches comes first');
});
