// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What this window's editor does to files, told to the Claude Code engine (src/host/claude-editor-files.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { tellEditorFiles } = require('../../src/host/claude-editor-files');

const settle = () => new Promise((r) => setImmediate(r));
const file = (p) => ({ scheme: 'file', fsPath: p });
const other = (p) => ({ scheme: 'untitled', fsPath: p });

function fakeVscode() {
  const on = {};
  const event = (name) => (fn) => { on[name] = fn; return { dispose: () => { delete on[name]; } }; };
  const workspace = {};
  for (const n of ['onDidSaveTextDocument', 'onDidSaveNotebookDocument', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles']) workspace[n] = event(n);
  return { vscode: { workspace }, on };
}

test('saved, created, deleted and renamed files on disk are told with the time, other documents are not', async () => {
  const { vscode, on } = fakeVscode();
  const told = [];
  const e = { noteEditorFiles: async (x) => { told.push(x); return true; } };
  const r = tellEditorFiles({ vscode, engine: () => e, now: () => 1234 });
  on.onDidSaveTextDocument({ uri: file('/w/a.txt') });
  on.onDidSaveTextDocument({ uri: other('/w/Untitled-1') });
  on.onDidSaveNotebookDocument({ uri: file('/w/n.ipynb') });
  on.onDidCreateFiles({ files: [file('/w/new.txt'), other('/x')] });
  on.onDidDeleteFiles({ files: [file('/w/old')] });
  on.onDidRenameFiles({ files: [{ oldUri: file('/w/b.txt'), newUri: file('/w/c.txt') }] });
  await settle();
  assert.deepEqual(told, [{ saved: ['/w/a.txt'], at: 1234 }, { saved: ['/w/n.ipynb'], at: 1234 }, { created: ['/w/new.txt'], at: 1234 },
    { removed: ['/w/old'], at: 1234 }, { removed: ['/w/b.txt'], created: ['/w/c.txt'], at: 1234 }]);
  r.dispose();
  assert.deepEqual(Object.keys(on), [], 'dispose stops listening');
});

test('while the engine is not there, or cannot take them yet, nothing is told and nothing fails', async () => {
  const { vscode, on } = fakeVscode();
  let e = null;
  const logged = [];
  tellEditorFiles({ vscode, engine: () => e, log: (m) => logged.push(m) });
  on.onDidSaveTextDocument({ uri: file('/w/a.txt') });
  e = {};
  on.onDidSaveTextDocument({ uri: file('/w/a.txt') });
  e = { noteEditorFiles: async () => { throw new Error('host gone'); } };
  on.onDidSaveTextDocument({ uri: file('/w/a.txt') });
  await settle(); await settle();
  assert.equal(logged.length, 1, 'a failed call is logged');
  assert.match(logged[0], /host gone/);
});
