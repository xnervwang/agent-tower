// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the end of a call's row on a Claude Code page where the Claude Code panel's new look words them by
 * what the program says of the call (media/claude-end-words.js, wired in media/chat.js; the engine's `unrecorded` and
 * `uncounted`, carried by src/ui/view-model.js):
 *  - a call declined where the program did not say why it did not run: Not applied for an Edit, a Write or a
 *    NotebookEdit, its caret after it; Failed for an MCP call; nothing for any other; Declined where the program said;
 *  - a Write whose result tells no lines it added or removed: its text counted by its lines alone ("3 lines");
 *  - a failed Bash call: its exit code where its result's first line names it, else Failed.
 * None of it on a Codex or an OpenCode page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CEW = require('../../media/claude-end-words.js');
const EFAIL = require('../../media/claude-edit-failure.js');
const EF = require('../../media/claude-ended-fold.js');
const RC = require('../../media/claude-request-card.js');
const CL = require('../../media/claude-count-lead.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');
const { el, fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const TEXT = '# Streaming\n\nFiles over 5 MB are read a line at a time.\n';

function pageLine(has) {
  const line = PAGE.split('\n').find((l) => l.includes(has));
  assert.ok(line, `chat.js has ${has}`);
  return line.trim();
}
/* What chat.js makes of `name` (a const of one line) on a page of agent `agent`, given the page's other names. */
function pageValue(start, agent, names = {}) {
  const line = pageLine(start);
  const keys = ['AGENT', 'window', ...Object.keys(names)];
  return new Function(...keys, `${line}\nreturn ${start.replace(/^const /, '').replace(/ =.*$/, '')};`)(agent, { ClaudeEndWords: CEW }, ...Object.values(names));
}
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };

test('a call declined where the program did not say why: Not applied for a change, Failed for an MCP call, nothing for the others', () => {
  const said = (name, over = {}) => CEW.declinedWord({ kind: 'tool', name, state: 'error', outcome: 'declined', unrecorded: true, ...over }, 'Declined');
  assert.deepEqual(['Edit', 'Write', 'NotebookEdit'].map((n) => said(n)), ['Not applied', 'Not applied', 'Not applied']);
  assert.equal(said('mcp__tracker__get_issue'), 'Failed');
  assert.deepEqual(['Bash', 'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'TodoWrite', 'Skill', 'Agent', 'Task', 'PowerShell'].map((n) => said(n)),
    ['', '', '', '', '', '', '', '', '', '', '']);
  assert.deepEqual(['AskUserQuestion', 'ExitPlanMode'].map((n) => said(n)), ['Declined', 'Declined'], 'a question and a plan keep their own rows\' words');
  assert.deepEqual(['Edit', 'Bash', 'mcp__tracker__get_issue'].map((n) => said(n, { unrecorded: undefined })), ['Declined', 'Declined', 'Declined'],
    'a call the program says was declined says Declined, as the panel\'s does');
  assert.equal(CEW.declinedWord({ name: 'Edit', unrecorded: true }, 'Stopped'), 'Stopped', 'only Declined is worded so');
  assert.equal(CEW.declinedWord({ name: 'Edit', unrecorded: true }, 'Interrupted'), 'Interrupted');
});

test('the manual says what Declined and Not applied at a row\'s end mean, and that a declined change was not written', () => {
  const docs = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'claude.md'), 'utf8');
  const row = docs.split('\n').find((l) => l.startsWith(`| **Declined** or **${CEW.NOT_APPLIED}** on a call's row |`));
  assert.ok(row, 'the table of what a Claude Code page shows has a row for the two words');
  assert.match(row, /\*\*Declined\*\*: you said no to the call/, 'Declined: the user said no');
  assert.match(row, /\*\*Not applied\*\*: Claude Code didn't record why a change didn't run/, 'Not applied: the program kept no reason');
  assert.match(row, /without red and green/, 'how such a change is drawn');
  assert.match(row, /a declined change wasn't written to the file/, 'and what that says about the file');
});

test('Not applied is a declined call\'s pill with the caret after it, one button named "Not applied, diff"', () => {
  const change = vm.changeOf('Write', { file_path: '/w/docs/streaming.md', content: TEXT }, 'claude');
  const item = { kind: 'tool', name: 'Write', state: 'error', outcome: 'declined', unrecorded: true, result: NO, change };
  const declined = P.outcomeOf('Claude Code', item);
  const words = CEW.declinedWord(item, declined.label);
  assert.equal(words, 'Not applied');
  assert.equal(EF.folds({ item, words, declined, failed: false, change }), true);
  const state = el('span', 'tool-state');
  const h = fakeEl('div');
  h.append(state, el('span', 'chev'));
  state.textContent = words;
  EF.paint(state, true, true, DOC);
  assert.equal(state.getAttribute('role'), 'button');
  assert.equal(state.getAttribute('aria-label'), 'Not applied, diff');
  assert.equal(EF.folds({ item: { ...item, name: 'Bash', change: null }, words: CEW.declinedWord({ ...item, name: 'Bash' }, 'Declined'), declined, change: null }), false,
    'a row that says nothing has no button');
});

test('chat.js words a row so on a Claude Code page only', () => {
  assert.equal(pageValue('const CEW = AGENT', 'Claude Code'), CEW);
  assert.equal(pageValue('const CEW = AGENT', 'OpenCode'), null, 'not on an OpenCode page');
  assert.equal(pageValue('const CEW = AGENT', 'Codex'), null, 'nor on a Codex page');
  const item = { kind: 'tool', name: 'Edit', state: 'error', outcome: 'declined', unrecorded: true, result: NO };
  const declined = { label: 'Declined', reason: '' };
  const word = (agent) => pageValue('const declinedWord = ', agent, { declined, item, CEW: pageValue('const CEW = AGENT', agent) });
  assert.deepEqual(['Claude Code', 'OpenCode', 'Codex'].map(word), ['Not applied', 'Declined', 'Declined']);
  assert.match(PAGE, /if \(declined\) entry\.state\.textContent = declinedWord;/);
  assert.match(PAGE, /const declinedFailed = !!CEW && !!declined && declinedWord === CEW\.FAILED;\n\s*if \(shellWord \|\| declinedFailed\) entry\.state\.classList\.add\('ef-word'\);/,
    'an MCP call that says Failed is drawn as a failed one');
  assert.match(PAGE, /entry\.state\.classList\.toggle\('declined', !!declined\);\n\s*\/\*[^*]*\*\/\n\s*if \(declinedFailed\) entry\.state\.classList\.remove\('declined'\);/,
    'not as a declined one');
  assert.match(PAGE, /else if \(bgStopped\) entry\.state\.textContent = 'Stopped';\n\s*else if \(bgFailed\) entry\.state\.textContent = 'Failed';\n\s*else if \(shellWord\) entry\.state\.textContent = shellWord;/,
    'Failed after the words a command has of its own');
});

test('a failed Bash call says its exit code where its first line names it, else Failed, the line left in its output', () => {
  const LINT = 'src/parse.js\n  14:7  error  part9 is unused\n\n1 problem\nError: Exit code 1';
  assert.equal(CEW.leadCode('Bash', 'Exit code 2\nnpm ERR! lint failed'), 2);
  assert.equal(CEW.leadCode('Bash', 'Exit code 2'), 2);
  assert.equal(CEW.leadCode('Bash', LINT), null, 'a code on its last line is not read');
  assert.equal(CEW.leadCode('Bash', 'Error: Exit code 1\nmore'), null, 'nor one after other words');
  assert.equal(CEW.leadCode('Bash', 'Exit code 0\nx'), null);
  assert.equal(CEW.leadCode('PowerShell', 'Exit code 2\nx'), 2, 'a PowerShell call\'s too');
  assert.equal(CEW.leadCode('Read', 'Exit code 2\nx'), null, 'only a command\'s');
  assert.equal(P.exitCode('Bash', LINT), 1, 'which the page reads as before on other pages');
  const failed = (result, over = {}) => CEW.shellFailed({ kind: 'tool', name: 'Bash', state: 'error', result, ...over }, CEW.leadCode('Bash', result), EFAIL.ownError);
  assert.equal(failed(LINT), 'Failed');
  assert.equal(failed('Exit code 2\nnpm ERR!'), '', 'a row that says its code says no more');
  assert.equal(failed(NO), '', 'nor a declined one');
  assert.equal(failed('[Request interrupted by user for tool use]'), '', 'nor a stopped one');
  assert.equal(failed('Error: x', { autoBlock: 'risky' }), '', 'nor one auto mode refused');
  assert.equal(failed('Error: x', { refusedBy: 'hook' }), '', 'nor one a hook refused');
  assert.equal(failed('Error: x', { name: 'Read' }), '', 'only a Bash call\'s');
  const code = (agent, result) => {
    const C = pageValue('const CEW = AGENT', agent);
    return pageValue('const shown = killedByStop', agent, { code: P.exitCode('Bash', result), given: null, killedByStop: false, lead: C ? C.leadCode('Bash', result) : null, CEW: C });
  };
  assert.deepEqual(['Claude Code', 'OpenCode', 'Codex'].map((a) => code(a, LINT)), [null, 1, 1], 'on a Claude Code page only');
  assert.deepEqual(['Claude Code', 'OpenCode'].map((a) => code(a, 'Exit code 3\nx')), [3, 3]);
  assert.match(PAGE, /entry\.exitKept = code != null && shown == null;/);
  assert.match(PAGE, /entry\.exit\.hidden = shown == null;\n\s*put\(entry\.exit, shown == null \? '' : `Exit code \$\{shown\}`\);/, 'the row says the code it reads so');
  assert.match(PAGE, /entry\.exitAtEnd = code != null;\n\s*if \(entry\.exitKept\) entry\.exitAtEnd = false;/, 'and its output keeps one the row does not say');
  assert.match(PAGE, /window\.ClaudeFailedOut\.takes\(it\.name, shell && \(entry\.exitAtEnd \|\| entry\.exitKept\), result\)/,
    'its output is still a failed command\'s, its lines one at a time');
});

test('a Write whose result tells no lines it added or removed counts its text by its lines alone, its caret after them', () => {
  const run = (engine, toolResult) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'w1', name: 'Write', input: { file_path: '/w/docs/streaming.md', content: TEXT }, at: 2 },
    { type: 'toolResult', id: 'w1', content: 'File created successfully at: /w/docs/streaming.md', isError: false, at: 3, ...toolResult },
    { type: 'turnEnd', turnId: 't1', at: 4 }], vm.initialState(), 4).items.find((it) => it.kind === 'tool');
  const whole = run('claude', { uncounted: true }).change;
  assert.equal(whole.whole, true);
  assert.equal(whole.uncounted, true);
  assert.equal(whole.lines, 3);
  assert.deepEqual(whole.rows.map((r) => [r.k, r.o, r.n]), [[' ', 1, 1], [' ', 2, 2], [' ', 3, 3]], 'the text written, each line numbered from 1');
  assert.deepEqual(run('claude', {}).change.rows.map((r) => r.k), ['+', '+', '+'], 'one whose account says it made the file keeps its lines added');
  assert.deepEqual(run('opencode', { uncounted: true }).change.rows.map((r) => r.k), ['+', '+', '+'], 'not on an OpenCode conversation');
  assert.deepEqual(run('claude', { uncounted: true, isError: true }).change.rows.map((r) => r.k), ['+', '+', '+'], 'nor for a failed write');
  assert.equal(CL.labelOf(whole, RC.countParts).lead, '3 lines', 'its row says "3 lines" (claude-count-lead.js)');
});

test('the view keeps unrecorded for a Claude Code call declined so, and for no other', () => {
  const run = (engine, ev) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'git push' }, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, at: 3, ...ev },
    { type: 'turnEnd', turnId: 't1', at: 4 }], vm.initialState(), 4).items.find((it) => it.kind === 'tool');
  assert.equal(run('claude', { outcome: 'declined', unrecorded: true }).unrecorded, true);
  assert.equal(run('claude', { outcome: 'declined' }).unrecorded, undefined);
  assert.equal(run('opencode', { outcome: 'declined', unrecorded: true }).unrecorded, undefined);
  assert.equal(run('claude', { outcome: 'interrupted', unrecorded: true }).unrecorded, undefined, 'only for a declined call');
});
