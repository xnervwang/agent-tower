// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two call rows of a Claude Code page, as the Claude Code panel's new look draws them:
 *
 *   - a NotebookEdit's card: the cell's new source under the row, numbered from 1, with its line count at the row's
 *     right ("1 line"). The notebook's name is a link even before the extension finds the file, a failed call keeps
 *     the source under its error, and the call's raw input gets no box (src/ui/view-model.js changeOf,
 *     media/claude-notebook-row.js, media/claude-file-name-link.js, media/claude-edit-failure.js,
 *     media/claude-card-diff.js);
 *   - a subagent's call of a kind other than the default ones such as general-purpose, named for its kind
 *     ("Explore agent"), with a dot before its description (media/claude-running-rows.js kindName,
 *     media/claude-running-rows.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const NBR = require('../../media/claude-notebook-row.js');
const FL = require('../../media/claude-file-name-link.js');
const EF = require('../../media/claude-edit-failure.js');
const CD = require('../../media/claude-card-diff.js');
const CLEAD = require('../../media/claude-count-lead.js');
const WF = require('../../media/claude-whole-file.js');
const CLR = require('../../media/claude-running-rows.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const ROWS_CSS = fs.readFileSync(path.join(MEDIA, 'claude-running-rows.css'), 'utf8');
const T = 1700000000000;

/* The row of a Claude Code NotebookEdit call, after its result if one is given. */
function notebookRow(input, result) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const events = [{ type: 'turnStart', turnId: 't1', at: T }, { type: 'toolCall', id: 'toolu_nb1', name: 'NotebookEdit', input, at: T + 1 }];
  if (result) events.push({ type: 'toolResult', id: 'toolu_nb1', content: result.content, isError: !!result.isError, at: T + 2 });
  s = vm.reduceAll(events, s, T + 3);
  return s.items.find((i) => i.kind === 'tool' && i.name === 'NotebookEdit');
}

/* ---------- a NotebookEdit's card ---------- */

test('a NotebookEdit shows the cell\'s new source under its row, numbered, and counts its lines', () => {
  const row = notebookRow({ notebook_path: '/w/bench/parse.ipynb', cell_id: 'cell-2', new_source: 'plot(times)' }, { content: 'Updated cell cell-2 with plot(times)' });
  assert.ok(row.change, 'the row\'s change is the cell');
  assert.equal(row.change.kind, 'cell');
  assert.deepEqual(row.change.rows, [{ k: ' ', t: 'plot(times)', o: 1, n: 1 }]);
  assert.deepEqual(CLEAD.labelOf(row.change, () => []), { lead: '1 line', parts: [] }, '"1 line" at the row\'s right');
  assert.ok(WF.wholeFile(row.change), 'drawn as a whole text, its lines numbered');
  assert.equal(WF.linesWord(row.change), '1 line', 'the row says "1 line" while the call runs too');
  const two = notebookRow({ notebook_path: '/w/bench/parse.ipynb', cell_id: 'cell-3', new_source: 'import time\nplot(sizes)\n' });
  assert.deepEqual(two.change.rows.map((r) => [r.t, r.n]), [['import time', 1], ['plot(sizes)', 2]]);
  assert.equal(CLEAD.labelOf(two.change, () => []).lead, '2 lines');
});

test('its lines are coloured as the cell\'s kind of text, not as the notebook\'s JSON', () => {
  const code = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: 'x = 1' });
  assert.equal(code.change.colorPath, 'cell.py');
  assert.equal(CD.paintPath(code.change), 'cell.py');
  const md = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: '# Title', cell_type: 'markdown' });
  assert.equal(md.change.colorPath, 'cell.md');
  const raw = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: 'plain', cell_type: 'raw' });
  assert.equal(raw.change.colorPath, 'cell.txt');
  assert.equal(CD.paintPath({ path: '/w/b.js', rows: [] }), '/w/b.js', 'any other change by its own file');
  assert.equal(CD.paintPath(null), '');
});

test('an inserted cell\'s lines are added; a deleted cell, or one left empty, has no lines', () => {
  const ins = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', edit_mode: 'insert', cell_type: 'code', new_source: 'y = 2\nz = 3' });
  assert.deepEqual(ins.change.rows.map((r) => r.k), ['+', '+']);
  assert.equal(ins.change.added, 2);
  assert.ok(!ins.change.whole, 'counted as lines added, "+2"');
  const del = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', edit_mode: 'delete' }, { content: 'Deleted cell c1' });
  assert.equal(del.change, undefined);
  const empty = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: '' }, { content: 'Updated cell c1 with ' });
  assert.equal(empty.change, undefined);
  assert.equal(vm.changeOf('NotebookEdit', { notebook_path: '/w/a.ipynb', new_source: 'x' }, 'opencode'), null, 'only on a Claude Code page');
});

test('a deleted cell\'s row says Deleted, an emptied one\'s Empty cell, once the call has ended', () => {
  assert.equal(NBR.head({ notebook_path: '/w/a.ipynb', cell_id: 'c1', edit_mode: 'delete' }).end, 'Deleted');
  assert.equal(NBR.head({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: '' }).end, 'Empty cell');
  assert.equal(NBR.head({ notebook_path: '/w/a.ipynb', cell_id: 'c1', new_source: 'x' }).end, '');
  assert.match(PAGE, /else if \(own && own\.notebook && own\.notebook\.end && item\.state === 'done'\) entry\.state\.textContent = own\.notebook\.end;/);
});

test('the notebook\'s name is a link before the extension has checked that the notebook exists', () => {
  assert.equal(FL.linksAlways('Claude Code', 'NotebookEdit'), true);
  assert.equal(FL.linksAlways('Codex', 'NotebookEdit'), false);
  assert.equal(FL.tipOf('Claude Code', 'NotebookEdit', { path: '/w/a.ipynb' }, false), '', 'with no hover, as the panel\'s');
});

test('the row shows no box of the call\'s raw input, nor the program\'s result message once the call went through', () => {
  assert.match(PAGE, /\n\s*if \(own && own\.notebook\) entry\.inBox\.hidden = true;\n/, 'no IN box under a NotebookEdit\'s row');
  assert.match(PAGE, /\n\s*if \(own && own\.notebook && item\.state === 'done'\) entry\.outBox\.hidden = true;\n/, 'no OUT box once it went through');
});

/* Just enough of a row for EF.paint(): its classes and a body with the result box and the change box. */
function fakeEntry() {
  const classes = new Set();
  const body = { children: [] };
  const box = (name) => { const b = { name, hidden: false, parentNode: body }; body.children.push(b); return b; };
  const diffBox = box('diff');
  const outBox = box('out');
  body.insertBefore = (n, before) => { body.children.splice(body.children.indexOf(n), 1); body.children.splice(body.children.indexOf(before), 0, n); };
  return { el: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } }, bodyBox: body, diffBox, outBox, classes };
}

test('a failed NotebookEdit keeps the cell\'s lines under its error', () => {
  const row = notebookRow({ notebook_path: '/w/bench/read.ipynb', cell_id: 'cell-1', new_source: 'plot(sizes)' }, { content: 'Notebook file does not exist.', isError: true });
  assert.equal(row.state, 'error');
  assert.ok(row.change && row.change.rows.length === 1, 'the cell kept as its change');
  assert.equal(EF.failedWord(row, 'Claude Code'), 'Failed');
  const entry = fakeEntry();
  EF.paint(entry, row, 'Claude Code');
  assert.equal(entry.diffBox.hidden, false, 'its lines shown');
  assert.deepEqual(entry.bodyBox.children.map((b) => b.name), ['out', 'diff'], 'the words above them');
  const same = fakeEntry();
  EF.paint(same, { kind: 'tool', name: 'Edit', state: 'error', result: 'No changes to make: old_string and new_string are exactly the same.', change: { kind: 'edit', rows: [{ k: ' ', t: 'x' }] } }, 'Claude Code');
  assert.equal(same.diffBox.hidden, true, 'an edit that changes nothing still shows no lines');
});

test('the page names a NotebookEdit\'s row from its head', () => {
  assert.match(PAGE, /if \(item\.name === 'NotebookEdit' && NBR\) \{ const h = NBR\.head\(item\.input\); return \{ name: h\.name, summary: h\.words, notebook: h \}; \}/);
});

/* ---------- a subagent's call of a kind other than the default ---------- */

const agentCall = (input, extra = {}) => ({ kind: 'tool', name: 'Agent', state: 'done', input: JSON.stringify(input), ...extra });

test('a subagent of a kind other than the default: "Explore agent"', () => {
  assert.equal(CLR.kindName(agentCall({ description: 'Find other slow readers', prompt: 'p', subagent_type: 'Explore' })), 'Explore\u00a0agent');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'Plan' })), 'Plan\u00a0agent');
  assert.equal(CLR.kindName({ kind: 'tool', name: 'Task', state: 'running', input: { subagent_type: 'code-reviewer' } }), 'code-reviewer\u00a0agent', 'a Task call too, whose input is an object');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'code-review-agent' })), 'code-review-agent', 'a kind that ends in "agent" not said twice');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'pkg:explorer.agent' })), 'pkg:explorer.agent');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'superagent' })), 'superagent\u00a0agent', 'as the panel: only a separate word "agent"');
});

test('the default kinds, and any name the panel would not show, leave the row "Agent"', () => {
  for (const t of ['general-purpose', 'General_Purpose', 'worker', 'fork', 'web-fetch', 'webfetch']) {
    assert.equal(CLR.kindName(agentCall({ subagent_type: t })), '', t);
  }
  for (const t of ['two words', '', 'x'.repeat(65), 'trailing-', '-leading', 42, null]) {
    assert.equal(CLR.kindName(agentCall({ subagent_type: t })), '', String(t));
  }
  assert.equal(CLR.kindName(agentCall({ description: 'd' })), '', 'no kind');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'Explore' }, { state: 'error' })), '', 'not a call that failed');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'Explore' }, { inputChanged: true })), '', 'nor one that ran with input other than its own');
  assert.equal(CLR.kindName({ kind: 'tool', name: 'Bash', input: '{"subagent_type":"Explore"}' }), '', 'only a subagent\'s call');
  assert.equal(CLR.kindName(agentCall({ subagent_type: 'x'.repeat(64) })), `${'x'.repeat(64)}\u00a0agent`, 'up to 64 characters');
});

test('chat.js names the row "<kind> agent" and puts a dot after the name when the call has a description', () => {
  assert.match(PAGE, /if \(\(item\.name === 'Agent' \|\| item\.name === 'Task'\) && CLR && NEW_LOOK\) \{\n\s*const kind = CLR\.kindName\(item\);\n\s*if \(kind\) return \{ name: kind, summary: String\(item\.summary \|\| ''\), agentKind: true \};/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('agent-kind', !!own && own\.agentKind === true && !asking\);/);
  assert.match(ROWS_CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row\.agent-kind > \.tool-head:has\(> \.tool-lead > \.tool-summary:not\(:empty\)\) \.tool-name::after \{\s*content: '\\00a0\\00b7' \/ '';/);
});

/* ---------- Open in editor on a NotebookEdit's row ---------- */

const WO = require('../../media/claude-write-open.js');
const { writeText } = require('../../src/host/write-text.js');

/* A fake button with the parts WO.paint() touches. */
function fakeButton() {
  const classes = new Set();
  const attrs = {};
  return { hidden: true, title: '', ownerDocument: null, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
    setAttribute: (k, v) => { attrs[k] = v; }, querySelector: () => null, attrs, classes };
}

test('a NotebookEdit\'s row has Open in editor, which opens the cell\'s new source titled "Notebook cell"', () => {
  const done = notebookRow({ notebook_path: '/w/bench/parse.ipynb', cell_id: 'cell-2', new_source: 'plot(times)\nshow()' }, { content: 'Updated cell cell-2 with plot(times)' });
  const button = fakeButton();
  assert.equal(WO.paint(button, done, { agent: 'Claude Code', wf: WF }), true);
  assert.equal(button.hidden, false, 'shown once the call went through, as on the panel\'s card');
  assert.equal(button.attrs['aria-label'], 'Open in editor');
  assert.deepEqual(writeText(done), { title: 'Notebook cell', text: 'plot(times)\nshow()' });
  const failed = notebookRow({ notebook_path: '/w/bench/read.ipynb', cell_id: 'cell-1', new_source: 'plot(sizes)' }, { content: 'Notebook file does not exist.', isError: true });
  assert.deepEqual(writeText(failed), { title: 'Notebook cell', text: 'plot(sizes)' }, 'a failed one too');
  assert.deepEqual(writeText({ ...done, input: '{"notebook_path":"/w/bench/parse.ipynb","new_sou' }), { title: 'Notebook cell', text: 'plot(times)\nshow()' }, 'with the call\'s input cut short, the button opens the lines the row shows');
  const deleted = notebookRow({ notebook_path: '/w/a.ipynb', cell_id: 'c1', edit_mode: 'delete' }, { content: 'Deleted cell c1' });
  assert.equal(writeText(deleted), null, 'a deleted cell has nothing to open');
  const write = { kind: 'tool', name: 'Edit', state: 'done', change: { kind: 'edit', rows: [{ k: '-', t: 'a' }, { k: '+', t: 'b' }] } };
  const other = fakeButton();
  WO.paint(other, write, { agent: 'Claude Code', wf: WF });
  assert.equal(other.hidden, true, 'an Edit row\'s button stays hidden here');
});
