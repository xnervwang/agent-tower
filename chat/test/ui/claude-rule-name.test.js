// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How a rule's name is shortened in what the second answer of Claude Code's request card allows, as the Claude Code
   panel's new look shortens it (media/claude-rule-name.js): a content of up to 64 units whole, a longer one cut in the
   middle to its first 28 and last 22 with " … " between them, a whole tool's name whole, a command prefix cut to its
   first and last 64; the words of the answer that media/chat.js makes of it, and where the page loads the file. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RN = require('../../media/claude-rule-name.js');
const NB = require('../../media/claude-name-breaks.js');
const P = require('../../media/chat.js');
const { at } = require('./page-order');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
/* A command whose rule is longer than 64 characters: a long run of words with hyphens, then a long run of one letter. */
const WORDS = 'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon';
const LONG = `python3 -c "print('${WORDS}', '${'W'.repeat(40)}')"`;
const SHORT = `python3 -c "print('alpha-bet … ${'W'.repeat(19)}')"`;

/* Parts written with "|" where a line may start, [..] for a last name kept whole and {..} a whole word. */
const marked = (list) => list.map((p) => (p.row ? `[${marked(p.row)}]` : p.whole ? `{${p.t}}` : `${p.wbr ? '|' : ''}${p.t}`)).join('');

test('a content longer than 64 keeps its first 28 and its last 22 characters with " … " between them', () => {
  assert.deepEqual(RN.ruleName('Bash', LONG), { label: SHORT, title: LONG }, 'the name in full is its tooltip');
  assert.equal(SHORT.length, 28 + 3 + 22);
  const x64 = 'x'.repeat(64);
  assert.deepEqual(RN.ruleName('Bash', x64), { label: x64 }, '64 characters, whole and no tooltip');
  assert.deepEqual(RN.ruleName('Bash', `${x64}y`), { label: `${'x'.repeat(28)} … ${'x'.repeat(21)}y`, title: `${x64}y` }, '65 are cut');
  const mid = 'npm run build -- --watch --mode=development --verbose';
  assert.ok(mid.length > 40 && mid.length <= 64);
  assert.deepEqual(RN.ruleName('Bash', mid), { label: mid }, 'between 41 and 64 characters, whole');
  assert.deepEqual(RN.ruleName('Bash', 'npm test *'), { label: 'npm test *' });
});

test('a cut counts UTF-16 units and never splits a surrogate pair', () => {
  const face = '\u{1F600}';
  const head = `${'a'.repeat(27)}${face}${'b'.repeat(40)}`;
  assert.equal(RN.ruleName('Bash', head).label, `${'a'.repeat(27)} … ${'b'.repeat(22)}`, 'the first end loses a pair it would cut');
  const tail = `${'a'.repeat(50)}${face}${'b'.repeat(21)}`;
  assert.equal(RN.ruleName('Bash', tail).label, `${'a'.repeat(28)} … ${'b'.repeat(21)}`, 'and so does the last end');
  const whole = `${face.repeat(32)}`;
  assert.deepEqual(RN.ruleName('Bash', whole), { label: whole }, '32 faces are 64 units, whole');
});

test('a whole tool is named by the tool whole, and a command prefix keeps 64 characters at each end', () => {
  const tool = 'mcp__an-editor-server-with-a-long-name__readTheDiagnosticsOfTheOpenFiles';
  assert.ok(tool.length > 64);
  assert.deepEqual(RN.ruleName(tool, ''), { label: tool }, 'not cut, however long');
  assert.deepEqual(RN.ruleName('Bash', 'npm test:*'), { label: 'npm test *' }, 'a prefix as `x *`');
  const p128 = 'p'.repeat(128);
  assert.deepEqual(RN.ruleName('Bash', `${p128}:*`), { label: `${p128} *` }, '128 characters, whole');
  assert.deepEqual(RN.ruleName('Bash', `${p128}q:*`), { label: `${'p'.repeat(64)}…${'p'.repeat(63)}q *`, title: `${p128}q *` }, '129 are cut, "…" with no spaces');
});

test("the second answer names the long rule shortened, its tooltip the rule in full, the place's words kept", () => {
  const allowSession = { label: `Bash(${LONG}) for this project (just you)`, rules: [`Bash(${LONG})`], directories: [], destination: 'localSettings',
    where: 'this project (just you)', file: '.claude/settings.local.json' };
  const got = P.allowLabel({ kind: 'command', tool: 'Bash', allowSession }, 'Claude Code');
  assert.deepEqual(got.parts, [{ t: 'Yes, allow ' }, { t: SHORT, k: 'b', title: LONG }, { t: ' for ' },
    { t: 'this project (just you)', k: 'u', title: '.claude/settings.local.json' }]);
  assert.equal(got.text, `Yes, allow ${allowSession.label.slice(0, 119)}…`, 'the old look\'s words as they were');
  const lines = P.allowLabel({ kind: 'command', tool: 'Bash', allowSession: { ...allowSession, label: 'Bash(echo a\necho b) for this session',
    rules: ['Bash(echo a\necho b)'], destination: 'session', where: 'this session', file: '' } }, 'Claude Code');
  assert.deepEqual(lines.parts[1], { t: 'echo a⏎echo b', k: 'b' }, 'a rule of two lines on one, as before');
  const tool = 'mcp__an-editor-server-with-a-long-name__readTheDiagnosticsOfTheOpenFiles';
  const mcp = P.allowLabel({ kind: 'tool', tool, allowSession: { ...allowSession, label: `${tool} for this project (just you)`, rules: [tool] } }, 'Claude Code');
  assert.deepEqual(mcp.parts[1], { t: tool, k: 'b' }, 'an MCP tool\'s rule whole, for its name to wrap after each "__"');
});

test('the shortened name breaks as the panel breaks it: its words whole, the first end\'s last name whole, the gap a word', () => {
  assert.equal(marked(NB.ruleParts(SHORT)), `{python3} {-c} ["print('alpha-bet|] {…} ${'W'.repeat(19)}')"|`);
  assert.equal(SHORT.length > 30, true, 'over 30 characters, so it runs on with the words around it (b[data-long])');
});

test('the page loads the file before chat.js, and the bold name takes its tooltip and its breaks from it', () => {
  assert.ok(at('claude-rule-name.js') >= 0 && at('claude-rule-name.js') < at('chat.js'));
  assert.match(PAGE, /const ruleNamer = \(\) => \(typeof module === 'object' && module\.exports \? require\('\.\/claude-rule-name\.js'\)\n\s*: typeof self !== 'undefined' && self\.ClaudeRuleName \? self\.ClaudeRuleName : null\);/);
  assert.match(PAGE, /const n = RN\.ruleName\(oneRow\(m \? m\[1\] : r\), m \? oneRow\(m\[2\]\) : ''\);/);
  assert.match(PAGE, /if \(p\.k === 'b' && NB\) s\.replaceChildren\(\.\.\.NB\.ruleNodes\(document, p\.t\)\);\n\s*if \(p\.title\) s\.title = p\.title;/, 'the name shortened, then its tooltip');
  assert.match(PAGE, /if \(p\.k === 'b' && p\.t\.length > 30\) s\.dataset\.long = '';/);
});
