// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Write over a file that is there, before the call's result, as the Claude Code panel's new
 * look draws it: the text the Write writes, each line numbered from 1 with no fill and no sign (media/claude-whole-file.js),
 * while its request waits and after a declined or failed call, and at the row's right the count of those lines in the
 * quiet ink ("20 lines", media/claude-write-lines.css); once the result comes, the lines the Write changed, numbered as in the file. The request card
 * keeps the whole file's change, and so does Open diff (src/host/tool-diff.js). Other agents' rows and a Claude Code
 * Edit's are as they were (src/ui/view-model.js). Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const WF = require('../../media/claude-whole-file.js');
const RX = require('../../media/claude-row-context.js');
const { toolDiffSides } = require('../../src/host/tool-diff');
const { patchOf } = require('../../../src/engines/claude/edit-patch');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-write-lines.css'), 'utf8');

const FILE = '/w/proj/plan.txt';
const LINES = Array.from({ length: 20 }, (_, i) => `step ${String(i + 1).padStart(2, '0')}: item number ${i + 1}`);
const BEFORE = `${LINES.join('\n')}\n`;
const AFTER = BEFORE.replace('step 10: item number 10', 'step 10: item number ten');
/* The hunk Claude Code's account of that Write gives: the changed line with three lines on each side. */
const HUNK = [{ oldStart: 7, oldLines: 7, newStart: 7, newLines: 7,
  lines: [' step 07: item number 7', ' step 08: item number 8', ' step 09: item number 9', '-step 10: item number 10', '+step 10: item number ten',
    ' step 11: item number 11', ' step 12: item number 12', ' step 13: item number 13'] }];
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected.";

/* Rows written short: 'n:text' an unchanged line numbered n, '-n:text' removed, '+n:text' added; no number, none. */
const short = (list) => list.map((r) => (r.k === '~' ? `~${r.count}` : r.k === '@' ? '@' : `${r.k === ' ' ? '' : r.k}${r.k === '-' ? (r.o || '') : (r.n || '')}:${r.t}`));

/* A call of `tool` with `input` on an `engine` page, asked for with a request whose diff is `before` against `after`,
   and then, with `result`, its result: the call's item and the request's while it waits, and the call's at the end. */
function asked(engine, tool, input, { before = BEFORE, after = AFTER, result = null } = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-41' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'c-41', name: tool, input }, 2);
  s = vm.reduce(s, { type: 'permission', requestId: 'p-41', toolId: 'c-41',
    request: { kind: before ? 'edit' : 'write', tool, path: FILE, diff: { path: FILE, before, after } } }, 3);
  const waiting = { call: s.items.find((it) => it.kind === 'tool'), perm: s.items.find((it) => it.kind === 'permission') };
  if (result) s = vm.reduce(s, { type: 'toolResult', id: 'c-41', ...result }, 4);
  return { ...waiting, done: s.items.find((it) => it.kind === 'tool') };
}
const write = { file_path: FILE, content: AFTER };

test("a Claude Code Write over a file keeps the text it writes on its row while its request waits; the card keeps the file's change", () => {
  const { call, perm } = asked('claude', 'Write', write);
  assert.equal(call.change.kind, 'write', 'the change of its own input, not of the file');
  assert.deepEqual(call.change.rows.map((r) => r.t), AFTER.split('\n').slice(0, 20), 'the text it writes, every line of it');
  assert.ok(call.change.rows.every((r) => r.k === '+' && r.n === undefined), 'no line removed, none numbered as in the file');
  const whole = WF.wholeFile(call.change);
  assert.ok(whole, 'drawn as a whole file');
  assert.deepEqual(whole.change.rows.map((r) => r.n), LINES.map((_, i) => i + 1), 'its lines numbered from 1, as the panel numbers the text of a Write');
  assert.equal(whole.digits, 2);
  assert.equal(perm.change.kind, 'edit', "the request's change is the file's");
  assert.deepEqual(short(perm.change.rows).filter((r) => /^[-+]/.test(r)), ['-10:step 10: item number 10', '+10:step 10: item number ten'], 'numbered as in the file');
  assert.equal(call.requestChange, perm.change, 'and the call keeps it, for Open diff');
});

test('a declined or failed Write still shows the text it writes; its result shows the lines it changed', () => {
  const declined = asked('claude', 'Write', write, { result: { content: DECLINE, isError: true, outcome: 'declined' } }).done;
  assert.equal(declined.state, 'error');
  assert.ok(WF.wholeFile(declined.change), 'the text it would have written, as the panel shows a declined Write');
  const failed = asked('claude', 'Write', write, { result: { content: 'File has not been read yet.', isError: true } }).done;
  assert.ok(WF.wholeFile(failed.change), 'and a failed one');
  const patch = patchOf('Write', { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: HUNK });
  const ran = asked('claude', 'Write', write, { result: { content: 'The file has been updated.', isError: false, display: { patch } } }).done;
  assert.equal(ran.change.kind, 'edit', 'once it has run, the lines it changed');
  assert.deepEqual(short(RX.rowContext(ran.change).rows), ['9:step 09: item number 9', '-10:step 10: item number 10', '+10:step 10: item number ten', '11:step 11: item number 11'],
    'numbered as in the file, one line on each side');
  assert.equal(WF.wholeFile(ran.change), null, 'no longer a whole file');
});

test('a new file, another agent and a Claude Code Edit are drawn as before', () => {
  const made = asked('claude', 'Write', write, { before: '' });
  assert.ok(WF.wholeFile(made.call.change), "a new file's Write shows its text, as before");
  assert.deepEqual(made.call.change.rows.map((r) => r.t), AFTER.split('\n').slice(0, 20));
  const other = asked('opencode', 'write', { filePath: FILE, content: AFTER });
  assert.equal(other.call.change, other.perm.change, "another agent's row takes the file's change, the only numbered one its result leaves it");
  assert.equal(other.call.requestChange, undefined);
  const edit = asked('claude', 'Edit', { file_path: FILE, old_string: 'step 10: item number 10', new_string: 'step 10: item number ten' });
  assert.deepEqual(short(edit.call.change.rows), ['-:step 10: item number 10', '+:step 10: item number ten'], "a Claude Code Edit's row keeps the change of its own strings");
  assert.equal(edit.call.requestChange, undefined, 'and keeps nothing else');
});

test("Open diff on the waiting Write's row: the file as it is against what the Write writes", () => {
  const { call, done } = asked('claude', 'Write', write);
  assert.deepEqual(toolDiffSides(call, BEFORE), { before: BEFORE, after: AFTER, whole: true }, "from the request's change the call keeps");
  assert.deepEqual(toolDiffSides(done, null), { before: BEFORE, after: AFTER, whole: true }, 'whether or not the file can be read');
  const patch = patchOf('Write', { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: HUNK });
  const ran = asked('claude', 'Write', write, { result: { content: 'The file has been updated.', isError: false, display: { patch } } }).done;
  assert.deepEqual(toolDiffSides(ran, AFTER), { before: BEFORE, after: AFTER, whole: true }, 'and once it has run, from its result');
});

test('the count a write\'s row shows before its result: its lines, as the panel writes "20 lines"', () => {
  const { call } = asked('claude', 'Write', write);
  assert.equal(WF.linesWord(call.change), '20 lines');
  assert.equal(WF.linesWord(vm.changeOf('Write', { file_path: FILE, content: 'one line\n' })), '1 line');
  const many = vm.changeOf('Write', { file_path: FILE, content: `${Array.from({ length: 1234 }, (_, i) => `l${i}`).join('\n')}\n` });
  assert.ok(many.rows.length < 1234 && many.added === 1234, 'a long text keeps only its first rows');
  assert.equal(WF.linesWord(many), '1,234 lines', 'all its lines counted, the thousands grouped');
  const patch = patchOf('Write', { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: HUNK });
  const ran = asked('claude', 'Write', write, { result: { content: 'The file has been updated.', isError: false, display: { patch } } }).done;
  assert.equal(WF.linesWord(ran.change), '', 'none for the lines a Write changed');
  assert.equal(WF.linesWord(null), '');
});

test('the page writes that count at the row\'s right while the call runs, in the quiet ink at 12/13 of the chat\'s text', () => {
  assert.match(PAGE, /const WF = AGENT !== 'Codex' && window\.ClaudeWholeFile \? window\.ClaudeWholeFile : null;/, 'on a Claude Code or OpenCode page');
  assert.match(PAGE, /const lines = WF && item\.state === 'running' && !declined \? WF\.linesWord\(item\.change\) : '';\n\s*entry\.state\.classList\.toggle\('write-lines', !!lines\);/,
    'only while the call has no result');
  const said = PAGE.indexOf("else if (lines) entry.state.textContent = lines;");
  const blank = PAGE.indexOf("else if (item.state === 'error' || waiting) entry.state.textContent = '';");
  assert.ok(said > 0 && blank > said, 'ahead of the branch that leaves a waiting row without words');
  const m = /body:not\(\[data-agent="Codex"\]\) \.tool-head > \.tool-state\.write-lines \{([^}]*)\}/.exec(CSS);
  assert.ok(m, 'its rule');
  for (const d of ['color: var(--cc-quiet, var(--muted));', 'font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);', 'font-variant-numeric: tabular-nums;']) assert.ok(m[1].includes(d), d);
  assert.ok(at('chat.css') >= 0 && at('chat.css') < at('claude-write-lines.css'), "after chat.css, whose running row's words it recolours");
});
