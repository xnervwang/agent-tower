// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request card in the details the Claude Code panel's new look draws it with (media/claude-request-card.js
 * and its wiring in media/chat.js): the file a request names in the editor's font; an Edit's change as the change of
 * its own strings, with no line numbers; a line removed marked with a minus sign; an unchanged line on one row, cut
 * with an ellipsis. The second answer of a command: its words once another place is picked ("access" for this
 * session, "lasting access" for a place that keeps it), the answer lit following the focus, and the hovers of the
 * place and of the answer.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');
const M = require('../../../src/engines/claude/mapper');
const { fakeEl, el, fire, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

/* The source of the page from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}

const FILE = '/w/runs/project/pyproject.toml';
const BEFORE = [
  '[project]', 'name = "expense-tracker"', 'version = "0.4.0"', 'description = "Record personal expenses and summarise them by month and category"',
  'requires-python = ">=3.7"', '',
].join('\n');
const AFTER = BEFORE.replace('0.4.0', '0.5.0');
const rowsOf = (rows) => rows.map((r) => `${r.k}${r.n || r.o || ''}${r.k === '~' ? r.count : ` ${r.t}`}`);

/* A Claude Code conversation (or one of `engine`) whose call `toolu_x1` asks for `request`. */
function asked(tool, input, request, engine = 'claude') {
  let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }], vm.initialState(), 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'toolu_x1', name: tool, input }, 2);
  s = vm.reduce(s, { type: 'permission', requestId: 'req-ab1', toolId: 'toolu_x1', request }, 3);
  return s.items.find((x) => x.kind === 'permission');
}

test("an Edit's card shows the change of its own strings, without line numbers or lines around it", () => {
  const input = { file_path: FILE, old_string: 'version = "0.4.0"', new_string: 'version = "0.5.0"' };
  const item = asked('Edit', input, { kind: 'edit', tool: 'Edit', path: FILE, diff: { path: FILE, before: BEFORE, after: AFTER } });
  assert.deepEqual(rowsOf(item.change.rows).slice(0, 4), [' 1 [project]', ' 2 name = "expense-tracker"', '-3 version = "0.4.0"', '+3 version = "0.5.0"'],
    "the request's change is the whole file's, numbered, as View diff shows it");
  assert.deepEqual(rowsOf(item.editChange.rows), ['- version = "0.4.0"', '+ version = "0.5.0"'], "and the request keeps the change of the edit's own strings");
  const card = RC.fileCard(item.request, item.change, null, false, (p) => p, item.editChange);
  assert.deepEqual(rowsOf(card.change.rows), ['- version = "0.4.0"', '+ version = "0.5.0"'], 'the card lists the line removed and the line added, and nothing more');
  assert.deepEqual(card.counts, { added: 1, removed: 1 });
  assert.equal(card.change.rows.some((r) => 'o' in r || 'n' in r), false, 'no line numbers');

  const many = { file_path: FILE, old_string: 'name = "expense-tracker"\nversion = "0.4.0"', new_string: 'name = "expense-tracker"\nversion = "0.5.0"' };
  const own = asked('Edit', many, { kind: 'edit', tool: 'Edit', path: FILE, diff: { path: FILE, before: BEFORE, after: AFTER } }).editChange;
  assert.deepEqual(rowsOf(RC.fileCard({ tool: 'Edit', path: FILE }, null, null, false, (p) => p, own).change.rows),
    ['  name = "expense-tracker"', '- version = "0.4.0"', '+ version = "0.5.0"'], 'an unchanged line of its strings shows beside the change, as the panel shows it');

  const bare = RC.fileCard(item.request, item.change, null, false, (p) => p);
  assert.equal(bare.change.rows.some((r) => 'o' in r || 'n' in r), false, 'with only the whole file to show, an edit still has no line numbers');
  const write = RC.fileCard({ tool: 'Write', path: FILE, hasDiff: true }, item.change, null, false, (p) => p, item.editChange);
  assert.ok(write.change.rows.some((r) => r.n), 'a write keeps its numbers and is not an edit of strings');

  const left = vm.changeOfTexts('', BEFORE, AFTER);
  const review = RC.reviewOf({ type: 'diffReview', requestId: 'req-ab1', total: 2, rejected: 1, change: left });
  const rest = RC.fileCard(item.request, item.change, review, false, (p) => p, item.editChange);
  assert.equal(rest.change.rows.some((r) => 'o' in r || 'n' in r), false, 'what a review left of an edit is unnumbered too');
  assert.deepEqual(rowsOf(RC.fileCard(item.request, item.change, review, true, (p) => p, item.editChange).change.rows), ['- version = "0.4.0"', '+ version = "0.5.0"'],
    "and Show Claude's version shows the edit's strings");

  assert.equal(asked('Edit', input, { kind: 'edit', tool: 'Edit', path: FILE, diff: { path: FILE, before: BEFORE, after: AFTER } }, 'opencode').editChange, undefined,
    "another agent's request keeps the change it had");
  assert.equal(asked('Write', { file_path: FILE, content: AFTER }, { kind: 'write', tool: 'Write', path: FILE, diff: { path: FILE, before: BEFORE, after: AFTER } }).editChange, undefined,
    'a write has no strings of its own');
  const alone = asked('Edit', input, { kind: 'edit', tool: 'Edit', path: FILE, diff: { path: FILE, before: input.old_string, after: input.new_string } });
  assert.deepEqual([alone.editChange, rowsOf(alone.change.rows)], [undefined, ['- version = "0.4.0"', '+ version = "0.5.0"']], 'a request whose diff is the strings themselves needs no other');

  assert.match(PAGE, /const out = RC\.fileCard\(req, change, review, claudes, inFolder, own, winCwds\.length > 0, CWDS\[0\] \|\| ''\);/, 'the page gives the card the edit\'s own change');
  assert.match(PAGE, /const own = entry\.item\.editChange \|\| null;/);
});

/* chat.js's drawChange, run on the elements of codex-fake-page. */
const drawChange = new Function('el', 'fileHead', 'splitRows', `${slice('  function drawChange(', '  function changeLabel(')}\nreturn drawChange;`)(el, () => el('div'), () => []);
const cells = (box) => box.children[0].children.map((row) => row.children.map((c) => c.textContent));

test("the card marks a line removed with a minus sign, as the panel's new look does; other changes keep theirs", () => {
  assert.deepEqual([RC.signOf('-'), RC.signOf('+'), RC.signOf(' '), RC.signOf('~')], ['−', '+', '', '']);
  const change = { rows: [{ k: ' ', t: 'name = "x"', o: 2, n: 2 }, { k: '-', t: 'version = "0.4.0"', o: 3 }, { k: '+', t: 'version = "0.5.0"', n: 3 }] };
  const card = el('div');
  drawChange(card, change, false, RC.signOf);
  assert.deepEqual(cells(card), [['2', '', 'name = "x"'], ['3', '−', 'version = "0.4.0"'], ['3', '+', 'version = "0.5.0"']]);
  const row = el('div');
  drawChange(row, change);
  assert.deepEqual(cells(row).map((c) => c[1]), ['', '-', '+'], "a call's row draws its change as before");
  const edit = el('div');
  drawChange(edit, { rows: [{ k: '-', t: 'a' }, { k: '+', t: 'b' }] }, false, RC.signOf);
  assert.deepEqual(cells(edit), [['−', 'a'], ['+', 'b']], 'an edit with no numbers has a column less');
  assert.match(PAGE, /entry\.cardDiff\.classList\.toggle\('cc-card', !!file\);\n\s*if \(entry\.change !== shown\) \{ entry\.change = shown; drawChange\(entry\.cardDiff, shown, false, file \? RC\.signOf : null, file \? cardPainter\(req\.path\) : null, CARD_CUT\); \}/);
});

test("an unchanged line of the card's change stays on one row, cut with an ellipsis, while a line added or removed wraps", () => {
  assert.match(CSS, /\n\.perm-diff\.cc-card \.diff-row\.d-ctx \{\n\s*white-space: pre;\n\s*overflow-wrap: normal;\n\}/);
  assert.match(CSS, /\n\.perm-diff\.cc-card \.diff-row\.d-ctx \.diff-text \{\n\s*overflow: hidden;\n\s*text-overflow: ellipsis;\n\}/);
  assert.doesNotMatch(CSS, /\.cc-card \.diff-row\.d-(?:add|del)/, 'a line it changes keeps the rule every diff has');
  assert.match(CSS, /\n\.diff-row \{\n[^}]*white-space: pre-wrap;\n\s*overflow-wrap: anywhere;/, 'which wraps');
  assert.match(CSS, /\n\.perm-diff\.cc-card \.diff-row\.d-gap \{\n\s*font-family: var\(--at-page-font\);\n\s*font-style: normal;\n\}\n\.perm-diff\.cc-card \.diff-row\.d-gap::before \{\n\s*content: none;\n\}/,
    'the lines left out are said in the words of the page, with no dots before them');
});

test("a file's request names the file in the editor's font in bold, its question mark in the title's", () => {
  const doc = fakeDocument();
  const toolNameOf = new Function('el', 'document', `${slice('  function toolNameOf(lines) {', '  /* How Claude Code')}\nreturn toolNameOf;`);
  const head = (e, d, lines) => toolNameOf(e, d)(lines);
  const file = head(el, doc, { label: 'Allow write to', tool: 'pyproject.toml?', file: 'pyproject.toml' });
  assert.deepEqual([file.className, file.children.map((c) => [c.className, c.textContent]), file.textContent],
    ['tool-name', [['perm-file', 'pyproject.toml'], ['', '?']], 'pyproject.toml?']);
  const other = head(el, doc, { label: 'Allow', tool: 'mcp__notes__read' });
  assert.deepEqual([other.textContent, other.children.length], ['mcp__notes__read', 0], 'any other request names its tool as before');
  assert.equal(head(el, doc, { label: 'Allow this bash command?', tool: '' }).textContent, '');
  /* An OpenCode page asks about a command in the same words, by its shell tool's name. */
  const { askLines } = require('../../media/opencode-chat.js').create({ AGENT: 'OpenCode', window: {}, P });
  for (const [tool, words] of [['bash', 'Allow this bash command?'], ['shell', 'Allow this shell command?']]) {
    const lines = { label: 'Allow', tool };
    askLines(lines, { kind: 'command', tool, command: 'ls' });
    assert.deepEqual([lines.label, lines.tool], [words, ''], `an OpenCode page's command request (opencode-chat.js askLines): "${words}"`);
  }
  assert.ok(P.isShell('shell') && P.isShell('bash'), "OpenCode's shell tools are shells");
  assert.match(PAGE, /label: tool === 'Write' \? 'Allow write to' : 'Make this edit to', tool: `\$\{name\}\?`, file: name \}/,
    'on a Claude Code page in the new look');
  assert.match(PAGE, /entry\.heading\.replaceChildren\(el\('span', lines\.headed \? 'perm-label perm-heading' : 'perm-label', lines\.label\), toolNameOf\(lines\),/, 'the title is drawn with it');
  assert.match(CSS, /\n\.perm-title \.perm-file \{\n\s*font-family: var\(--mono\);\n\s*font-size: inherit;\n\}/);
  assert.match(CSS, /\n\.perm-title \.tool-name \{\n\s*font-weight: 700;\n\}/, 'in bold, as the name is');
});

/* What Claude Code asks for a command it may run with a folder outside the project: a rule and that folder. */
const COMMAND = M.permissionOf({ tool_name: 'Bash', input: { command: 'touch t1.txt' }, permission_suggestions: [
  { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch t1.txt' }], behavior: 'allow', destination: 'localSettings' },
  { type: 'addDirectories', directories: ['/w/runs/project'], destination: 'localSettings' },
] });
const words = (req, place) => P.allowLabel(req, 'Claude Code', place).parts.map((p) => p.t).join('');

test('once another place is picked the second answer words the grant as the panel does for that place', () => {
  assert.deepEqual(['session', 'localSettings', 'projectSettings', 'userSettings'].map((p) => words(COMMAND, p)), [
    'Yes, allow touch t1.txt for this session, and access to …/runs/project/',
    'Yes, allow touch t1.txt for this project (just you), and lasting access to …/runs/project/',
    'Yes, allow touch t1.txt for this project (shared), and lasting access to …/runs/project/',
    'Yes, allow touch t1.txt for all projects, and lasting access to …/runs/project/',
  ], 'access lasts only where the grant is kept');
  assert.deepEqual(P.allowLabel(COMMAND, 'Claude Code', 'session').parts.find((p) => p.k === 'u'), { t: 'this session', k: 'u', title: 'Only for this session (not saved)' });
  const unnamed = { ...COMMAND, places: COMMAND.places.map(({ label, ...p }) => p) };
  assert.deepEqual(['session', 'userSettings'].map((p) => words(unnamed, p)), [
    'Yes, allow touch t1.txt for this session, and access to …/runs/project/',
    'Yes, allow touch t1.txt for all projects, and lasting access to …/runs/project/',
  ], "a request that does not word each place gets the panel's words all the same");

  const two = M.permissionOf({ tool_name: 'Bash', input: { command: 'make && make test' }, permission_suggestions: [
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'make' }, { toolName: 'Bash', ruleContent: 'make test' }, { toolName: 'Bash', ruleContent: 'make lint' }], behavior: 'allow', destination: 'localSettings' },
    { type: 'addDirectories', directories: ['/w/runs/project', '/w/runs/other'], destination: 'localSettings' },
  ] });
  assert.deepEqual(['session', 'projectSettings'].map((p) => words(two, p)), [
    'Yes, allow make and 2 more for this session, and access to 2 directories',
    'Yes, allow make and 2 more for this project (shared), and lasting access to 2 directories',
  ], 'with more rules and folders');
  const folder = M.permissionOf({ tool_name: 'Edit', input: { file_path: '/w/runs/other/a.txt', old_string: 'a', new_string: 'b' }, permission_suggestions: [
    { type: 'addDirectories', directories: ['/w/runs/other'], destination: 'session' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
  ] });
  assert.deepEqual(['session', 'userSettings'].map((p) => words(folder, p)), [
    'Yes, allow access to …/runs/other/ for this session, and all edits and deletes this session',
    'Yes, allow access to …/runs/other/ for all projects, and all edits and deletes this session',
  ], 'a folder alone is access to it wherever it is kept');
  assert.equal(words(COMMAND, ''), 'Yes, allow touch t1.txt for this project (just you), and lasting access to …/runs/project/', 'the place it suggests, before any is picked');
});

/* An answer of the card, `primary` when lit, that the focus can land on. */
function answerButton(decision, cls = '') {
  const b = el('button', cls);
  b.dataset.decision = decision;
  b.closest = (sel) => (sel === 'button[data-decision]' ? b : null);
  return b;
}

test('the answer lit follows the focus and stays lit after it leaves, and Enter gives it', () => {
  const b = (decision, extra = {}) => ({ dataset: { decision }, hidden: false, disabled: false, ...extra });
  const [yes, save, no] = [b('allowOnce'), b('allowSession'), b('deny')];
  assert.equal(RC.litAnswer([yes, save, no], 'allowSession'), save, 'the one the focus was last on');
  assert.equal(RC.litAnswer([yes, save, no], ''), yes, 'the first before the focus has been on any');
  assert.equal(RC.litAnswer([b('allowOnce', { hidden: true }), b('allowSession', { hidden: true }), no], 'allowSession', true), no, 'No once all of the change was rejected');
  assert.equal(RC.litAnswer([yes, b('allowSession', { disabled: true }), no], 'allowSession').dataset.decision, 'allowSession', 'one just pressed stays lit');
  assert.equal(RC.litAnswer([], 'deny'), null);
  const cls = (on) => ({ contains: (c) => on && c === 'primary' });
  assert.equal(RC.highlighted([b('allowOnce', { classList: cls(false) }), b('allowSession', { classList: cls(true) }), no]).dataset.decision, 'allowSession', 'Enter gives the one lit');
  assert.equal(RC.highlighted([b('allowOnce', { classList: cls(false) }), b('allowSession', { classList: cls(true), hidden: true }), no]).dataset.decision, 'allowOnce');

  const paintLit = new Function('RC', `${slice('  function paintLit(entry) {', '\n  function setOpen(')}\nreturn paintLit;`)(RC);
  const wire = new Function('entry', 'RC', 'NEW_LOOK', 'paintLit', 'CAPS', slice("        if (RC && NEW_LOOK) {\n          entry.actions.dataset.lit = '';", "        entry.hint = el('div', 'prompt-hint'"));
  const entry = { actions: el('div', 'perm-actions'), decide: [answerButton('allowOnce', 'primary'), answerButton('allowSession'), answerButton('deny')], item: { kind: 'permission', decision: null }, choiceKey: '' };
  const box = el('input');
  box.closest = () => null;
  entry.actions.append(...entry.decide, box);
  wire(entry, RC, true, paintLit, new Set());
  const lit = () => entry.decide.filter((x) => x.classList.contains('primary')).map((x) => x.dataset.decision);
  assert.equal(entry.actions.dataset.lit, '', 'the card says its answer lit moves');
  fire(entry.actions, 'focusin', { target: entry.decide[1] });
  assert.deepEqual(lit(), ['allowSession'], 'the place menu gives the focus back to the second answer, which is lit then');
  fire(entry.actions, 'focusin', { target: box });
  assert.deepEqual(lit(), ['allowSession'], 'and stays lit when the focus goes on');
  entry.rejectsAll = true;
  entry.decide[0].hidden = true;
  entry.decide[1].hidden = true;
  paintLit(entry);
  assert.deepEqual(lit(), ['deny'], 'all of the change rejected, No is lit');
  entry.decide[1].hidden = false;
  entry.rejectsAll = false;
  entry.lit = '';
  entry.choiceKey = '[{"id":"keep"}]';
  fire(entry.actions, 'focusin', { target: entry.decide[1] });
  assert.deepEqual([entry.lit, lit()], ['', ['deny']], 'answers the agent lists itself keep their own lighting');
  entry.choiceKey = '';
  entry.item.decision = 'allowOnce';
  fire(entry.actions, 'focusin', { target: entry.decide[1] });
  assert.equal(entry.lit, '', 'nor does an answered request change');
  const other = { actions: el('div', 'perm-actions'), decide: [answerButton('allowOnce', 'primary')] };
  wire(other, null, true, paintLit, new Set());
  assert.deepEqual([other.actions.dataset.lit, (other.actions.listeners.focusin || []).length], [undefined, 0], "a Codex page's card keeps its first lit");
  const opencode = { actions: el('div', 'perm-actions'), decide: [answerButton('allowOnce', 'primary')] };
  wire(opencode, null, true, paintLit, new Set(['acpRequests']));
  assert.deepEqual([opencode.actions.dataset.lit, (opencode.actions.listeners.focusin || []).length], ['', 1],
    "the card of an ACP program's request, an OpenCode or Antigravity page's, lights the answer the focus is on too (log-focus.test.js)");

  assert.match(PAGE, /const untitled = hook\('answerUntitled'\);\n\s*if \(NEW_LOOK && untitled\) untitled\(entry\);\n\s*if \(RC && NEW_LOOK\) paintLit\(entry\);/, 'each time the card is filled');
  assert.match(PAGE, /const lit = RC && NEW_LOOK && !entry\.approvalCard && !entry\.choiceKey \? RC\.highlighted\(entry\.decide\)\n\s*: CAPS\.has\('acpRequests'\) && !entry\.approvalCard \? [^\n]* : null;\n\s*if \(lit\) \{ answer\(entry, lit\.dataset\.decision\); return true; \}/,
    'Enter on the card gives the answer lit');
  assert.match(CSS, /body \.permission:not\(\.settled\) \.perm-actions:not\(\[data-lit\]\) > button\[data-decision\]:first-child,\nbody \.permission:not\(\.settled\) \.perm-actions\[data-lit\] > button\.primary\[data-decision\] \{/,
    "Claude Code's card fills the answer lit, the pointer over it too; another card its first");
});

test("the place's hover says what the place means and no more, the arrow's the same, and the second answer has none of its own", () => {
  const doc = fakeDocument();
  const PLACE_KEYS = 'Left or Right arrow changes where this is saved';
  /* Without the name's places to wrap (NB, claude-name-breaks.test.js), which this fake document cannot make. */
  const putGrant = new Function('el', 'document', 'RC', 'NB', 'openPlaces', 'PLACE_KEYS', `${slice('  function putGrant(entry, grant) {', '  const PLACE_KEYS')}\nreturn putGrant;`)(el, doc, RC, null, () => {}, PLACE_KEYS);
  const entry = { decide: [el('button'), el('button'), el('button')], places: P.grantPlaces(COMMAND) };
  putGrant(entry, P.allowLabel(COMMAND, 'Claude Code', 'session'));
  const second = entry.decide[1];
  const place = second.querySelector('.perm-place');
  const more = second.querySelector('.perm-more');
  assert.deepEqual([place.textContent, place.title], ['this session', 'Only for this session (not saved)'], 'the place, without the keys that change it');
  assert.equal(more.title, 'Only for this session (not saved)', 'the arrow beside it');
  assert.equal(second.getAttribute('aria-description'), P.allowLabel(COMMAND, 'Claude Code', 'session').readOut, 'the keys are told to a screen reader, and the rule and the folder in full');
  assert.equal(second.querySelector('b').title, '', 'a rule shown whole has no hover');

  /* The lines of the permission fill that give the second answer its tooltip, run for a page of `agent` and look. */
  const titled = new Function('entry', 'grant', 'NEW_LOOK', 'AGENT', 'hook', slice("          entry.decide[1].title = grant ? grant.title : '';", '          if (RC && NEW_LOOK) paintLit(entry);'));
  for (const [look, agent, grant, want] of [
    [true, 'Claude Code', P.allowLabel(COMMAND, 'Claude Code', 'session'), ''],
    [true, 'Claude Code', { text: 'Yes, allow all edits and deletes this session', title: 'this session' }, ''],
    [false, 'Claude Code', { text: 'Yes, allow ls', title: 'Bash(ls)\nSaved for you alone in this project' }, 'Bash(ls)\nSaved for you alone in this project'],
    [true, 'Codex', { text: 'Allow ls in this project', title: 'Bash(ls)' }, 'Bash(ls)'],
  ]) {
    const e = { decide: [el('button'), el('button'), el('button')] };
    titled(e, grant, look, agent, pageHook({ AGENT: agent }));
    assert.equal(e.decide[1].title, want, `${agent}, ${look ? 'new' : 'older'} look: ${grant.text}`);
  }
});
