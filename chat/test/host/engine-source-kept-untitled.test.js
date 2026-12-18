// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things the Claude Code and Codex sources (src/host/engine-source.js) tell the session list of a row: a Codex
 * conversation the conversation host keeps with no tab of it open is `live`, as Claude Code's and OpenCode's rows are,
 * so that the list does not draw it closed while a turn still runs there; and only a conversation that has had no
 * message is titled New conversation, one with messages and no title yet having none, which the list draws as
 * (untitled).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('a Codex row the conversation host keeps is live; a Claude Code one is live only when its engine says so', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-kept-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const rows = [
    { id: 'cx-kept', engine: 'codex', title: 'Kept by the host', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: 'cx-free', engine: 'codex', title: 'Not kept', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: 'cc-kept', engine: 'claude', title: 'Claude kept, program not running', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 },
    { id: 'cc-live', engine: 'claude', title: 'Claude live', cwd: '/w', createdAt: 1000, lastActiveAt: 2000, live: true },
  ];
  const engines = Object.fromEntries(rows.map((r) => [r.id, r.engine]));
  const hosted = { codex: [{ id: 'cx-kept', state: 'working' }], claude: [{ id: 'cc-kept', state: 'stopped' }] };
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
  const cx = await listed('codex');
  const cc = await listed('claude-code');
  const live = (list, id) => (list.find((s) => s.sessionId === id) || {}).live === true;
  assert.deepStrictEqual([live(cx, 'cx-kept'), live(cx, 'cx-free')], [true, false], 'a Codex conversation the host keeps is live; one it does not keep is not');
  assert.strictEqual((cx.find((s) => s.sessionId === 'cx-kept') || {}).activity, 'working', 'and it keeps the activity the host reports');
  assert.deepStrictEqual([live(cc, 'cc-kept'), live(cc, 'cc-live')], [false, true], 'a Claude Code row is live as its engine says, whether the host keeps it or not');
});

test('only a conversation with no message yet is titled New conversation', () => {
  const { toSession } = require('../../src/host/engine-source');
  const spoken = toSession({ id: 'cc-old', title: '', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 }, null, { untitled: 'New conversation' });
  assert.strictEqual(spoken.title, '', 'a conversation with messages and no title has none, for the list to draw as (untitled)');
  const fresh = toSession({ id: 'cc-new', title: '', cwd: '/w', createdAt: 1000 }, { lastUserAt: 0, lastReplyAt: 0, lastActiveAt: 1000, activity: 'stopped' }, { untitled: 'New conversation' });
  assert.strictEqual(fresh.title, 'New conversation', 'one open here with no message yet is a new conversation');
  assert.strictEqual(fresh.blank, true, 'and is marked blank, as before');
  const sent = toSession({ id: 'cc-sent', title: '', cwd: '/w', createdAt: 1000 }, { lastUserAt: 1500, lastReplyAt: 0, activity: 'working' }, { untitled: 'New conversation' });
  assert.strictEqual(sent.title, '', 'one whose first message was sent here is no longer new');
  const titled = toSession({ id: 'cc-titled', title: 'Fix the parser', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 }, null, { untitled: 'New conversation' });
  assert.strictEqual(titled.title, 'Fix the parser', 'a title is kept');
});
