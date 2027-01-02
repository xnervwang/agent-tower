// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request that comes before the conversation's first message, as the Claude Code panel's new look shows
 * one:
 * - a Bash or PowerShell request carries what its call says the command does (the input's description), which the card
 *   shows under the command though no row of the call is there to take it from (src/engines/claude/mapper.js);
 * - it starts no turn, and leaves the conversation waiting for its answer but not running (view-model.js runs()): the
 *   message box says "Ask Claude" and sends, the send button is there in place of stop, no working line shows, Esc
 *   declines the request, and once it is answered the conversation is idle again. The session list still counts the
 *   conversation as one that needs the user while the request waits, and no more once it is answered.
 * Requests of other agents, and Claude Code's within a turn, are as they were. The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createSessionManager } = require('../../src/host/session-manager');

const ROOT = path.join(__dirname, '..', '..');
const M = require(path.join(ROOT, '..', 'src', 'engines', 'claude', 'mapper.js'));
const chatText = require('./page-text');
const PAGE = chatText.script();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

const SID = '5c0e7a1d-0000-4000-8000-0000000000c7';
/* A can_use_tool request for a Bash call that no message of the conversation made, as one before its first message. */
const BASH = Object.freeze({ subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'echo hello', description: 'Print a word' },
  tool_use_id: 'toolu_01AskFirstStandIn00001', permission_suggestions: [{ type: 'addRules', rules: [], behavior: 'allow', destination: 'session' }] });
const asked = (request = M.permissionOf(BASH), toolId = BASH.tool_use_id) => ({ type: 'permission', requestId: 'r1', request, toolId });
const claude = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }, 1);

test("a Bash or PowerShell request carries its call's description, which the card shows with no row of the call", () => {
  const req = M.permissionOf(BASH);
  assert.equal(req.description, 'Print a word');
  assert.equal(req.summary, 'Print a word', 'the summary is as it was');
  assert.equal(M.permissionOf({ ...BASH, tool_name: 'PowerShell', input: { command: 'Get-Date', description: '  Show the date ' } }).description, 'Show the date');
  assert.equal('description' in M.permissionOf({ ...BASH, input: { command: 'ls' } }), false, 'none without one');
  assert.equal('description' in M.permissionOf({ ...BASH, input: { command: 'ls', description: '  ' } }), false, 'nor with a blank one');
  assert.equal('description' in M.permissionOf({ tool_name: 'Write', input: { file_path: '/w/a.txt', content: 'x' } }), false, 'only a command has it');
  const s = vm.reduce(claude(), asked(), 10);
  const item = s.items.find((it) => it.kind === 'permission');
  assert.equal(item.request.description, 'Print a word', 'the request keeps its own, with no call to take one from');
  assert.equal(P.requestLines(item.request, false).desc, 'Print a word', 'the line under the command');
  assert.match(PAGE, /entry\.desc\.textContent = lines\.desc;\n\s*entry\.desc\.hidden = !lines\.desc;/);
});

test('it starts no turn, and the conversation waits for its answer without running; answered, it is idle', () => {
  let s = vm.reduce(claude(), asked(), 10);
  assert.equal(s.turn, null, 'no turn');
  assert.equal(s.items.find((it) => it.kind === 'permission').turn, null);
  let h = vm.head(s);
  assert.deepEqual([h.status, h.runs, h.pending, h.waitingFor], ['waiting', false, 1, 'permission']);
  assert.equal(vm.runs(s), false);
  s = vm.reduce(s, { type: 'permissionSettled', requestId: 'r1', decision: 'deny' }, 20);
  h = vm.head(s);
  assert.deepEqual([h.status, h.runs, h.pending], ['idle', false, 0], 'not left working with no turn to end');
  assert.equal(s.items.find((it) => it.kind === 'permission').decision, 'deny');
});

test('a message sent while it waits makes the conversation run from then, and a turn that starts runs it', () => {
  let s = vm.reduce(claude(), asked(), 10);
  s = vm.reduce(s, { type: 'ui.sending', text: 'hello' }, 30);
  let h = vm.head(s);
  assert.deepEqual([h.status, h.runs, h.turnStartedAt], ['waiting', true, 30], 'the request still waits, and the message is on its way');
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 40 }, 40);
  h = vm.head(s);
  assert.deepEqual([h.status, h.runs], ['waiting', true]);
});

test('a question that comes with no turn running starts none either', () => {
  const s = vm.reduce(claude(), { type: 'question', requestId: 'q1', message: 'Pick one', schema: { type: 'object', properties: { a: { type: 'string' } } } }, 10);
  assert.equal(s.turn, null);
  const h = vm.head(s);
  assert.deepEqual([h.status, h.runs, h.waitingFor], ['waiting', false, 'question']);
});

test("Claude Code's requests in a turn, and other agents' requests, are as they were", () => {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 5 },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'echo hello', description: 'Print a word' }, at: 6 }, asked(M.permissionOf(BASH), 'c1')], vm.initialState(), 10);
  assert.equal(s.items.find((it) => it.kind === 'permission').turn, 't1');
  assert.deepEqual([vm.head(s).status, vm.head(s).runs], ['waiting', true]);
  s = vm.reduce(s, { type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' }, 11);
  assert.deepEqual([vm.head(s).status, vm.head(s).runs], ['working', true]);
  for (const engine of ['opencode', 'codex']) {
    const o = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'permission', requestId: 'r1', request: { kind: 'command', tool: 'bash', command: 'ls' } }], vm.initialState(), 10);
    assert.ok(o.turn, `${engine}: its request starts a turn`);
    assert.deepEqual([vm.head(o).status, vm.head(o).runs], ['waiting', true], engine);
  }
});

test('Esc declines such a request, as the card has no turn to stop', () => {
  assert.equal(C.escapeAction({ status: 'idle', request: true }), 'deny');
  assert.equal(C.escapeAction({ status: 'waiting', request: true }), 'abort', 'in a turn it stops the turn, as before');
});

test('the page reads whether the conversation runs from the head on a Claude Code page, for its buttons, box, line and Esc', () => {
  assert.match(PAGE, /const running = \(\) => !!head && \(AGENT === 'Claude Code' && typeof head\.runs === 'boolean' \? head\.runs : head\.status !== 'idle'\);/);
  assert.match(PAGE, /function paintSend\(\) \{\n\s*const busy = running\(\);/);
  assert.match(PAGE, /const busy = running\(\);\n\s*if \(!busy\) turnStopAsked = false;\n\s*input\.placeholder = busy \? P\.busyPlaceholder\(AGENT, turnStopAsked\)/);
  assert.match(PAGE, /function renderStatus\(\) \{[\s\S]{0,300}if \(!running\(\)\) \{/);
  assert.equal((PAGE.match(/status: head && head\.runs !== false \? head\.status : 'idle'/g) || []).length, 2, 'Esc on the card and on the page');
  assert.equal((PANEL.match(/vm\.runs\(this\.state\)/g) || []).length, 2, 'a message sent or delivered queues only while the conversation runs');
});

/* A ChatPanel over a Claude Code conversation the test drives with fire(event); `sent` holds what it was given. */
function setup() {
  const listeners = new Set();
  const conversation = {
    engine: 'claude', id: SID, cwd: '/w/app', sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(text) { conversation.sent.push(text); return Promise.resolve(); },
    abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: false, files: false, selection: false }),
  };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { panel, chat, conversation };
}

test('a message sent while such a request waits goes at once rather than into the queue', async () => {
  const { panel, chat, conversation } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    conversation.fire({ ...asked(), at: 10 });
    assert.equal(chat.state.status, 'waiting');
    panel.fromPage({ type: 'send', text: 'hello' });
    assert.deepEqual(chat.state.queued, [], 'not queued');
    assert.equal(chat.state.sending.length, 1, 'shown as sent');
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(conversation.sent, ['hello']);
  } finally { chat.dispose(); }
});

test('the session list counts it as needing the user while it waits, and not once it is answered', async () => {
  const made = [];
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w/app', status: 'idle' }),
    makeConversation: async ({ id }) => {
      const listeners = new Set();
      const c = { id, engine: 'claude', on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
        fire(ev) { for (const fn of [...listeners]) fn(ev); }, send: () => Promise.resolve(), abort() {}, dispose() {} };
      made.push(c);
      return c;
    },
    isLooking: () => false, now: () => 5000,
  });
  try {
    assert.equal((await manager.open(SID)).ok, true);
    made[0].fire({ ...asked(), at: 10 });
    assert.equal(manager.snapshot(SID).activity, 'waiting');
    assert.equal(manager.snapshot(SID).waitingFor.kind, 'permission');
    made[0].fire({ type: 'permissionSettled', requestId: 'r1', decision: 'deny', at: 20 });
    assert.equal(manager.snapshot(SID).activity, 'stopped', 'answered, with no turn running');
  } finally { if (typeof manager.disposeAll === 'function') manager.disposeAll(); }
});
