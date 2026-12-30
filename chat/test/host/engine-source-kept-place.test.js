// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity conversation the conversation host keeps with no page of it open here, as the sources of Agent Tower's
 * chat pages tell the session list (src/host/engine-source.js toSession `keptIsLive`, `keptPlace`): `live`, as Codex's
 * and OpenCode's rows are, and open in Agent Tower's background process, the place Claude Code's and Codex's engines
 * name and OpenCode's source gives, marked `background`, so that the list takes it for the host this window runs it in
 * and draws it as one that process holds. One the host does not keep, and one open here, have neither; a Codex row keeps
 * the one place its engine names.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BG = 'the Agent Tower background process';

test('an Antigravity row the conversation host keeps is live and open in the background process', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-kept-place-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const rows = [
    { id: '4f0c2a9e-1b3d-4c5e-8f70-9a1b2c3d4e5f', engine: 'antigravity', title: 'Kept idle', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: '5a1d3b0f-2c4e-4d6f-9081-ab2c3d4e5f60', engine: 'antigravity', title: 'Kept, a turn running', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: '6b2e4c1a-3d5f-4e70-a192-bc3d4e5f6071', engine: 'antigravity', title: 'Not kept', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: '0190f3a2-7c1e-7d4b-8a90-1b2c3d4e5f60', engine: 'codex', title: 'Codex kept', cwd: '/w', createdAt: 1000, lastActiveAt: 2000,
      elsewhere: [{ kind: 'other', label: 'Agent Tower background process', detail: [], running: false }] },
  ];
  const [idle, busy, free, cx] = rows.map((r) => r.id);
  const engines = Object.fromEntries(rows.map((r) => [r.id, r.engine]));
  const hosted = { antigravity: [{ id: idle, state: 'stopped' }, { id: busy, state: 'working' }], codex: [{ id: cx, state: 'stopped' }] };
  const backend = { listSessions: async (o) => rows.filter((r) => !o.engines || o.engines.includes(r.engine)), onDidChangeSessions: () => ({ dispose() {} }),
    engineOf: (id) => engines[id] || '', engine: () => null, engines: () => [], canFork: () => false };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home,
    hosted: async (engine) => hosted[engine] || [] });
  t.after(() => all.dispose());
  const listed = async (id) => (await regs.find((s) => s.id === id).listSessions({ folders: ['/w'] })).sessions;
  const ag = await listed('antigravity');
  const of = (list, id) => list.find((s) => s.sessionId === id) || {};
  const places = (list, id) => (of(list, id).elsewhere || []).map((e) => [e.kind, e.label, e.running, e.background === true]);
  assert.deepStrictEqual([of(ag, idle).live, of(ag, busy).live, of(ag, free).live === true], [true, true, false], 'the Antigravity conversations the host keeps are live, the other is not');
  assert.deepStrictEqual([places(ag, idle), places(ag, busy), places(ag, free)], [[['other', BG, false, true]], [['other', BG, true, true]], []],
    'each one the host keeps is open in the background process, running while its turn runs; the other is open nowhere');
  const codex = await listed('codex');
  assert.deepStrictEqual([of(codex, cx).live, places(codex, cx)], [true, [['other', 'Agent Tower background process', false, true]]],
    'a Codex row the host keeps has the one place its engine names, and no second one');
});

test('a row open here, or one the host does not keep, gets no background place', () => {
  const { toSession } = require('../../src/host/engine-source');
  const row = { id: '7c3f5d2b-4e60-4f81-b2a3-cd4e5f607182', title: 'Kept', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 };
  const opts = { keptIsLive: true, keptPlace: true };
  const here = { lastUserAt: 1500, lastReplyAt: 1800, activity: 'stopped' };
  assert.strictEqual(toSession(row, here, Object.assign({ host: { kept: true } }, opts)).elsewhere, undefined, 'one open here is open nowhere else');
  assert.strictEqual(toSession(row, null, Object.assign({ host: null }, opts)).elsewhere, undefined, 'one the host does not keep is open nowhere');
  assert.strictEqual(toSession(row, null, { host: { kept: true }, keptIsLive: true }).elsewhere, undefined, 'and an engine that names the place itself gets none from the source');
});
