// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's bookmarks, as every page has them after the Claude Code panel: Bookmark under each reply
 * after Copy, before Codex's own … and Branch in new chat; Bookmarks in the header of its tab, whose panel lists them;
 * in the sidebar, with no header, the bookmarked replies listed with your messages, beside the rules of its
 * compactions. A page drawn again (a reload) takes the bookmarks
 * its saved state keeps for its conversation (media/view-state.js), and Branch in new chat leaves the bookmarks of
 * the conversation it was made from as they were.
 *
 * The buttons under a reply are drawn by the page's own replyActions (media/chat.js), run here on stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const V = require('../../media/view-state.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CHROME_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const T = 1797000000000;
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/* An element as much as replyActions, actButton and paintMark use of one. */
function el(tag, cls) {
  const classes = new Set(String(cls || '').split(/\s+/).filter(Boolean));
  const attrs = new Map();
  const e = {
    tagName: String(tag).toUpperCase(), children: [], title: '', type: '',
    get className() { return [...classes].join(' '); },
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); return classes.has(c); },
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    append: (...c) => { e.children.push(...c); },
    appendChild: (c) => { e.children.push(c); return c; },
  };
  return e;
}
const icon = (name) => ({ icon: name });

/* The page's code that draws the buttons under a reply, as the page of `agent` runs it with the parts of its saved
   state `kept` (V.own): its bookmarks and replyActions, in the sidebar (no Bookmarks panel). Branch in new chat is a
   plain button here (its rows and turn are media/codex-turn.js's). */
function replyButtons(agent, kept) {
  const fn = (name) => {
    const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
    assert.ok(m, `media/chat.js has ${name}()`);
    return m[0];
  };
  const line = (re) => { const m = re.exec(PAGE); assert.ok(m, String(re)); return m[0]; };
  const make = new Function('AGENT', 'kept', 'el', 'icon', 'addBranchButton', 'MP', 'pageHook',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\nconst hook = pageHook({ AGENT, LOOK, el, icon, addBranchButton, actButton: (...a) => actButton(...a) });\n${line(/\n {2}let marked = new Set\([^\n]*\n/)}${line(/\n {2}const MARK_TIP = [^\n]*\n/)}${line(/\n {2}const replyCopy = hook\('replyCopy'\);\n {2}const REPLY_COPY = [^\n]*\n/)}${fn('actButton')}${fn('replyActions')}${fn('paintMark')}
     return { replyActions, marked: () => marked };`);
  return make(agent, kept, el, icon, (host) => { host.branchBtn = el('button', 'reply-act reply-branch'); host.acts.append(host.branchBtn); }, null, pageHook);
}
const buttons = (host) => host.acts.children.map((b) => b.className);
const pressed = (host) => !!host.markBtn && host.markBtn.classList.contains('on') && host.markBtn.getAttribute('aria-pressed') === 'true';

/* A Codex conversation for a ChatPanel: what it is told by events, and the methods the panel calls. */
function codexConversation() {
  const listeners = new Set();
  return {
    id: 'thr-1', engine: 'codex', cwd: '/w/app',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {},
  };
}
function codexPanel(opts = {}) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: opts.conversation || codexConversation(),
    listModels: async () => [], respond() {}, ...opts });
  return { panel, chat };
}

test('a Codex page drawn again from its saved state has the Bookmark of the reply it kept pressed, and in the sidebar lists that reply with your messages', () => {
  /* What the page saved for its conversation, beside another conversation's in the same view (the sidebar). */
  let saved = V.put({}, 'thr-1', { bookmarks: ['i3'], foldedRequests: ['r1'] }, 'Codex');
  saved = V.put(saved, 'thr-2', { bookmarks: ['i9'] }, 'Codex');
  const kept = V.own(saved, 'thr-1', 'Codex');
  assert.deepEqual(kept.bookmarks, ['i3'], 'the saved state keeps a Codex conversation\'s bookmarks');

  const page = replyButtons('Codex', kept);
  const first = { el: el('div', 'msg reply'), item: { id: 'i3' } };
  const second = { el: el('div', 'msg reply'), item: { id: 'i7' } };
  page.replyActions(first);
  page.replyActions(second);
  assert.deepEqual(buttons(second), ['reply-act reply-copy', 'reply-act reply-mark', 'reply-act reply-more', 'reply-act reply-branch'],
    'Copy and Bookmark, as under the Claude Code panel\'s replies, then Codex\'s … and Branch in new chat');
  assert.deepEqual([pressed(first), first.markBtn.title, first.markBtn.getAttribute('aria-label')], [true, 'Remove the bookmark', 'Bookmark the reply'],
    'the reply the saved state names is bookmarked again');
  assert.deepEqual([pressed(second), second.markBtn.getAttribute('aria-pressed')], [false, 'false'], 'the other is not');

  const items = [
    { id: 'i1', kind: 'user', text: 'What does the importer do?', at: T, turn: 't1' },
    { id: 'i2', kind: 'reasoning', text: 'Reading it.', turn: 't1' },
    { id: 'i3', kind: 'text', text: 'The importer reads bank statements.\nIt sums them by month.', at: T + 1000, turn: 't1' },
    { id: 'i4', kind: 'figures', turn: 't1' },
    { id: 'i5', kind: 'compaction', status: 'completed', at: T + 2000 },
    { id: 'i6', kind: 'user', text: 'And the categories?', at: T + 3000, turn: 't2' },
    { id: 'i7', kind: 'text', text: 'From the memo column.', at: T + 4000, turn: 't2' },
    { id: 'i8', kind: 'figures', turn: 't2' },
  ];
  const rows = C.outlineRows(items, page.marked(), { rules: true, clock: () => '10:00' });
  assert.deepEqual(rows.map((r) => [r.kind, r.id, r.label]), [['user', 'i1', 'What does the importer do?'], ['bookmark', 'i3', 'The importer reads bank statements.'],
    ['rule', 'i5', 'Context compacted 10:00'], ['user', 'i6', 'And the categories?']], 'the bookmarked reply is listed, with the compaction\'s rule');
  assert.match(PAGE, /const rows = C\.outlineRows\(MP \? entries\.map\(\(e\) => e\.item\)\.filter\(Boolean\) : markedItems\(\), MP \? null : markedAll\(\),\n\s+LOOK === 'codex' \? \{ rules: true, own: true, clock:/,
    'a page with no Bookmarks panel lists its own bookmarks with Codex\'s rules');
  assert.doesNotMatch(CHROME_CSS, /\.reply-mark\s*\{[^}]*display:\s*none/, 'nothing hides a Codex reply\'s Bookmark');

  const { panel, chat } = codexPanel();
  try {
    assert.match(panel.webview.html, /<button id="headMarks" class="head-btn" type="button" title="Bookmarks" aria-label="Bookmarks"><svg class="head-mark"/,
      'the header of a Codex tab has Bookmarks, as the others\' have');
  } finally { chat.dispose(); }
});

test('Branch in new chat leaves the bookmarks of the Codex conversation it was made from as they were', async () => {
  const conversation = codexConversation();
  const branched = [];
  const { panel, chat } = codexPanel({ conversation, branch: async (turnId) => { branched.push(turnId); return true; } });
  try {
    conversation.fire({ type: 'turnStart', turnId: 'turn-1', at: T });
    conversation.fire({ type: 'userMessage', text: 'What does the importer do?', messageId: 'u-1', at: T });
    conversation.fire({ type: 'text', delta: 'The importer reads bank statements.', at: T + 1000 });
    conversation.fire({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: T + 2000 });
    const reply = chat.state.items.find((it) => it.kind === 'text');
    assert.ok(reply, 'the turn has a reply');
    /* The page loaded with the bookmark its saved state kept, and draws it. */
    const saved = V.put({}, conversation.id, { bookmarks: [reply.id] }, 'Codex');
    const page = replyButtons('Codex', V.own(saved, conversation.id, 'Codex'));
    const host = { el: el('div', 'msg reply'), item: { id: reply.id } };
    page.replyActions(host);
    assert.equal(pressed(host), true, 'the reply is bookmarked on the Codex page');
    panel.fromPage({ type: 'ready', bookmarks: [...page.marked()] });
    await settle();

    const before = panel.posted.length;
    panel.fromPage({ type: 'branch', itemId: reply.id });
    await settle();
    assert.deepEqual(branched, ['turn-1'], 'the copy is made through the reply\'s turn');
    assert.deepEqual(chat.pageMarks, [reply.id], 'the panel still has the page\'s bookmark');
    assert.deepEqual(chat.marksToCarry(), [{ messageId: 'u-1', nth: 0 }], 'named by the message its reply follows, for a tab of it opened again');
    assert.deepEqual(panel.posted.slice(before).filter((m) => m.type === 'reset' || m.type === 'marks' || m.type === 'bookmarks'), [],
      'the page is not drawn anew and is given no other bookmarks');
    assert.deepEqual([[...page.marked()], pressed(host)], [[reply.id], true], 'so the page keeps the bookmark and its pressed Bookmark');
  } finally { chat.dispose(); }
});
