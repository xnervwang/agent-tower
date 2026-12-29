// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Words a box cuts can still be read whole, as on the official panels: a message the agent holds keeps as many of its
 * words as one it takes up (src/ui/view-model.js holdMessage); an MCP result's table offers Show more once a cell is
 * cut (media/claude-call-says.js paintRecords); a skill's description in the Slash commands dialog has its words on
 * hover, and a locked skill's is not cut (claude-slash-dialog.js rowOf); the worktree's name wraps whole on a page in
 * the Claude Code panel's look (claude-log-gaps.css); a subagent's step that is not on a file wraps to three lines,
 * five for the calls the panel gives five, with its words on hover (claude-agent-steps.js headInto); the working
 * line's word is as wide as the widest word it can be, the settings' among them (chat.js verbRoomWords); an asked side
 * question shows whole (side-question.css); the subagent filter, the context box's model and a Codex page's meter head
 * name what they cut on hover. The window test (test/vscode/chat/lib/clipped-words.js) measures the worktree's name and
 * the working line's word.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CSAY = require('../../media/claude-call-says.js');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CSS = chatText.style();
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const T = 1700000000000;
/* The text of the function that `sig` starts, in `src`, to its closing brace. */
const body = (src, sig, end = '\n  }\n') => { const at = src.indexOf(sig); assert.ok(at >= 0, `no ${sig}`); return src.slice(at, src.indexOf(end, at)); };
/* The declarations of every rule of `sheet` whose selectors include `sel`, one after another. */
function rule(sheet, sel) {
  const out = [];
  for (const m of sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
  }
  return out.join('');
}

test('a message the agent holds keeps as many of its words as the message it becomes', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: 'first', at: T, messageId: 'u0' }], s, T);
  const long = Array.from({ length: 900 }, (_, i) => `word${i}`).join(' ');
  assert.ok(long.length > 6000 && long.length < 20000);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: long, at: T + 1, held: true }, T + 1);
  assert.equal(vm.head(s).held[0].text, long, 'held, all of its words');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: long, at: T + 2 }, T + 2);
  const taken = s.items.filter((it) => it.kind === 'user' && !it.hidden).pop();
  assert.equal(taken.text, long, 'and the same once taken up');
});

/* paintRecords on the stand-in DOM, with a ResizeObserver whose callback the test calls once it has set how tall each
   cell is and how tall its words are. */
function recordsPage(json) {
  const doc = new Doc();
  const watchers = [];
  doc.defaultView = { ResizeObserver: class { constructor(cb) { this.cb = cb; watchers.push(this); } observe() {} disconnect() { this.off = true; } } };
  const pre = doc.createElement('pre');
  const proto = Object.getPrototypeOf(pre);
  if (!proto.toggleAttribute) proto.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return !!on; };
  const model = CSAY.records(json);
  assert.ok(model, 'a table of records');
  CSAY.paintRecords(pre, model, { doc });
  const cells = pre.querySelectorAll('.rec-cell');
  const more = () => pre.querySelector('.rec-more');
  const laid = (cut) => {
    cells.forEach((c, i) => { c.clientHeight = 30; c.scrollHeight = cut && i === 1 ? 90 : 30; });
    for (const w of watchers) if (!w.off) w.cb([]);
  };
  return { pre, more, laid, model };
}

test("an MCP result's table offers Show more once a cell is cut, also when it shows every row and field", () => {
  const long = 'the totals of the month and the November rows checked against them, '.repeat(8);
  const json = JSON.stringify([{ id: 'r1', note: 'short' }, { id: 'r2', note: long }, { id: 'r3', note: 'short too' }]);
  const p = recordsPage(json);
  assert.equal(p.model.first, p.model.count, 'every row shows, so nothing else would offer more');
  p.laid(false);
  assert.ok(!p.more() || p.more().hidden, 'no Show more while every cell shows whole');
  p.laid(true);
  assert.ok(p.more() && !p.more().hidden, 'Show more once a cell is cut');
  assert.equal(p.more().textContent, 'Show more');
  p.more().click();
  assert.ok(p.pre.hasAttribute('data-unfolded'), 'which shows every cell whole');
  assert.equal(p.more().textContent, 'Show less');
  p.laid(false);
  assert.ok(!p.more().hidden, 'Show less stays while it is open');
});

test("a skill's description in the Slash commands dialog has all its words on hover, and a locked skill's is not cut", () => {
  const row = body(read('claude-slash-dialog.js'), '    function rowOf(r) {', '\n    }\n');
  assert.match(row, /desc\.title = /, "the skill's description names all its words on hover");
  assert.match(row, /if \(v && v\.locked\) desc\.dataset\.note = 'locked';/);
  assert.match(rule(read('claude-extras.css'), '.cl-skill-desc[data-note="locked"]'), /-webkit-line-clamp: unset;/, "a locked skill's description is not cut, as on the panel");
});

test("on a page in the Claude Code panel's look the worktree's name wraps whole, as the panel draws it", () => {
  const r = rule(read('claude-log-gaps.css'), 'body[data-look="panel"] #worktreeBar .worktree-name');
  assert.match(r, /white-space: normal;/);
  assert.match(r, /overflow-wrap: anywhere;/);
  assert.match(r, /text-overflow: clip;/, 'no ellipsis left from the bar\'s own rule');
  assert.match(rule(read('claude-log-gaps.css'), 'body[data-look="panel"] #worktreeBar .worktree-words'), /white-space: nowrap;/, '"In worktree" before it keeps its one line');
});

test("a subagent's step that is not on a file wraps to three lines, five for the calls the panel gives five, with its words on hover", () => {
  const head = body(read('claude-agent-steps.js'), '  function headInto(head, h, make, tool = \'\') {');
  assert.match(head, /words\.title = h\.words;/);
  assert.match(head, /if \(tool\) words\.dataset\.tool = tool;/);
  const sheet = read('claude-agent-steps.css');
  const words = rule(sheet, 'body[data-agent="Claude Code"] #log .agent-steps .step-words:not(.step-file)');
  assert.match(words, /white-space: normal;/);
  assert.match(words, /-webkit-line-clamp: 3;/);
  for (const tool of ['ExitPlanMode', 'Grep', 'PushNotification', 'TaskCreate', 'WebFetch']) {
    assert.match(rule(sheet, `body[data-agent="Claude Code"] #log .agent-steps .step-words[data-tool="${tool}"]`), /-webkit-line-clamp: 5;/, `${tool} gets five`);
  }
  assert.match(body(read('claude-agent-steps.js'), '  function stepRow(doc, e, d, open) {'), /headInto\(head, h, make, String\(e\.name \|\| ''\)\);/);
});

test("the working line's word on a Claude Code page is as wide as the widest word it can be, the settings' among them", () => {
  const words = body(PAGE, '  function verbRoomWords() {');
  const CLAUDE_VERBS = ['Baking', 'Brewing'];
  const run = (verbs, verbsOwn) => new Function('CLAUDE_VERBS', 'verbs', 'verbsOwn', `${words}\n  }\n return verbRoomWords();`)(CLAUDE_VERBS, verbs, verbsOwn);
  assert.deepEqual(run([], null), CLAUDE_VERBS, "Claude Code's own verbs");
  assert.deepEqual(run([], { mode: 'append', listed: ['Reconciling the ledgers'] }), [...CLAUDE_VERBS, 'Reconciling the ledgers'], 'and those the settings add');
  assert.deepEqual(run([], { mode: 'replace', listed: ['Reconciling the ledgers'] }), ['Reconciling the ledgers'], 'or those alone');
  assert.deepEqual(run(['Working', 'Tallying the month'], null), ['Working', 'Tallying the month'], 'or the words a host sends combined');
  const paint = body(PAGE, '  function paintWorking(lead, time, tail) {');
  assert.match(paint, /window\.WorkingRoom\.keep\(w\.word, room\.map\(\(v\) => `\$\{v\}…`\)\);/);
  assert.match(paint, /const room = verbRoomWords\(\);/);
  assert.doesNotMatch(paint, /CLAUDE_VERBS\.map/, 'not by the built-in verbs alone');
});

test('an asked side question shows whole, as the panel shows it', () => {
  const r = rule(CSS, '.side-q-question');
  assert.doesNotMatch(r, /max-height/);
  assert.doesNotMatch(r, /overflow: hidden/);
});

test('the subagent filter, the context box\'s model and a Codex page\'s meter head name what they may cut on hover', () => {
  const sub = body(PAGE, '  function paintSubFilter(entries) {');
  assert.match(sub, /const tip = one \? `\$\{label\}\\n\$\{SUB_FILTER_NAME\}` : SUB_FILTER_NAME;/, 'the chosen subagent named on the pill\'s hover');
  assert.match(sub, /subBtn\.title = tip;/);
  assert.match(PAGE, /const ctxModel = el\('span', 'ctx-model', CU \? CU\.modelOf\(head, models\.list\) : m\.model\);\n\s*ctxModel\.title = ctxModel\.textContent;/);
  assert.match(read('codex-chrome.js'), /const who = el\('span', 'cx-meter-who', m\.who\);\n\s*who\.title = m\.who;/);
});

test('no rule is left for a chip part no page draws, and no list of plan comments for a look that has none', () => {
  for (const sel of ['.chip-text', '.chip-from', '.chip.chip-peer .chip-from']) assert.equal(rule(CSS, sel), '', `no ${sel}`);
  assert.doesNotMatch(body(PAGE, '  function showPlanFeedback(entry, parts) {'), /NEW_LOOK/, 'only the new look has plan comments');
});
