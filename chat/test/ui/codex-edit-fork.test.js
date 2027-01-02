// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Edit message on your latest message and for the line a forked conversation starts with, as Codex's own page
 * has them: the panel finds the message's id, Codex's `rewound` event drops the message and what came after, a refusal
 * keeps the box with its reason, and Continued from chat links the conversation it came from. The events are made up
 * in the engine's shapes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');
const ownId = require('../../src/host/source-id');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok) { for (let i = 0; i < 100 && !ok(); i++) await settle(); }

function setup(extra = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.edits = [];
  conv.editMessage = async (id, text) => {
    conv.edits.push([id, text]);
    if (conv.refuse) throw new Error(conv.refuse);
    conv.emit({ type: 'rewound', messageId: id });
    conv.emit({ type: 'userMessage', text, at: 50 });
    return { type: 'turnEnd', reason: 'endTurn' };
  };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {}, ...extra });
  return { vscode, panel, conv, chat };
}
const users = (chat) => chat.state.items.filter((i) => i.kind === 'user').map((i) => i.text);

test('Edit message sends the latest message again with new words, and Codex\'s rewound drops it and what came after', async () => {
  const { panel, conv, chat } = setup({ userMessages: async () => [{ id: 'm-first', text: 'first' }, { id: 'm-second', text: 'second' }] });
  try {
    panel.fromPage({ type: 'ready' });
    for (const [n, t] of [[1, 'first'], [2, 'second']]) {
      conv.emit({ type: 'turnStart', turnId: `t${n}`, at: n * 10 });
      conv.emit({ type: 'userMessage', text: t, at: n * 10 });
      conv.emit({ type: 'text', delta: `reply ${n}`, at: n * 10 + 1 });
      conv.emit({ type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: n * 10 + 2 });
    }
    await settle();
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().editMessage, true);
    const second = chat.state.items.filter((i) => i.kind === 'user')[1];
    panel.fromPage({ type: 'editMessage', itemId: second.id, text: 'second, better' });
    await until(() => conv.edits.length && users(chat).length === 2 && users(chat)[1] === 'second, better');
    assert.deepEqual(conv.edits, [['m-second', 'second, better']], 'the id looked up among the engine\'s messages');
    assert.deepEqual(users(chat), ['first', 'second, better']);
    assert.ok(!chat.state.items.some((i) => i.kind === 'text' && i.text === 'reply 2'), 'the old reply went with it');
  } finally { chat.dispose(); }
});

test('a refused edit keeps the box and says only Failed to edit message, as Codex\'s own page does, the reason in the log; one with a message id from the replay needs no lookup', async () => {
  const logged = [];
  const { panel, conv, chat } = setup({ log: (line) => logged.push(line) });
  try {
    panel.fromPage({ type: 'ready' });
    conv.emit({ type: 'turnStart', turnId: 't1', at: 10 });
    conv.emit({ type: 'userMessage', text: 'only', at: 10, messageId: 'm-only' });
    conv.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 12 });
    await settle();
    conv.refuse = 'Codex has no turn that begins with that message.';
    const only = chat.state.items.find((i) => i.kind === 'user');
    panel.fromPage({ type: 'editMessage', itemId: only.id, text: 'changed' });
    await until(() => panel.posted.some((m) => m.type === 'editFailed'));
    assert.deepEqual(conv.edits, [['m-only', 'changed']]);
    const failed = panel.posted.filter((m) => m.type === 'editFailed').pop();
    assert.deepEqual([failed.itemId, failed.error], [only.id, 'Failed to edit message']);
    assert.ok(logged.some((l) => l.includes('Codex has no turn that begins with that message.')), 'the reason is in the log');
    assert.deepEqual(users(chat), ['only'], 'nothing dropped');
  } finally { chat.dispose(); }
});

test('an edit whose turn ends with an error adds no notice of its own: the turn\'s error says it', async () => {
  const { vscode, panel, conv, chat } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    conv.emit({ type: 'turnStart', turnId: 't1', at: 10 });
    conv.emit({ type: 'userMessage', text: 'only', at: 10, messageId: 'm-only' });
    conv.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 12 });
    await settle();
    conv.editMessage = async () => ({ type: 'turnEnd', reason: 'error', error: { message: 'model overloaded' } });
    panel.fromPage({ type: 'editMessage', itemId: chat.state.items.find((i) => i.kind === 'user').id, text: 'changed' });
    await settle(40);
    assert.deepEqual(vscode.rec.errors, []);
  } finally { chat.dispose(); }
});

test('the page offers Edit message, its pencil alone, on the latest message while idle, the one that asked to implement a plan too, in a box with Cancel and a Send that waits for words', () => {
  assert.match(PAGE, /entry\.editBtn\.hidden = !\(caps\.editMessage && idle && all\[all\.length - 1\] === entry && !entry\.editing\);/);
  assert.match(PAGE, /entry\.editBtn\.append\(icon\('edit'\)\);\n\s*entry\.editBtn\.title = 'Edit message';\n\s*entry\.editBtn\.setAttribute\('aria-label', 'Edit message'\);/);
  assert.match(PAGE, /const canSend = \(\) => \{ send\.disabled = !area\.value\.trim\(\); \};/);
  assert.match(PAGE, /area\.placeholder = 'Edit message';/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'editMessage', itemId: entry\.item\.id, text: area\.value \}\);/);
  assert.match(PAGE, /const cancel = el\('button', 'secondary edit-cancel', 'Cancel'\);/);
  assert.match(PAGE, /const send = el\('button', 'primary edit-send', 'Send'\);/);
  assert.match(CSS, /\.edit-box \{[^}]*border-radius: 12px;/);
});

test('Edit message\'s box says, as Codex\'s own inline editor does, what sending the edit removes and that it undoes no file change', () => {
  const at = PAGE.indexOf('  const EDIT_WORDS = Object.freeze({');
  assert.ok(at > 0, 'the page has the box\'s words');
  const words = new Function(`${PAGE.slice(at, PAGE.indexOf('\n  });\n', at))}\n  });\nreturn EDIT_WORDS;`)();
  assert.equal(words.removes, 'Sending this edit will replace the reply and remove later messages from this chat.', 'beside Send, in Codex\'s words');
  assert.equal(words.workspace('Codex'), 'Codex will continue from here in the same workspace. Editing the chat won\u2019t undo file changes or the effects of commands that already ran.',
    'behind its info button, in Codex\'s words');
  assert.equal(words.about, 'About workspace changes', 'the info button\'s name, as Codex names it');
  const fn = PAGE.slice(PAGE.indexOf('  function openEdit(entry) {'), PAGE.indexOf('\n  }\n', PAGE.indexOf('  function openEdit(entry) {')));
  assert.match(fn, /const warn = el\('div', 'edit-warn'\);/);
  assert.match(fn, /warn\.append\(el\('span', 'edit-warn-text', EDIT_WORDS\.removes\), info\);/, 'the warning and its info button');
  assert.match(fn, /info\.title = EDIT_WORDS\.workspace\(AGENT\);/, 'pointing at the info button shows the workspace words');
  assert.match(fn, /info\.setAttribute\('aria-label', EDIT_WORDS\.about\);/);
  assert.match(fn, /info\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); more\.hidden = !more\.hidden; info\.setAttribute\('aria-expanded', String\(!more\.hidden\)\); \}\);/,
    'clicking it shows them under the box\'s buttons, as Codex opens its tooltip on a click');
  assert.match(fn, /row\.append\(warn, cancel, send\);/, 'the warning before Cancel and Send, in their row');
  assert.match(fn, /box\.append\(area, note, row, more\);/);
  assert.match(CSS, /\.edit-box \.edit-actions \{[^}]*flex-wrap: wrap;[^}]*\}/, 'a narrow box puts the warning on a line of its own over the buttons');
  assert.match(CSS, /\n\.edit-actions \{\n\s*display: flex;\n\s*justify-content: flex-end;\n\s*gap: 8px;\n\}/, 'the other dialogs that use the row keep it as it was');
  assert.match(CSS, /\.edit-warn \{[^}]*margin-right: auto;[^}]*\}/, 'the warning at the row\'s start, the buttons at its end');
  assert.match(CSS, /\.edit-warn \{[^}]*color: var\(--vscode-descriptionForeground\);[^}]*\}/, 'in the secondary colour, as Codex draws it');
});

test('a forked conversation starts with Continued from chat, linking the conversation it came from', async () => {
  assert.deepEqual(O.forkedLine({ otherKind: 'forkedFrom', title: 'Continued from chat', text: 'Import bank statements', detail: JSON.stringify({ sourceId: 'thr_src', sourceTitle: 'Import bank statements' }) }),
    { label: 'Continued from chat', title: 'Import bank statements', sessionId: 'thr_src' });
  assert.equal(O.otherStyle({ otherKind: 'forkedFrom' }), 'forked');
  assert.match(PAGE, /if \(forked\.dataset\.session\) api\.postMessage\(\{ type: 'openSibling', sessionId: forked\.dataset\.session \}\);/);
  const opened = [];
  const { panel, chat } = setup({ links: { current: () => ({ rev: 0, list: [] }), onDidChange: () => ({ dispose() {} }), open: async (s, id) => { opened.push([s, id]); return 'here'; } } });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'openSibling', sessionId: 'thr_src' });
    await until(() => opened.length);
    assert.deepEqual(opened, [[ownId.current(), 'thr_src']]);
  } finally { chat.dispose(); }
});

test('on Codex\'s page Continued from chat is itself the link, with no title after it, and opens the conversation without one', () => {
  const PAGE = require('./page-text').script();
  const fn = PAGE.slice(PAGE.indexOf('  function fillForked(entry, item) {'), PAGE.indexOf('\n  }\n', PAGE.indexOf('  function fillForked(entry, item) {')));
  assert.match(fn, /const own = LOOK === 'codex' && !!f\.sessionId;/);
  assert.match(fn, /put\(entry\.link, own \? f\.label : f\.title\);\n\s+entry\.link\.hidden = own \? false : !f\.title;/, 'shown whether or not the title is known');
  assert.match(fn, /entry\.label\.hidden = own;/);
  assert.match(fn, /entry\.link\.dataset\.session = f\.sessionId;/, 'the link carries the conversation');
});
