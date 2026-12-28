// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's rows of the subagents that run on a Claude Code page (media/claude-focus-agents.js), as the Claude Code
 * panel's new look draws them under the row of each run of folded calls: which subagents go under which run, a row's
 * words and numbers, the "+N more agents" row past four, the rows on the page, and media/focus-view.js putting them
 * between a run's row and its Run in background row. The subagents and calls are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CFA = require('../../media/claude-focus-agents.js');
const FV = require('../../media/focus-view.js');
const SP = require('../../media/claude-subagent-progress.js');
const TN = require('../../media/claude-tool-names.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-focus-agents.css'), 'utf8');
const FILES = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'page-files.js'), 'utf8');
const short = (p) => SP.stepWords(p.step, p.tool, true, TN) || SP.recent(p, TN);

const sub = (id, more = {}) => ({ key: `subagent:0:${id}`, kind: 'subagent', id, title: `Task ${id}`, startMs: 1000, ...more });

test('each running subagent goes under the run that holds its call, in the order of the calls, the rest after the log', () => {
  const lines = new Map([['r1', { ids: ['a', 'x', 'b'] }], ['r2', { ids: ['c'] }]]);
  const subs = [sub('s3', { startMs: 900 }), sub('s1'), sub('s2'), sub('s4', { startMs: 500 }), sub('s5', { ended: true }), sub('s6', { startMs: 100 })];
  const byCall = { a: subs[1], b: subs[2], c: subs[0], x: null };
  const g = CFA.group(lines, subs, (id) => byCall[id] || null);
  assert.deepEqual([...g.byRun.keys()], ['r1', 'r2']);
  assert.deepEqual(g.byRun.get('r1').map((s) => s.id), ['s1', 's2'], 'the order of the calls in the run');
  assert.deepEqual(g.byRun.get('r2').map((s) => s.id), ['s3'], 'the last run has its own subagent alone');
  assert.deepEqual(g.tail.map((s) => s.id), ['s6', 's4'], 'a subagent whose call is in no run goes after the log, the oldest first, under no run that did not start it');
  assert.ok(![...g.byRun.values(), g.tail].some((list) => list.some((s) => s.id === 's5')), 'one that ended has no row');
  const elsewhere = CFA.group(new Map([['r1', { ids: ['a'] }]]), [sub('s7')], () => null);
  assert.deepEqual([[...elsewhere.byRun.keys()], elsewhere.tail.map((s) => s.id)], [[], ['s7']], 'nor under the only run, which did not start it');
  const none = CFA.group(new Map(), subs, () => null);
  assert.deepEqual(none.tail.map((s) => s.id), ['s6', 's4', 's3', 's1', 's2'], 'with no run, after the log, the oldest first');
  assert.equal(CFA.group(lines, [sub('s5', { ended: true })], () => null).byRun.size, 0);
});

test("a row shows the title, then after a colon the summary or else the latest step shortened, and nothing after the colon that repeats the title", () => {
  assert.equal(CFA.label(sub('a', { title: 'Look over the docs' }), short), 'Look over the docs', 'before any progress');
  assert.equal(CFA.label(sub('a', { title: 'Look over the docs', progress: { step: 'Reading docs/guide.md', tool: 'Read', toolUses: 1 } }), short),
    'Look over the docs: Reading docs/guide.md');
  assert.equal(CFA.label(sub('a', { title: 'Run it', progress: { step: 'Running npm test', tool: 'Bash' } }), short), 'Run it: npm test', 'a command shortened, without "Running"');
  assert.equal(CFA.label(sub('a', { title: 'Check', progress: { step: 'Running x', tool: 'Bash', summary: 'Comparing the tags' } }), short), 'Check: Comparing the tags', 'its summary first');
  assert.equal(CFA.label(sub('a', { title: 'Same', progress: { summary: 'Same' } }), short), 'Same', 'a summary equal to the title is not repeated');
});

test("a row shows its tokens and tool calls once tokens are counted, then its running time, in the panel's format", () => {
  assert.deepEqual(CFA.numbers(sub('a'), 10000), { tokens: '', tools: '', time: '9s' });
  assert.deepEqual(CFA.numbers(sub('a', { tokens: 1234, progress: { toolUses: 1 } }), 10000), { tokens: '1.2k tokens', tools: '1 tool', time: '9s' });
  assert.deepEqual(CFA.numbers(sub('a', { tokens: 900 }), 10000), { tokens: '900 tokens', tools: '0 tools', time: '9s' });
  assert.deepEqual(CFA.numbers(sub('a', { progress: { toolUses: 4 } }), 10000), { tokens: '', tools: '', time: '9s' }, 'calls alone, before tokens, are not written');
  assert.deepEqual(['1.0M', '21.5k', '999'], [CFA.tokenWords(1e6), CFA.tokenWords(21500), CFA.tokenWords(999)]);
  assert.deepEqual([CFA.took(0), CFA.took(59999), CFA.took(125000), CFA.took(3600000), CFA.took(4380000)], ['0s', '59s', '2m 5s', '1h 0m', '1h 13m']);
  assert.equal(CFA.numbers(sub('a', { startMs: 0 }), 10000).time, '0s', 'no start, no time run');
});

test('past four under a run: the first three, and one row for the rest with their numbers added up', () => {
  const five = [1, 2, 3, 4, 5].map((n) => sub(`s${n}`));
  assert.deepEqual(CFA.split(five.slice(0, 4)).more, [], 'four keep a row each');
  const { shown, more } = CFA.split(five);
  assert.deepEqual([shown.map((s) => s.id), more.map((s) => s.id)], [['s1', 's2', 's3'], ['s4', 's5']]);
  assert.equal(CFA.moreLabel(2), '+2 more agents');
  more[0].tokens = 900; more[0].progress = { toolUses: 1 };
  assert.deepEqual(CFA.moreNumbers(more, 10000), { tokens: '900 tokens', tools: '1 tool', time: '18s combined' });
  assert.deepEqual(CFA.moreNumbers([sub('a'), sub('b')], 10000), { tokens: '', tools: '', time: '18s combined' }, 'no tokens counted: the time alone');
});

/* The rows on a page of fake elements. */
function page(subs, lines, waits = () => false) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  let at = 10000;
  const R = CFA.rows({ doc, step: short, waits, now: () => at });
  const paint = (byCall) => R.paint(CFA.group(lines, subs, (id) => byCall[id] || null));
  return { R, paint, tick: (ms) => { at = ms; R.tick(); } };
}
const shown = (e) => !e.hidden;
const said = (row) => row.children.map((c) => (c.className === 'focus-sub-numbers' ? c.children.filter(shown).map((x) => x.children.length ? x.children.filter(shown).map((y) => y.textContent).join('') : x.textContent).join('') : c.textContent));

test('on the page each row shows its words and numbers, adds Needs input while a request waits, keeps counting the time, and goes away once the subagent ends', () => {
  const subs = [sub('s1', { title: 'Look over the docs', tokens: 1234, progress: { step: 'Reading docs/guide.md', tool: 'Read', toolUses: 1 } }), sub('s2', { title: 'Read the tests' })];
  const lines = new Map([['r1', { ids: ['a', 'b'] }]]);
  const p = page(subs, lines, (s) => s.id === 's2');
  try {
    p.paint({ a: subs[0], b: subs[1] });
    const rows = p.R.under('r1');
    assert.equal(rows.length, 2);
    assert.match(rows[0].className, /^focus-sub$/, 'no step of the timeline (chat.js markLines passes it by)');
    assert.deepEqual(said(rows[0]), ['Look over the docs: Reading docs/guide.md', '1.2k tokens · 1 tool · 9s']);
    assert.deepEqual(said(rows[1]), ['Read the tests', '9s · Needs input'], 'a request that waits: Needs input after the time');
    assert.equal(rows[1].getAttribute('data-waiting'), '');
    assert.ok(rows[1].classList.contains('waiting'));
    assert.equal(rows[0].getAttribute('role'), null, 'no button: the row cannot be clicked');
    p.tick(75000);
    assert.equal(said(rows[0])[1], '1.2k tokens · 1 tool · 1m 14s', 'the time keeps going up');
    subs[1].ended = true;
    p.paint({ a: subs[0], b: subs[1] });
    assert.deepEqual(p.R.under('r1'), [rows[0]], 'the same row kept for the one still running');
  } finally { p.R.clear(); }
});

test('past four the page draws three rows and a "+N more agents" row, and with no run the rows go after the log', () => {
  const subs = [1, 2, 3, 4, 5].map((n) => sub(`s${n}`));
  const lines = new Map([['r1', { ids: ['c1', 'c2', 'c3', 'c4', 'c5'] }]]);
  const p = page(subs, lines);
  try {
    p.paint(Object.fromEntries(subs.map((s, i) => [`c${i + 1}`, s])));
    const rows = p.R.under('r1');
    assert.deepEqual(rows.map((r) => said(r)[0]), ['Task s1', 'Task s2', 'Task s3', '+2 more agents']);
    assert.equal(said(rows[3])[1], '18s combined');
    assert.ok(rows[3].classList.contains('focus-sub-more'));
    assert.deepEqual(p.R.tail(), []);
    p.R.paint(CFA.group(new Map(), subs.slice(0, 2), () => null));
    assert.deepEqual(p.R.under('r1'), []);
    assert.deepEqual(p.R.tail().map((r) => said(r)[0]), ['Task s1', 'Task s2']);
  } finally { p.R.clear(); }
});

/* A log of one turn as the page draws it, with Focus view's rows (media/focus-view.js rows()) and a page's own rows
   under each run's row. */
function stand(under) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const items = {
    u: { id: 'u', kind: 'user', turn: 't1' },
    a: { id: 'a', kind: 'tool', turn: 't1', toolId: 'ta', name: 'Agent', state: 'running', at: 1, movable: true },
    r: { id: 'r', kind: 'text', turn: 't1' },
  };
  const rows = {};
  for (const id of Object.keys(items)) { rows[id] = { el: fakeEl('div'), item: items[id] }; rows[id].el.className = `row-${id}`; log.append(rows[id].el); }
  const open = new Set();
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: (k) => open.has(k), toggle() {}, post() {}, under });
  const order = () => log.children.map((c) => c.className.split(' ')[0]);
  return { log, lines, open, order, map: () => new Map([['t1', { before: 'a', last: 'a', ids: ['a'] }]]) };
}

test("Focus view puts a page's own rows between a run's row and its Run in background row, folded or open, and takes out those it no longer names", () => {
  const mine = [fakeEl('div'), fakeEl('div')];
  mine[0].className = 'sub-1';
  mine[1].className = 'sub-2';
  let named = mine;
  const s = stand(() => named);
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'sub-1', 'sub-2', 'focus-bg', 'row-a', 'row-r']);
  let moved = 0;
  for (const node of mine) { const was = node.remove.bind(node); node.remove = () => { moved += 1; was(); }; }
  s.lines.place(s.map());
  assert.equal(moved, 0, 'rows that are already in place are left there');
  s.open.add('t1');
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'sub-1', 'sub-2', 'focus-bg', 'row-a', 'focus-end', 'row-r'], 'open, they stay under the row');
  named = [mine[1]];
  s.lines.place(s.map());
  assert.deepEqual(s.order(), ['row-u', 'focus-line', 'sub-2', 'focus-bg', 'row-a', 'focus-end', 'row-r'], 'a row Focus view stops listing is removed');
  s.lines.place(new Map());
  assert.deepEqual(s.order(), ['row-u', 'row-a', 'row-r'], 'with the run gone, its rows go with it');
  const plain = stand(null);
  plain.lines.place(plain.map());
  assert.deepEqual(plain.order(), ['row-u', 'focus-line', 'focus-bg', 'row-a', 'row-r'], 'a page with no rows of its own, such as a Codex or OpenCode page, keeps its usual order');
});

test('the page draws them on a Claude Code page only, from the agent map, before the runs\' rows are placed', () => {
  assert.match(PAGE, /const CFA = SPROG && window\.ClaudeFocusAgents \? window\.ClaudeFocusAgents : null;/, 'SPROG is there on a Claude Code page only');
  assert.match(PAGE, /under: focusAgents \? \(key\) => focusAgents\.under\(key\) : null,/);
  assert.match(PAGE, /focusRuns\(lines\);\n\s*paintFocusAgents\(lines, !!out\);\n\s*focusLineOf\.place\(lines\);/);
  assert.match(PAGE, /if \(!on\) \{ focusAgents\.clear\(\); return; \}/, 'none once Focus view is off');
  assert.match(PAGE, /return it && it\.kind === 'tool' \? byId\.get\(String\(\(it\.child && it\.child\.childId\) \|\| it\.toolId \|\| ''\)\) \|\| null : null;/, 'a call finds its subagent as its row does');
  assert.match(PAGE, /if \(focusAgents && view\.focus\) scheduleSide\(\);/, 'drawn again as the map changes');
  assert.match(PAGE, /waits: \(s\) => childWaits\(String\(s\.id \|\| ''\)\)/, 'a subagent waits while a request of its own is open');
  assert.ok(FILES.indexOf("['media', 'claude-focus-agents.js']") > 0 && FILES.indexOf("['media', 'claude-focus-agents.js']") < FILES.indexOf("['media', 'kit.js']"), 'loaded before kit.js and chat.js');
  assert.ok(FILES.indexOf("['media', 'claude-focus-agents.css']") > FILES.indexOf("['media', 'chat.css']"), 'its styles after chat.css');
});

test('the styles: on a Claude Code page, set in from the run\'s row, the words cut with an ellipsis, the numbers small at the right', () => {
  const rule = (selector) => {
    const at = CSS.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, selector);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  const selectors = [...CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',')).map((x) => x.trim());
  assert.ok(selectors.length > 0 && selectors.every((x) => /^body(\.[a-z-]+)*\[data-agent="Claude Code"\]/.test(x)), 'every rule is for a Claude Code page');
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub'), /padding: 2px 0 2px 36px;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub'), /cursor: default;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub::before'), /left: 19px;/, '16px right of the run\'s own dot');
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub > .focus-sub-words'), /text-overflow: ellipsis;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub > .focus-sub-numbers'), /font-variant-numeric: tabular-nums;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub > .focus-sub-numbers'), /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.85\);/);
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-sub > .focus-sub-numbers'), /line-height: 1\.4;/, 'its own line height, so that the row is 24px high as the panel\'s');
  assert.match(rule('body[data-agent="Claude Code"]:not(.focus-view) #log .focus-sub'), /display: none;/, 'not drawn with Focus view off');
  assert.match(rule('body[data-agent="Claude Code"] #log .focus-line.tl.state-done.has-subs::before'), /border: 1\.5px solid/, 'the run\'s dot is a ring while one of its subagents is still running');
});

test('the line down the steps passes these rows and Run in background\'s by, on a Claude Code page, drawn beside them only where it goes on', () => {
  assert.match(PAGE, /const passes = AGENT === 'Claude Code' \? \(n\) => n\.classList\.contains\('focus-sub'\) \|\| n\.classList\.contains\('focus-bg'\) : \(\) => false;/);
  assert.match(PAGE, /if \(passed\.length\) pass\(steps\.length > 1 && steps\[steps\.length - 1\] === n\);/, 'the line runs through them when a later step continues it');
  assert.match(PAGE, /\n\s*pass\(false\);\n\s*if \(before\) next\(before, ''\);/, 'none after the last step');
});

test('a run\'s row is marked while a page puts rows of its own under it', () => {
  const mine = fakeEl('div');
  mine.className = 'sub-1';
  let named = [mine];
  const s = stand(() => named);
  s.lines.place(s.map());
  assert.match(s.log.children[1].className, / has-subs$/);
  named = [];
  s.lines.place(s.map());
  assert.doesNotMatch(s.log.children[1].className, /has-subs/);
});

test("a run's row has no ring for a subagent it did not start: with the only one running started by a call on no run's row, that row goes after the log and no run's row is marked", () => {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const R = CFA.rows({ doc, step: short, now: () => 10000 });
  try {
    const ours = sub('s1', { title: 'Ours' });
    const theirs = sub('s2', { title: 'Started elsewhere' });
    const s = stand((key) => R.under(key));
    /* The run's own Agent call 'a' started s1; s2's call is on no row of the log. */
    R.paint(CFA.group(s.map(), [ours, theirs], (id) => (id === 'a' ? ours : null)));
    s.lines.place(s.map());
    assert.match(s.log.children[1].className, / has-subs$/, 'a ring while its own subagent runs');
    assert.deepEqual(R.tail().map((r) => said(r)[0]), ['Started elsewhere'], 'the other goes after the log');
    ours.ended = true;
    R.paint(CFA.group(s.map(), [ours, theirs], (id) => (id === 'a' ? ours : null)));
    s.lines.place(s.map());
    assert.deepEqual(R.under('t1'), [], 'none under the run once its own has ended');
    assert.doesNotMatch(s.log.children[1].className, /has-subs/, 'so its dot is no ring, the other still running after the log');
    assert.deepEqual(R.tail().map((r) => said(r)[0]), ['Started elsewhere']);
  } finally { R.clear(); }
});
