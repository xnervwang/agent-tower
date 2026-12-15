// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code call of the editor's getDiagnostics tool drawn as Claude Code's panel draws it (media/agent-own.js
   diagnosticsView, media/chat.js showProblems). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const NAME = 'mcp__ide__getDiagnostics';
const problem = (line, character, message, severity, extra = {}) => ({ message, severity,
  range: { start: { line, character }, end: { line, character: character + 1 } }, ...extra });
const call = (input, files, over = {}) => ({ kind: 'tool', name: NAME, state: 'done', input: JSON.stringify(input, null, 2),
  result: files === undefined ? '' : typeof files === 'string' ? files : JSON.stringify(files), ...over });

test('the head names the server and the file asked about, while the call runs too', () => {
  assert.deepEqual(O.diagnosticsView(call({ uri: 'file:///w/samples/broken.json' }, undefined, { state: 'running' })),
    { head: { name: 'IDE MCP', summary: 'get diagnostics /w/samples/broken.json' }, label: '', rows: [], more: 0 });
  assert.deepEqual(O.diagnosticsView(call({}, undefined, { name: 'mcp__claude-vscode__getDiagnostics', state: 'running' })).head,
    { name: 'Claude-vscode MCP', summary: 'get diagnostics' }, 'Claude Code\'s panel\'s own name of the tool, and no file');
  assert.equal(O.diagnosticsView({ name: 'mcp__ide__executeCode', state: 'done' }), null, 'any other call is drawn as it was');
  assert.equal(O.diagnosticsView({ name: 'Bash', state: 'done' }), null);
});

test('a file\'s problems are rows of position, severity, message, source and code; another file is named before its own', () => {
  const v = O.diagnosticsView(call({ uri: '/w/samples/broken.json' }, [
    { uri: 'file:///w/samples/broken.json', diagnostics: [problem(2, 20, 'Trailing comma', 'Error', { source: 'json', code: 519 })] },
    { uri: 'file:///w/src/app%20one.ts', diagnostics: [problem(0, 4, "'x' is declared but never read", 'Hint', { source: 'ts', code: '6133' }), problem(9, 0, 'Odd', 'Strange')] },
  ]));
  assert.equal(v.label, '3 problems');
  assert.deepEqual(v.rows, [
    { line: 3, column: 21, severity: 'Error', message: 'Trailing comma', source: 'json 519' },
    { file: '/w/src/app one.ts' },
    { line: 1, column: 5, severity: 'Hint', message: "'x' is declared but never read", source: 'ts 6133' },
    { line: 10, column: 1, severity: 'Error', message: 'Odd', source: '' },
  ], 'counted from 1, as the panel shows them; a severity it does not know is drawn as an error');
  assert.equal(v.more, 0);
});

test('none for the file asked about, or for the whole editor, says "No problems reported"; with minSeverity it is a count', () => {
  assert.equal(O.diagnosticsView(call({ uri: '/w/a.json' }, [{ uri: 'file:///w/a.json', diagnostics: [] }])).label, 'No problems reported');
  assert.equal(O.diagnosticsView(call({}, [])).label, 'No problems reported');
  assert.equal(O.diagnosticsView(call({ uri: '/w/a.json', minSeverity: 'Error' }, [{ uri: 'file:///w/a.json', diagnostics: [] }])).label, '0 problems');
  assert.equal(O.diagnosticsView(call({}, [{ uri: 'file:///w/a.json', diagnostics: [problem(0, 0, 'One', 'Warning')] }])).label, '1 problem');
});

test('at most 60 rows, the rest counted; a result that is not the tool\'s list keeps the call\'s own output', () => {
  const many = Array.from({ length: 70 }, (_, i) => problem(i, 0, `p${i}`, 'Warning'));
  const v = O.diagnosticsView(call({ uri: '/w/a.json' }, [{ uri: 'file:///w/a.json', diagnostics: many }]));
  assert.deepEqual([v.rows.length, v.more, v.rows[59].message, v.label], [O.PROBLEMS_SHOWN, 10, 'p59', '70 problems']);
  for (const result of ['No window answered.', '{"uri":"x"}', '[{"uri":1}]', '[{"uri":"file:///w/a.json","diagnostics":[]}]\n… (12 more characters)']) {
    const r = O.diagnosticsView(call({ uri: '/w/a.json' }, result));
    assert.deepEqual([r.label, r.rows], ['', []], result);
  }
  assert.deepEqual(O.diagnosticsView(call({ uri: 'C:\\w\\a.json' }, [], { state: 'error' })).head.summary, 'get diagnostics C:\\w\\a.json');
  assert.equal(O.diagnosticsView(call({ uri: 'file:///c%3A/w/a.json' }, [{ uri: 'file:///c%3A/w/a.json', diagnostics: [problem(0, 0, 'x', 'Error')] }])).rows[0].file, undefined,
    'a Windows file URI is the path asked about');
});

test('the view model keeps what the row needs from a Claude Code call and its result', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([
    { type: 'turnStart', id: 't1' },
    { type: 'toolCall', id: 'c1', name: NAME, input: { uri: '/w/a.json' } },
    { type: 'toolResult', id: 'c1', content: JSON.stringify([{ uri: 'file:///w/a.json', diagnostics: [problem(2, 20, 'Trailing comma', 'Error', { source: 'json' })] }]) },
  ], s, 1000);
  const it = s.items.find((x) => x.kind === 'tool');
  const v = O.diagnosticsView(it);
  assert.deepEqual([v.head.summary, v.label, v.rows[0]], ['get diagnostics /w/a.json', '1 problem',
    { line: 3, column: 21, severity: 'Error', message: 'Trailing comma', source: 'json' }]);
});

test('the page draws the row with it: the head, the label and the problems in the OUT box, each severity in its colour', () => {
  assert.match(PAGE, /const problems = O\.diagnosticsView\(item\);/);
  assert.match(PAGE, /const named = own \|\| \(review && review\.head\) \|\| \(problems && problems\.head\) \|\| O\.callHead\(item\)/);
  assert.match(PAGE, /const label = problems && problems\.label \? problems\.label :/);
  assert.match(PAGE, /if \(problems && problems\.rows\.length\) showProblems\(entry, problems\);\s+else if \(feedback\) showPlanFeedback\(entry, feedback\);\s+else showOutput\(entry, result\);/);
  assert.match(PAGE, /function showProblems\(entry, problems\) \{/);
  for (const sev of ['error', 'warning', 'information', 'hint']) assert.match(CSS, new RegExp(`\\.tool-out \\.sev-${sev} \\{`), sev);
});

test("the box is open from the start and has no IN, as on Claude Code's card; without problems the label is all", () => {
  assert.match(PAGE, /if \(problems && !entry\.shownOnce\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/, 'open from the start');
  assert.match(PAGE, /entry\.inBox\.hidden = prompt != null \? !prompt : !item\.input \|\| item\.input === '\{\}' \|\| !!change \|\| !!todos \|\| !!problems \|\| !!\(own && own\.entered\) \|\| reviewed;/, 'no IN');
  assert.match(PAGE, /\|\| \(!!problems && item\.state === 'done' && !problems\.rows\.length && !!problems\.label\) \|\|/,
    '"No problems reported" at the end of the row, and no box of the JSON under it');
});
