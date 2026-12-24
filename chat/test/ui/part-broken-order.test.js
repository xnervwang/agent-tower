// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that run the page's own code for a reply's remark that cannot be drawn, its rows posted in the order a real
 * conversation brings them: the remark comes first, its words throw a frame later, and the call it remarks on comes in a
 * later update. On every agent's page, whose replies' texts are not steps (media/chat.js markLines), the card that
 * takes the remark's place stays a box at the column's edge, off the call's line, whichever comes first; a call that
 * cannot be drawn is still a step (.tl.part-broken-step). The test runs media/chat.js's own code: streaming,
 * drawEntry, scheduleRender, remarkRows, markLines, showStaged and the rows from upsert to redrawRow, with the page's
 * update handler's upsert-then-markLines, the waiting rows drawFrame draws, and the reset handler's staging of a
 * conversation's rows before showStaged puts them on the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl, matches } = require('./codex-fake-page');
const P = require('../../media/chat.js');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const WORD = 'BOOM';

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + 1);
  assert.ok(a > 0 && b > a, `the page's code from ${from.trim()} is where the test looks for it`);
  return PAGE.slice(a, b);
}

/* An element of the fake page, with the DOM calls the rows' and the lines' code make beyond codex-fake-page's. */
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
  e.matches = (sel) => matches(e, sel);
  /* The page's marks of a reply's room (markLines): attributes with no value. */
  if (!e.hasAttribute) {
    const marks = new Set();
    e.hasAttribute = (k) => marks.has(k);
    e.toggleAttribute = (k, on) => { if (on) marks.add(k); else marks.delete(k); return !!on; };
  }
  Object.defineProperty(e, 'nextSibling', { get() { return e.nextElementSibling; } });
  Object.defineProperty(e, 'firstElementChild', { get() { return e.children[0] || null; } });
  Object.defineProperty(e, 'lastChild', { get() { return e.children[e.children.length - 1] || null; } });
  /* A fragment put into an element puts its children there. */
  const into = (put) => (...kids) => put(...kids.flatMap((k) => {
    if (!k.fragment) return [k];
    const moved = [...k.children];
    for (const c of moved) c.parent = null;
    k.children = [];
    return moved;
  }));
  e.prepend = into(e.prepend.bind(e));
  e.after = into(e.after.bind(e));
  return e;
}

/* A page of `agent` with a turn running. post() is the page's 'update': each item upserted, then the lines marked;
   frame() draws the rows waiting for their words, the last first, as drawFrame does; reset() is the page's 'reset':
   the items upserted into the staged rows, then put on the page by showStaged. A reply's words that hold WORD throw
   while they are drawn, as Markdown a page cannot draw does. */
function page(agent) {
  const code = [
    /\n {2}let headComing = null;\n[^]*?\n {2}const streaming = [^\n]*\n/.exec(PAGE)[0],
    slice('\n  function drawEntry(e) {', '\n  function drawFrame() {'),
    slice('\n  const NEW_LOOK = !CH;', '\n  /* A streaming reply is drawn at the pace P.pacer sets'),
    slice('\n  function upsert(item) {', '\n  /* ---------- links to other conversations ---------- */'),
  ].join('\n');
  const log = node('div', 'log');
  log.root = true;
  const document = { body: node('body'), createDocumentFragment: () => Object.assign(node('#fragment'), { fragment: true }) };
  document.body.root = true;
  const head = { status: 'running' };
  const toRender = new Set();
  let draw = null;
  const create = (item) => {
    const e = { item: null, text: null, rendered: null };
    if (item.kind === 'user') e.el = node('div', 'msg user');
    else if (item.kind === 'text') { e.el = node('div', 'msg reply tl'); e.body = node('div', 'md'); e.el.append(e.body); }
    else e.el = node('div', 'tool tl');
    e.el.dataset.id = item.id;
    return e;
  };
  /* As fill does: a reply's words are drawn later (scheduleRender), a call's and your message's at once. An item with
     `fillThrows` throws while its row is filled, before its words are drawn. */
  const fill = (entry, item) => {
    entry.item = item;
    if (item.fillThrows) throw new TypeError('cannot fill this row');
    if (item.kind === 'text') { if (item.text !== entry.text) { entry.text = item.text; draw(entry); } } else entry.el.textContent = item.text || item.summary || '';
  };
  const renderMarkdown = (body, text) => {
    if (String(text).includes(WORD)) throw new TypeError('cannot draw these words');
    body.textContent = text;
  };
  const names = ['nodes', 'ordered', 'userEntries', 'turnLast', 'toRender', 'plainOpen', 'thinking', 'resetting', 'entriesDrawn', 'create', 'fill', 'log',
    'staged', 'keepQueuedLast', 'paintThinking', 'el', 'icon', 'api', 'console', 'AGENT', 'LOOK', 'document', 'earlierEl', 'P', 'head', 'CH', 'CM',
    'renderMarkdown', 'filesSeen', 'linksSeen', 'convLinksHere', 'unlinked', 'repaintPlanMarks', 'frame', 'requestAnimationFrame', 'drawFrame',
    'held', 'paintFolds', 'letGo', 'schedulePin', 'statusEl', 'queuedEl', 'LB'];
  const values = [new Map(), [], [], new Map(), toRender, new Set(), new Set(), false, 0, create, fill, log,
    node('div'), () => {}, () => {}, (tag, cls, text) => node(tag, cls, text), (n) => node('span', `codicon codicon-${n}`),
    { postMessage: () => {} }, { error: () => {} }, agent, agent === 'Codex' ? 'codex' : 'panel', document, node('div', 'earlier'), P, head, null, null,
    renderMarkdown, null, null, true, new Set(), () => {}, 0, () => 1, () => {},
    null, () => {}, () => {}, () => {}, node('div', 'status'), node('div', 'queued'), logRows(log, { doc: document })];
  const rows = new Function(...names, `${code}
return { upsert, markLines, drawEntry, scheduleRender,
  reset: (items) => { resetting = true; try { for (const it of items) upsert(it); } finally { resetting = false; } showStaged(); } };`)(...values);
  draw = rows.scheduleRender;
  const post = (items) => { for (const it of items) rows.upsert({ at: 1000, ...it }); rows.markLines(); };
  const frame = () => { const waiting = [...toRender]; for (let i = waiting.length - 1; i >= 0; i--) { rows.drawEntry(waiting[i]); toRender.delete(waiting[i]); } };
  /* What the log shows, in order: each row's id, a hidden one in brackets, and a card as "card", or "step card" when it
     stands in its turn's line of steps (.tl.part-broken-step); then a shown one's place among the steps (data-steps). */
  const shown = () => log.children.map((c) => {
    if (/\bturn-hidden\b/.test(c.className)) return `[${c.dataset.id}]`;
    const what = /\bturn-broken\b/.test(c.className) ? `${/\btl\b/.test(c.className) && /\bpart-broken-step\b/.test(c.className) ? 'step ' : ''}card` : c.dataset.id;
    return c.dataset.steps ? `${what} ${c.dataset.steps}` : what;
  });
  const reset = (items) => rows.reset(items.map((it) => ({ at: 1000, ...it })));
  return { post, frame, reset, shown, head, log };
}

const USER = { id: 'u1', kind: 'user', turn: 't1', text: 'Print a word.' };
/* The remark and the call of one reply of the model, as a Claude Code or OpenCode turn has them. */
const REMARK = { id: 'r1', kind: 'text', turn: 't1', replyId: 'm1', text: `I will print the word ${WORD}.` };
const CALL = { id: 'c1', kind: 'tool', turn: 't1', replyId: 'm1', name: 'bash', summary: 'echo after', state: 'done' };
/* On a Claude Code page the remark's card stands as its step, on the line down to the call. */
const STEP = ['u1', 'step card first', '[r1]', 'c1 last'];
const BOX = ['u1', 'card', '[r1]', 'c1'];

/* The orders the rows can come in: all in one update; the remark first, drawn (and thrown) before its call comes; the
   call coming before the remark's words are drawn. */
const ORDERS = {
  'all at once': (p) => { p.post([USER, REMARK, CALL]); p.frame(); },
  'the remark first': (p) => { p.post([USER]); p.post([REMARK]); p.frame(); p.post([CALL]); p.frame(); },
  'the call before the remark is drawn': (p) => { p.post([USER, REMARK]); p.post([CALL]); p.frame(); },
};

/* On an OpenCode page a reply's text stays a reply when its call comes (media/chat.js markLines), so the card of one
   that cannot be drawn is the box it would be on a Codex page, whichever comes first. */
for (const [order, play] of Object.entries(ORDERS)) {
  test(`OpenCode: a reply's text that cannot be drawn, ${order}: its card is a box at the column's edge, off the call's line`, () => {
    const p = page('OpenCode');
    play(p);
    assert.deepEqual(p.shown(), BOX);
  });
}

for (const agent of ['Claude Code']) {
  for (const [order, play] of Object.entries(ORDERS)) {
    test(`${agent}: a remark that cannot be drawn, ${order}: its card is the step it was, on the line down to the call`, () => {
      const p = page(agent);
      play(p);
      assert.deepEqual(p.shown(), STEP);
    });
  }

  test(`${agent}: the remark first, alone at the turn's end it is a box; once its call comes the card becomes that step`, () => {
    const p = page(agent);
    p.post([USER]);
    p.post([REMARK]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'card', '[r1]'], 'still being written, with no call after it, it is a reply\'s words');
    p.post([{ ...CALL, state: 'running' }]);
    assert.deepEqual(p.shown(), STEP, 'the call comes running');
    p.post([CALL]);
    p.frame();
    assert.deepEqual(p.shown(), STEP, 'and is done');
  });

  test(`${agent}: the remark first and written out in pieces, the last of them throwing, then its call`, () => {
    const p = page(agent);
    p.post([USER]);
    p.post([{ ...REMARK, text: 'I will print' }]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'r1'], 'drawn while it is written');
    p.post([REMARK]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'card', '[r1]']);
    p.post([CALL]);
    p.frame();
    assert.deepEqual(p.shown(), STEP);
  });

  test(`${agent}: the remark posted again after its call, still throwing, keeps its card the step it is`, () => {
    const p = page(agent);
    ORDERS['the remark first'](p);
    p.post([REMARK]);
    p.frame();
    assert.deepEqual(p.shown(), STEP);
    p.post([{ ...REMARK, text: `${REMARK.text} ` }]);
    p.frame();
    assert.deepEqual(p.shown(), STEP, 'with other words that throw too');
  });

  test(`${agent}: a remark that throws while its row is filled, its call after it, posted again: its card is that step`, () => {
    const p = page(agent);
    const at = { ...REMARK, fillThrows: true };
    p.post([USER]);
    p.post([at]);
    assert.deepEqual(p.shown(), ['u1', 'card', '[r1]']);
    p.post([CALL]);
    p.frame();
    assert.deepEqual(p.shown(), STEP, 'its call comes');
    p.post([at]);
    p.frame();
    assert.deepEqual(p.shown(), STEP, 'posted again, it throws again as it is filled');
  });

  test(`${agent}: posted again with words that draw, the remark is the step in its own place and the card goes`, () => {
    const p = page(agent);
    ORDERS['the remark first'](p);
    p.post([{ ...REMARK, text: 'I will print a word.' }]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'r1 first', 'c1 last']);
  });

  test(`${agent}: a reply's words that cannot be drawn stay a box, whatever comes after them`, () => {
    const p = page(agent);
    const words = { ...REMARK, text: `Done: ${WORD}.` };
    p.post([USER]);
    p.post([words]);
    p.frame();
    p.post([{ id: 'r2', kind: 'text', turn: 't1', replyId: 'm1', text: 'And more words.' }]);
    p.frame();
    p.head.status = 'idle';
    p.post([]);
    assert.deepEqual(p.shown(), ['u1', 'card', '[r1]', 'r2'], 'no call after them');
    const q = page(agent);
    q.post([USER]);
    q.post([{ ...words, text: `First line ${WORD}.\nSecond line.` }]);
    q.frame();
    q.post([CALL]);
    q.frame();
    assert.deepEqual(q.shown(), BOX, 'words of more than a line are no remark, a call after them or not');
  });

  test(`${agent}: a call that cannot be drawn is a step too, and a remark that cannot be drawn before it is one`, () => {
    const p = page(agent);
    p.post([USER]);
    p.post([REMARK]);
    p.frame();
    p.post([{ ...CALL, fillThrows: true }]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'step card first', '[r1]', 'step card last', '[c1]']);
  });

  test(`${agent}: loaded with its conversation, a remark that cannot be drawn is the step it was`, () => {
    const p = page(agent);
    p.head.status = 'idle';
    p.reset([USER, REMARK, CALL]);
    assert.deepEqual(p.shown(), STEP);
  });

  test(`${agent}: a call of another turn after the remark leaves its card a box`, () => {
    const p = page(agent);
    p.post([USER]);
    p.post([{ ...REMARK, replyId: '' }]);
    p.frame();
    p.post([{ id: 'u2', kind: 'user', turn: 't2', text: 'Next.' }]);
    p.post([{ ...CALL, turn: 't2', replyId: '' }]);
    p.frame();
    assert.deepEqual(p.shown(), ['u1', 'card', '[r1]', 'u2', 'c1']);
  });
}

test("Codex: the card stays a box at the column's edge, whichever comes first", () => {
  for (const [order, play] of Object.entries(ORDERS)) {
    const p = page('Codex');
    play(p);
    assert.deepEqual(p.shown(), BOX, order);
  }
  const p = page('Codex');
  p.post([USER, { ...CALL, fillThrows: true }]);
  assert.deepEqual(p.shown(), ['u1', 'card', '[c1]'], 'a call\'s card as well');
});
