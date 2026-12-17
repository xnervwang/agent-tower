// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters that turn the direction of the text around them, in what the second answer of a Claude Code request
 * allows (media/claude-grant-shown.js, its wiring in media/chat.js allowLabel() and src/ui/page-files.js), written out
 * as the Claude Code panel's card writes them there: «U+XXXX» in a command's rule, <U+XXXX> in a path's rule and in a
 * folder, \uXXXX anywhere else; in the answer's words, its bold names, their tooltips and the list under its arrow.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const MODULE = path.join(ROOT, 'media', 'claude-grant-shown.js');
const G = require(MODULE);
const E = require(path.join(ROOT, 'media', 'claude-command-edit.js'));
const P = require(path.join(ROOT, 'media', 'chat.js'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const RLO = '\u202E';
const LRI = '\u2066';
const RLM = '\u200F';
/* Each character the panel writes out, and a few it leaves as they are. */
const HIDDEN = ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069'];
const KEPT = ['\u200B', '\u200D', '\u2060', '\u202F', '\u2065', '\u206A', 'a', '<'];
const code = (c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

test('a command\'s rule writes each hidden character as «U+XXXX», as the command box shows the command', () => {
  for (const tool of ['Bash', 'PowerShell', 'Monitor']) {
    for (const c of HIDDEN) assert.equal(G.ruleShown(`${tool}(a${c}b)`), `${tool}(a«U+${code(c)}»b)`, `${tool} U+${code(c)}`);
    assert.equal(G.ruleShown(`${tool}(echo 'ab${RLO}cd' > bidi.txt)`), `${tool}(${E.shown(`echo 'ab${RLO}cd' > bidi.txt`)})`, 'the same as ClaudeCommandEdit.shown');
  }
  for (const c of KEPT) assert.equal(G.ruleShown(`Bash(a${c}b)`), `Bash(a${c}b)`, `U+${code(c)} is left as it is`);
  assert.equal(G.ruleShown(`Bash(a«U+202E»b)`), 'Bash(a«U+202E»b)', 'a «U+202E» of the command\'s own is left as it is');
});

test('a path\'s rule and a folder write it as <U+XXXX>, a "<" of their own that starts such a name as <U+003C>', () => {
  for (const tool of G.PATH_TOOLS) assert.equal(G.ruleShown(`${tool}(//tmp/a${RLO}b/**)`), `${tool}(//tmp/a<U+202E>b/**)`, tool);
  assert.deepEqual(G.PATH_TOOLS, ['Read', 'Edit', 'Write', 'NotebookEdit', 'Glob', 'Grep', 'LSP', 'EnterWorktree']);
  for (const c of HIDDEN) assert.equal(G.pathShown(`/x${c}y`), `/x<U+${code(c)}>y`, `U+${code(c)}`);
  assert.equal(G.pathShown('/a/<U+202E>b'), '/a/<U+003C>U+202E>b', 'a name the path has of its own cannot pass for a written one');
  assert.equal(G.pathShown('/a/<u+2066>b'), '/a/<U+003C>u+2066>b', 'in either case');
  assert.equal(G.pathShown('/a/<U+003C>b'), '/a/<U+003C>U+003C>b', 'nor for a written "<"');
  assert.equal(G.pathShown('/a/<U+0041>b<U+202E'), '/a/<U+0041>b<U+202E', 'a name of another character, or one not closed, is left as it is');
  assert.equal(G.pathShown(`/a/<U+202E>${RLO}`), '/a/<U+003C>U+202E><U+202E>', 'and one it writes is not written again');
});

test('any other rule, and a tool\'s name, write it as \\uXXXX', () => {
  assert.equal(G.ruleShown(`WebFetch(domain:a${RLM}b.com)`), 'WebFetch(domain:a\\u200Fb.com)');
  assert.equal(G.ruleShown(`mcp__srv__run(x${RLO})`), 'mcp__srv__run(x\\u202E)');
  assert.equal(G.ruleShown(`mcp__srv${RLO}__run`), 'mcp__srv\\u202E__run', 'a whole tool');
  assert.equal(G.restShown(`a${LRI}b${RLO}`), 'a\\u2066b\\u202E');
  assert.equal(G.ruleShown('Bash(npm test:*)'), 'Bash(npm test:*)', 'a rule with none is left as it is');
});

test('the label writes each rule and folder it names as itself, and the words between them as anything else', () => {
  const rule = `Bash(echo 'ab${RLO}cd' > bidi.txt)`;
  const folder = `/work/x${LRI}y`;
  const got = G.grant(`${rule} for this project (just you), and lasting access to ${folder}`, [rule], [folder]);
  assert.deepEqual(got, {
    label: "Bash(echo 'ab«U+202E»cd' > bidi.txt) for this project (just you), and lasting access to /work/x<U+2066>y",
    rules: ["Bash(echo 'ab«U+202E»cd' > bidi.txt)"],
    folders: ['/work/x<U+2066>y'],
  });
  const read = `Read(//work/x${LRI}y/**)`;
  const inside = G.grant(`${read} and access to /work/x${LRI}y`, [read], [`/work/x${LRI}y`]);
  assert.equal(inside.label, 'Read(//work/x<U+2066>y/**) and access to /work/x<U+2066>y', 'a folder inside a rule is the rule\'s');
  const two = G.grant(`Bash(a${RLO}) and Bash(b${RLO}) for this session`, [`Bash(a${RLO})`, `Bash(b${RLO})`, `Bash(c${RLO})`], []);
  assert.equal(two.label, 'Bash(a«U+202E») and Bash(b«U+202E») for this session');
  assert.deepEqual(two.rules, ['Bash(a«U+202E»)', 'Bash(b«U+202E»)', 'Bash(c«U+202E»)'], 'every rule, named or not');
  const flat = (s) => s.replace(/\n/g, '⏎');
  const lines = G.grant(`Bash(echo a${RLO}⏎echo b) for this session`, [`Bash(echo a${RLO}\necho b)`], [], flat);
  assert.equal(lines.label, 'Bash(echo a«U+202E»⏎echo b) for this session', 'found as the label puts it on one line');
  assert.equal(G.grant(`Bash(x) for ${RLM}`, ['Bash(x)'], []).label, 'Bash(x) for \\u200F');
  assert.deepEqual(G.grant('access to 3 directories for this session', [], ['/a', '/b', '/c']).label, 'access to 3 directories for this session');
});

const BASH = `echo 'ab${RLO}cd' > bidi.txt`;
const FOLDER = `/work/wt-projects/demo-${LRI}x`;
const SESSION = {
  label: `Bash(${BASH}) for this project (just you), and lasting access to ${FOLDER}`,
  rules: [`Bash(${BASH})`], directories: [FOLDER], destination: 'localSettings', where: 'this project (just you)', file: '.claude/settings.local.json',
};
const ASK = { kind: 'command', tool: 'Bash', command: BASH, allowSession: SESSION };

test('the second answer\'s words, its bold names, their tooltips and the list under its arrow write them out', () => {
  const got = P.allowLabel(ASK, 'Claude Code');
  assert.deepEqual(got.parts, [
    { t: 'Yes, allow ' }, { t: "echo 'ab«U+202E»cd' > bidi.txt", k: 'b' }, { t: ' for ' },
    { t: 'this project (just you)', k: 'u', title: '.claude/settings.local.json' }, { t: ', and lasting access to ' },
    { t: '…/wt-projects/demo-<U+2066>x/', k: 'b', title: '/work/wt-projects/demo-<U+2066>x' },
  ]);
  assert.equal(got.text, "Yes, allow Bash(echo 'ab«U+202E»cd' > bidi.txt) for this project (just you), and lasting access to /work/wt-projects/demo-<U+2066>x");
  assert.equal(got.title, "Bash(echo 'ab«U+202E»cd' > bidi.txt)\n/work/wt-projects/demo-<U+2066>x\n.claude/settings.local.json", 'the list under the arrow');
  const hidden = new RegExp(`[${HIDDEN.join('')}]`);
  assert.ok(!hidden.test(JSON.stringify(got)), 'none of them is left anywhere in it');
});

test('a place chosen for the grant words it with that place\'s own label, written out the same', () => {
  const places = ['localSettings', 'userSettings', 'projectSettings', 'session'].map((d) => ({ destination: d,
    label: d === 'session' ? `Bash(${BASH}) for this session, and access to ${FOLDER}` : `Bash(${BASH}) for elsewhere` }));
  const got = P.allowLabel({ ...ASK, places }, 'Claude Code', 'session');
  assert.equal(got.text, "Yes, allow Bash(echo 'ab«U+202E»cd' > bidi.txt) for this session, and access to /work/wt-projects/demo-<U+2066>x");
  assert.deepEqual(got.parts.map((p) => p.t), ['Yes, allow ', "echo 'ab«U+202E»cd' > bidi.txt", ' for ', 'this session', ', and access to ', '…/wt-projects/demo-<U+2066>x/']);
});

test('a long rule is shortened as written out, with its tooltip the rule written out in full', () => {
  const long = `python3 -c "print('${'w'.repeat(60)}${RLO}', 'tail')"`;
  const got = P.allowLabel({ kind: 'command', tool: 'Bash', allowSession: { ...SESSION, label: `Bash(${long}) for this project (just you)`, rules: [`Bash(${long})`], directories: [] } }, 'Claude Code');
  const bold = got.parts.find((p) => p.k === 'b');
  assert.equal(bold.title, E.shown(long), 'the tooltip names the rule written out in full');
  assert.ok(bold.t.includes('…') && !bold.t.includes(RLO), 'the name is cut from what is written out', bold.t);
});

test('an answer with none of them, and the other pages, are worded as before', () => {
  const plain = P.allowLabel({ kind: 'command', tool: 'Bash', allowSession: { ...SESSION, label: 'Bash(npm test:*) for this project (just you)', rules: ['Bash(npm test:*)'], directories: [] } }, 'Claude Code');
  assert.deepEqual(plain.parts, [{ t: 'Yes, allow ' }, { t: 'npm test *', k: 'b' }, { t: ' for ' }, { t: 'this project (just you)', k: 'u', title: '.claude/settings.local.json' }]);
  assert.equal(plain.text, 'Yes, allow Bash(npm test:*) for this project (just you)');
  assert.deepEqual(P.allowLabel({ ...ASK, allowSession: { ...SESSION, rules: [], directories: [], mode: 'default' } }, 'Claude Code'), { text: 'Yes, return to normal mode', title: '' });
  const other = P.allowLabel({ allowRules: [{ tool: 'Bash', content: BASH, destination: 'localSettings' }] }, 'OpenCode');
  assert.ok(other.text.includes(RLO), 'a page other than Claude Code\'s words its own grant as it did');
});

test('the page loads the file after claude-command-edit.js and before chat.js, which words the answer with it', () => {
  assert.ok(at('claude-grant-shown.js') > at('claude-command-edit.js'), 'after the file whose «U+XXXX» it uses');
  assert.ok(at('claude-grant-shown.js') < at('chat.js'), 'before chat.js');
  assert.match(PAGE, /self\.ClaudeGrantShown \? self\.ClaudeGrantShown : null/, 'chat.js reads it as window.ClaudeGrantShown');
  assert.match(PAGE, /const s = GS \? GS\.grant\(label, rules, folders, oneRow\) : \{ label, rules, folders \};/, 'allowLabel words the answer with it');
});

test('the files hold no hidden character of their own', () => {
  const hidden = new RegExp(`[${HIDDEN.join('')}]`);
  for (const file of [MODULE, __filename]) assert.ok(!hidden.test(fs.readFileSync(file, 'utf8')), path.basename(file));
});
