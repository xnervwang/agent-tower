// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of a Codex conversation's log as the page part (media/codex-timeline.js) draws them over chat.js: a command left
 * running once its turn ended, the row of an image looked at, a model change's line across the log, the file rows of
 * a turn's change card, a request for permissions, and an MCP tool's parameters on its approval.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
const shell = (id, line, at) => ({ type: 'toolCall', id, name: 'shell', input: { command: `/bin/bash -lc '${line}'`, commandActions: [{ type: 'unknown', command: line }] }, at });
const done = (id, at, content = 'ok') => ({ type: 'toolResult', id, content, isError: false, at });

/* A log of rows as chat.js draws them: a call's row with its head (name, summary, folder, state at its end), an open
   command's card (its output box and the line under it for its end words), an image's box. */
function fakeLog(itemsNow) {
  const log = el('div', 'log');
  log.root = true;
  const rows = new Map();
  const entries = () => itemsNow().map((it) => {
    let r = rows.get(it.id);
    if (!r) {
      r = { el: el('div', `tool tl state-${it.state || 'done'}`) };
      if (it.kind === 'tool') {
        r.head = el('div', 'tool-head');
        r.name = el('span', 'tool-name');
        r.summary = el('span', 'tool-summary');
        r.dir = el('span', 'tool-dir');
        r.dir.hidden = true;
        r.state = el('span', 'tool-state');
        r.head.append(r.name, r.summary, r.dir, r.state);
        r.el.append(r.head);
        if (it.name === 'read') { r.madeBox = el('div', 'md tool-image'); r.el.append(r.madeBox); }
        else {
          r.open = true;
          r.outBox = el('div', 'tool-row tool-out');
          r.outPre = el('pre');
          Object.assign(r.outPre, { scrollTop: 0, scrollHeight: 0, clientHeight: 144 });
          r.outBox.append(r.outPre);
          r.endWords = el('span');
          r.endLine = el('div', 'tool-end');
          r.endLine.append(r.endWords);
          r.endLine.hidden = true;
          r.el.append(r.outBox, r.endLine);
        }
      }
      log.append(r.el);
      rows.set(it.id, r);
    }
    r.item = it;
    return r;
  });
  const page = CT.create({ el, icon, entries, head: () => null, now: () => 50 });
  /* chat.js draws each row (its output box shown while there is output, no word at the end of a running call's row),
     then the page part paints it, then the log. */
  const paint = () => {
    for (const r of entries()) {
      if (r.item.kind !== 'tool') continue;
      if (r.outBox) {
        const result = String(r.item.result || '');
        r.outBox.hidden = !result;
        r.state.textContent = '';
      }
      page.paintTool(r, r.item);
    }
    page.paintTimeline();
  };
  return { log, rows, entries, page, paint };
}

test("a command still running once its turn ended says it was started in the background, Running at the end of its row and its output behind Show output, as the Claude Code panel's new look draws a background command; once it ends, as chat.js ends it", () => {
  let evs = [{ type: 'userMessage', text: 'Start it and leave it.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', 'for i in 1 2 3; do echo tick $i; sleep 1; done; sleep 30', 2), { type: 'toolOutput', id: 'c1', delta: 'tick 1\ntick 2\n', at: 3 },
    /* Codex runs it on as a background terminal past the turn's end. */
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 30', status: 'running', at: 3 },
    { type: 'text', delta: 'Left it running.', at: 4 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5 }];
  const f = fakeLog(() => itemsOf(evs));
  f.paint();
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  assert.equal(row.item.state, 'running', 'Codex has not said it ended');
  assert.deepEqual([row.endLine.hidden, row.endLine.classList.contains('cx-left'), row.endWords.textContent], [false, true, 'Started in the background'],
    'its card ends saying it runs in the background');
  assert.equal(CT.LEFT_END, 'Started in the background');
  assert.equal(row.state.textContent, 'Running', 'Running at the end of its row');
  assert.equal(row.outBox.hidden, true, 'its output is folded away');
  const show = findIn(row.endLine, /\bcx-left-show\b/);
  assert.deepEqual([show && show.textContent, show && show.hidden, show && show.getAttribute('aria-expanded')], ['Show output', false, 'false'], 'Show output at the right of the words');
  fire(show, 'click');
  assert.deepEqual([row.outBox.hidden, row.outPre.textContent, show.getAttribute('aria-expanded'), show.textContent], [false, 'tick 1\ntick 2\n', 'true', 'Hide output'],
    'a click shows what it printed so far');
  fire(show, 'click');
  assert.equal(row.outBox.hidden, true, 'and folds it again');
  /* A command its turn's stop left running still ends Stopped, as before. */
  const stopped = fakeLog(() => itemsOf([...evs.slice(0, -1), { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5 }]));
  stopped.paint();
  const srow = [...stopped.rows.values()].find((r) => r.item.kind === 'tool');
  assert.deepEqual([srow.endWords.textContent, srow.endLine.classList.contains('cx-left'), srow.state.textContent, srow.outBox.hidden], ['Stopped', false, '', false]);
  /* A command of the turn still running is not in the background yet. */
  const live = fakeLog(() => itemsOf(evs.slice(0, -3)));
  live.paint();
  const lrow = [...live.rows.values()].find((r) => r.item.kind === 'tool');
  assert.deepEqual([lrow.endLine.hidden, lrow.state.textContent, lrow.outBox.hidden], [true, '', false]);
  /* Codex says it ended: the card ends as chat.js ends it. */
  evs = [...evs, done('c1', 40, 'tick 1\ntick 2\ntick 3\n')];
  f.paint();
  assert.deepEqual([row.endLine.hidden, row.endLine.classList.contains('cx-left'), row.state.textContent, row.outBox.hidden], [true, false, '', false]);
  assert.match(CSS, /body\.cx-tl #log \.tool-end\.cx-left \{\n  justify-content: space-between;/, 'its words on the left, Show output on the right');
});

test("the row of an image looked at says Viewed an image and nothing after it: no folder of the file, as Codex's page writes it", () => {
  const items = itemsOf([{ type: 'userMessage', text: 'Look.', at: 0 }, { type: 'turnStart', turnId: 't', at: 1 },
    { type: 'toolCall', id: 'v1', name: 'read', input: { path: 'artifacts/october.png' }, at: 2 }, done('v1', 3),
    { type: 'text', delta: 'Seen.', at: 4 }, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 5 }]);
  const f = fakeLog(() => items);
  const row = f.entries().find((r) => r.item.kind === 'tool');
  row.madeBox.hidden = false;
  /* chat.js names a file's folder after its name, in grey. */
  row.dir.textContent = 'artifacts';
  row.dir.hidden = false;
  f.paint();
  assert.equal(row.name.textContent, 'Viewed an image');
  assert.deepEqual([row.summary.textContent, row.dir.textContent, row.dir.hidden], ['', '', true], 'no folder after it');
});

test("a model change's line across the log has no dot of the timeline before it, and runs the log's whole width, as Codex's page draws it", () => {
  assert.match(CSS, /body\.cx-tl #log \.tool\.tl\.other\.cx-divider \{\n  padding-left: 0;\n\}\nbody\.cx-tl #log \.tool\.tl\.other\.cx-divider::before,\nbody\.cx-tl #log \.tool\.tl\.other\.cx-divider::after \{\n  display: none;\n\}/);
});

test("a file's row on a turn's change card has no tip of its own, as on Codex's page: a click there opens the turn's changes, not the file", () => {
  const box = el('div', 'changes-box');
  const top = el('div', 'changes-head');
  const entry = { changes: true, el: el('div', 'changes-card tl'), viewBtn: el('button', 'changes-view', 'View changes'), counts: el('span', 'changes-counts'),
    files: el('div', 'changes-files'), moreBtn: el('button', 'changes-more') };
  top.append(entry.counts, entry.viewBtn);
  box.append(top, entry.files, entry.moreBtn);
  entry.el.append(box);
  /* chat.js lists the files, each row with the tip it gives it, and lists them again on Show N more files. */
  const list = (n) => entry.files.replaceChildren(...Array.from({ length: n }, (_, i) => {
    const row = el('button', 'changes-file');
    Object.defineProperty(row, 'title', { get() { return this.getAttribute('title') || ''; }, set(v) { this.setAttribute('title', v); }, configurable: true });
    row.title = `Open undo-${i}.txt`;
    row.dataset.path = `undo-${i}.txt`;
    row.dataset.item = 'ch1';
    return row;
  }));
  entry.moreBtn.addEventListener('click', () => list(5));
  list(3);
  entry.item = { id: 'ch1', kind: 'changes', turn: 't', change: null };
  const page = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0 });
  page.paintTimeline();
  assert.deepEqual(entry.files.children.map((r) => r.getAttribute('title')), [null, null, null], 'no tip on its file rows');
  fire(entry.moreBtn, 'click');
  assert.deepEqual(entry.files.children.map((r) => r.getAttribute('title')), [null, null, null, null, null], 'nor on those Show N more files lists');
});

/* A permission request's card as chat.js draws it: its question, the line under it, a grey line, a box, its buttons. */
function card(request, decision = null) {
  const log = el('div', 'log');
  log.root = true;
  const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), what: el('div', 'perm-what'), desc: el('div', 'perm-desc'),
    detail: el('pre', 'perm-detail'), path: el('div', 'perm-path'), cardDiff: el('div', 'tool-diff perm-diff'), actions: el('div', 'perm-actions') };
  entry.heading.append(el('span', 'perm-label', request.title || ''));
  entry.decide = (request.choices || []).map((c) => { const b = el('button', '', c.label); b.dataset.decision = c.id; return b; });
  entry.actions.append(...entry.decide);
  entry.el.append(entry.heading, entry.what, entry.desc, entry.detail, entry.path, entry.cardDiff, entry.actions);
  log.append(entry.el);
  entry.item = { id: 'p1', kind: 'permission', requestId: 'r1', request, decision };
  return { log, entry };
}
const PERMISSIONS = { kind: 'other', tool: 'request_permissions', heading: 'Permissions', title: 'Allow Codex to connect to the internet and edit the contents of /tmp/rates?',
  summary: 'Connect to the internet, edit the contents of /tmp/rates', detail: 'Download the rates and save them next to the project', paths: ['/tmp/rates'],
  choices: [{ id: 'allowOnce', label: 'Allow once' }, { id: 'allowSession', label: 'Allow this conversation' }, { id: 'deny', label: 'Deny' }] };

test("a request for permissions asks its question once, Codex's reason in grey under it, and leaves no row once answered, as Codex's page asks it", () => {
  const asked = CT.askWords(PERMISSIONS);
  assert.deepEqual(asked, { label: PERMISSIONS.title, tool: '', what: '', mono: false, desc: PERMISSIONS.detail, detail: '' },
    'no line that says its question again, and its reason a grey line, not a box');
  assert.deepEqual(CT.askWords({ ...PERMISSIONS, detail: undefined }), { label: PERMISSIONS.title, tool: '', what: '', mono: false, desc: '', detail: '' });
  assert.deepEqual(CT.askWords({ heading: 'Internet access', title: 'Allow Codex to connect to example.com?' }), { label: 'Allow Codex to connect to example.com?', tool: '' },
    "any other request headed by Codex's question keeps its lines");
  for (const decision of ['deny', 'allowOnce']) {
    const { entry } = card(PERMISSIONS, decision);
    CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0 }).paintRequest(entry, entry.item);
    assert.equal(entry.el.hidden, true, `${decision}: no row of its own once answered`);
  }
  const open = card(PERMISSIONS);
  CT.create({ el, icon, entries: () => [open.entry], head: () => null, now: () => 0 }).paintRequest(open.entry, open.entry.item);
  assert.equal(open.entry.el.hidden, false, 'while it waits, its card');
});

test("an MCP tool's parameters on its approval are a grey box, each one's name and value on one line, as the Claude Code panel's new look lists a tool's details", () => {
  const block = (sel) => { const m = new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{\\n([^}]*)\\}`).exec(CSS); return m ? m[1] : ''; };
  const box = block('.cx-params');
  assert.match(box, /display: grid;/);
  assert.match(box, /grid-template-columns: fit-content\(44%\) minmax\(0, 1fr\);/);
  assert.match(box, /padding: 7px 10px;/);
  assert.match(box, /border-radius: 6px;/);
  assert.match(box, /background: var\(--at-well, var\(--vscode-textCodeBlock-background\)\);/);
  const row = block('.cx-param');
  assert.match(row, /grid-column: 1 \/ -1;/);
  assert.match(row, /grid-template-columns: subgrid;/);
  assert.match(row, /align-items: baseline;/);
  assert.doesNotMatch(row, /flex-direction: column;/, "its name no longer over its value");
  assert.match(block('.cx-param-value'), /font-family: var\(--mono\);/, 'the value in the editor font');
  assert.match(block('.cx-param-label'), /color: var\(--muted\);/, 'the name in grey');
  /* The rows the page draws: name, then value, in one row element. */
  const params = [{ name: 'month', label: 'month', value: 'April' }];
  const { entry } = card({ heading: 'Ledger', tool: 'mcp__ledger__get_totals', title: 'Allow the ledger MCP server to run tool "get_totals"?', params,
    choices: [{ id: 'allowOnce', label: 'Allow once' }, { id: 'deny', label: 'Deny' }] });
  CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0 }).paintRequest(entry, entry.item);
  const list = findIn(entry.el.parent, /\bcx-params\b/);
  const one = list.children.find((c) => /(^|\s)cx-param(\s|$)/.test(c.className));
  assert.deepEqual(one.children.map((c) => [c.className, c.textContent]), [['cx-param-label', 'month'], ['cx-param-value cx-param-text', 'April']]);
});

test("a plan's row has the blue ringed dot of a row that waits for your answer while Implement this plan? asks about it, as the Claude Code panel's new look draws a plan's row while it asks Accept this plan?", () => {
  const row = /\nbody\.cx-tl #log \.tool\.plan-row\[data-asked\]::before \{\n  background: ([^;\n]+);\n  box-shadow: ([^;\n]+);\n\}/.exec(CSS);
  const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  const waiting = /\nbody\[data-agent="Codex"\] \.tl\.state-running\.waiting::before, body\[data-agent="Codex"\] \.tool\.asking::before \{\n  background: ([^;\n]+);\n  box-shadow: ([^;\n]+);\n\}/.exec(CHAT);
  assert.ok(row && waiting, 'the plan row\'s rule and chat.css\'s rule for a Codex row that waits');
  assert.deepEqual([row[1], row[2]], [waiting[1], waiting[2]], 'the dot and ring every row of a Codex page that waits for your answer has');
  assert.equal(row[1], 'var(--at-theme-focus, var(--vscode-focusBorder))', "the theme's own focus colour, worked out on the root, not the page's green");
  assert.doesNotMatch(CSS, /\.plan-row\.asking/, 'not by the asking class, which hides the row\'s plan link');
});
