// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a conversation that has messages shows no empty page first (the empty page is #welcome: a new conversation's
 * wordmark, hint and latest conversations). The page of such a conversation is built with its empty page hidden and
 * marked as held (src/ui/chat-panel.js html), since it draws the messages only once it has loaded and been sent them; a
 * new conversation's page, and one whose only items are unanswered requests, keep it. When an engine gives a
 * conversation's history as events, the page gets them only after it is made (chat/index.js show, replay), so the
 * window tells the page beforehand whether that history holds a message (src/host/history.js hasMessages, the panel's
 * opensOnMessages), or whether another page's view of the conversation has a row (hasRows). The page keeps a held empty
 * page hidden however its log changes until it has drawn what the host sent it first ('reset', media/chat.js
 * letWelcomeShow), after the latest rows are in the log; from then on it shows or hides with the log's rows, so a
 * conversation that turns out to have no row shows it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor, hasMessages } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const said = (role, text, at) => ({ kind: 'message', at, message: { role, content: [{ type: 'text', text }] } });
const HISTORY = [said('user', 'Fix the parser', 1000), said('assistant', 'Fixed it.', 2000)];

function pageOf(engine, history, extra = {}) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, history, ...extra });
  return { html: panel.webview.html, chat };
}
const welcomeTag = (html) => (/<div id="welcome"[^>]*>/.exec(html) || [''])[0];

test('a page opened on a conversation with messages is built with the empty page hidden and held; a new conversation\'s page shows it', () => {
  for (const engine of ['opencode', 'codex', 'claude']) {
    const old = pageOf(engine, HISTORY);
    assert.ok(old.chat.state.items.length > 0, `${engine}: the history gives the view its rows`);
    assert.equal(welcomeTag(old.html), '<div id="welcome" hidden data-held="">', `${engine}: a conversation with messages`);
    assert.equal(welcomeTag(pageOf(engine, []).html), '<div id="welcome">', `${engine}: a new conversation`);
  }
});

test('a history sent as events after the page exists: the page is built for messages when the window says the history has some', () => {
  const EVENTS = [{ type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', text: 'Fix the parser', at: 1000 },
    { type: 'text', delta: 'Fixed it.', at: 2000 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 }];
  assert.equal(hasMessages(historyFor(EVENTS)), true, 'events of a message and its reply');
  assert.equal(hasMessages(historyFor([{ type: 'toolCall', id: 'c1', name: 'Bash', input: {}, at: 1 }])), true, 'a call the agent made');
  assert.equal(hasMessages(historyFor(HISTORY)), true, 'session records of messages');
  for (const none of [[], [{ type: 'title', title: 'T' }, { type: 'usage', input: 1, output: 1, contextUsed: 2 }], [{ kind: 'meta', title: 'T', createdAt: 1 }]]) {
    assert.equal(hasMessages(historyFor(none)), false, JSON.stringify(none));
  }
  assert.equal(hasMessages(null), false);
  for (const engine of ['opencode', 'codex', 'claude']) {
    const p = pageOf(engine, [], { opensOnMessages: hasMessages(historyFor(EVENTS)) });
    assert.equal(welcomeTag(p.html), '<div id="welcome" hidden data-held="">', `${engine}: built before its events are replayed`);
    assert.equal(p.chat.hasRows(), false, 'the view has no row yet');
    p.chat.replay(EVENTS);
    assert.equal(p.chat.hasRows(), true, 'it has rows once they are replayed');
  }
  assert.equal(welcomeTag(pageOf('claude', [], { opensOnMessages: false }).html), '<div id="welcome">');
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const made = INDEX.indexOf('    const chat = new ChatPanel({');
  const told = INDEX.lastIndexOf('const opensOnMessages = twinFirst ? twinFirst.hasRows() : hasMessages(conv.saved) || (lateFirst.length > 0 && hasMessages(historyFor(lateFirst)));', made);
  assert.ok(told > 0 && made > told && INDEX.indexOf('      opensOnMessages,\n', made) > made, 'chat/index.js show() works out opensOnMessages before it creates the panel, and passes it in');
});

test('a conversation whose only items are unanswered requests keeps its empty page', () => {
  const uri = (p) => ({ fsPath: p });
  const html = (items) => ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine: 'claude', cwd: '' }, parentOf: () => null, state: { items } }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
  assert.equal(welcomeTag(html([{ kind: 'permission', id: 'p1' }, { kind: 'question', id: 'q1' }, { kind: 'dialog', id: 'd1' }])), '<div id="welcome">');
  assert.equal(welcomeTag(html([{ kind: 'permission', id: 'p1' }, { kind: 'user', id: 'u1', text: 'hi' }])), '<div id="welcome" hidden data-held="">');
});

/* Just enough of an element for chat.js's empty page: children, classes, attributes and `hidden`. */
function el(id = '') {
  const e = {
    id, hidden: false, attrs: {}, children: [], parent: null, childNodes: [], className: '', tabIndex: 0,
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, getPropertyValue(k) { return this.props[k] || ''; } },
    get firstElementChild() { return this.children[0] || null; },
    get nextElementSibling() { const p = this.parent; return p ? p.children[p.children.indexOf(this) + 1] || null : null; },
    get classList() {
      const list = () => e.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; e.className = want ? [...list().filter((x) => x !== c), c].join(' ') : list().filter((x) => x !== c).join(' '); return want; } };
    },
    append(...kids) { for (const k of kids) { k.parent = e; e.children.push(k); e.childNodes.push(k); k.nodeType = 1; } },
    hasAttribute: (k) => k in e.attrs, removeAttribute: (k) => { delete e.attrs[k]; }, setAttribute: (k, v) => { e.attrs[k] = String(v); },
  };
  return e;
}

/* chat.js's empty page from its `blank` helper through letWelcomeShow(), after its first paintWelcome(), run on
   `welcome` and a log holding the working line and the empty queue, as the page keeps them. */
function emptyPage(welcome) {
  const start = PAGE.indexOf('\n  const blank = (e) =>');
  const end = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function letWelcomeShow() {', start)) + 4;
  assert.ok(start > 0 && end > start, 'the empty page code is found in chat.js');
  const log = el('log');
  const statusEl = el('status');
  const queuedEl = el('queued');
  log.append(statusEl, queuedEl);
  const sandbox = { welcomeEl: welcome, log, statusEl, queuedEl, AGENT: 'OpenCode', LOOK: 'panel', window: {}, $: () => null, Math, Array, Set, LB: logRows(log) };
  vm.runInNewContext(`${PAGE.slice(start, end)}\nthis.paintWelcome = paintWelcome; this.letWelcomeShow = letWelcomeShow;`, sandbox);
  const row = () => { const r = el(); log.children.splice(log.children.indexOf(statusEl), 0, r); r.parent = log; return r; };
  const shown = () => !welcome.hidden && !welcome.classList.contains('log-has-rows');
  return { ...sandbox, row, shown };
}

test('a held empty page stays hidden until the first reset is drawn, then follows the rows', () => {
  const welcome = el('welcome');
  welcome.hidden = true;
  welcome.attrs['data-held'] = '';
  const p = emptyPage(welcome);
  assert.equal(p.shown(), false, 'hidden as the page starts with no row in its log');
  p.paintWelcome();
  assert.equal(p.shown(), false, 'it stays hidden while its log changes before the first reset is drawn');
  p.row();
  p.paintWelcome();
  p.letWelcomeShow();
  assert.equal(welcome.hidden, false, 'released once the first reset is drawn');
  assert.equal('data-held' in welcome.attrs, false);
  assert.equal(p.shown(), false, 'and it stays hidden while the log has rows');

  const none = el('welcome');
  none.hidden = true;
  none.attrs['data-held'] = '';
  const q = emptyPage(none);
  q.letWelcomeShow();
  assert.equal(q.shown(), true, 'a held page shows its empty page when its first reset has no rows');

  const fresh = el('welcome');
  const r = emptyPage(fresh);
  assert.equal(r.shown(), true, "a new conversation's page shows its empty page from the start");
  r.letWelcomeShow();
  assert.equal(r.shown(), true);
});

test('after the first reset the empty page may show, once its latest rows are in the log', () => {
  const at = PAGE.indexOf("if (m.type === 'reset') {");
  const body = PAGE.slice(PAGE.indexOf('makeRows(m.items || [], () => {', at), PAGE.indexOf("} else if (m.type === 'update') {", at));
  const shownAt = body.indexOf('showLatest();');
  const letAt = body.indexOf('letWelcomeShow();');
  assert.ok(shownAt > 0 && letAt > shownAt, 'letWelcomeShow() follows showLatest() in the callback that draws the reset');
});
