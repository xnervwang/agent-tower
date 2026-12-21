// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window whose folder is reached through a symbolic link (src/host/engine-source.js listSessions and its delete
 * action): the session list passes the folders' real paths, while the window, the conversations it starts and the
 * engines' rows may name the folder through the link. A conversation open here in that folder is this project's, and
 * the delete action's check of a row running elsewhere finds the row by its real path.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

/* `base`/real/proj, and `base`/link, a link to `base`/real: the folder's real path and the path through the link. */
function linkedFolder(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-linked-folder-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'real', 'proj'), { recursive: true });
  fs.symlinkSync(path.join(base, 'real'), path.join(base, 'link'), 'dir');
  return { base, real: path.join(base, 'real', 'proj'), link: path.join(base, 'link', 'proj') };
}

function setup(t, engine, { rows = [], shown = [], windowFolder }) {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-linked-folder-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const deleted = [];
  const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => engine, engine: () => null, engines: () => [], canFork: () => false,
    deleteSession: async (id) => { deleted.push(id); return {}; } };
  const manager = { has: (x) => shown.some((s) => s.sessionId === x), snapshot: (x) => shown.find((s) => s.sessionId === x) || null, get: () => null,
    list: () => shown.slice(), panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, all: [], onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => [windowFolder], log: () => {}, env: {}, home });
  t.after(() => all.dispose());
  return { source: regs.find((s) => s.id === (engine === 'claude' ? 'claude-code' : engine)), deleted };
}

for (const engine of ['claude', 'codex']) {
  test(`${engine}: a conversation open here in the window's folder named through a link is not listed as another project's`, async (t) => {
    const f = linkedFolder(t);
    const NEW = 'c1a0d000-1111-4222-8333-4444aaaa0061';
    const { source } = setup(t, engine, { windowFolder: f.link,
      shown: [{ sessionId: NEW, title: 'New conversation', cwd: f.link, lastActiveAt: 1000, state: 'idle', named: false }] });
    const listed = (await source.listSessions({ folders: [f.real] })).sessions;
    assert.deepStrictEqual(listed.map((r) => [r.sessionId, r.project || '']), [[NEW, '']], 'it is listed with no other project\'s name');
  });

  test(`${engine}: deleting a conversation that runs elsewhere is refused in a window whose folder is named through a link`, async (t) => {
    const f = linkedFolder(t);
    const RUN = 'c1a0d000-1111-4222-8333-4444aaaa0062';
    const { source, deleted } = setup(t, engine, { windowFolder: f.link,
      rows: [{ id: RUN, engine, title: 'Running', cwd: f.real, createdAt: 10, lastActiveAt: 20, status: 'working' }] });
    const r = await source.runSessionAction('delete', [RUN], {});
    assert.deepStrictEqual(r.results.map((x) => [x.outcome, x.reason]), [['refused', 'it is running in another process']]);
    assert.deepStrictEqual(deleted, [], 'the engine is not asked to delete it');
  });
}
