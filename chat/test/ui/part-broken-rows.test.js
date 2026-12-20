// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that run the page's own code for a row that throws while it is drawn (media/chat.js, from upsert to
 * redrawRow): the row alone gives way to Something went wrong, Couldn't show this part. and the error, the rows around
 * it are drawn as usual, the error goes to the extension's log once, and the row is drawn where it was once it changes
 * to something that draws. Also the panel's side: what it writes to the log for the page's 'partBroke'.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl, matches } = require('./codex-fake-page');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* An element of the fake page, with the few DOM calls the rows' code makes beyond codex-fake-page's. */
function node(tag = 'div', cls = '', text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => {
    if (!ref) return e.appendChild(k);
    if (k.parent) k.remove();
    k.parent = e;
    e.children.splice(e.children.indexOf(ref), 0, k);
    return k;
  };
  Object.defineProperty(e, 'nextSibling', { get() { return e.nextElementSibling; } });
  Object.defineProperty(e, 'firstElementChild', { get() { return e.children[0] || null; } });
  /* The page's marks of a reply's room (markLines): attributes with no value. */
  if (!e.hasAttribute) {
    const marks = new Set();
    e.hasAttribute = (k) => marks.has(k);
    e.toggleAttribute = (k, on) => { if (on) marks.add(k); else marks.delete(k); return !!on; };
  }
  return e;
}

/* The page's rows, from upsert to redrawRow, over a fake log. A row whose text is BOOM throws while it is filled, as
   a row the page cannot draw does; `posted` has what the page sends the extension, `cardRows` the row each card stands
   for. Whether a card is a step of its turn's line is markLines' to say (part-broken-order.test.js). */
function page() {
  const from = PAGE.indexOf('  function upsert(item) {');
  const to = PAGE.indexOf('  /* ---------- links to other conversations ---------- */');
  assert.ok(from > 0 && to > from, 'the rows\' code is where the test looks for it');
  const log = node('div', 'log');
  log.root = true;
  const posted = [];
  const errors = [];
  /* What the log showed each time the page drew the lines of the turns' steps (markLines). */
  const lined = [];
  const create = (item) => {
    const cls = item.kind === 'user' ? 'msg user' : item.kind === 'text' ? 'msg reply tl' : 'tl tool';
    const e = { item: null, text: null, rendered: null, el: node('div', cls) };
    e.el.dataset.id = item.id;
    return e;
  };
  const fill = (entry, item) => {
    entry.item = item;
    if (item.text === 'BOOM') throw new TypeError(`cannot draw ${item.id}`);
    /* A row that throws in the webview, where the page's script loads from an address with the install's mark as its
       query (src/page-mark.js): the error's stack names that address. */
    if (item.text === 'STAMPED' || item.text === 'BARE') {
      const err = new TypeError(`cannot draw ${item.id}`);
      const file = item.text === 'STAMPED' ? 'vscode-webview://4f1c/chat/media/page.js?b%3D1797667371679' : 'vscode-webview://4f1c/chat/media/page.js';
      err.stack = `TypeError: cannot draw ${item.id}\n    at fill (${file}:5510:12)\n    at upsert (${file}:11080:7)`;
      throw err;
    }
    entry.el.textContent = item.text;
  };
  const names = ['nodes', 'ordered', 'userEntries', 'turnLast', 'toRender', 'plainOpen', 'thinking', 'resetting', 'entriesDrawn', 'create', 'fill', 'log',
    'staged', 'keepQueuedLast', 'paintThinking', 'scheduleRender', 'el', 'icon', 'api', 'console', 'markLines', 'AGENT', 'LOOK', 'cardRows', 'statusEl', 'queuedEl',
    'packSoon'];
  const values = [new Map(), [], [], new Map(), new Set(), new Set(), new Set(), false, 0, create, fill, log,
    node('div'), () => {}, () => {}, () => {}, (tag, cls, text) => node(tag, cls, text), (n) => node('span', `codicon codicon-${n}`),
    { postMessage: (m) => posted.push(m) }, { error: (e) => errors.push(e) }, () => lined.push(shown()), 'OpenCode', 'panel', new WeakMap(), node('div', 'status'), node('div', 'queued'),
    () => {}];
  const rows = new Function(...names, `${PAGE.slice(from, to)}\nreturn { upsert, turnBroke };`)(...values);
  /* What the log shows, in order: each row's id, with a hidden one in brackets, and a card as "card: <its words>",
     "step card: <its words>" when it stands in its turn's line of steps. */
  const shown = () => log.children.map((c) => (/\bturn-broken\b/.test(c.className) ? `${/\bpart-broken-step\b/.test(c.className) ? 'step ' : ''}card: ${c.textContent}`
    : /\bturn-hidden\b/.test(c.className) ? `[${c.dataset.id}]` : c.dataset.id));
  return { upsert: rows.upsert, turnBroke: rows.turnBroke, log, posted, errors, shown, lined, cardRows: values[names.indexOf('cardRows')] };
}

const item = (id, turn, text, kind = 'text') => ({ id, kind, turn, text, at: 1000 });
const CARD = "card: Something went wrongCouldn't show this part.Show logsError rendering content: cannot draw r2";

test('a row that throws while drawn gives way to its card alone, the rows before and after it drawn as usual', () => {
  const p = page();
  for (const it of [item('u1', 1, 'Hello', 'user'), item('r1', 1, 'Hi'), item('u2', 2, 'Next', 'user'), item('r2', 2, 'BOOM'), item('t2', 2, 'ls', 'tool'),
    item('u3', 3, 'Last', 'user'), item('r3', 3, 'Done')]) p.upsert(it);
  assert.deepEqual(p.shown(), ['u1', 'r1', 'u2', CARD, '[r2]', 't2', 'u3', 'r3']);
  const card = p.log.children[3];
  assert.equal(card.getAttribute('role'), 'alert');
  assert.equal(p.errors.length, 1, 'the error is in the page\'s console');
  /* Show logs, where the Claude Code panel links its troubleshooting page, opens the extension's log with the error. */
  const box = card.children.find((c) => /\bpart-broken\b/.test(c.className));
  assert.ok(box && !/\btl\b/.test(card.className), 'a reply\'s card is a box at the column\'s edge, no step of its turn');
  const logs = box.children.find((c) => /\bpart-broken-logs\b/.test(c.className));
  assert.ok(logs, 'Show logs');
  const clicked = { prevented: false };
  logs.dispatchEvent({ type: 'click', target: logs, preventDefault() { clicked.prevented = true; }, stopPropagation() {} });
  assert.ok(clicked.prevented, 'not followed as a link');
  assert.deepEqual(p.posted.filter((m) => m.type === 'showLogs'), [{ type: 'showLogs' }]);
});

test('each card stands in its place for the row it hides, which the turn\'s line of steps reads it as', () => {
  const p = page();
  for (const it of [item('u2', 2, 'Next', 'user'), item('r2', 2, 'BOOM'), item('t2', 2, 'BOOM', 'tool'), item('r3', 2, 'BOOM')]) p.upsert(it);
  const cards = p.log.children.filter((c) => /\bturn-broken\b/.test(c.className));
  assert.deepEqual(cards.map((c) => (p.cardRows.get(c) || { dataset: {} }).dataset.id), ['r2', 't2', 'r3']);
  assert.deepEqual(p.shown().map((x) => x.replace(/:.*/, '')), ['u2', 'card', '[r2]', 'card', '[t2]', 'card', '[r3]']);
});

test('the error goes to the extension\'s log, once for a row that keeps throwing as it changes', () => {
  const p = page();
  p.upsert(item('r2', 2, 'BOOM'));
  p.upsert(item('r2', 2, 'BOOM'));
  p.upsert(item('r2', 2, 'BOOM'));
  const told = p.posted.filter((m) => m.type === 'partBroke');
  assert.equal(told.length, 1, 'told once');
  assert.equal(told[0].kind, 'text');
  assert.equal(told[0].what, 'TypeError: cannot draw r2');
  assert.match(told[0].at, /^part-broken-rows\.test\.js:\d+:\d+$/, 'where it was thrown');
  /* Another row that throws is told of too. */
  p.upsert(item('t9', 2, 'BOOM', 'tool'));
  assert.deepEqual(p.posted.filter((m) => m.type === 'partBroke').map((m) => [m.kind, m.what]), [['text', 'TypeError: cannot draw r2'], ['tool', 'TypeError: cannot draw t9']]);
});

test('the location given is the script\'s file, line and column, without the install\'s mark that the page\'s address carries', () => {
  const p = page();
  p.upsert(item('s1', 2, 'STAMPED'));
  p.upsert(item('s2', 2, 'BARE'));
  assert.deepEqual(p.posted.filter((m) => m.type === 'partBroke').map((m) => m.at), ['page.js:5510:12', 'page.js:5510:12']);
});

test('a broken row that changes and still throws keeps its card in its own place', () => {
  const p = page();
  for (const it of [item('u2', 2, 'Next', 'user'), item('r2', 2, 'BOOM'), item('t2', 2, 'ls', 'tool'), item('r3', 3, 'Done')]) p.upsert(it);
  p.upsert(item('r2', 2, 'BOOM'));
  assert.deepEqual(p.shown(), ['u2', CARD, '[r2]', 't2', 'r3']);
});

test('once the row changes to something that draws, it is drawn where it was and the card goes', () => {
  const p = page();
  for (const it of [item('u2', 2, 'Next', 'user'), item('r2', 2, 'BOOM'), item('t2', 2, 'ls', 'tool'), item('r3', 3, 'Done')]) p.upsert(it);
  p.upsert(item('r2', 2, 'BOOM'));
  p.upsert(item('r2', 2, 'Fixed'));
  assert.deepEqual(p.shown(), ['u2', 'r2', 't2', 'r3']);
  assert.equal(p.log.children[1].textContent, 'Fixed');
  /* It can break again later, and is told of again. */
  p.upsert(item('r2', 2, 'BOOM'));
  assert.deepEqual(p.shown(), ['u2', CARD, '[r2]', 't2', 'r3']);
});

test('a reply that throws only when its words are drawn, a frame later, has the steps\' lines drawn again without it', () => {
  const p = page();
  for (const it of [item('u2', 2, 'Next', 'user'), item('r2', 2, 'Words'), item('t2', 2, 'ls', 'tool')]) p.upsert(it);
  p.lined.length = 0;
  /* As drawEntry does when renderMarkdown throws. */
  p.turnBroke(item('r2', 2, 'Words'), new TypeError('cannot draw r2'));
  assert.deepEqual(p.lined, [['u2', CARD, '[r2]', 't2']], 'once, with the card in and the row hidden');
});

test('the line of a turn\'s steps leaves out the hidden row a card stands for', () => {
  const m = /\n  function markLines\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE);
  assert.ok(m, 'markLines');
  const log = node('div', 'log');
  const row = (id, cls) => { const n = node('div', cls); n.dataset.id = id; n.matches = (sel) => matches(n, sel); log.append(n); return n; };
  const card = node('div', 'turn-broken part-broken');
  log.append(card);
  const hidden = row('r2', 'tl reply turn-hidden');
  const call = row('t2', 'tl tool');
  /* Every reply shown counts as a remark on the call after it, so that a hidden one would join the call's line. */
  const remarkRows = (shown) => new Set(log.children.filter((n) => shown(n) && n.classList.contains('reply')));
  const document = { body: node('body') };
  /* An OpenCode page marks the replies it shows Copy and Bookmark under, by the page's own helpers. */
  const P = require('../../media/chat.js');
  /* The working line and the queue, which markLines never counts as rows after a reply. */
  new Function('document', 'log', 'earlierEl', 'AGENT', 'remarkRows', 'cardRows', 'P', 'statusEl', 'queuedEl', 'LB', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${m[1]}`)(document, log, node('div'), 'OpenCode', remarkRows, new WeakMap(), P, node('div', 'status'), node('div', 'queued'), logRows(log));
  assert.equal(call.dataset.steps, undefined, 'the call is a step alone');
  assert.equal(call.dataset.line, 'first last', 'and alone on its line');
  assert.equal(hidden.dataset.steps, undefined);
});

test('the panel writes a row the page could not draw to the extension\'s log, its words cut to a line', () => {
  const lines = [];
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, log: (l) => lines.push(l) });
  try {
    panel.fromPage({ type: 'partBroke', kind: 'tool', what: 'TypeError: cannot draw t2', at: 'chat.js:5510:12' });
    panel.fromPage({ type: 'partBroke', kind: 7, what: `RangeError: ${'x'.repeat(500)}\nsecond line`, at: { no: 1 } });
    panel.fromPage({ type: 'partBroke' });
    panel.fromPage({ type: 'partBroke', kind: 'aside', what: 'Error: x' });
    const told = lines.filter((l) => /could not draw/.test(l));
    assert.equal(told.length, 4);
    assert.match(told[3], /could not draw an aside row: Error: x$/);
    assert.match(told[0], /^the chat page( of \S+)? could not draw a tool row: TypeError: cannot draw t2 \(chat\.js:5510:12\)$/);
    assert.match(told[1], /could not draw a row: RangeError: x+$/, 'no kind and no place when they are not words, and one line');
    assert.ok(told[1].length < 400, 'cut');
    assert.match(told[2], /could not draw a row: unknown error$/);
  } finally { panel.dispose(); }
});
