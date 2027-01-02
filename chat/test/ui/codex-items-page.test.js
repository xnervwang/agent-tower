// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the rows of a Codex turn drawn in Codex's words: a command Codex read as reading, listing or searching
 * files (its commandActions), an MCP call named by its server's and tool's titles, the end of a command's card from its
 * exit code, an image Codex looked at shown small, and the card of a turn's changes (turn/diff/updated with its files).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

const T = 1700000000000;
function codex(events) {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events], s, T);
}
const tools = (s) => s.items.filter((i) => i.kind === 'tool');

test('the view model keeps what Codex read a command as, the MCP names and the files of a turn\'s diff', () => {
  const s = codex([
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'cat src/report.py', commandActions: [{ type: 'read', command: 'cat src/report.py', name: 'report.py', path: 'src/report.py' }] }, at: T + 1 },
    { type: 'toolCall', id: 'c2', name: 'shell', input: { command: 'rg total src', commandActions: [{ type: 'search', command: 'rg total src', query: 'total', path: 'src' }] }, at: T + 2 },
    { type: 'toolCall', id: 'c3', name: 'shell', input: { command: 'make', commandActions: [{ type: 'unknown', command: 'make' }] }, at: T + 3 },
    { type: 'toolCall', id: 'c4', name: 'budget_db_lookup', input: { month: 'oct' }, mcp: { server: 'budget_db', tool: 'lookup', serverTitle: 'Budget Db', toolTitle: 'Look up budget rows', invoking: 'Looking up rows', invoked: 'Looked up rows' }, at: T + 4 },
    { type: 'other', kind: 'turn/diff/updated', id: 'diff:t1', status: 'done', title: 'Changed 2 files (+3 -1)', text: 'diff --git a/a.py b/a.py\n--- a/a.py\n+++ b/a.py\n@@ -1 +1,2 @@\n-x\n+y\n+z\n',
      detail: { files: [{ path: 'src/a.py', kind: 'update', added: 2, removed: 1 }, { path: 'NOTES.md', kind: 'add', added: 1, removed: 0 }, { path: 'bad\npath', added: 1 }] }, at: T + 5 },
  ]);
  const [read, search, make, mcp] = tools(s);
  assert.deepEqual(read.actions, [{ type: 'read', name: 'report.py', path: 'src/report.py' }]);
  assert.deepEqual(read.file, { path: 'src/report.py' }, 'the one file it read is linked');
  assert.deepEqual(search.actions, [{ type: 'search', path: 'src', query: 'total' }]);
  assert.equal(search.file, undefined);
  assert.equal(make.actions, undefined, 'a command Codex could not read stays a command');
  assert.deepEqual(mcp.mcp, { server: 'budget_db', tool: 'lookup', serverTitle: 'Budget Db', toolTitle: 'Look up budget rows', invoking: 'Looking up rows', invoked: 'Looked up rows' });
  const diff = s.items.find((i) => i.kind === 'other');
  assert.deepEqual(diff.files, [{ path: 'src/a.py', kind: 'update', added: 2, removed: 1 }, { path: 'NOTES.md', kind: 'add', added: 1, removed: 0 }], 'a malformed path is left out');
  assert.ok(diff.change, 'and the diff its View changes shows');
});

test('a command Codex read as reading, searching or listing files, and an MCP call, are named in Codex\'s words', () => {
  assert.deepEqual(O.callHead({ actions: [{ type: 'read', path: 'src/report.py', name: 'report.py' }] }), { name: 'Read', summary: 'src/report.py' });
  assert.deepEqual(O.callHead({ actions: [{ type: 'read', path: 'a.py' }, { type: 'read', name: 'b.py' }] }), { name: 'Read', summary: 'a.py, b.py' });
  assert.deepEqual(O.callHead({ actions: [{ type: 'search', query: 'total', path: 'src' }] }), { name: 'Searched', summary: 'for total in src' });
  assert.deepEqual(O.callHead({ actions: [{ type: 'listFiles', path: 'src' }] }), { name: 'Listed', summary: 'src' });
  assert.deepEqual(O.callHead({ actions: [{ type: 'listFiles' }] }), { name: 'Listed', summary: 'files' });
  assert.deepEqual(O.callHead({ actions: [{ type: 'read', path: 'a.py' }, { type: 'search', query: 'x' }] }), { name: 'Explored', summary: 'read a.py, searched for x' });
  assert.equal(O.callHead({ actions: [{ type: 'read', path: 'a' }, { type: 'unknown' }] }), null, 'one it could not read keeps the command');
  assert.equal(O.callHead({ name: 'shell' }), null);
  const m = { server: 'budget_db', tool: 'lookup', serverTitle: 'Budget Db', toolTitle: 'Look up budget rows', invoking: 'Looking up rows', invoked: 'Looked up rows' };
  assert.deepEqual(O.callHead({ mcp: m, state: 'running' }), { name: 'Budget Db', summary: 'Looking up rows' });
  assert.deepEqual(O.callHead({ mcp: m, state: 'done' }), { name: 'Budget Db', summary: 'Looked up rows' });
  assert.deepEqual(O.callHead({ mcp: m, state: 'error' }), { name: 'Budget Db', summary: 'Look up budget rows' }, 'a failed call is named by its title');
  assert.deepEqual(O.callHead({ mcp: { server: 'x', tool: 'y', serverTitle: 'X' }, state: 'done' }), { name: 'X', summary: 'y' });
  assert.match(PAGE, /const named = own \|\| \(review && review\.head\) \|\| \(problems && problems\.head\) \|\| O\.callHead\(item\) \|\| \(viewed[^\n]*\n\s*entry\.name\.textContent = asking \? 'Question' : named \? named\.name : callName\(item\);/);
  assert.match(PAGE, /const said = inFolder\(P\.superviseWords\(item\.name, \(plain \? plain\.words : named \? named\.summary : item\.summary\) \|\| '', titleBy\)\);/,
    'the row text comes from the matching head, or from plain on a Claude Code page only (rowPlainHead needs CALLHEAD)');
  assert.match(PAGE, /function rowPlainHead\(item\) \{\n\s*if \(!CALLHEAD \|\| /);
  assert.match(PAGE, /function callWord\(name\) \{\n\s*return Object\.prototype\.hasOwnProperty\.call\(CODEX_CALL_NAMES, name\) \? CODEX_CALL_NAMES\[name\] : '';/,
    'the name of a Codex call\'s kind is codex-chat.js\'s');
  assert.match(PAGE, /\.\.\.\(AGENT === 'Codex' \? \{ callWord, marksGoal: cxYes \} : \{\}\)/, 'given where the engine is Codex');
  assert.match(PAGE, /const callName = \(item\) => \{\n\s*const cxWord = hook\('callWord'\);\n\s*return \(cxWord && cxWord\(item\.name\)\) \|\| \(TN \? TN\.toolName\(item\.name\) : item\.name\);/,
    'a Codex call named by nothing else takes the name of its kind of call, or its tool\'s; a Claude Code page alone (TN) names a tool\'s older name by its present one');
  assert.match(PAGE, /const TN = AGENT === 'Claude Code' && window\.ClaudeToolNames \? window\.ClaudeToolNames : null;/);
  assert.match(PAGE, /if \(!shut && P\.isShell\(item\.name\) && !named && !entry\.shownOnce/, 'a read is a line, not an open command card');
});

test('a failed command names its exit code at the end of its row, from the exit code Codex gives, as on the other pages', () => {
  assert.equal(O.commandFooter, undefined, 'no Success, Exit code N or Stopped under its output, as Codex\'s own card ends');
  assert.equal(O.failedCode({ exitCode: 3 }), 3);
  assert.equal(O.failedCode({ exitCode: 0 }), null);
  assert.equal(O.failedCode(null), null);
  assert.match(PAGE, /const given = O\.failedCode\(item\.display\);\n\s*const code = item\.state === 'error' \? \(given != null \? given : P\.exitCode\(item\.name, item\.result\)\) : null;/);
  assert.match(PAGE, /\n\s*entry\.exitAtEnd = code != null;/);
  assert.ok(!CSS.includes('.tool-end.failed'), 'no line under the output says how it ended');
});

test('an image Codex looked at shows small under its row', () => {
  assert.equal(O.viewedImage('Codex', 'read', { path: '/w/app/october.png' }), '/w/app/october.png');
  assert.equal(O.viewedImage('Codex', 'read', { path: 'C:\\w\\shot.JPG' }), 'C:\\w\\shot.JPG');
  assert.equal(O.viewedImage('Codex', 'read', { path: 'chart.png' }), '', 'a relative path is not read');
  assert.equal(O.viewedImage('Codex', 'read', { path: '/w/app/report.py' }), '');
  assert.equal(O.viewedImage('Codex', 'shell', { path: '/w/a.png' }), '');
  assert.equal(O.viewedImage('OpenCode', 'read', { path: '/w/a.png' }), '', 'only Codex says a read is a look at an image');
  assert.match(PAGE, /const viewed = O\.viewedImage\(AGENT, item\.name, item\.file\);\n[^\n]*\n\s*const problems = O\.diagnosticsView\(item\);\n(?:[^\n]*\n){3}\s*const named = own \|\| \(review && review\.head\) \|\| \(problems && problems\.head\) \|\| O\.callHead\(item\) \|\| \(viewed \? \{ name: 'Viewed', summary: item\.summary \} : null\);/, 'its row says Viewed');
  assert.match(PAGE, /const made = O\.generatedImage\(item\.name, item\.state, result, item\.display\) \|\| viewed;/);
  assert.match(PAGE, /entry\.madeBox\.classList\.toggle\('viewed', !!viewed && made === viewed\);/);
  assert.match(CSS, /\.md\.tool-image\.viewed img\.reply-image \{[^}]*max-width: min\(100%, 160px\);[^}]*max-height: 120px;/);
});

test('a turn\'s changes are a card of its files, their counts and View changes', () => {
  const one = O.changesCard({ files: [{ path: 'src/budget.py', kind: 'add', added: 2, removed: 0 }] });
  assert.deepEqual(one, { title: 'Edited budget.py', added: 2, removed: 0, list: false, rows: [{ path: 'src/budget.py', name: 'budget.py', dir: 'src', kind: 'add', added: 2, removed: 0 }], more: 0 });
  const files = Array.from({ length: 7 }, (_, i) => ({ path: `f${i}.js`, added: i, removed: 1 }));
  const many = O.changesCard({ files });
  assert.equal(many.title, 'Edited 7 files');
  assert.equal(many.added, 21);
  assert.equal(many.removed, 7);
  assert.equal(many.list, true);
  assert.equal(many.rows.length, O.FILES_SHOWN);
  assert.equal(many.more, 4);
  assert.equal(O.changesCard({ files }, true).rows.length, 7, 'Show 4 more files shows them all');
  assert.equal(O.otherStyle({ otherKind: 'turn/diff/updated', files: [{ path: 'a' }] }), 'changes');
  assert.equal(O.otherStyle({ otherKind: 'turn/diff/updated' }), 'row', 'a diff that names no files stays a row');
  assert.match(PAGE, /if \(style === 'changes'\) \{ createChanges\(entry\); return; \}/);
  assert.match(PAGE, /if \(entry\.changes\) \{ fillChanges\(entry, item\); return; \}/);
  assert.match(PAGE, /const changed = target\.closest\('button\.changes-file'\);\n\s*if \(changed && changed\.dataset\.path\) \{\n\s*if \(LOOK === 'codex'[^\n]*\n\s*else api\.postMessage\(\{ type: 'openFile', path: changed\.dataset\.path, line: 0, col: 0 \}\);/, 'a file\'s row opens the turn\'s diff on Codex\'s page, else the file');
  assert.match(PAGE, /entry\.diffBox\.hidden = !\(change && entry\.diffShown\);/, 'the diff shows on View changes');
  assert.match(CSS, /\.changes-box \{[^}]*border-radius: 8px;/);
  assert.match(CSS, /\.changes-icon \{[^}]*border-radius: 6px;/);
  /* Focus view keeps the card, as it keeps a plan. */
  const kept = P.focusHidden([{ id: 'i1', kind: 'other', otherKind: 'turn/diff/updated', files: [{ path: 'a' }], turn: 't' }, { id: 'i2', kind: 'tool', turn: 't' }]);
  assert.deepEqual([...kept], ['i2']);
});

test('once its turn has ended, a turn\'s change card goes in the turn\'s last reply, over its actions; while it runs it stays put', () => {
  const rows = [
    { id: 'i1', kind: 'user', turn: 't1' },
    { id: 'i2', kind: 'tool', turn: 't1' },
    { id: 'i3', kind: 'other', turn: 't1' },
    { id: 'i4', kind: 'tool', turn: 't1' },
    { id: 'i5', kind: 'text', turn: 't1' },
    { id: 'i6', kind: 'aside', turn: 't1' },
    { id: 'i7', kind: 'figures', turn: 't1' },
    { id: 'i8', kind: 'user', turn: 't2' },
  ];
  const card = { id: 'i3', turn: 't1' };
  assert.equal(P.changesSpot(rows, card, new Set()), null, 'not while the turn runs');
  assert.equal(P.changesSpot(rows, card, new Set(['t1'])), 'i5', 'after the reply');
  const noReply = rows.filter((r) => r.kind !== 'text');
  assert.equal(P.changesSpot(noReply, card, new Set(['t1'])), 'i4', 'after the last row of the turn when it has no reply');
  assert.equal(P.changesSpot([{ id: 'i3', kind: 'other', turn: 't1' }], card, new Set(['t1'])), null, 'nothing to go after');
  assert.match(PAGE, /placeFigures\(entry, item\);\n\s*endedTurns\.add\(item\.turn\);\n\s*placeChanges\(\);/, 'when the turn\'s figures come');
  assert.match(PAGE, /entry\.diffBox\.hidden = !\(change && entry\.diffShown\);\n\s*placeChanges\(\);/, 'and when the card is drawn after its turn ended, as on reopening');
  assert.match(PAGE, /if \(!host \|\| !host\.el \|\| !host\.el\.parentNode\) continue;\n\s*if \(LOOK === 'codex' && host\.el\.classList\.contains\('reply'\)\) \{\n\s*const acts = host\.acts && host\.acts\.parentNode === host\.el \? host\.acts : null;\n\s*if \(c\.el\.parentNode !== host\.el \|\| c\.el\.nextElementSibling !== acts\) host\.el\.insertBefore\(c\.el, acts\);/,
    'in the reply, after its words: before the actions, its time line being over the words on every page');
  assert.match(PAGE, /\} else if \(host\.el\.nextElementSibling !== c\.el\) host\.el\.after\(c\.el\);/, 'after the row when it is not a reply');
});

test('a turn\'s change card lists three files, each its folder then its name, 36px high, and a click opens the turn\'s diff', () => {
  const PAGE = chatText.script();
  const CSS = chatText.style();
  assert.equal(O.FILES_SHOWN, 3);
  const c = O.changesCard({ files: ['src/a/x.js', 'y.md', 'b.py', 'c.py', 'd.py'].map((p) => ({ path: p, added: 1, removed: 0 })) }, false);
  assert.deepEqual([c.rows.length, c.more], [3, 2], 'three, and Show 2 more files');
  assert.equal(c.rows[0].dir, 'src/a');
  assert.match(PAGE, /row\.append\(\.\.\.\(r\.dir \? \[el\('span', 'changes-dir', `\$\{r\.dir\}\/`\)\] : \[\]\), el\('span', 'changes-name', r\.name\), el\('span', 'changes-n', ''\)\);/,
    'src/a/ first, then x.js');
  assert.match(CSS, /\.changes-file \{[^}]*line-height: 36px;/);
  assert.match(PAGE, /entry\.filesWhole \? 'Collapse files' : `Show \$\{c\.more\} more file\$\{c\.more === 1 \? '' : 's'\}`\),\n\s+icon\(entry\.filesWhole \? 'chevron-up' : 'chevron-down'\)\);/, 'Collapse files once open, each with its chevron');
  assert.match(PAGE, /if \(LOOK === 'codex' && changed\.dataset\.item && !e\.ctrlKey && !e\.metaKey\) api\.postMessage\(\{ type: 'openChanges', itemId: changed\.dataset\.item \}\);\n\s+else api\.postMessage\(\{ type: 'openFile', path: changed\.dataset\.path, line: 0, col: 0 \}\);/,
    'a click opens the turn\'s diff, Ctrl or Cmd the file');
});
