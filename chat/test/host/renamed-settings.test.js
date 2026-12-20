// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's own renamed settings carried to their new names (src/host/renamed-settings.js):
 * agentTower.chat.codex.commentCodeLens on, off or not set becomes agentTower.chat.commentCodeLens 'codex', 'off' or
 * its default; only where the new name is not set, once, in the user's settings and in a workspace's; and nothing else
 * reads the old name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { takeRenamedSettings, RENAMED, KEPT, KEPT_HERE } = require('../../src/host/renamed-settings');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
const OLD = 'agentTower.chat.codex.commentCodeLens';
const NEW = 'agentTower.chat.commentCodeLens';

/* A window whose user and workspace settings hold `user` and `workspace`, with `folder` its one folder when given. */
function fake({ user = {}, workspace = {}, folder = '' } = {}) {
  const writes = [];
  const memo = new Map();
  const wmemo = new Map();
  const vscode = {
    ConfigurationTarget: { Global: 1, Workspace: 2 },
    workspace: {
      workspaceFolders: folder ? [{ uri: { scheme: 'file', fsPath: folder } }] : [],
      getConfiguration: () => ({
        get: (k, d) => (k in workspace ? workspace[k] : k in user ? user[k] : k in PROPS ? PROPS[k].default : d),
        inspect: (k) => ({ key: k, defaultValue: PROPS[k] ? PROPS[k].default : undefined, globalValue: user[k], workspaceValue: workspace[k] }),
        update: async (k, v, target) => { writes.push([k, v, target]); (target === 2 ? workspace : user)[k] = v; },
      }),
    },
  };
  const state = { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } };
  const workspaceState = { get: (k) => wmemo.get(k), update: async (k, v) => { wmemo.set(k, v); } };
  const conf = () => vscode.workspace.getConfiguration();
  return { vscode, state, workspaceState, writes, memo, wmemo, user, workspace, conf };
}

test('package.json declares the new name with every value that can be carried to it, and no longer declares the old name', () => {
  assert.deepEqual(RENAMED.map((r) => [r.from, r.to]), [[OLD, NEW]]);
  assert.equal(PROPS[OLD], undefined);
  assert.equal(PROPS[NEW].default, 'codex', 'unset, the link over TODO comments is Codex\'s, as the old setting\'s default was on');
  for (const v of [true, false]) assert.ok(PROPS[NEW].enum.includes(RENAMED[0].value(v)), String(v));
  assert.equal(RENAMED[0].value('yes'), undefined);
});

test('the old setting on, off or not set: the link is Codex\'s, off, or Codex\'s by default with nothing written', async () => {
  for (const [was, now, written] of [[true, 'codex', true], [false, 'off', true], [undefined, 'codex', false]]) {
    const f = fake({ user: was === undefined ? {} : { [OLD]: was } });
    const done = await takeRenamedSettings({ ...f, workspaceState: null });
    assert.equal(f.conf().get(NEW), now, `old ${was}`);
    assert.deepEqual(done, written ? [[OLD, NEW, now]] : [], `old ${was}: what was carried`);
    assert.deepEqual(f.writes, written ? [[NEW, now, 1]] : [], `old ${was}: written to the user's settings only when it was set`);
    assert.equal(f.user[OLD], was, 'the old value stays where it was');
  }
});

test('a new name the user already set is kept, and each setting is carried over once: one put back to its default later stays at the default', async () => {
  const set = fake({ user: { [OLD]: false, [NEW]: 'claude' } });
  assert.deepEqual(await takeRenamedSettings(set), []);
  assert.equal(set.user[NEW], 'claude');
  assert.deepEqual(set.memo.get(KEPT), [OLD], 'counted as taken');
  const f = fake({ user: { [OLD]: false } });
  await takeRenamedSettings(f);
  delete f.user[NEW];
  assert.deepEqual(await takeRenamedSettings(f), [], 'not again');
  assert.equal(f.conf().get(NEW), 'codex');
  const logged = [];
  const odd = fake({ user: { [OLD]: 'yes' } });
  assert.deepEqual(await takeRenamedSettings({ ...odd, log: (l) => logged.push(l) }), []);
  assert.deepEqual(logged, [`not carried over: ${OLD} is "yes", which ${NEW} has no value for`]);
});

test('a workspace\'s value goes into the same file once, after a copy of the file is saved, unless the workspace set the new name', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renamed-ws-'));
  try {
    const folder = path.join(dir, 'project');
    const home = path.join(dir, 'home');
    fs.mkdirSync(path.join(folder, '.vscode'), { recursive: true });
    const file = path.join(folder, '.vscode', 'settings.json');
    fs.writeFileSync(file, `{ "${OLD}": false }\n`);
    const f = fake({ user: { [OLD]: true }, workspace: { [OLD]: false }, folder });
    const told = [];
    const done = await takeRenamedSettings({ ...f, home, tell: (t) => told.push(t) });
    assert.deepEqual(done, [[OLD, NEW, 'codex'], [OLD, NEW, 'off', { workspace: true }]], 'the user\'s value and the workspace\'s, each in its own file');
    assert.equal(f.conf().get(NEW), 'off', 'in this workspace the link is off, as it was');
    assert.equal(f.workspace[OLD], false, 'the old value stays in the file');
    const copies = fs.readdirSync(path.join(home, '.agent-tower-migration')).filter((n) => n.startsWith('workspace-settings-'));
    assert.equal(copies.length, 1);
    const copy = path.join(home, '.agent-tower-migration', copies[0], path.resolve(file).replace(/^([A-Za-z]):/, '$1'));
    assert.equal(fs.readFileSync(copy, 'utf8'), `{ "${OLD}": false }\n`, 'the copy is the file as it was');
    assert.equal(told.length, 1);
    assert.ok(told[0].includes(file) && told[0].includes(copy) && told[0].includes(`${OLD} to ${NEW}`), told[0]);
    assert.deepEqual(f.wmemo.get(KEPT_HERE), [OLD]);
    delete f.workspace[NEW];
    assert.deepEqual(await takeRenamedSettings({ ...f, home, tell: (t) => told.push(t) }), [], 'once per workspace');
    const own = fake({ workspace: { [OLD]: false, [NEW]: 'opencode' }, folder });
    assert.deepEqual(await takeRenamedSettings({ ...own, home }), [], 'a new name the workspace already set stays');
    assert.equal(own.workspace[NEW], 'opencode');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('only renamed-settings.js reads the old name', () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['node_modules', 'test'].includes(e.name)) walk(p); } else if (/\.js$/.test(e.name) && fs.readFileSync(p, 'utf8').includes('codex.commentCodeLens')) hits.push(path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, 'chat'));
  walk(path.join(ROOT, 'src'));
  assert.deepEqual(hits.map((h) => h.split(path.sep).join('/')), ['chat/src/host/renamed-settings.js']);
});
