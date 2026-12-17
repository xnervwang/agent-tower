// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the hover of the file a Read's, an Edit's or a Write's row names as a link on a Claude Code or OpenCode
 * page, as the Claude Code panel gives it: none, the folder after the name holding the rest of the path, and the plan
 * file's path on an Edit's or a Write's row of Claude's plan file (media/claude-file-name-link.js tipOf, its wiring in
 * media/chat.js paintToolFile). Codex's page keeps "Open <path>".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FL = require('../../media/claude-file-name-link.js');
const RL = require('../../media/claude-read-lines.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const fnSrc = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
};

const PLAN = '/home/someone/.claude/plans/tidy-the-report.md';

test('a Read, an Edit and a Write link has no hover on a Claude Code or OpenCode page', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const name of ['Read', 'Edit', 'Write', 'read', 'edit', 'write']) {
      assert.equal(FL.tipOf(agent, name, { path: '/work/demo/src/report.js' }), '', `${agent} ${name}`);
      assert.equal(FL.tipOf(agent, name, { path: '/work/demo/src/report.js', line: 12 }), '', `${agent} ${name} at a line`);
    }
  }
});

test('the row of an Edit or a Write of the plan file has the plan file\'s whole path as its hover', () => {
  for (const name of ['Write', 'Edit']) assert.equal(FL.tipOf('Claude Code', name, { path: PLAN }, true), PLAN, name);
  assert.equal(FL.tipOf('Claude Code', 'Write', { path: PLAN }, false), '', 'a file that is not the plan has none');
  assert.equal(FL.tipOf('Codex', 'Write', { path: PLAN }, true), `Open ${PLAN}`, 'never on Codex\'s page');
});

test('Codex\'s page, and a row that is linked only once its file is known, still say what a click does', () => {
  assert.equal(FL.tipOf('Codex', 'Read', { path: '/work/demo/a.js' }), 'Open /work/demo/a.js');
  assert.equal(FL.tipOf('Codex', 'Read', { path: '/work/demo/a.js', line: 3 }), 'Open /work/demo/a.js at line 3');
  assert.equal(FL.tipOf('Claude Code', 'MultiEdit', { path: '/work/demo/a.js' }), 'Open /work/demo/a.js', 'MultiEdit');
  /* A NotebookEdit's, a Grep's and a Glob's have none on a Claude Code page, as the panel's (claude-call-rows.test.js);
     OpenCode's grep and glob and Codex's page keep theirs. */
  for (const name of ['Grep', 'Glob', 'NotebookEdit']) {
    assert.equal(FL.tipOf('Claude Code', name, { path: '/work/demo/a.js' }), '', name);
    assert.equal(FL.tipOf('Codex', name, { path: '/work/demo/a.js' }), 'Open /work/demo/a.js', `Codex ${name}`);
  }
  for (const name of ['grep', 'glob']) assert.equal(FL.tipOf('OpenCode', name, { path: '/work/demo/a.js' }), 'Open /work/demo/a.js', `OpenCode ${name}`);
  for (const file of [null, undefined, {}, { path: '' }, { path: 7 }]) assert.equal(FL.tipOf('Claude Code', 'Read', file), '', JSON.stringify(file));
});

/* Just enough of the summary span of a row: its classes, data and attributes, its title being its title attribute. */
function fakeSummary() {
  const attrs = new Map();
  const classes = new Set();
  return {
    attrs,
    dataset: {},
    classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); return on; }, contains: (c) => classes.has(c), add: (c) => classes.add(c) },
    get title() { return attrs.has('title') ? attrs.get('title') : ''; },
    set title(v) { attrs.set('title', String(v)); },
    hasAttribute: (n) => attrs.has(n),
    removeAttribute: (n) => { attrs.delete(n); },
  };
}

/* The page's paintToolFile on agent `agent`'s page, for a row of `item` whose title the row's fill has just set to
   `before` (its words; null for none): the row's summary once painted, twice when `again`. `known` whether the
   extension has said the file is there. */
function paint(agent, item, { known = false, planFile = false, before = 'the row\'s words', again = false } = {}) {
  const summary = fakeSummary();
  if (before != null) summary.title = before;
  const entry = { item, summary, planFile };
  const run = new Function('FL', 'PL', 'RL', 'AGENT', 'fileOk', 'fileState', 'fileAsked', 'fileFresh', `let filesSeen = null;\n${fnSrc('paintToolFile')}\nreturn paintToolFile;`)(
    FL, null, agent === 'Claude Code' ? RL : null, agent, () => known, new Map(), new Set(), new Set());
  run(entry, false);
  if (again) run(entry, false);
  return summary;
}

test('the page gives a Read\'s, an Edit\'s and a Write\'s link an empty hover, which keeps the row\'s own hover off the name', () => {
  for (const [agent, name] of [['Claude Code', 'Read'], ['Claude Code', 'Edit'], ['Claude Code', 'Write'], ['OpenCode', 'read']]) {
    for (const before of ['/work/demo/src/report.js', null]) {
      const s = paint(agent, { name, file: { path: '/work/demo/src/report.js', line: 5 } }, { before });
      assert.ok(s.classList.contains('file-link'), `${agent} ${name}: a link`);
      assert.equal(s.dataset.path, '/work/demo/src/report.js');
      assert.equal(s.dataset.line, '5', 'it still opens at its line');
      assert.equal(s.hasAttribute('title'), true, `${agent} ${name}: a title attribute, so that the row's is not shown`);
      assert.equal(s.title, '', `${agent} ${name}: and it is empty`);
    }
  }
  const twice = paint('Claude Code', { name: 'Read', file: { path: '/work/demo/a.js' } }, { again: true });
  assert.equal(twice.title, '', 'painted again, it stays empty');
});

test('the page gives the link of a row of the plan file the plan file\'s path, and Codex\'s page "Open <path>"', () => {
  const plan = paint('Claude Code', { name: 'Write', file: { path: PLAN } }, { planFile: true });
  assert.equal(plan.title, PLAN);
  const edit = paint('Claude Code', { name: 'Edit', file: { path: PLAN } }, { planFile: true, again: true });
  assert.equal(edit.title, PLAN, 'an Edit of it too');
  const codex = paint('Codex', { name: 'Read', file: { path: '/work/demo/a.js', line: 3 } }, { known: true });
  assert.equal(codex.title, 'Open /work/demo/a.js at line 3');
  const search = paint('Claude Code', { name: 'MultiEdit', file: { path: '/work/demo/a.js' } }, { known: true });
  assert.equal(search.title, 'Open /work/demo/a.js', 'a row linked once its file is known');
  const grep = paint('Claude Code', { name: 'Grep', file: { path: '/work/demo/a.js' } }, { known: true, again: true });
  assert.equal(grep.title, '', 'a Grep\'s file, linked once known, has no hover on a Claude Code page');
  const unknown = paint('Claude Code', { name: 'Grep', file: { path: '/work/demo/a.js' } });
  assert.ok(!unknown.classList.contains('file-link'), 'not linked before the file is known');
  assert.equal(unknown.title, 'the row\'s words', 'and its hover stays the row\'s words');
});

test('a row\'s fill marks a row of the plan file before painting its file, as ownRow names it', () => {
  assert.match(PAGE, /entry\.planFile = !!own && own\.planFile === true;\n\s*paintToolFile\(entry, !!prev && prev\.state === 'running' && item\.state !== 'running'\);/);
  assert.match(PAGE, /const tip = FL \? FL\.tipOf\(AGENT, entry\.item\.name, f, entry\.planFile === true\) : /);
});
