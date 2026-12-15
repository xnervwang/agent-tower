// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the messages Claude Code's program keeps queued while a turn runs, as Claude Code's own page has them: the
 * view model takes them from the panel (ui.claudeQueue) in place of the page's own copy; the panel reads them with
 * queued() at each of the engine's `queue` events and takes Remove from queue, Edit and Send now to takeBack() and
 * sendNow(); the page draws them as your message's box with Queued and the three buttons. The events are made up in
 * the engine's shapes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);

test('the program\'s queue takes the place of the page\'s own copy of each message it holds', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 });
  s = vm.reduce(s, { type: 'ui.queued', text: 'second' });
  s = vm.reduce(s, { type: 'ui.queued', text: 'third' });
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['second', 'third']);
  assert.equal(vm.head(s).claudeQueue, null);
  s = vm.reduce(s, { type: 'ui.claudeQueue', items: [{ id: 'u1', text: 'second' }, { id: 'u2', text: '', attachments: [{ kind: 'image', name: 'a.png' }] }, { text: 'no id' }], sendNow: true });
  const got = vm.head(s).claudeQueue;
  assert.deepEqual(got.items.map(({ at, ...rest }) => rest), [{ id: 'u1', text: 'second', typed: true }, { id: 'u2', text: '', typed: true, attachments: [{ kind: 'image', name: 'a.png' }] }]);
  assert.equal(got.sendNow, true);
  assert.ok(got.items.every((x) => typeof x.at === 'number'), 'each with the time it was sent');
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['third'], 'the one the program holds is drawn once, as the program\'s');
  s = vm.reduce(s, { type: 'ui.claudeQueue', items: [] });
  assert.equal(vm.head(s).claudeQueue, null, 'none left, nothing to draw');
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['third'], 'and the copy it took does not come back');
});

test('a supervisor\'s queued message is drawn by its words and offers no Edit', () => {
  const text = '[Supervisor: Night desk (agenttower-chat:7f00)] Look at the failing test.';
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'ui.claudeQueue', items: [{ id: 'u1', text }] });
  const it = vm.head(s).claudeQueue.items[0];
  if (vm.supervisorOf(text)) assert.deepEqual([it.text, it.typed], [vm.supervisorOf(text).body, false]);
  else assert.equal(it.typed, true);
});

function setup(conversation) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

function queueing(over = {}) {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'claude';
  const held = [{ messageId: 'u1', text: 'second', attachments: [] }, { messageId: 'u2', text: 'third', attachments: [] }];
  const calls = [];
  Object.assign(c, {
    held,
    calls,
    queued: async () => { calls.push(['queued']); return held.slice(); },
    queueActions: () => ({ takeBack: true, sendNow: true }),
    takeBack: async (id) => { calls.push(['takeBack', id]); const i = held.findIndex((x) => x.messageId === id); if (i < 0) return false; held.splice(i, 1); return true; },
    sendNow: async (id) => { calls.push(['sendNow', id]); return id === 'u2'; },
  }, over);
  return c;
}

test('the panel reads the queue at each queue event and takes the three buttons to the program', async () => {
  const conversation = queueing();
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'queue', messageIds: ['u1', 'u2'] });
    await settle(40);
    const last = () => panel.posted.filter((m) => m.head).pop().head;
    const held = last().claudeQueue;
    assert.deepEqual([held.items.map(({ at, ...rest }) => rest), held.sendNow], [[{ id: 'u1', text: 'second', typed: true }, { id: 'u2', text: 'third', typed: true }], true]);
    panel.fromPage({ type: 'claudeQueue', action: 'edit', id: 'u1' });
    await settle(40);
    assert.deepEqual(conversation.calls.filter((c) => c[0] !== 'queued'), [['takeBack', 'u1']]);
    const { type, refs, draft } = posted(panel, 'compose').pop();
    assert.deepEqual({ type, refs, draft }, { type: 'compose', refs: [], draft: 'second' }, 'Edit puts its words into the message box');
    assert.equal(posted(panel, 'claudeQueueSettled').pop().id, 'u1');
    assert.deepEqual(last().claudeQueue.items.map((x) => x.id), ['u2'], 'and the queue is read again');
    panel.fromPage({ type: 'claudeQueue', action: 'remove', id: 'u9' });
    await settle(40);
    assert.equal(posted(panel, 'note').pop().text, 'Claude Code has already started on that message.', 'too late to take it back');
    panel.fromPage({ type: 'claudeQueue', action: 'send', id: 'u2' });
    await settle(40);
    assert.deepEqual(conversation.calls.filter((c) => c[0] === 'sendNow'), [['sendNow', 'u2']]);
    const notes = posted(panel, 'note').length;
    panel.fromPage({ type: 'claudeQueue', action: 'nap', id: 'u2' });
    await settle(40);
    assert.equal(posted(panel, 'note').length, notes, 'another action does nothing');
  } finally { chat.dispose(); }
});

test('a conversation whose program keeps no such queue reads none and takes no button to it', async () => {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const { panel, chat } = setup(conversation);
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'queue', messageIds: ['u1'] });
    panel.fromPage({ type: 'claudeQueue', action: 'remove', id: 'u1' });
    await settle(40);
    assert.equal(chat.state.claudeQueue, null);
    assert.equal(posted(panel, 'claudeQueueSettled').length, 0);
  } finally { chat.dispose(); }
});

test('the page draws each queued message as your message\'s box with Queued, and its buttons as Claude Code\'s own', () => {
  for (const words of ["'Remove from queue'", "'Edit'", "'Send all now'", "'Send now'", "'Answer first, then send.'", '`${label}. Claude may stop what it’s doing.`',
    "remove: 'Removing…', edit: 'Moving…', send: 'Sending…'", "el('div', 'msg user queued-msg')", "el('span', 'queued-state', busy ? CLAUDE_BUSY[busy] : 'Queued')",
    "api.postMessage({ type: 'claudeQueue', action, id: it.id })", "if (it.typed) acts.append(act('edit', 'edit', 'Edit', 'Edit'));",
    'if (q.sendNow && i === q.items.length - 1) {', "m.type === 'claudeQueueSettled'",
    "rows.forEach((row, i) => { if (i < rows.length - 1 && !rows[i + 1].dataset.busy) row.dataset.saidBelow = ''; });"]) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.match(CSS, /\.queued-msg:hover \.queued-actions, \.queued-actions:focus-within \{\n\s*opacity: 1;/);
  assert.match(CSS, /\.queued-msg\[data-said-below\] \.queued-state, \.queued-msg\[data-can-change\]:hover \.queued-state/);
  assert.match(CSS, /#queued \.msg\.user\.queued-msg \.user-box \{[^}]*border-top: 1px dashed var\(--muted\);[^}]*border-bottom: 1px dashed var\(--muted\);/);
  assert.ok(PAGE.includes("time.textContent = it.at ? stamp(it.at) : '';"), 'with the time it was sent');
  assert.match(CSS, /\.queued-act\[data-action="remove"\]:hover[^{]*\{\n\s*color: var\(--vscode-errorForeground\);/);
  assert.match(CSS, /\.queued-act \{[^}]*width: 24px;[^}]*height: 24px;/);
});

test('on a Claude Code or OpenCode page the queue is the log\'s last row, each message in it your message\'s box with Queued; a Codex page keeps its queue over the message box', () => {
  for (const words of ["const QUEUE_IN_LOG = AGENT !== 'Codex';", 'if (QUEUE_IN_LOG && (log.lastElementChild !== queuedEl || queuedEl.previousElementSibling !== statusEl)) log.append(statusEl, queuedEl);',
    "if (item.kind !== 'figures') (resetting ? staged : log).appendChild(entry.el);\n        if (!resetting) keepQueuedLast();",
    '      staged.replaceChildren();\n      keepQueuedLast();', '(QUEUE_IN_LOG ? queuedBox(q) : queuedChip(q))',
    "const row = el('div', `msg user queued-msg${q.supervisor ? ' supervisor' : q.sender ? ' peer' : ''}`);", "const by = el('div', 'relay-by queued-from', w.full);", "row.append(el('span', 'queued-state', 'Queued'));",
    "box.append(clip, el('span', 'queued-state', 'Queued'));",
    "clip.append(meta, el('div', 'bubble', C.queuedText(q)));", "time.textContent = q.at ? stamp(q.at) : '';"]) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.match(CSS, /#log > #queued \.msg\.user\.queued-msg \{\n\s*margin: 16px 0 8px;/, 'spaced as your messages are');
  assert.match(CSS, /#log:has\(> :not\(#status, #queued:empty\)\) ~ #welcome \{\n\s*display: none;/, 'the working line and the empty queue leave the empty page its mark and hint');
  assert.match(CSS, /#log > #queued \.msg\.user\.peer\.queued-msg \.user-box \{\n\s*position: relative;\n\s*width: auto;\n\s*padding-right: 64px;\n\s*border: 1px dashed var\(--muted\);/,
    "another conversation's in its own look with the queue's dashed edge");
});

test('on a Claude Code or OpenCode page the working line is in the log, after its rows and over the queue; a Codex page keeps it over the message box', () => {
  assert.ok(PAGE.includes("if (QUEUE_IN_LOG) { statusEl.setAttribute('aria-live', 'off'); keepQueuedLast(); }"), 'moved there once the page starts, and quiet to a screen reader as it ticks');
  assert.ok(PAGE.includes('if (QUEUE_IN_LOG) sized.observe(statusEl);'), 'a log at its end stays there as the line shows, hides or wraps');
  assert.ok(PAGE.includes('if (stick && endTop >= 0 && log.scrollTop > endTop) { scheduleEnd(); return; }'),
    'nor does the browser moving it down as the line hides and a request comes in make it leave its end');
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) #log > #status \{\n\s*min-height: 24px;\n\s*margin: 4px 0 0;\n\}/, "at the column's left edge, a row's height");
  assert.match(CSS, /\n#status \{\n\s*display: flex;[^}]*margin: 0 0 29px 6px;/, "a Codex page's line keeps its place over the message box");
});
