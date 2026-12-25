// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's crossSessionInbound for the messages other conversations send a Claude Code conversation through
 * Agent Tower (src/host/peer-inbound.js, engine-source.js deliver()): where it is read, and what 'refuse', 'hold' and
 * 'accept' do to a message. Neither 'refuse' nor 'hold' puts it in the message box: each refuses it with its reason.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crossSessionInbound, inboundSetting, settingsFiles } = require('../../src/host/peer-inbound');
const { registerAll, busyReason } = require('../../src/host/engine-source');
const supervisorLine = require('../../../src/supervisor-line');

const CC = 'c1a0d000-1111-4222-8333-444455556666';
const CX = '01a20000-0000-7000-8000-00000000c0d1';

function folders() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'peer-inbound-'));
  const config = path.join(root, 'config');
  const cwd = path.join(root, 'project');
  fs.mkdirSync(config, { recursive: true });
  fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
  return { root, config, cwd };
}
const write = (file, v) => fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v));

test('where crossSessionInbound is read: the managed settings, the project\'s local settings and its settings, the user\'s', () => {
  const { config, cwd } = folders();
  const files = settingsFiles({ config, cwd, platform: 'linux', list: () => ['b.json', 'a.json', 'notes.txt'] });
  assert.deepEqual(files, ['/etc/claude-code/managed-settings.d/b.json', '/etc/claude-code/managed-settings.d/a.json',
    '/etc/claude-code/managed-settings.json', path.join(cwd, '.claude', 'settings.local.json'), path.join(cwd, '.claude', 'settings.json'),
    path.join(config, 'settings.json')]);
  assert.equal(settingsFiles({ platform: 'darwin', list: () => [] })[0], '/Library/Application Support/ClaudeCode/managed-settings.json');
  assert.equal(settingsFiles({ platform: 'win32', list: () => [] })[0], 'C:\\Program Files\\ClaudeCode\\managed-settings.json');
});

test('a refusal in any layer wins, then a hold; a project\'s accept does not count; an unknown value holds, or refuses in the managed settings', () => {
  const { config, cwd } = folders();
  const none = () => [];
  const user = path.join(config, 'settings.json'), project = path.join(cwd, '.claude', 'settings.json'), local = path.join(cwd, '.claude', 'settings.local.json');
  assert.equal(crossSessionInbound({ config, cwd, list: none }), '', 'unset');
  write(user, { crossSessionInbound: 'accept' });
  assert.equal(crossSessionInbound({ config, cwd, list: none }), 'accept', 'the user\'s accept');
  write(user, { crossSessionInbound: 'refuse' });
  write(local, { crossSessionInbound: 'accept' });
  assert.equal(crossSessionInbound({ config, cwd, list: none }), 'refuse', 'the user\'s refusal wins over the project\'s accept');
  write(user, {});
  assert.equal(crossSessionInbound({ config, cwd, list: none }), '', 'a project\'s accept alone does not count');
  write(user, { crossSessionInbound: 'hold' });
  write(project, { crossSessionInbound: 'refuse' });
  assert.equal(crossSessionInbound({ config, cwd, list: none }), 'refuse', 'a refusal wins over a hold');
  write(project, {});
  write(local, { crossSessionInbound: 'sometimes' });
  assert.deepEqual(inboundSetting({ config, cwd, list: none }), { action: 'hold', layer: 'project', invalid: true }, 'a value that is none of the three holds');
  write(local, '{ not json');
  write(user, {});
  assert.equal(crossSessionInbound({ config, cwd, list: none }), '', 'a file that does not parse sets nothing');
  const managed = { '/etc/claude-code/managed-settings.json': { crossSessionInbound: 'later' } };
  assert.deepEqual(inboundSetting({ config, cwd, platform: 'linux', list: none, read: (f) => managed[f] || null }), { action: 'refuse', layer: 'managed', invalid: true },
    'and refuses in the managed settings');
});

function source({ inbound, unasked = false, activity = 'idle', config = '/cfg' }) {
  const registered = [];
  const drafted = [];
  const sent = [];
  const snaps = new Map([[CC, { sessionId: CC, title: 'Night desk', cwd: '/w/app', activity }]]);
  const asked = [];
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === CC ? 'claude' : id === CX ? 'codex' : '') },
    manager: { has: (id) => snaps.has(id), snapshot: (id) => ({ ...snaps.get(id) }), list: () => [...snaps.values()], panelOf: () => null,
      send: (id, text) => sent.push([id, text]), onDidChange: () => ({ dispose() {} }),
      get: () => ({ conversation: { runsUnasked: () => unasked } }) },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], installed: () => false,
    log: () => {}, env: { CLAUDE_CONFIG_DIR: config }, home: '/h',
    messages: { madeRequest: async () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
    inbound: (where) => { asked.push(where); return inbound; },
  });
  return { cc: registered.find((s) => s.id === 'claude-code'), cx: registered.find((s) => s.id === 'codex'), drafted, sent, asked, snaps, dispose: () => one.dispose() };
}
const MESSAGE = `Message from "Release checks" (codex:${CX}), not from the user:\nRun the tests.`;

test('refuse: a Claude Code conversation takes no message from another conversation, and the sender is told why', async () => {
  const t = source({ inbound: 'refuse', activity: 'waiting' });
  const r = await t.cc.deliverAnswer(CC, MESSAGE);
  assert.equal(r.outcome, 'notReceived');
  assert.match(r.reason, /"crossSessionInbound" to "refuse"/);
  assert.deepEqual([t.drafted, t.sent, t.asked], [[], [], [{ config: '/cfg', cwd: '/w/app' }]], 'read for its folder, in Claude Code\'s configuration folder');
  t.snaps.set(CC, { ...t.snaps.get(CC), activity: 'idle' });
  assert.deepEqual(await t.cc.deliverAnswer(CC, 'Yes, weekly.'), { outcome: 'submitted' }, 'the user\'s own answer still goes in');
  t.dispose();
});

test('hold: the message is refused with the reason, and nothing goes into the box, even where the conversation asks before running tools', async () => {
  const t = source({ inbound: 'hold', unasked: false });
  assert.deepEqual([await t.cc.deliverAnswer(CC, MESSAGE), t.drafted.length, t.sent.length],
    [{ outcome: 'notReceived', reason: `its user set Claude Code's "crossSessionInbound" to "hold", so it takes no messages from other conversations; its user, or a supervisor that leads it, can pass this one on` }, 0, 0]);
  t.dispose();
});

test('accept: the message goes in even where the conversation runs tools unasked, and so it does unset', async () => {
  const accepted = source({ inbound: 'accept', unasked: true });
  assert.deepEqual([await accepted.cc.deliverAnswer(CC, MESSAGE), accepted.drafted.length, accepted.sent], [{ outcome: 'submitted' }, 0, [[CC, MESSAGE]]]);
  accepted.dispose();
  const unset = source({ inbound: '', unasked: true });
  assert.deepEqual([await unset.cc.deliverAnswer(CC, MESSAGE), unset.drafted.length, unset.sent], [{ outcome: 'submitted' }, 0, [[CC, MESSAGE]]],
    'unset: sent where tools run unasked too');
  unset.dispose();
  const asks = source({ inbound: '', unasked: false });
  assert.deepEqual(await asks.cc.deliverAnswer(CC, MESSAGE), { outcome: 'submitted' }, 'unset: sent where it asks first');
  asks.dispose();
});

test('the setting is Claude Code\'s: a Codex conversation is not asked about it', async () => {
  const t = source({ inbound: 'refuse' });
  await t.cx.deliverAnswer(CX, MESSAGE);
  assert.deepEqual(t.asked, []);
  t.dispose();
});

test('a Claude Code conversation waiting for an approval takes the user\'s own answer, and still no other conversation\'s message', async () => {
  const t = source({ inbound: '', activity: 'waiting' });
  t.snaps.set(CC, { ...t.snaps.get(CC), waitingFor: { kind: 'permission', tool: 'Write' } });
  assert.deepEqual([await t.cc.deliverAnswer(CC, 'Yes, weekly.'), t.sent], [{ outcome: 'submitted' }, [[CC, 'Yes, weekly.']]]);
  const r = await t.cc.deliverAnswer(CC, MESSAGE);
  assert.deepEqual([r.outcome, r.reason], ['notReceived', 'it is waiting in its window for the user to approve Write']);
  const supervised = await t.cc.deliverAnswer(CC, `${supervisorLine.firstLine({ title: 'Boss', key: `codex:${CX}` })}\nCarry on.`);
  assert.equal(supervised.outcome, 'notReceived', 'nor a supervisor\'s word');
  t.dispose();
});

test('a question its plan put to the user since the user\'s last message keeps out another conversation\'s message, in each agent\'s words', async () => {
  const { config } = folders();
  const t = source({ inbound: '', config });
  const after = Date.now() - 60000;
  t.snaps.set(CC, { ...t.snaps.get(CC), lastUserAt: after });
  const plan = t.cc.planPath(CC);
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  write(plan, { nodes: [{ title: 'Pick the release day', state: 'waiting', waitingOn: 'user', question: 'Which day?', asked: after + 1000 }] });
  const r = await t.cc.deliverAnswer(CC, MESSAGE);
  assert.deepEqual([r.outcome, r.reason, t.sent], ['notReceived', 'it is waiting in its window for the user', []]);
  assert.deepEqual(await t.cc.deliverAnswer(CC, 'Friday.'), { outcome: 'submitted' }, 'the user\'s own answer still goes in');
  write(plan, { nodes: [{ title: 'Pick the release day', state: 'waiting', waitingOn: 'user', question: 'Which day?', asked: after - 1000 }] });
  assert.deepEqual(await t.cc.deliverAnswer(CC, MESSAGE), { outcome: 'submitted' }, 'a question asked before the user\'s last message does not');
  t.dispose();
  assert.equal(busyReason({ activity: 'waiting', waitingFor: { kind: 'planQuestion' } }, 'codex'), 'it is waiting for its user to approve a tool or answer a question');
  assert.equal(busyReason({ activity: 'waiting', waitingFor: { kind: 'planQuestion' } }, 'opencode'), 'a question in its window is waiting for an answer');
});

test('the words a waiting conversation\'s refusal uses, as each agent\'s own extension gives them', () => {
  const w = (kind, extra = {}) => ({ activity: 'waiting', waitingFor: Object.assign({ kind }, extra) });
  assert.equal(busyReason(w('plan'), 'claude'), 'it is waiting in its window for the user to approve its plan');
  assert.equal(busyReason(w('choice'), 'claude'), 'it is waiting in its window for the user to answer a dialog');
  assert.equal(busyReason(w('permission', { tool: 'bash' }), 'opencode'), 'bash is waiting for approval in its window');
  assert.equal(busyReason(w('permission'), 'opencode'), 'a tool is waiting for approval in its window');
  assert.equal(busyReason(w('question'), 'opencode'), 'a question in its window is waiting for an answer');
});
