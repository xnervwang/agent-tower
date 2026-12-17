// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the page and the panel do with fields a Codex engine gives its requests and its sub-agents'
 * conversations: a request's own answers keep their words, a card is headed by the request's `heading` and asks its
 * `title` without saying it twice, and a sub-agent's tab has a way back to its parent and a message box that says why it
 * sends nothing. The messages are made up in the shapes the engine sends.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const ownId = require('../../src/host/source-id');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const PARENT = '01a27100-0000-7000-8000-0000000000aa';
const READ_ONLY = 'Codex takes messages for this sub-agent only through the conversation that started it, so this tab shows its work and sends nothing.';

test('a request with the agent\'s own answers keeps their words on its buttons', () => {
  assert.match(PAGE, /if \(!entry\.choiceKey\) \{\n(?:\s*(?:entry\.places = |if \(entry\.places\.length|entry\.place = |\}).*\n)*\s*const grant = decided \? null : P\.allowLabel\(req, AGENT, entry\.places\.length \? entry\.place : ''\);\n\s*const words = grant \? grant\.text : AGENT === 'Claude Code' \|\| AGENT === 'OpenCode' \? CLAUDE_ALWAYS : 'Allow in this project';/);
});

test('a card is headed by the request\'s heading and asks its title, and a detail that is the title is not said again', () => {
  const cmd = { kind: 'command', tool: 'shell', command: 'git push', heading: 'Terminal', title: 'Pushing needs the network', detail: 'Pushing needs the network' };
  const lines = P.requestLines(cmd, false);
  assert.deepEqual([lines.label, lines.tool, lines.what, lines.desc], ['Terminal', 'Pushing needs the network', 'git push', '']);
  assert.equal(lines.headed, true);
  assert.match(PAGE, /el\('span', lines\.headed \? 'perm-label perm-heading' : 'perm-label', lines\.label\)/, 'the heading is quiet, the question stands out');
  assert.equal(P.requestReason({ ...cmd, description: 'Push the branch' }), '', 'nor under the description');
  const edit = { kind: 'edit', tool: 'apply_patch', summary: 'src/a.py', heading: 'Edit files', title: 'Allow Codex to edit these files?', detail: 'Allow Codex to edit these files?' };
  const e = P.requestLines(edit, false);
  assert.deepEqual([e.label, e.tool, e.detail], ['Edit files', 'Allow Codex to edit these files?', '']);
  const plain = P.requestLines({ kind: 'command', tool: 'Bash', command: 'ls', detail: 'needs approval' }, false);
  assert.deepEqual([plain.label, plain.tool, plain.desc], ['Allow', 'Bash?', 'needs approval'], 'a request without them as before');
});

function panelFor(conv, extra = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {}, ...extra });
  return { vscode, panel, chat };
}

test('a sub-agent\'s tab has a back arrow to the conversation that started it, which a click opens', async () => {
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.parent = () => ({ id: PARENT, title: 'Import bank statements' });
  const opened = [];
  const { panel, chat } = panelFor(conv, { links: { current: () => ({ rev: 0, list: [] }), onDidChange: () => ({ dispose() {} }), open: async (s, id) => { opened.push([s, id]); return 'here'; } } });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'parent').pop().parent, { id: PARENT, title: 'Import bank statements' });
    let closed = 0;
    const was = panel.dispose;
    panel.dispose = (...a) => { closed++; return was ? was.apply(panel, a) : undefined; };
    panel.fromPage({ type: 'openParent' });
    await settle();
    assert.deepEqual(opened, [[ownId.current(), PARENT]]);
    assert.equal(closed, 1, 'the sub-agent\'s page closes once the conversation that started it is open');
  } finally { chat.dispose(); }
  const plain = createFakeConversation({ turns: [] });
  plain.parent = () => null;
  const other = panelFor(plain);
  other.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(other.panel.posted.filter((m) => m.type === 'parent').length, 0, 'none for a conversation of its own');
  other.chat.dispose();
  assert.match(PAGE, /back\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'openParent' \}\)\);/);
  assert.match(PAGE, /back\.append\(icon\('arrow-left'\), el\('span', 'parent-label', 'Parent chat'\), el\('span', 'parent-title'\)\);/);
  assert.match(CSS, /\.parent-back \{[^}]*border-radius: 6px;/);
});

test('a sub-agent\'s tab whose conversation takes no messages says why in its banner and its box, and sends nothing', async () => {
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.readOnly = () => READ_ONLY;
  const sent = [];
  conv.send = (...a) => { sent.push(a); };
  const { panel, chat } = panelFor(conv);
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const ro = panel.posted.filter((m) => m.type === 'readOnly').pop();
    assert.deepEqual([ro.text, ro.retry, ro.child], [READ_ONLY, false, true]);
    panel.fromPage({ type: 'send', text: 'hello' });
    await settle();
    assert.equal(sent.length, 0);
  } finally { chat.dispose(); }
  assert.match(PAGE, /form\.title = m\.child === true \|\| failed \? String\(m\.text \|\| ''\) : /);
  assert.match(PAGE, /if \(childNote\) input\.placeholder = childNote;/);
});

test('a send the agent turns down as a turn ended in error is shown', async () => {
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.send = async () => ({ type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: READ_ONLY } });
  const { vscode, panel, chat } = panelFor(conv);
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'send', text: 'hello' });
    await settle();
    assert.ok(vscode.rec.errors.some((e) => e.includes('only through the conversation that started it')));
  } finally { chat.dispose(); }
});

test('a Claude Code or OpenCode turn that ends in error is told in the log alone, with no notification', async () => {
  for (const engine of ['claude', 'opencode']) {
    const conv = createFakeConversation({ turns: [] });
    conv.engine = engine;
    conv.send = async () => ({ type: 'turnEnd', reason: 'error', error: { message: 'Claude Code exited on SIGKILL.' } });
    const { vscode, panel, chat } = panelFor(conv);
    try {
      panel.fromPage({ type: 'ready' });
      await settle();
      panel.fromPage({ type: 'send', text: 'hello' });
      await settle();
      assert.deepEqual(vscode.rec.errors, [], engine);
    } finally { chat.dispose(); }
  }
});

test('a Codex turn that ends in error is told in the log alone, as the Claude Code panel tells it, with no notification', async () => {
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  const end = { type: 'turnEnd', turnId: 'turn-1', reason: 'error', at: 2, error: { message: 'stream disconnected before completion: error sending request' } };
  let sent = null;
  const gone = new Promise((r) => { sent = r; });
  conv.send = async () => { conv.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 }); conv.emit(end); sent(); return end; };
  const { vscode, panel, chat } = panelFor(conv);
  /* Every promise the panel chains on the send has run once the next turn of the event loop comes. */
  const drained = () => new Promise((r) => setImmediate(r));
  try {
    panel.fromPage({ type: 'ready' });
    await drained();
    panel.fromPage({ type: 'send', text: 'hello' });
    await gone;
    await drained();
    assert.ok(chat.state.items.some((it) => it.kind === 'notice' && it.turnError && /stream disconnected/.test(it.text)), 'the log has the error');
    assert.deepEqual(vscode.rec.errors, [], 'and no notification says it again');
  } finally { chat.dispose(); }
});
