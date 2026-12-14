// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* This window's answers to the Claude Code engine's editor requests (src/host/claude-ide.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { answerEditorRequests, diagnosticsOf } = require('../../src/host/claude-ide');

const settle = () => new Promise((r) => setImmediate(r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const uri = (s) => ({ s, toString: () => s, fsPath: s.replace(/^file:\/\//, '') });
const diag = (line, character, message, severity, extra = {}) => ({ message, severity,
  range: { start: { line, character }, end: { line, character: character + 1 } }, ...extra });

function fakeVscode({ broken = false } = {}) {
  const A = uri('file:///w/a.json'), B = uri('file:///w/src/b.js');
  const byUri = new Map([[A.s, [diag(2, 20, 'Trailing comma', 0, { source: 'json', code: 519 })]],
    [B.s, [diag(0, 4, "'x' is never read", 3, { source: 'ts', code: { value: 6133, target: uri('https://x') } })]]]);
  const asked = [];
  const vscode = {
    Uri: { parse: (s) => uri(s), file: (p) => uri(`file://${p}`) },
    languages: {
      getDiagnostics: (u) => {
        asked.push(u ? u.s : '(all)');
        if (broken) throw new Error('no language service');
        return u ? (byUri.get(u.s) || []) : [...byUri].map(([k, v]) => [uri(k), v]);
      },
    },
    workspace: { textDocuments: [{ uri: A, lineCount: 7 }] },
  };
  return { vscode, asked };
}

function fakeEngine() {
  const listeners = new Set();
  const answers = [];
  return {
    onEditorRequest: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    answerEditor: async (id, answer) => { answers.push([id, answer]); },
    ask: async (req) => { for (const fn of [...listeners]) fn(req); await settle(); },
    answers, listeners,
  };
}

test('a file\'s problems, and every file with some, in the shape the engine takes', () => {
  const { vscode, asked } = fakeVscode();
  assert.deepEqual(diagnosticsOf(vscode, { uri: '/w/a.json' }), [{ uri: 'file:///w/a.json', linesInFile: 7,
    diagnostics: [{ message: 'Trailing comma', severity: 'Error', range: { start: { line: 2, character: 20 }, end: { line: 2, character: 21 } }, source: 'json', code: 519 }] }]);
  assert.deepEqual(diagnosticsOf(vscode, { uri: 'file:///w/src/b.js' })[0].diagnostics[0],
    { message: "'x' is never read", severity: 'Hint', range: { start: { line: 0, character: 4 }, end: { line: 0, character: 5 } }, source: 'ts', code: 6133 },
    'a URI is taken as it is, and a code with a link gives its value');
  assert.deepEqual(diagnosticsOf(vscode, {}).map((f) => [f.uri, f.diagnostics.length, 'linesInFile' in f]),
    [['file:///w/a.json', 1, true], ['file:///w/src/b.js', 1, false]], 'without a uri, every file VS Code has problems for; lines only for open documents');
  assert.deepEqual(asked, ['file:///w/a.json', 'file:///w/src/b.js', '(all)']);
});

test('only the conversations this window shows are answered; another tool or a failure is answered with an error', async () => {
  const { vscode } = fakeVscode();
  const e = fakeEngine();
  const r = answerEditorRequests({ vscode, engine: () => e, shows: (id) => id === 'here' });
  await e.ask({ id: 'r1', sessionId: 'elsewhere', tool: 'getDiagnostics', input: {} });
  assert.deepEqual(e.answers, [], 'a conversation another window shows is left to that window');
  await e.ask({ id: 'r2', sessionId: 'here', tool: 'getDiagnostics', input: { uri: '/w/a.json' } });
  assert.deepEqual(e.answers.map(([id, a]) => [id, a.diagnostics[0].diagnostics[0].message]), [['r2', 'Trailing comma']]);
  await e.ask({ id: 'r3', sessionId: 'here', tool: 'executeCode', input: {} });
  assert.deepEqual(e.answers[1], ['r3', { error: 'This window has no executeCode tool.' }]);
  const broken = fakeVscode({ broken: true });
  const e2 = fakeEngine();
  const r2 = answerEditorRequests({ vscode: broken.vscode, engine: () => e2, shows: () => true });
  await e2.ask({ id: 'r4', sessionId: 'here', tool: 'getDiagnostics', input: {} });
  assert.deepEqual(e2.answers, [['r4', { error: "The editor's problems could not be read: no language service" }]]);
  r.dispose(); r2.dispose();
  assert.equal(e.listeners.size + e2.listeners.size, 0, 'disposing stops listening');
});

test('an engine that is not there yet, or not yet able to ask, is looked for again until it is', async () => {
  const { vscode } = fakeVscode();
  const e = fakeEngine();
  let now = null;
  const r = answerEditorRequests({ vscode, engine: () => now, shows: () => true, retryMs: 10 });
  await sleep(30);
  now = { answerEditor: e.answerEditor };
  await sleep(30);
  assert.equal(e.listeners.size, 0, 'an engine without onEditorRequest, as the host\'s before it says what its engines have, is not used');
  now = e;
  await sleep(40);
  assert.equal(e.listeners.size, 1, 'then it listens, once');
  await e.ask({ id: 'r5', sessionId: 'x', tool: 'getDiagnostics', input: { uri: '/w/a.json' } });
  assert.equal(e.answers.length, 1);
  r.dispose();
  assert.equal(e.listeners.size, 0);
});
