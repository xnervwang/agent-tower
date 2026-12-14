// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* This window's Python environments for the Claude Code engine (src/host/claude-python.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { reportPythonEnvironments } = require('../../src/host/claude-python');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Until f() holds, or five seconds have passed: the report goes after the Python extension's answers, however slow the
   machine. A check that nothing happens still waits a fixed time, as nothing would happen later either. */
const until = async (f) => { for (const end = Date.now() + 5000; !f() && Date.now() < end;) await sleep(5); return f(); };
const emitter = () => {
  const fns = new Set();
  const event = (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; };
  event.fire = (v) => { for (const fn of [...fns]) fn(v); };
  event.size = () => fns.size;
  return event;
};

/* `tries`: how many times the reporter looks again for the extension or the engine, every 10 ms; a check that needs it
   still looking gives enough for a slow machine. */
function setup({ active = true, installed = true, type = 'VirtualEnvironment', engine = true, off = false, tries = 5 } = {}) {
  const config = { usePythonEnvironment: off ? false : undefined };
  const ws = { folders: emitter(), config: emitter(), open: emitter(), notebook: emitter() };
  const envChanged = emitter();
  const docs = [];
  let activated = 0;
  const ext = {
    isActive: active,
    activate: async () => { activated++; ext.isActive = true; },
    exports: { environments: {
      getActiveEnvironmentPath: (uri) => ({ path: `${uri.fsPath}/.venv/bin/python` }),
      resolveEnvironment: async (at) => ({ environment: { type }, executable: { sysPrefix: at.path.replace(/\/bin\/python$/, '') } }),
      onDidChangeActiveEnvironmentPath: envChanged,
    } },
  };
  const vscode = {
    extensions: { getExtension: (id) => (installed && id === 'ms-python.python' ? ext : undefined) },
    workspace: {
      workspaceFolders: [{ uri: { scheme: 'file', fsPath: '/w' } }, { uri: { scheme: 'vscode-remote', fsPath: '/r' } }],
      getConfiguration: (section) => ({ get: (k) => (section === 'agentTower.chat.claude' ? config[k] : undefined) }),
      textDocuments: docs, notebookDocuments: [],
      onDidChangeWorkspaceFolders: ws.folders, onDidChangeConfiguration: ws.config, onDidOpenTextDocument: ws.open, onDidOpenNotebookDocument: ws.notebook,
    },
  };
  const sent = [];
  const e = { setPythonEnvironments: async (list) => { sent.push(list); } };
  const box = { e: engine ? e : null };
  const r = reportPythonEnvironments({ vscode, engine: () => box.e, retryMs: 10, tries });
  return { r, sent, ext, config, ws, envChanged, docs, box, e, activated: () => activated };
}

test('the active environment of each local folder, again when it changes', async () => {
  const s = setup();
  await until(() => s.sent.length === 1);
  assert.deepEqual(s.sent, [[{ folder: '/w', sysPrefix: '/w/.venv' }]], 'a virtual environment, by its sysPrefix; a remote folder is left out');
  s.envChanged.fire({});
  await until(() => s.sent.length === 2);
  assert.equal(s.sent.length, 2, 'the Python extension saying it changed sends it again');
  s.ws.folders.fire({});
  await until(() => s.sent.length === 3);
  assert.equal(s.sent.length, 3, 'and so do the folders changing');
  s.r.dispose();
  assert.equal(s.envChanged.size() + s.ws.folders.size(), 0);
});

test('an environment that is neither virtual nor Conda is sent as none; without the Python extension nothing is sent', async () => {
  const global = setup({ type: 'Global' });
  const conda = setup({ type: 'Conda' });
  const none = setup({ installed: false });
  await until(() => global.sent.length && conda.sent.length);
  assert.deepEqual([global.sent, conda.sent, none.sent], [[[{ folder: '/w', sysPrefix: '' }]], [[{ folder: '/w', sysPrefix: '/w/.venv' }]], []]);
  for (const s of [global, conda, none]) s.r.dispose();
});

test('the Python extension is not started for this: the report waits for it, or for a Python file to open', async () => {
  const s = setup({ active: false, tries: 1000 });
  await sleep(25);
  assert.deepEqual([s.sent, s.activated()], [[], 0], 'nothing is sent and the extension is not started');
  s.ext.isActive = true;
  await until(() => s.sent.length === 1);
  assert.deepEqual([s.sent, s.activated()], [[[{ folder: '/w', sysPrefix: '/w/.venv' }]], 0], 'once it has started on its own the report goes');
  s.r.dispose();
  /* With no tries left it no longer looks: a try still due when the file opens would send the report a second time. */
  const t = setup({ active: false, tries: 0 });
  await sleep(25);
  assert.deepEqual([t.sent, t.activated()], [[], 0], 'after its tries it stops looking');
  t.docs.push({ languageId: 'python' });
  t.ws.open.fire({ languageId: 'python' });
  await until(() => t.sent.length === 1);
  assert.deepEqual([t.sent.length, t.activated()], [1, 1], 'a Python file opening is when it is asked to start');
  t.r.dispose();
});

test('with usePythonEnvironment off every folder is sent with none, and turning it on sends the environment again', async () => {
  const s = setup({ off: true });
  await until(() => s.sent.length === 1);
  assert.deepEqual(s.sent, [[{ folder: '/w', sysPrefix: '' }]]);
  s.config.usePythonEnvironment = true;
  s.ws.config.fire({ affectsConfiguration: (k) => k === 'other.setting' });
  await sleep(20);
  assert.equal(s.sent.length, 1, 'another setting changing does nothing');
  s.ws.config.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.claude.usePythonEnvironment' });
  await until(() => s.sent.length === 2);
  assert.deepEqual(s.sent[1], [{ folder: '/w', sysPrefix: '/w/.venv' }]);
  s.r.dispose();
});

test('an engine not there yet, as the conversation host\'s before it says what its engines have, is tried again', async () => {
  const s = setup({ engine: false, tries: 1000 });
  await sleep(15);
  assert.deepEqual(s.sent, []);
  s.box.e = s.e;
  await until(() => s.sent.length === 1);
  assert.deepEqual(s.sent, [[{ folder: '/w', sysPrefix: '/w/.venv' }]]);
  s.r.dispose();
});
