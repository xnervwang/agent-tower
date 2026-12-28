// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Focus view's rows and words (media/focus-view.js) and their wiring in the page: the words of a turn's
 * folded row, matching the Claude Code panel both while a call runs and after the last one ends, for each kind of call
 * and for all three agents' tool names; the Collapse row and Run in background under the row; the working line's right end and the Focus
 * button's name; and a call's row staying hidden while it runs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FV = require('../../media/focus-view.js');
const { fakeEl, fakeDocument, fire } = require('./codex-fake-page');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

let n = 0;
const call = (name, more = {}) => ({ id: `c${++n}`, kind: 'tool', turn: 't1', name, state: 'done', at: 1000 + n, doneAt: 2000 + n, ...more });
const words = (calls, opts) => FV.lineWords(calls, opts).text;
const exitCode = (it) => /Exit code \d+/.test(String(it.result || ''));
/* A row's words with its no-break spaces as plain ones. */
const plain = (t) => t.replace(/\u00a0/g, ' ');

test('a running call is said as the panel says it while it runs, for each kind of call and each agent', () => {
  const cases = [
    ['Bash', 'Running a command…'], ['bash', 'Running a command…'], ['shell', 'Running a command…'], ['PowerShell', 'Running a command…'],
    ['Read', 'Reading a file…'], ['read', 'Reading a file…'],
    ['Edit', 'Editing a file…'], ['MultiEdit', 'Editing a file…'], ['apply_patch', 'Editing a file…'], ['Write', 'Writing a file…'],
    ['Grep', 'Searching code…'], ['Glob', 'Searching code…'], ['list', 'Searching code…'],
    ['WebSearch', 'Searching the web…'], ['websearch', 'Searching the web…'], ['WebFetch', 'Fetching a page…'], ['webfetch', 'Fetching a page…'],
    ['Task', 'Running an agent…'], ['Agent', 'Running an agent…'], ['task', 'Running an agent…'],
    ['EnterPlanMode', 'Entering plan mode…'], ['ExitPlanMode', 'Proposing a plan…'],
    ['TodoWrite', 'Update todos…'], ['todowrite', 'Update todos…'],
    ['Skill', 'Running Skill…'], ['TaskCreate', 'Running Task create…'], ['mcp__docs_server__search', 'Running search (Docs Server)…'],
  ];
  for (const [name, said] of cases) assert.equal(FV.liveWords({ name }), said, name);
  assert.equal(FV.liveWords({ name: 'srv_find', mcp: { server: 'srv', tool: 'find', serverTitle: 'Server' } }), 'Running find (Server)…', "an MCP call named by Codex's titles");
  assert.equal(FV.liveWords({ name: 'shell', actions: [{ type: 'read', path: 'a' }] }), 'Reading a file…', 'a command Codex read as reading a file');
  assert.equal(FV.liveWords({ name: 'shell', actions: [{ type: 'search' }, { type: 'listFiles' }] }), 'Searching code…', 'and as searching');
});

test('while a call runs the row says what it does, and the number of calls once there are others', () => {
  assert.equal(words([call('Bash', { state: 'running' })]), 'Running a command…', 'one call running: nothing after it');
  assert.equal(words([call('Read'), call('Bash', { state: 'running' })]), 'Running a command… 2 tool calls');
  assert.equal(words([call('Grep', { state: 'error' }), call('Read'), call('Task', { state: 'running' })]), 'Running an agent… 3 tool calls · 1 failed');
  const two = [call('Read', { state: 'running', at: 5000 }), call('Bash', { state: 'running', at: 6000 })];
  assert.equal(words(two), 'Running a command… 2 tool calls', 'the one started last');
  assert.equal(words([call('Bash', { state: 'running', permissionItem: 'p1' })]), 'Waiting for permission…');
  assert.equal(words([call('ExitPlanMode', { state: 'running', permissionItem: 'p1' })]), 'Waiting for your review…', 'a plan alone waiting');
  assert.equal(words([call('AskUserQuestion', { state: 'running', questionItem: 'q1' })]), 'Waiting for your answer…');
  const w = FV.lineWords([call('Bash', { state: 'running' })]);
  assert.deepEqual([w.state, w.waiting, w.live, w.rest, w.collapse], ['running', false, 'Running a command…', '', 'Collapse 1 tool call']);
  assert.equal(FV.lineWords([call('Bash', { state: 'running', permissionItem: 'p1' })]).waiting, true, 'a wait has the grey dot');
});

test('once none runs the row says what the calls did, as the panel words its folded row', () => {
  assert.equal(words([call('Bash')]), 'Ran a command', 'where the panel writes "Ran a command"');
  assert.equal(words([call('Bash'), call('bash'), call('shell')]), 'Ran 3 commands');
  assert.equal(words([call('Read', { file: { path: '/p/a.js' } }), call('Read', { file: { path: '/p/b.js' } }), call('Read', { file: { path: '/p/a.js' } })]), 'Read 2 files', 'a file read twice is one file');
  assert.equal(words([call('Grep'), call('Glob')]), 'Searched code');
  assert.equal(words([call('WebSearch')]), 'Searched the web');
  assert.equal(words([call('WebFetch', { input: '{"url":"https://a.example"}' }), call('WebFetch', { input: '{"url":"https://b.example"}' })]), 'Fetched 2 pages');
  assert.equal(words([call('WebFetch', { fetched: false })]), 'Tried to fetch a page', 'a page it did not get');
  assert.equal(words([call('Task')]), 'Ran an agent');
  assert.equal(words([call('Task'), call('Agent')]), 'Ran 2 agents');
  assert.equal(words([call('AskUserQuestion')]), 'Asked a question');
  assert.equal(words([call('AskUserQuestion', { questionCount: 2 })]), 'Asked 2 questions', 'one call that asks two questions asks two, as the panel counts them');
  assert.equal(words([call('Bash'), call('AskUserQuestion', { questionCount: 2 }), call('Bash')]), 'Ran 2 commands, asked 2 questions');
  assert.equal(words([call('ExitPlanMode')]), 'Proposed a plan');
  assert.equal(words([call('EnterPlanMode')]), 'Entered plan mode');
  assert.equal(words([call('Skill'), call('Skill')]), 'Used a tool', 'tools are counted by name');
  assert.equal(words([call('Read', { file: { path: 'a' } }), call('Bash')]), 'Read a file, ran a command', 'in the panel\'s order, joined with commas, the first capitalised');
});

test("an edit says the lines it added and removed, a write that made its file created it, and Claude Code's plan file is left out", () => {
  const edit = (p, added, removed) => call('Edit', { file: { path: p }, change: { kind: 'edit', path: p, rows: [], added, removed } });
  assert.equal(words([edit('a', 3, 1)]), 'Edited a file +3 −1');
  assert.equal(words([edit('a', 3, 1), edit('b', 2, 0)]), 'Edited 2 files +5 −1');
  assert.equal(words([edit('a', 0, 4)]), 'Edited a file −4', 'no +0');
  const w = FV.lineWords([edit('a', 3, 1)]);
  assert.deepEqual(w.lines, { added: 3, removed: 1, spoken: '3 lines added, 1 removed' });
  assert.equal(w.collapse, 'Collapse edited a file, 3 lines added, 1 removed');
  const made = call('Write', { file: { path: 'n' }, result: 'File created successfully at: n', change: { kind: 'write', path: 'n', rows: [{ k: '+', t: 'x' }, { k: '+', t: 'y' }] } });
  assert.equal(words([made]), 'Created a file +2', 'counted from its rows');
  assert.equal(words([made, edit('n', 1, 1)]), 'Created a file +3 −1', 'a file the turn made and then edited was created');
  assert.equal(words([call('Write', { file: { path: 'o' }, result: 'The file o has been updated.' })]), 'Edited a file', 'a write over a file is an edit');
  /* OpenCode's write says the same words for a file it made and one it wrote over; its engine marks the one it made. */
  const ocMade = call('write', { file: { path: 'src/export.js' }, result: 'Wrote file successfully.', display: { created: true }, change: { kind: 'write', path: 'src/export.js', rows: [{ k: '+', t: 'x' }] } });
  assert.equal(words([call('bash'), ocMade]), 'Ran a command, created a file +1', "OpenCode's write of a file that was not there created it");
  assert.equal(words([call('write', { file: { path: 'o' }, result: 'Wrote file successfully.' })]), 'Edited a file', "and one over a file is an edit");
  assert.equal(words([call('apply_patch', { file: { path: 'q' }, change: { kind: 'patch', path: 'q', rows: [], added: 2, removed: 2 } })]), 'Edited a file +2 −2', "Codex's patch");
  assert.equal(words([call('Write', { file: { path: '/h/.claude/plans/p.md' } })]), '1 tool call', 'the plan file is no edit the row counts');
  assert.equal(words([edit('a', 1, 0), call('Task')]), 'Ran an agent, edited a file', 'with an agent the lines are not known');
});

test('past four kinds the three first in rank are named and the rest counted as tools used', () => {
  const calls = [call('Read', { file: { path: 'a' } }), call('Grep'), call('WebSearch'), call('WebFetch', { input: '{"url":"u"}' }), call('Bash'), call('mcp__x__y')];
  assert.equal(words(calls), 'Read a file, searched code, ran a command, used 3 tools');
  assert.equal(words([call('Read', { file: { path: 'a' } }), call('Grep'), call('Bash'), call('Task')]), 'Read a file, searched code, ran a command, ran an agent', 'four are all named');
});

test('failures, declines and stops follow the words; a call that did not get through is a try', () => {
  assert.equal(words([call('Bash', { state: 'error', result: 'Exit code 2' })], { exitCode }), 'Ran a command · failed', 'a command that ran and failed: the word alone');
  assert.equal(words([call('Bash', { state: 'error', result: 'Exit code 2' }), call('Bash')], { exitCode }), 'Ran 2 commands · 1 failed');
  assert.equal(words([call('Bash', { state: 'error', result: 'not found' })], { exitCode }), 'Tried to run a command · failed');
  assert.equal(words([call('Read', { state: 'error', file: { path: 'a' } })]), 'Tried to read a file · failed');
  assert.equal(words([call('Grep', { state: 'error' })]), '1 tool call · 1 failed', 'a kind with no try leaves the count');
  assert.equal(words([call('Edit', { state: 'error', outcome: 'declined', file: { path: 'a' } })]), 'Tried to edit a file · declined');
  assert.equal(words([call('Edit', { state: 'error', file: { path: 'a' }, result: 'no' })], { declined: () => true }), 'Tried to edit a file · declined', 'as the page reads a decline');
  assert.equal(words([call('ExitPlanMode', { state: 'error', outcome: 'declined' })]), 'Proposed a plan · declined', 'a plan you turned down was proposed');
  assert.equal(words([call('Bash', { state: 'aborted' })]), 'Tried to run a command · stopped', 'a command you stopped reads as tried');
  assert.equal(FV.lineWords([call('Bash', { state: 'error', result: 'Exit code 2' })], { exitCode }).state, 'error');
  assert.equal(FV.lineWords([call('Edit', { state: 'error', outcome: 'declined' })]).state, 'done', 'a decline is not a failure');
  assert.equal(FV.lineWords([call('Bash', { state: 'error', result: 'Exit code 2' })], { exitCode }).collapse, 'Collapse ran a command · failed');
  assert.equal(words([call('TodoWrite')]), '1 tool call', 'a todo list says nothing of its own');
  assert.equal(words([]), '0 tool calls');
});

test("the right end of the working line names the running call and when it started, or the last call when none runs", () => {
  const dur = (ms) => `${Math.round(ms / 1000)}s`;
  const clock = (ms) => `t${ms}`;
  assert.deepEqual(FV.clockWords([call('Bash', { state: 'running', at: 4000 })], 1000, 14000, dur, clock), { long: 'Bash running for 10s (since t4000)', short: 'Bash 10s' });
  assert.deepEqual(FV.clockWords([call('Read', { state: 'running', at: 2000 }), call('Bash', { state: 'running', at: 4000 })], 1000, 14000, dur, clock),
    { long: '2 tools running for 12s (since t2000)', short: '2 tools 12s' }, 'from the oldest');
  assert.deepEqual(FV.clockWords([call('Read', { at: 2000, doneAt: 3000 }), call('Bash', { at: 4000, doneAt: 9000 })], 1000, 14000, dur, clock),
    { long: 'last tool Bash finished 5s ago (t9000)', short: 'last tool 5s ago' });
  assert.deepEqual(FV.clockWords([], 2000, 14000, dur, clock), { long: 'no tool call yet this turn (12s since your message)', short: 'no tool yet' });
  assert.deepEqual(FV.clockWords([call('shell', { state: 'running', at: 4000 })], 1000, 4000, () => '', clock, () => 'exec'), { long: 'exec running for 0s (since t4000)', short: 'exec 0s' }, "with the page's name for it");
});

test("the Focus button's name and hover", () => {
  assert.equal(FV.buttonLabel(false, false), 'Showing thinking and tool calls - click for Focus view: your messages and every reply, tool calls folded');
  assert.equal(FV.buttonLabel(true, false), 'Focus view is on: your messages and every reply, tool calls folded - click to show thinking and tool calls');
  assert.equal(FV.buttonLabel(true, true), 'Focus view is on, with tool calls you opened - click to fold them again');
  assert.match(PAGE, /const label = FV \? FV\.buttonLabel\(view\.focus, opened\) : 'Focus view';\n\s*if \(focusBtn\.title !== label\) \{ focusBtn\.title = label; focusBtn\.setAttribute\('aria-label', label\); \}/, 'its hover and its name');
});

/* A log of a turn as the page draws it, the rows Focus view hides and an entry() over them. */
function stand() {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const items = {
    u: { id: 'u', kind: 'user', turn: 't1' },
    a: { id: 'a', kind: 'tool', turn: 't1', toolId: 'ta', name: 'Read', state: 'done', at: 1, doneAt: 2, file: { path: 'x' } },
    b: { id: 'b', kind: 'tool', turn: 't1', toolId: 'tb', name: 'Bash', state: 'running', at: 3, movable: true },
    r: { id: 'r', kind: 'text', turn: 't1' },
  };
  const rows = {};
  for (const id of Object.keys(items)) { rows[id] = { el: fakeEl('div'), item: items[id] }; rows[id].el.className = `row-${id}`; log.append(rows[id].el); }
  const open = new Set();
  const posted = [];
  const toggled = [];
  const lines = FV.rows({
    doc, entry: (id) => rows[id] || null, isOpen: (turn) => open.has(turn), toggle: (turn) => toggled.push(turn), post: (m) => posted.push(m),
  });
  const map = () => new Map([['t1', { before: 'a', last: 'b', ids: ['a', 'b'] }]]);
  const order = () => log.children.map((c) => c.className.split(' ')[0]);
  return { doc, log, rows, items, open, posted, toggled, lines, map, order };
}

test("the row goes in front of the turn's first hidden row, with Run in background under it while a call that can move runs", () => {
  const s = stand();
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'focus-bg', 'row-a', 'row-b', 'row-r']);
  const line = s.log.children[1];
  let moved = 0;
  for (const node of [line, s.log.children[2]]) { const was = node.remove.bind(node); node.remove = () => { moved += 1; was(); }; }
  s.lines.place(s.map());
  assert.equal(moved, 0, 'placed again where it is, it is not taken out');
  assert.equal(line.textContent, 'Running a command…2 tool calls');
  assert.match(line.className, /^focus-line tl state-running live$/);
  assert.equal(line.getAttribute('role'), 'button');
  assert.equal(line.getAttribute('aria-expanded'), 'false');
  assert.equal(line.title, '', 'no hover of its own, as the panel\'s row has none');
  const bg = s.log.children[2];
  assert.equal(bg.hidden, false);
  const btn = bg.children.find((c) => c.className === 'focus-bg-btn');
  assert.equal(btn.textContent, 'Run in background');
  btn.click();
  assert.deepEqual(s.posted, [{ type: 'runInBackground', toolId: 'tb', from: 'focus' }]);
  assert.deepEqual([btn.getAttribute('aria-disabled'), btn.disabled], ['true', false], 'once, until the call moves: busy, and still able to hold the focus');
  btn.click();
  assert.equal(s.posted.length, 1);
  s.rows.b.item = { ...s.items.b, state: 'done', doneAt: 9, movable: undefined };
  s.lines.paint('t1');
  assert.equal(bg.hidden, true, 'gone once the call no longer runs');
  assert.equal(btn.getAttribute('aria-disabled'), null);
  assert.equal(plain(line.textContent), 'Read a file, ran a command');
  assert.ok(line.textContent.includes('Read\u00a0a\u00a0file, '), 'a phrase does not break across lines');
  assert.match(line.className, /^focus-line tl state-done$/);
  fire(line, 'click');
  fire(line, 'keydown', { key: 'Enter' });
  fire(line, 'keydown', { key: 'x' });
  assert.deepEqual(s.toggled, ['t1', 't1'], 'a click, Enter or Space opens or folds the turn');
});

test('an opened turn has a Collapse row after its last hidden row, named for what it folds, and no Run in background', () => {
  const s = stand();
  s.open.add('t1');
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'focus-bg', 'row-a', 'row-b', 'focus-end', 'row-r']);
  const line = s.log.children[1];
  assert.equal(line.getAttribute('aria-expanded'), 'true');
  assert.match(line.className, / open/);
  assert.equal(s.log.children[2].hidden, true);
  const end = s.log.children[5];
  assert.equal(end.textContent, 'Collapse');
  assert.equal(end.getAttribute('role'), 'button');
  assert.equal(end.getAttribute('aria-expanded'), 'true');
  assert.equal(end.getAttribute('aria-label'), 'Collapse 2 tool calls', 'while a call runs, the count');
  s.rows.b.item = { ...s.items.b, state: 'done', doneAt: 9 };
  s.lines.paint('t1');
  assert.equal(end.getAttribute('aria-label'), 'Collapse read a file, ran a command');
  fire(end, 'keydown', { key: ' ' });
  assert.deepEqual(s.toggled, ['t1']);
  s.open.clear();
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'focus-bg', 'row-a', 'row-b', 'row-r'], 'folded again, the Collapse row goes');
  s.lines.place(new Map());
  assert.deepEqual(s.order(), ['row-u', 'row-a', 'row-b', 'row-r'], 'a turn with no line loses its rows');
  s.lines.place(s.map());
  s.lines.clear();
  assert.deepEqual(s.order(), ['row-u', 'row-a', 'row-b', 'row-r']);
});

test('the words of a finished row keep a phrase on one line and mark a failure and the lines an edit changed', () => {
  const s = stand();
  s.rows.a.item = { ...s.items.a, name: 'Edit', change: { added: 3, removed: 1 } };
  s.rows.b.item = { ...s.items.b, state: 'error', result: 'Exit code 1', movable: undefined };
  const lines = FV.rows({ doc: s.doc, entry: (id) => s.rows[id], isOpen: () => false, toggle() {}, post() {}, exitCode });
  lines.place(s.map());
  const label = s.log.children[1].children[0];
  assert.equal(plain(label.textContent), 'Ran a command, edited a file +3 −1 · 1 failed');
  const marks = label.children.filter((c) => c.tagName === 'I');
  assert.deepEqual(marks.map((c) => c.className), ['focus-lines', 'focus-state failed']);
  assert.equal(marks[0].getAttribute('role'), 'img');
  assert.equal(marks[0].getAttribute('aria-label'), ', 3 lines added, 1 removed');
  assert.deepEqual(marks[0].children.map((c) => c.className), ['focus-added', 'focus-removed']);
});

test("the working line's right end takes the long words where they fit, else the short, else none", () => {
  const span = (w) => ({ hidden: true, offsetWidth: w });
  const box = { hidden: true };
  const long = span(200);
  const short = span(60);
  FV.fitClock(box, long, short, 300, 600);
  assert.deepEqual([box.hidden, long.hidden, short.hidden], [false, false, true]);
  FV.fitClock(box, long, short, 450, 600);
  assert.deepEqual([box.hidden, long.hidden, short.hidden], [false, true, false]);
  FV.fitClock(box, long, short, 580, 600);
  assert.equal(box.hidden, true, 'not over the words');
});

test("a call's row stays hidden in Focus view when it is drawn again while it runs", () => {
  assert.match(PAGE, /markSubOut\(entry\);\n\s*markFocusOut\(entry\);/, 'every drawing of a row, which sets its class names again');
  assert.match(PAGE, /function markFocusOut\(e\) \{\n\s*if \(!focusMarked \|\| !e\.item\) return;\n\s*const hides = \(e\.item\.kind === 'tool' \|\| \(e\.item\.kind === 'reasoning' && \(!!FF \|\| !P\.thoughtSaid\(e\.item\)\)\) \|\| \(!!focusOut && focusOut\.has\(e\.item\.id\)\)\)\n\s*&& !\(\(e\.item\.narration === true \|\| e\.item\.besideWords === true\) && P\.thoughtSaid\(e\.item\)\);\n\s*const out = hides && !focusOpen\.has\(focusRunKey\(e\)\);/, 'a new call is hidden from the first time it is drawn');
  assert.match(PAGE, /function focusRunKey\(e\) \{\n\s*const key = focusRunOf\.get\(e\.item\.id\);\n\s*if \(key !== undefined\) return key;\n\s*const prev = ordered\[ordered\.length - 1\] === e \? ordered\[ordered\.length - 2\] : null;\n\s*return prev && prev\.item && prev\.item\.turn === e\.item\.turn \? focusRunOf\.get\(prev\.item\.id\) : undefined;/, 'in the run of the row drawn just before it');
  const P = require('../../media/chat.js');
  const items = [{ id: 'u', kind: 'user', turn: 't' }, { id: 'k', kind: 'reasoning', turn: 't' }, { id: 'c', kind: 'tool', turn: 't', state: 'running' }, { id: 'x', kind: 'text', turn: 't' }];
  const hidden = P.focusHidden(items);
  assert.ok(hidden.has('k') && hidden.has('c'), 'as Focus view hides every call and thought');
  assert.match(PAGE, /focusOut = out;\n\s*placeFocusLines\(out\);/, 'from the set the rail last worked out');
  assert.match(PAGE, /if \(view\.focus && item\.kind === 'tool' && item\.turn != null\) focusLineOf\.paint\(focusRunKey\(entry\)\);/, "and its run's row is repainted");
});

test('the page loads the words before chat.js and draws them in its log, working line and button', () => {
  assert.ok(pageAt('focus-view.js') > 0 && pageAt('focus-view.js') < pageAt('chat.js'));
  assert.match(PAGE, /const focusLineOf = FV \? FV\.rows\(\{/);
  assert.match(PAGE, /post: \(m\) => api\.postMessage\(m\),/, 'Run in background sends what the call row sends');
  assert.match(PAGE, /function placeFocusLines\(out\) \{\n\s*const items = out \? ordered\.map\(\(e\) => e\.item\) : null;\n\s*const lines = !out \? new Map\(\) : FF \? FF\.lines\(items, out, \{ busy: !!head && head\.status !== 'idle', thoughtMs: foldThoughtMs \}\) : P\.focusLines\(items, out\);\n\s*focusLinesNow = lines;\n\s*if \(!out\) focusOpen\.clear\(\);\n\s*focusRuns\(lines\);\n\s*paintFocusAgents\(lines, !!out\);\n\s*focusLineOf\.place\(lines\);/);
  assert.match(PAGE, /paintWorking\(lead, \[P\.workedWords\(worked\.ms\), thinking\]\.filter\(Boolean\)\.join\(' · '\), tail\);\n\s*paintFocusClock\(right\);/);
  assert.match(PAGE, /FV\.fitClock\(c\.end, c\.long, c\.short, words\.right \+ 12, statusEl\.getBoundingClientRect\(\)\.right - 8\);/);
  assert.doesNotMatch(PAGE, /focusDoing|focusLineWords/, 'the call is no longer written after the working line\'s words');
});

test('the styles: Run in background framed at the right with no dot, the right end small and grey at the line\'s edge', () => {
  const rule = (selector) => {
    const at = CSS.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, selector);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  assert.match(rule('.focus-bg, .tool-bg-line'), /align-items: flex-end;/);
  assert.match(rule('.focus-bg::before'), /display: none;/);
  assert.match(rule('.focus-bg-btn, .tool-bg-line > .tool-bg'), /border: 1px solid var\(--at-hairline-strong, var\(--vscode-widget-border\)\);/);
  assert.match(rule('.focus-bg-btn, .tool-bg-line > .tool-bg'), /min-height: 24px;/);
  assert.match(rule('.focus-bg-note'), /align-self: stretch;/, 'the note on why it did not move sits above the button, from the line\'s left');
  const end = rule('body #status.working .tool-clock.focus-clock');
  assert.match(end, /margin-left: auto;/);
  assert.match(end, /font-size: 11px;/);
  assert.match(end, /color: var\(--vscode-descriptionForeground, var\(--muted\)\);/);
  assert.match(rule('.focus-state.failed'), /color: var\(--vscode-errorForeground\);/);
  assert.match(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .focus-line.state-running:not(.waiting)::before'), /background: var\(--cc-mark\);/,
    "on a Claude Code page a running line's dot is a running call's");
});

test("Focus view turned on or off while the log follows its end leaves it at its end, as the panel's does", () => {
  assert.match(PAGE, /function keepingEnd\(fn\) \{\n\s*const was = stick;\n\s*fn\(\);\n\s*if \(was\) \{ stick = true; scrollEnd\(\); scheduleEnd\(\); \}\n\s*\}/, 'a log at its end is put back there once the rows have folded or opened');
  const ways = PAGE.match(/keepingEnd\(\(\) => renderSide\(\)\);/g) || [];
  assert.equal(ways.length, 3, 'by its button, by its key or another page (the view the extension sends) and by setFocusView');
});
