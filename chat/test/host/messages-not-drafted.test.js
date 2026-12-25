// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Nothing another conversation sends is put in a conversation's message box: only the user's own answer from the
 * Answer view waits there, while a Claude Code page waits for its folder to be trusted. The Claude Code, Codex and OpenCode
 * sources (src/host/engine-source.js and src/host/agenttower-source.js deliver()) hand a message from another
 * conversation straight to the conversation, its first line as it came, also where the conversation runs tools without
 * asking (Bypass permissions, Full access, OpenCode's tools unasked) or its source cannot tell whether it asks. Where
 * Claude Code's crossSessionInbound is "hold", and while a Claude Code page waits for its folder to be trusted, they
 * refuse it with the reason, open no tab for it and hand nothing to the page or the conversation. The sender hears
 * through Agent Tower's request folder; a refused message's count is given back, and the plugin tells the sender why
 * (src/messages.js, the plugin's messaging.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');
const { registerAll } = require('../../src/host/engine-source');
const supervisorLine = require('../../../src/supervisor-line');
const { scheduledPrefix, WAKEUP_PREFIX } = require('../../src/timer-line');
const line = require('../../../src/message-line');
const M = require('../../../src/messages');
/* The Claude Code plugin's copy of shared/plugin/hooks/messaging.js (build/copies.js). */
const { describe } = require('../../claude-plugin/agent-work-plan/hooks/messaging');

const CC = 'c1a0d000-1111-4222-8333-44445555d001';
const CX = '01a20000-0000-7000-8000-0000000dd002';
const OC = 'ses_0000dd0003NotDrafted';
const FROM = { title: 'Release checks', sourceId: 'codex', sessionId: '01a20000-0000-7000-8000-0000000dd009' };
const MESSAGE = line.compose({ ...FROM, text: 'Run the tests.' });
const WHY = {
  hold: 'its user set Claude Code\'s "crossSessionInbound" to "hold", so it takes no messages from other conversations; its user, or a supervisor that leads it, can pass this one on',
  untrusted: 'Claude Code does not trust its folder yet, so no session starts until the user answers in its chat page',
};

/* The Claude Code and Codex sources over one idle conversation of each. `unasked` is what the conversations'
   runsUnasked() answers, `inbound` Claude Code's crossSessionInbound, `held` what trustHeld() answers for CC. Every
   way text could reach a page or a conversation is recorded: a draft, a tab opened, a tab brought forward, a send. */
function engines({ unasked = false, inbound = '', held = false } = {}) {
  const registered = [], drafted = [], shown = [], revealed = [], sent = [];
  const snaps = new Map([[CC, { sessionId: CC, title: 'Night desk', cwd: '/w/app', activity: 'idle' }], [CX, { sessionId: CX, title: 'Release', cwd: '/w/app', activity: 'idle' }]]);
  const panel = { viewColumn: 1, reveal: (...a) => revealed.push(a) };
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === CC ? 'claude' : id === CX ? 'codex' : '') },
    manager: { has: (id) => snaps.has(id), snapshot: (id) => ({ ...snaps.get(id) }), list: () => [...snaps.values()], panelOf: () => panel,
      send: (id, text) => sent.push([id, text]), onDidChange: () => ({ dispose() {} }),
      get: () => ({ conversation: { runsUnasked: () => unasked, hasThread: () => true } }) },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], installed: () => false,
    show: async (id) => { shown.push(id); return true; },
    log: () => {}, env: { CLAUDE_CONFIG_DIR: '/cfg' }, home: '/h',
    /* A window that could still put text in a box: none of it may be used. */
    messages: { madeRequest: async () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
    trustHeld: async (id) => id === CC && held,
    inbound: () => inbound,
  });
  const untouched = () => ({ drafted, shown, revealed, sent });
  return { cc: registered.find((s) => s.id === 'claude-code'), cx: registered.find((s) => s.id === 'codex'), untouched, dispose: () => one.dispose() };
}
const NOTHING = { drafted: [], shown: [], revealed: [], sent: [] };

/* The OpenCode source over one idle conversation; `unasked` is whether this window's OpenCode runs tools without asking,
   which the source is given as the other sources' was once. */
async function opencode(unasked) {
  const sent = [], drafted = [], shown = [];
  /* Plays a turn for each send(text), as OpenCode's conversation does. */
  const listeners = new Set();
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  let at = 1000;
  const conv = {
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send(text) {
      sent.push(text);
      at += 10;
      fire({ type: 'turnStart', turnId: `t${at}`, at });
      fire({ type: 'userMessage', text, at: at + 1 });
      fire({ type: 'text', delta: 'ok' });
      fire({ type: 'turnEnd', turnId: `t${at}`, reason: 'endTurn', at: at + 5 });
      return Promise.resolve({ reason: 'endTurn' });
    },
  };
  const { createSessionManager } = require('../../src/host/session-manager');
  const manager = createSessionManager({ makeConversation: () => conv, info: () => ({ title: 'Here', cwd: '/w', status: 'idle' }), isLooking: () => false });
  await manager.open(OC);
  const { source } = ap.createAgentTowerSource({
    manager, planDir: () => '/home/u/.agent-tower-chat/plans', reveal: async () => true, openHere: async () => true, trusted: () => true,
    show: async (id) => { shown.push(id); return true; },
    messages: { madeRequest: async () => true, bypasses: () => unasked, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
  });
  return { source, untouched: () => ({ drafted, shown, sent }) };
}

for (const [name, opts, why] of [
  ['has Claude Code\'s crossSessionInbound at "hold", even where it asks first', { inbound: 'hold' }, WHY.hold],
  ['has Claude Code\'s crossSessionInbound at "hold" and runs tools without asking first', { inbound: 'hold', unasked: true }, WHY.hold],
  ['waits for its folder to be trusted, even with crossSessionInbound at "accept"', { held: true, inbound: 'accept' }, WHY.untrusted],
]) {
  test(`a Claude Code conversation that ${name} is not given another conversation's message, and nothing goes into its box`, async () => {
    const t = engines(opts);
    assert.deepEqual(await t.cc.deliverAnswer(CC, MESSAGE), { outcome: 'notReceived', reason: why });
    assert.deepEqual(t.untouched(), NOTHING, 'no draft, no tab opened or brought forward, nothing sent');
    t.dispose();
  });
}

test('while a Claude Code page waits for its folder to be trusted, nothing that comes from elsewhere goes into its box', async () => {
  const t = engines({ held: true });
  const word = `${supervisorLine.firstLine({ title: 'Boss', key: `codex:${CX}` })}\nStart on the release notes.`;
  const notice = 'Supervisor notice from Agent Tower, not a message from the user: "Docs pass" is waiting for you.';
  const scheduled = `${scheduledPrefix('Nightly checks')}Run the checks.`;
  const wakeup = `${WAKEUP_PREFIX}Look at the build again.`;
  for (const text of [MESSAGE, word, notice, scheduled, wakeup]) {
    assert.deepEqual(await t.cc.deliverAnswer(CC, text), { outcome: 'notReceived', reason: WHY.untrusted }, text);
  }
  assert.deepEqual(t.untouched(), NOTHING);
  t.dispose();
});

test("while a Claude Code page waits for its folder to be trusted, the user's own answer from the Answer view waits in its box", async () => {
  const t = engines({ held: true });
  const answer = 'My answer to row 2 ("Which day?"):\nFriday.';
  assert.deepEqual(await t.cc.deliverAnswer(CC, answer), { outcome: 'drafted', reason: WHY.untrusted });
  assert.deepEqual(t.untouched(), { ...NOTHING, drafted: [[CC, answer]] }, 'in its box unsent, with no tab opened or brought forward');
  t.dispose();
  const free = engines({ held: false });
  assert.deepEqual([await free.cc.deliverAnswer(CC, answer), free.untouched()], [{ outcome: 'submitted' }, { ...NOTHING, sent: [[CC, answer]] }],
    'once the folder is trusted it goes in as any answer does');
  free.dispose();
});

for (const [name, opts] of [
  ['runs tools without asking first (Bypass permissions, Full access)', { unasked: true }],
  ['cannot say yet whether it asks first', { unasked: null }],
  ['asks before it runs tools', { unasked: false }],
]) {
  test(`a Claude Code or Codex conversation that ${name} takes another conversation's message at once, its first line as it came, and nothing goes into its box`, async () => {
    const t = engines(opts);
    assert.deepEqual(await t.cc.deliverAnswer(CC, MESSAGE), { outcome: 'submitted' });
    assert.deepEqual(await t.cx.deliverAnswer(CX, MESSAGE), { outcome: 'submitted' });
    assert.deepEqual(t.untouched(), { ...NOTHING, sent: [[CC, MESSAGE], [CX, MESSAGE]] }, 'sent as it came; no draft, no tab opened or brought forward');
    assert.ok(MESSAGE.startsWith(`Message from "Release checks" (codex:${FROM.sessionId}), not from the user:\n`));
    t.dispose();
  });
}

test("a supervisor's word and the user's own words still go in where Claude Code holds other conversations' messages", async () => {
  const t = engines({ unasked: true, inbound: 'hold' });
  const word = `${supervisorLine.firstLine({ title: 'Boss', key: `codex:${CX}` })}\nPass this on: run the tests.`;
  assert.deepEqual(await t.cc.deliverAnswer(CC, word), { outcome: 'submitted' }, 'a supervisor can pass a refused message on');
  assert.deepEqual(await t.cc.deliverAnswer(CC, 'Yes, weekly.'), { outcome: 'submitted' });
  assert.deepEqual(t.untouched(), { ...NOTHING, sent: [[CC, word], [CC, 'Yes, weekly.']] });
  t.dispose();
});

for (const [name, unasked] of [['runs tools without asking first', true], ['asks first', false]]) {
  test(`an OpenCode conversation that ${name} takes another conversation's message at once, its first line as it came, and nothing goes into its box`, async () => {
    const t = await opencode(unasked);
    assert.deepEqual(await t.source.deliverAnswer(OC, MESSAGE, { deliveryId: 'n1' }), { outcome: 'submitted' });
    assert.deepEqual(t.untouched(), { drafted: [], shown: [], sent: [MESSAGE] });
  });
}

test('the sender is told the message did not get there and why, and it does not count toward the pair\'s limit', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'at-not-drafted-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const e = engines({ inbound: 'hold' });
  t.after(() => e.dispose());
  const sender = { protocol: 1, id: 'codex-sender', label: 'Sender', features: ['messages'], messaging: { generic: true, channels: [] }, madeRequest: async () => true };
  const sources = { 'claude-code': e.cc, 'codex-sender': sender };
  const registry = { get: (id) => sources[id] || null, entry: (id) => (sources[id] ? { id, source: sources[id] } : null) };
  const rows = [{ sourceId: 'claude-code', sessionId: CC, title: 'Night desk', label: 'Claude Code', open: true, running: true, lastActiveAt: 1 },
    { sourceId: 'codex-sender', sessionId: FROM.sessionId, title: FROM.title, label: 'Sender', open: true, running: true, lastActiveAt: 1 }];
  const mail = M.createMessages({ home, registry, index: () => rows, showsSender: () => true, max: () => 5, claimLaterMs: 0,
    deliver: (target) => registry.get(target.sourceId).deliverAnswer(target.sessionId, target.text, { deliveryId: 'd1' }) });
  t.after(() => mail.dispose());
  const key = M.writeRequest(home, { kind: 'send', from: { sourceId: 'codex-sender', sessionId: FROM.sessionId }, to: `claude-code:${CC}`, text: 'Run the tests.' });
  const file = path.join(home, M.DIR, `${key}.result.json`);
  for (let i = 0; i < 200 && !fs.existsSync(file); i++) { mail.pump(); await new Promise((r) => setTimeout(r, 25)); }
  const got = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([got.outcome, got.reason, got.count], ['notReceived', WHY.hold, 0]);
  assert.deepEqual(M.readPairs(home).pairs.map((p) => p.sent.length), [0], 'the count was given back');
  assert.equal(describe(got, ''), `Not sent: ${WHY.hold}.`);
  assert.deepEqual(e.untouched(), NOTHING);
});

test('the sender of a message to a conversation that runs tools without asking is told it was sent, and it counts', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'at-not-drafted-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const e = engines({ unasked: true });
  t.after(() => e.dispose());
  const sender = { protocol: 1, id: 'codex-sender', label: 'Sender', features: ['messages'], messaging: { generic: true, channels: [] }, madeRequest: async () => true };
  const sources = { 'claude-code': e.cc, codex: e.cx, 'codex-sender': sender };
  const registry = { get: (id) => sources[id] || null, entry: (id) => (sources[id] ? { id, source: sources[id] } : null) };
  const rows = [{ sourceId: 'claude-code', sessionId: CC, title: 'Night desk', label: 'Claude Code', open: true, running: true, lastActiveAt: 1 },
    { sourceId: 'codex', sessionId: CX, title: 'Release', label: 'Codex', open: true, running: true, lastActiveAt: 1 },
    { sourceId: 'codex-sender', sessionId: FROM.sessionId, title: FROM.title, label: 'Sender', open: true, running: true, lastActiveAt: 1 }];
  const mail = M.createMessages({ home, registry, index: () => rows, showsSender: () => true, max: () => 5, claimLaterMs: 0,
    deliver: (target) => registry.get(target.sourceId).deliverAnswer(target.sessionId, target.text, { deliveryId: `d-${target.sessionId}` }) });
  t.after(() => mail.dispose());
  for (const [to, title] of [[`claude-code:${CC}`, 'Night desk'], [`codex:${CX}`, 'Release']]) {
    const key = M.writeRequest(home, { kind: 'send', from: { sourceId: 'codex-sender', sessionId: FROM.sessionId }, to, text: 'Run the tests.' });
    const file = path.join(home, M.DIR, `${key}.result.json`);
    for (let i = 0; i < 200 && !fs.existsSync(file); i++) { mail.pump(); await new Promise((r) => setTimeout(r, 25)); }
    const got = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([got.outcome, got.count], ['submitted', 1], to);
    assert.match(describe(got, ''), new RegExp(`^Sent: "${title}" \\(${to}\\) has the message\\.`));
  }
  const body = line.compose({ title: FROM.title, sourceId: 'codex-sender', sessionId: FROM.sessionId, text: 'Run the tests.' });
  assert.deepEqual(e.untouched(), { ...NOTHING, sent: [[CC, body], [CX, body]] }, 'each got the message with the first line Agent Tower puts on it');
});
