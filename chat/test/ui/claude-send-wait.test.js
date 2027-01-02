// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for messages held back before they are written to the program (src/engines/claude/conversation.js
 * waitToWrite()). The agent's sendWait event gives the reason, head().sendWait holds it until an event without a
 * reason clears it, and the page shows it in a line above the held rows. While the old program's turn holds the
 * messages, that line offers Switch now, which the panel hands to the agent's switchNow(). The panel's send saves the
 * edited files first, waiting a limited time. A conversation that keeps its own sends, as the conversation host's do,
 * gets the message's operation id and the save to run once it has kept the message. A message reported as never
 * reaching the host goes back to the box. Events are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const lastHead = (panel) => panel.posted.filter((m) => m.head).pop().head;

test('a sendWait event is kept in head().sendWait until one with no reason clears it', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  assert.equal(vm.head(s).sendWait, null);
  s = vm.reduce(s, { type: 'sendWait', reason: 'stale', waitsFor: 'turn', canSwitch: true, at: 1 });
  assert.deepEqual(vm.head(s).sendWait, { reason: 'stale', waitsFor: 'turn', canSwitch: true, where: '' });
  s = vm.reduce(s, { type: 'sendWait', reason: 'elsewhere', where: "Claude Code's panel", at: 2 });
  assert.deepEqual(vm.head(s).sendWait, { reason: 'elsewhere', waitsFor: '', canSwitch: false, where: "Claude Code's panel" });
  s = vm.reduce(s, { type: 'sendWait', reason: '', at: 3 });
  assert.equal(vm.head(s).sendWait, null);
  s = vm.reduce(s, { type: 'sendWait', reason: 'nonsense', at: 4 });
  assert.equal(vm.head(s).sendWait, null, 'an unknown reason says nothing');
  const where = 'Claude Code process 4242, which an earlier Agent Tower background process left running';
  s = vm.reduce(s, { type: 'sendWait', reason: 'left', where, canSwitch: true, at: 5 });
  assert.deepEqual(vm.head(s).sendWait, { reason: 'left', waitsFor: '', canSwitch: true, where },
    'a program an earlier host left that no host here reaches: where it goes on, and Switch now, which stops it');
});

/* The page's words for the line over held messages (SEND_WAIT in media/chat.js), taken from its script. */
function sendWaitWords() {
  const at = PAGE.indexOf('  const SEND_WAIT = Object.freeze({');
  assert.ok(at > 0, 'the page has its words for the line');
  const end = PAGE.indexOf('\n  });\n', at);
  return new Function(`${PAGE.slice(at, end)}\n  });\nreturn SEND_WAIT;`)();
}

test('the page says where a program an earlier host left goes on, and offers Switch now to stop it', () => {
  const W = sendWaitWords();
  const where = 'Claude Code process 4242, which an earlier Agent Tower background process left running';
  assert.equal(W.words({ reason: 'left', where, canSwitch: true }, 'Claude Code'),
    `This conversation goes on in ${where}. No window here can reach that process, so these messages go once it is stopped.`,
    'says where it goes on and what lets the messages go');
  assert.equal(W.words({ reason: 'left', where: '', canSwitch: false }, 'Claude Code'),
    'This conversation goes on in another Claude Code process. No window here can reach that process, so these messages go once it is stopped.');
  assert.equal(W.titleOf({ reason: 'left' }), 'Stop this process now and send these messages in a new one', 'the button\'s title says it stops that process');
  assert.equal(W.button, 'Switch now');
});

test('the line over messages held for a stale program says plainly why they wait, and what Switch now does to the turn', () => {
  const W = sendWaitWords();
  const turn = W.words({ reason: 'stale', waitsFor: 'turn', canSwitch: true }, 'Claude Code');
  assert.equal(turn, 'Another program added to this conversation. These messages go to a new Claude Code process once the current turn ends. '
    + 'Switch now stops the current turn and sends them at once.', 'what happened, when they go, and that Switch now cuts the turn short');
  assert.equal(W.words({ reason: 'stale', waitsFor: 'answer', canSwitch: true }, 'Claude Code'),
    'Another program added to this conversation. These messages go to a new Claude Code process once you answer what it asks above. '
    + 'Switch now stops the current turn and sends them at once.');
  assert.equal(W.words({ reason: 'stale', waitsFor: 'turn', canSwitch: false }, 'Claude Code'),
    'Another program added to this conversation. These messages go to a new Claude Code process once the current turn ends.',
    'with no Switch now offered, nothing is said of it');
  assert.equal(W.words({ reason: 'stale', waitsFor: '', canSwitch: false }, 'Claude Code'),
    'Another program added to this conversation. A new Claude Code process is starting for these messages.');
  for (const w of [{ waitsFor: 'turn' }, { waitsFor: 'answer' }, { waitsFor: '' }]) {
    const said = W.words({ reason: 'stale', canSwitch: true, ...w }, 'Claude Code');
    assert.doesNotMatch(said, /this process does not know|takes these messages/, `no words about which process knows what (${w.waitsFor || 'going'})`);
  }
  assert.equal(W.titleOf({ reason: 'stale' }), 'Stop the current turn now and send these messages in a new process', 'the button\'s title names the turn it stops');
  const at = PAGE.indexOf('function sendWaitLine(w)');
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(fn, /SEND_WAIT\.words\(w, AGENT\)/, 'the line says those words');
  assert.match(fn, /b\.title = SEND_WAIT\.titleOf\(w\);/, 'and its button has that title');
  assert.match(CSS, /\n\.send-wait-switch \{\n\s*flex: none;\n\s*white-space: nowrap;\n\}/, 'the button keeps its words on one line while the line\'s words wrap beside it');
});

test('the page draws the line above the held rows like the queue-paused line', () => {
  const at = PAGE.indexOf('function sendWaitLine(w)');
  assert.ok(at > 0);
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(fn, /el\('div', 'queue-paused send-wait'\)/, 'drawn like the line of Codex\'s paused queue');
  assert.match(fn, /if \(w\.canSwitch\)/, 'Switch now only while the agent can switch');
  assert.match(fn, /api\.postMessage\(\{ type: 'switchNow' \}\)/);
  assert.match(PAGE, /h\.sendWait && held\.length \? \[\{ key: queuedRowKey\('wait', h\.sendWait, sendWaitLine\.answers \|\| 0\), draw: \(\) => sendWaitLine\(h\.sendWait\) \}\] : \[\]/, 'over the held rows, while there are any');
  assert.match(PAGE, /elsewhere: \(where\) => `This conversation is open in \$\{where\}\. These messages go once you close it there\.`/, 'says where it is open and what to do');
});

function setup(conversation, more = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, ...more });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

test('the panel shows the reason and hands Switch now to the agent', async () => {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'claude';
  const calls = [];
  c.switchNow = () => { calls.push('switchNow'); return true; };
  const { panel, chat } = setup(c);
  try {
    await settle();
    c.emit({ type: 'userMessage', messageId: 'w1', text: 'waits', at: 2, held: true, waiting: true });
    c.emit({ type: 'sendWait', reason: 'stale', waitsFor: 'turn', canSwitch: true, at: 3 });
    await settle(40);
    assert.deepEqual([lastHead(panel).held.map((x) => x.messageId), lastHead(panel).sendWait], [['w1'], { reason: 'stale', waitsFor: 'turn', canSwitch: true, where: '' }]);
    panel.fromPage({ type: 'switchNow' });
    await settle(20);
    assert.deepEqual(calls, ['switchNow']);
    c.switchNow = () => false;
    panel.fromPage({ type: 'switchNow' });
    await settle(20);
    assert.match(posted(panel, 'note').pop().text, /no process to switch from now/, 'with no process to switch from, the panel says so');
  } finally { chat.dispose(); }
});

test('the panel tells the page when Switch now or Open here anyway was not done, so that its button can be pressed again, and not when it was', async () => {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'claude';
  const { panel, chat } = setup(c);
  /* What the page gets for one press of `type`: whether it was told that the press was not done. */
  const press = async (type) => {
    const before = posted(panel, 'sendWaitSettled').length;
    panel.fromPage({ type });
    await settle(20);
    return posted(panel, 'sendWaitSettled').length - before;
  };
  try {
    await settle();
    c.switchNow = () => true;
    assert.equal(await press('switchNow'), 0, 'a switch done: the wait changes, and the line with it');
    c.switchNow = () => false;
    assert.equal(await press('switchNow'), 1, 'no process to switch from');
    assert.match(posted(panel, 'note').pop().text, /no process to switch from now/);
    c.switchNow = () => { throw new Error('the switch failed'); };
    assert.equal(await press('switchNow'), 1, 'the switch failed');
    delete c.switchNow;
    assert.equal(await press('switchNow'), 1, 'an agent that cannot switch');
    c.openHereAnyway = () => true;
    assert.equal(await press('openHereAnyway'), 0, 'the messages that waited go');
    c.openHereAnyway = () => false;
    assert.equal(await press('openHereAnyway'), 1, 'no message waits');
    c.openHereAnyway = async () => { throw new Error('the program did not start'); };
    assert.equal(await press('openHereAnyway'), 1, 'the program did not start');
  } finally { chat.dispose(); }
});

for (const engine of ['claude', 'codex', 'opencode']) {
  test(`the save before a message is limited: one that hangs does not hold the message back (${engine})`, async () => {
    const c = createFakeConversation({ turns: [] });
    c.engine = engine;
    const sent = [];
    c.send = (text) => { sent.push(text); return new Promise(() => {}); };
    const { panel, chat } = setup(c, { beforeSend: () => new Promise(() => {}), saveMs: 60 });
    try {
      await settle();
      panel.fromPage({ type: 'send', text: 'despite the save' });
      await settle(30);
      assert.deepEqual(sent, [], 'it waits for the save a while');
      await settle(80);
      assert.deepEqual(sent, ['despite the save'], 'then goes on');
    } finally { chat.dispose(); }
  });
}

for (const engine of ['claude', 'codex', 'opencode']) test(`a conversation that keeps its sends gets the operation id and the save, and a message that never reached the host comes back (${engine})`, async () => {
  const c = createFakeConversation({ turns: [] });
  c.engine = engine;
  Object.defineProperty(c, 'keepsSends', { value: true });
  const got = [];
  let saves = 0;
  c.send = async (text, extra, how) => {
    got.push([text, typeof how.op === 'string' && /^[0-9a-f]{16}$/.test(how.op), typeof how.before]);
    await how.before();
    throw Object.assign(new Error('This message did not reach the conversation: the host saying it has the message took more than 15 s, twice.'), { code: 'unsent' });
  };
  const { panel, chat } = setup(c, { beforeSend: async () => { saves += 1; } });
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'never reached' });
    await settle(1200);
    assert.deepEqual([got, saves], [[['never reached', true, 'function']], 1], 'the save runs through the conversation, once');
    const back = posted(panel, 'unsent').pop();
    assert.ok(back && back.texts.includes('never reached'), 'the message goes back to the box');
  } finally { chat.dispose(); }
});
