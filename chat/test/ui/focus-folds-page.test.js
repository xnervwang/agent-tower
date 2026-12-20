// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How media/chat.js wires Focus view's folds (media/focus-folds.js) into a page, its part cut out and run on a stand-in
 * page with folds taken in on the page under test whichever pages FOLD_PAGES names now:
 *
 *   - a click on a fold's row logs the calls the row counts, on every page: a Claude Code page counts the calls of the
 *     subagents the fold's calls started (focusSubOf) on the row and in the log alike, the others count the fold's own
 *     calls in both;
 *   - the fold's time line ends where its last thought ended as the page measured it (foldThoughtMs), as the fold's
 *     name counts how long it thought, also for a thought the agent gave no time for.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const FF = require('../../media/focus-folds.js');
const { fakeEl, fakeDocument, matches } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* An element of the stand-in page: its document, appendChild, and `:scope > .x` for a child of its own. */
function make(doc, tag) {
  const e = fakeEl(tag);
  e.ownerDocument = doc;
  e.appendChild = (k) => e.append(k);
  const find = e.querySelector.bind(e);
  e.querySelector = (sel) => {
    const m = /^:scope > (.+)$/.exec(sel);
    return m ? e.children.find((c) => matches(c, m[1])) || null : find(sel);
  };
  return e;
}
const cut = (from, to) => {
  const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
  return PAGE.slice(a, b);
};
/*
 * Focus view's part of chat.js on a page of `agent` that takes the folds in, with Focus view on and a log row for each
 * of `items`: the rows' marks as renderSide sets them, the folds' rows (placeFocusLines) and the messages the page posts
 * to its host. A row in `seen` the page saw while it ran, which ended at the time it gives (chat.js paintThought's
 * thoughtLive, thoughtEnd). A row's time line writes its span, else `at` and its time (stampIn).
 */
function page(agent, items, { status = 'idle', seen = {} } = {}) {
  const pages = /const FOLD_PAGES = new Set\(\[[^\]]*\]\);/;
  const focus = cut("  /* Whether rows carry Focus view's focus-out mark", "  /* Focus view's rows read again once what the turn in progress does changes");
  assert.match(focus, pages);
  const marks = cut("    const focusing = view.focus && (subView === 'all' || subView === 'main');", '    if (CX) CX.paintTimeline();');
  const placing = cut('  function placeFocusLines(out) {', "  /* On a Claude Code page, Focus view's rows of the subagents");
  const agents = cut('  function paintFocusAgents(lines, on) {', '  /* Which run each hidden row is in');
  const runs = cut('  function focusRuns(lines) {', '  function fillOutline(rows) {');
  const doc = fakeDocument();
  doc.createElement = (tag) => make(doc, tag);
  const log = make(doc, 'div');
  doc.body.append(log);
  const nodes = new Map();
  const ordered = [];
  for (const it of items) {
    const e = { el: make(doc, 'div'), item: it };
    e.el.className = `row row-${it.id}`;
    if (seen[it.id] != null) { e.thoughtLive = true; e.thoughtEnd = seen[it.id]; }
    nodes.set(it.id, e);
    ordered.push(e);
    log.append(e.el);
  }
  const posted = [];
  const ctx = {
    window: { FocusView: FV, FocusFolds: FF }, AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', document: doc, P, nodes, ordered, head: { status },
    view: { focus: true }, subView: 'all', api: { postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) },
    CFA: null, CL: null, O: { failedCode: () => null }, bgRefused: () => false, paintFocus() {},
    el: (tag, cls) => { const e = make(doc, tag); if (cls) e.className = cls; return e; },
    stampIn: (target, item, shown) => { target.textContent = shown || `at ${item.at}`; },
    stamp: (ms) => `${ms}`, clock: (ms) => `${ms}`, partsOff: () => [],
  };
  vmod.runInNewContext(`${focus.replace(pages, `const FOLD_PAGES = new Set([${JSON.stringify(agent)}]);`)}\n${placing}\n${agents}\n${runs}\n`
    + `function renderSide() {\n  const entries = ordered;\n${marks}}\n`
    + 'this.renderSide = renderSide; this.folds = () => focusLinesNow;', ctx);
  ctx.renderSide();
  const rows = () => log.children.filter((c) => /^focus-line\b/.test(c.className));
  const words = (r) => r.children.filter((c) => /\bfocus-words\b/.test(c.className)).map((c) => c.textContent.replace(/\u00a0/g, ' ')).join('');
  const time = (r) => r.children[0].children.find((c) => c.className.split(' ').includes('time')).textContent;
  return { posted, rows, words, time, folds: () => ctx.folds() };
}

/* A turn that starts a subagent which reads a file, while the turn still runs and no reply has come after the call: its
   fold's row then has the number of calls it counts for its words. */
const AGENT_TURN = [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Look into the retries.', at: 1000 },
  { id: 'a1', kind: 'tool', turn: 't1', name: 'Agent', state: 'done', input: { description: 'Read the client' }, at: 2000, doneAt: 9000,
    child: { childId: 'a1', status: 'done', entries: [{ id: 's1', kind: 'tool', name: 'Read', state: 'done', at: 3000 }] } },
];

test("a click on a fold's row logs the calls its row counts, the subagents' calls on a Claude Code page alone", () => {
  for (const [agent, n] of [['Claude Code', 2], ['OpenCode', 1], ['Codex', 1]]) {
    const p = page(agent, AGENT_TURN, { status: 'working' });
    const [row] = p.rows();
    assert.ok(row, `${agent}: a row for the fold`);
    assert.equal(p.words(row), `${n} tool call${n === 1 ? '' : 's'}`, `${agent}: the row's count`);
    row.click();
    const [m] = p.posted;
    assert.deepEqual([m.type, m.expanded, m.tool_call_count, m.hidden_step_count, m.error_count], ['focusFoldToggled', true, n, n, 0],
      `${agent}: the log counts what the row counts`);
  }
});

/* A turn whose fold ends with a thought the agent gave no time for and the page saw run until 12000. */
const THOUGHT_LAST = [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Check the cap.', at: 1000 },
  { id: 'c1', kind: 'tool', turn: 't1', name: 'Bash', state: 'done', input: { command: 'grep -n cap notes.md' }, at: 2000, doneAt: 4000 },
  { id: 'k1', kind: 'reasoning', turn: 't1', text: 'The notes say three.', at: 5000 },
  { id: 'x1', kind: 'text', turn: 't1', text: 'The cap is three.', at: 13000 },
];

test("the fold's time line ends where its last thought ended as the page measured it", () => {
  const p = page('Claude Code', THOUGHT_LAST, { seen: { k1: 12000 } });
  const [row] = p.rows();
  assert.equal(p.folds().get('c1').thinkingMillis, 7000, "the fold's name counts the thought the page measured");
  assert.equal(p.time(row), '2000\u219212000', 'from the call\'s start to the end of the thought');
  const given = page('Claude Code', THOUGHT_LAST.map((it) => (it.id === 'k1' ? { ...it, durationMs: 3000 } : it)), { seen: { k1: 12000 } });
  assert.equal(given.time(given.rows()[0]), '2000\u21928000', 'the time the agent gives comes first, as for the name');
  const unknown = page('Claude Code', THOUGHT_LAST);
  assert.equal(unknown.time(unknown.rows()[0]), '2000\u21925000', 'with neither, the thought ends where it started');
});
