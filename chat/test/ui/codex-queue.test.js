// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Codex's own queue on the chat page, as Codex's page has it: the view model keeps the queue the engine's
 * `queue` events give and none of its own for a Codex conversation; the page draws a row per queued message with Steer,
 * Edit message, Delete, Move up, Move down and Turn off queueing, its mark the handle that drags it to another place,
 * the line after a stop with Resume, and sends a message with the other
 * follow-up behaviour on the key that reverses it; the panel takes those buttons to the conversation and asks first
 * when a message is sent while the queue waits after a stop. The events are made up in the engine's shapes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const T = require('../../media/codex-turn.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok) { for (let i = 0; i < 100 && !ok(); i++) await settle(); }

test('a Codex conversation shows Codex\'s queue and none of its own', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 });
  s = vm.reduce(s, { type: 'ui.queued', text: 'next' });
  assert.deepEqual(vm.head(s).queued, [], 'the page\'s own copy would show it twice');
  s = vm.reduce(s, { type: 'queue', items: [{ id: 'q1', text: 'next', mine: true }, { id: 'q2', text: '', attachments: [{ kind: 'image', name: 'shot.png' }], mine: false }, { text: 'no id' }] });
  assert.deepEqual(vm.head(s).agentQueue, { items: [{ id: 'q1', text: 'next', mine: true }, { id: 'q2', text: '', mine: false, attachments: [{ kind: 'image', name: 'shot.png' }] }], paused: false });
  s = vm.reduce(s, { type: 'queue', items: [{ id: 'q1', text: 'next' }], paused: 'interrupted' });
  assert.equal(vm.head(s).agentQueue.paused, true);
  s = vm.reduce(s, { type: 'queue', items: [] });
  assert.equal(vm.head(s).agentQueue, null, 'empty and not paused, nothing to draw');
  let o = vm.reduce(vm.initialState(), { type: 'turnStart', turnId: 't1', at: 1 });
  o = vm.reduce(o, { type: 'ui.queued', text: 'next' });
  assert.equal(vm.head(o).queued.length, 1, 'the other agents keep the page\'s own queue');
});

test('the key that does the other follow-up behaviour, only while a turn runs in a conversation with Codex\'s queue', () => {
  const on = { running: true, queue: true };
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true }, on), true, 'Ctrl+Enter where Enter sends');
  assert.equal(T.reverseKey({ key: 'Enter', metaKey: true }, on), true);
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true, shiftKey: true }, { ...on, ctrlEnter: true }), true, 'Ctrl+Shift+Enter where Ctrl+Enter sends');
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true }, { ...on, ctrlEnter: true }), false, 'that one sends as set');
  assert.equal(T.reverseKey({ key: 'Enter' }, on), false);
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true }, { ...on, running: false }), false, 'not while idle');
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true }, { ...on, queue: false }), false, 'nor for another agent');
  assert.equal(T.reverseKey({ key: 'Enter', ctrlKey: true, isComposing: true }, on), false);
  assert.match(PAGE, /T\.reverseKey\(e, \{ ctrlEnter: CC \? CC\.reverseShift\(composerSet\.ctrlEnter\) : composerSet\.ctrlEnter, running: !!head && head\.status !== 'idle', queue: caps\.queue \}\)\) \{\n\s*e\.preventDefault\(\);\n\s*submit\(\{ reverse: true \}\);/);
  assert.match(PAGE, /if \(how && how\.reverse === true\) msg\.reverse = true;/);
});

test('the page draws Codex\'s queue with its buttons, a line of the list over the message box on a Codex page and your message\'s box with Queued at the end of the log in the panel\'s look, the paused line with Resume, and steers the first on an empty box', () => {
  assert.deepEqual([T.QUEUE_WORDS.paused, T.QUEUE_WORDS.resume, T.QUEUE_WORDS.edit, T.QUEUE_WORDS.turnOff, T.QUEUE_WORDS.steer],
    ['Queue paused because you interrupted', 'Resume', 'Edit message', 'Turn off queueing', 'Submit without interrupting the model']);
  for (const action of ['steer', 'delete', 'resume']) assert.ok(PAGE.includes(`action: '${action}'`), action);
  assert.match(PAGE, /action: composerSet\.followUp === 'steer' \? 'turnOn' : 'turnOff'/);
  const paint = /function paintAgentQueue\(q\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /if \(LOOK === 'codex'\) return cxQueuedRow\(it, acts\);/, 'a line of the list over the box on a Codex page (codex-queue-dock.test.js)');
  assert.match(paint, /const row = relayed \|\| el\('div', 'msg user queued-msg'\);/, 'your message\'s box, as the Claude Code panel draws a queued one');
  assert.match(paint, /time\.textContent = it\.at \? stamp\(it\.at\) : '';/, 'with its time');
  assert.match(paint, /row\.append\(box, el\('span', 'queued-state', W\.label\), acts\);/, 'and Queued at its top right');
  assert.match(paint, /act\('edit', 'edit', W\.edit, \(\) => api\.postMessage\(\{ type: 'queueAction', action: 'edit', id: it\.id \}\)\)/,
    'Edit message asks the host to move the queued text into the message box, as Codex\'s own page does');
  assert.ok(!/chip-edit|queueEditing/.test(paint), 'no editing in the queue itself: a queued message is sent when the turn ends');
  assert.match(PAGE, /agentQueueNow = caps\.queue && h\.agentQueue \? h\.agentQueue : null;/);
  assert.match(PAGE, /if \(caps\.queue && head && head\.status !== 'idle' && agentQueueNow && agentQueueNow\.items\.length && !agentQueueNow\.paused\) api\.postMessage\(\{ type: 'queueAction', action: 'steer' \}\);/);
  assert.match(CSS, /\.chip-act \{[^}]*border-radius: 6px;/);
});

function codexConv(extra = {}) {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'codex';
  c.calls = [];
  c.sent = [];
  c.send = async (text, x) => { c.sent.push([text, x]); };
  c.queued = () => ({ items: [] });
  c.unqueue = async (id) => { c.calls.push(['unqueue', id]); return { text: `the words of ${id}`, images: id === 'q2' ? [{ mediaType: 'image/png', data: 'iVBORw0K' }] : [], files: [] }; };
  c.editQueued = async (id, text) => { c.calls.push(['editQueued', id, text]); return true; };
  c.steerQueued = async (id) => { c.calls.push(['steerQueued', id]); return true; };
  c.reorderQueued = async (ids) => { c.calls.push(['reorderQueued', ids]); return true; };
  c.resumeQueue = async () => { c.calls.push(['resumeQueue']); return true; };
  c.clearQueue = async () => { c.calls.push(['clearQueue']); return 1; };
  return Object.assign(c, extra);
}

test('the panel takes the queue\'s buttons to the conversation, and Turn off queueing sets the setting', async () => {
  const vscode = createFakeVscode();
  const updated = [];
  vscode.workspace.getConfiguration = (section) => ({ get: (k, d) => d, update: async (k, v) => { updated.push([section, k, v]); } });
  const panel = createFakePanel();
  const conv = codexConv();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().queue, true);
    conv.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conv.emit({ type: 'queue', items: [{ id: 'q1', text: 'first', mine: true }, { id: 'q2', text: 'second', mine: true }] });
    panel.fromPage({ type: 'queueAction', action: 'steer' });
    panel.fromPage({ type: 'queueAction', action: 'steer', id: 'q2' });
    panel.fromPage({ type: 'queueAction', action: 'delete', id: 'q1' });
    panel.fromPage({ type: 'queueAction', action: 'resume' });
    panel.fromPage({ type: 'queueAction', action: 'turnOff' });
    panel.fromPage({ type: 'queueAction', action: 'turnOn' });
    await until(() => conv.calls.length >= 4 && updated.length >= 2);
    assert.deepEqual(conv.calls, [['steerQueued', 'q1'], ['steerQueued', 'q2'], ['unqueue', 'q1'], ['resumeQueue']]);
    assert.deepEqual(updated, [['agentTower.chat', 'codex.followUpQueueMode', 'steer'], ['agentTower.chat', 'codex.followUpQueueMode', 'queue']], 'Turn on queueing sets it back');
    assert.equal(panel.posted.filter((m) => m.type === 'composer').pop().followUp, 'queue', 'the page is told which one the setting is');
    assert.ok(!panel.posted.some((m) => m.type === 'draft' || m.type === 'compose'), 'deleting a message leaves the message box as it is');
    panel.fromPage({ type: 'queueAction', action: 'edit', id: 'q2', text: 'words the page no longer sends' });
    await until(() => panel.posted.some((m) => m.type === 'attachPicked'));
    assert.deepEqual(conv.calls.slice(4), [['unqueue', 'q2']], 'Edit message takes the message out of the queue, so that it is not sent when the turn ends');
    assert.deepEqual(panel.posted.filter((m) => m.type === 'compose').map((m) => m.draft), ['the words of q2'], 'its words go into the message box');
    assert.deepEqual(panel.posted.filter((m) => m.type === 'attachPicked').pop().images, [{ name: 'image-1.png', dataUrl: 'data:image/png;base64,iVBORw0K' }], 'and its images with them');
    panel.fromPage({ type: 'send', text: 'now', reverse: true });
    await until(() => conv.sent.length);
    assert.equal(conv.sent[0][1].followUp, 'steer', 'the other one of the setting, queue');
  } finally { chat.dispose(); }
});

test('Send all now steers every queued message into the running turn in the queue\'s order; with no turn running the queue goes on, as Resume has it', async () => {
  const panel = createFakePanel();
  const conv = codexConv({ steerQueued: async (id) => { conv.calls.push(['steerQueued', id]); return id !== 'q9'; } });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    conv.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conv.emit({ type: 'queue', items: ['q3', 'q1', 'q2'].map((id) => ({ id, text: `words of ${id}`, mine: true })) });
    await settle();
    panel.fromPage({ type: 'queueAction', action: 'steerAll' });
    await until(() => conv.calls.length === 3);
    assert.deepEqual(conv.calls, [['steerQueued', 'q3'], ['steerQueued', 'q1'], ['steerQueued', 'q2']], 'each in the queue\'s order, as it is now');
    conv.emit({ type: 'queue', items: ['q1', 'q9', 'q2'].map((id) => ({ id, text: `words of ${id}`, mine: true })) });
    await settle();
    panel.fromPage({ type: 'queueAction', action: 'steerAll' });
    await until(() => conv.calls.length === 5);
    await settle(40);
    assert.deepEqual(conv.calls.slice(3), [['steerQueued', 'q1'], ['steerQueued', 'q9']], 'one Codex would not take stops the rest, which stay queued in their order');
    conv.emit({ type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 });
    conv.emit({ type: 'queue', items: [{ id: 'q2', text: 'words of q2', mine: true }], paused: 'interrupted' });
    await settle();
    panel.fromPage({ type: 'queueAction', action: 'steerAll' });
    await until(() => conv.calls.length === 6);
    assert.deepEqual(conv.calls[5], ['resumeQueue']);
  } finally { chat.dispose(); }
});

test('Move up, Move down and dragging a queued message give Codex the queue\'s new order, that message moved and the others in theirs', async () => {
  const panel = createFakePanel();
  const conv = codexConv();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    conv.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conv.emit({ type: 'queue', items: ['q1', 'q2', 'q3', 'q4'].map((id) => ({ id, text: `words of ${id}`, mine: true })) });
    await settle();
    panel.fromPage({ type: 'queueAction', action: 'move', id: 'q3', to: 1 });
    await until(() => conv.calls.length === 1);
    panel.fromPage({ type: 'queueAction', action: 'move', id: 'q1', to: 3 });
    await until(() => conv.calls.length === 2);
    panel.fromPage({ type: 'queueAction', action: 'move', id: 'q4', to: 0 });
    await until(() => conv.calls.length === 3);
    assert.deepEqual(conv.calls, [['reorderQueued', ['q1', 'q3', 'q2', 'q4']], ['reorderQueued', ['q2', 'q3', 'q4', 'q1']], ['reorderQueued', ['q4', 'q1', 'q2', 'q3']]],
      'each from the queue as the page shows it, the message at its new place');
    for (const m of [{ id: 'q2', to: 1 }, { id: 'q9', to: 0 }, { id: 'q2', to: 'first' }, { id: 'q2' }]) panel.fromPage({ type: 'queueAction', action: 'move', ...m });
    await settle(60);
    assert.equal(conv.calls.length, 3, 'to its own place, for a message not queued or with no place, nothing');
    panel.fromPage({ type: 'queueAction', action: 'move', id: 'q2', to: 99 });
    await until(() => conv.calls.length === 4);
    assert.deepEqual(conv.calls[3], ['reorderQueued', ['q1', 'q3', 'q4', 'q2']], 'past the end, to the end');
  } finally { chat.dispose(); }
});

test('on a Codex page a queued message\'s mark is the handle that drags it, named as Codex\'s page names it, and its … has Move up and Move down where it can go', () => {
  assert.deepEqual([T.QUEUE_WORDS.moveUp, T.QUEUE_WORDS.moveDown, T.QUEUE_WORDS.reorder(2, 'Then the docs.')], ['Move up', 'Move down', 'Reorder queued message 2: Then the docs.']);
  const row = /function cxQueuedRow\(it, acts\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(row, /const lead = el\('button', 'cx-queued-lead'\);\n\s*lead\.type = 'button';/);
  assert.match(row, /queueDrag\(row, lead, it\.id\);/);
  const drag = /function queueDrag\(row, lead, id\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(drag, /if \(to !== from\) api\.postMessage\(\{ type: 'queueAction', action: 'move', id, to \}\);/);
  assert.match(drag, /to = mids\.filter\(\(m, i\) => i !== from && m < mids\[from\] \+ dy\)\.length;/, 'let go, it goes to the place of the lines whose middles it passed');
  const menu = /function openQueueMenu\(btn, id\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(menu, /queueMenu\.append\(mover\('queue-menu-up', 'arrow-up', T\.QUEUE_WORDS\.moveUp, -1\), mover\('queue-menu-down', 'arrow-down', T\.QUEUE_WORDS\.moveDown, 1\), off\);/,
    'Move up and Move down before Turn off queueing, in the order of Codex\'s menu');
  assert.match(menu, /queueMenu\.querySelector\('\.queue-menu-up'\)\.hidden = place <= 0;/);
  assert.match(menu, /queueMenu\.querySelector\('\.queue-menu-down'\)\.hidden = place < 0 \|\| place >= agentQueueNow\.items\.length - 1;/);
  assert.match(menu, /api\.postMessage\(\{ type: 'queueAction', action: 'move', id: queueMenu\.dataset\.id, to: at \+ by \}\);/);
  const chrome = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
  assert.match(chrome, /\.cx-queued\[data-dragging\] \{[^}]*opacity: 0\.6;/, 'faded while it is dragged, as on Codex\'s page');
});

test('Edit message leaves a notice, another conversation\'s message and a supervisor\'s in the queue: in the message box they would go as the user\'s', async () => {
  const panel = createFakePanel();
  const conv = codexConv();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    conv.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    /* In the words Agent Tower passes them on in; the titles and keys are made up. */
    conv.emit({ type: 'queue', items: [
      { id: 'q1', text: 'Agent Tower notice, not a message from the user:\n"Plan review" has a question for the user in its plan.', mine: true },
      { id: 'q2', text: 'Message from "Build helper" (codex:0199a1b2-0000-7000-8000-00000000c0de), not from the user:\nThe build is green again.', mine: true },
      { id: 'q3', text: 'Sent by the supervisor "Night desk" (codex:0199a1b2-0000-7000-8000-00000000beef) for the user:\nRun the tests again.', mine: true },
      { id: 'q4', text: 'then the docs', mine: true }] });
    await settle();
    assert.deepEqual(chat.state.agentQueue.items.map((q) => [q.id, !!q.notice, !!q.sender, !!q.supervisor]),
      [['q1', true, false, false], ['q2', false, true, false], ['q3', false, false, true], ['q4', false, false, false]]);
    assert.deepEqual(chat.state.agentQueue.items[2].supervisor, { sourceId: 'codex', sessionId: '0199a1b2-0000-7000-8000-00000000beef', title: 'Night desk' });
    for (const id of ['q1', 'q2', 'q3']) panel.fromPage({ type: 'queueAction', action: 'edit', id });
    await settle(40);
    assert.deepEqual(conv.calls, [], 'none of them is taken out of the queue');
    assert.equal(panel.posted.filter((m) => m.type === 'compose').length, 0, 'and nothing of them goes into the message box');
    panel.fromPage({ type: 'queueAction', action: 'edit', id: 'q4' });
    await until(() => panel.posted.some((m) => m.type === 'compose'));
    assert.deepEqual(conv.calls, [['unqueue', 'q4']], 'words the user typed come out as before');
  } finally { chat.dispose(); }
});

test('a message sent while the queue waits after a stop asks first: Clear queue, Send message, or keep it', async () => {
  const vscode = createFakeVscode();
  const picks = ['Clear queue', 'Send message', undefined];
  const asked = [];
  vscode.window.showWarningMessage = async (title, opts, ...buttons) => { asked.push([title, buttons]); return picks.shift(); };
  const panel = createFakePanel();
  const conv = codexConv();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    conv.emit({ type: 'queue', items: [{ id: 'q1', text: 'waiting' }], paused: 'interrupted' });
    await settle();
    panel.fromPage({ type: 'send', text: 'one' });
    await until(() => conv.sent.length === 1);
    assert.deepEqual(conv.calls, [['clearQueue']]);
    panel.fromPage({ type: 'send', text: 'two' });
    await until(() => conv.sent.length === 2);
    panel.fromPage({ type: 'send', text: 'three' });
    await until(() => panel.posted.some((m) => m.type === 'draft'));
    assert.deepEqual(conv.sent.map((x) => x[0]), ['one', 'two']);
    assert.equal(panel.posted.filter((m) => m.type === 'draft').pop().text, 'three', 'kept in the box');
    assert.deepEqual(asked[0], ['Send message?', ['Clear queue', 'Send message']]);
  } finally { chat.dispose(); }
});

test('a queued Codex message has Delete, Edit message and Steer among the box\'s buttons, Move up, Move down and Turn off or on queueing under its …, and the send button says Queue or Steer while a turn runs', () => {
  const paint = /function paintAgentQueue\(q\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /acts\.append\(act\('remove', 'trash', W\.remove, [^\n]*\n\s*\.\.\.\(it\.notice \|\| it\.sender \|\| it\.supervisor \? \[\] : \[act\('edit', 'edit', W\.edit, [^\n]*\n\s*act\('steer', 'arrow-up', W\.steer, [^\n]*\n\s*act\('more', 'ellipsis', W\.more, /,
    'the buttons that show on hover, as on a queued message of the Claude Code panel, Edit message on words the user typed');
  assert.ok(!PAGE.includes('queueButton('), 'no row of chips of its own');
  assert.ok(!PAGE.includes('queue-menu-edit'), 'Edit message is the box\'s own button, not a row of the … as well');
  assert.match(PAGE, /mode\.querySelector\('\.menu-name'\)\.textContent = steering \? T\.QUEUE_WORDS\.turnOn \|\| 'Turn on queueing' : T\.QUEUE_WORDS\.turnOff;/);
  assert.match(PAGE, /if \(LOOK === 'codex' && caps\.queue\) sendBtn\.setAttribute\('aria-label', busy && typed \? \(composerSet\.followUp === 'steer' \? 'Steer' : 'Queue'\) : 'Send'\);/, 'its name, not its hover');
  assert.match(PAGE, /followUp: m\.followUp === 'steer' \? 'steer' : 'queue' \};/);
  assert.match(CSS, /\.queued-act \{[^}]*width: 24px;[^}]*height: 24px;/);
  assert.ok(!CSS.includes('.chip-queue'));
});
