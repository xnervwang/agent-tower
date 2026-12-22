// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn that could not start its agent's program because none is installed: each engine's error says so (notInstalled
 * true, kind 'notInstalled' and the engine), the view model gives its notice `install`, under which the page draws
 * Install <name>, and the page's click asks the window for Install an Agent for that agent, its page staying. An
 * error of any other kind, or a channel's own program that is not there, gets no Install.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const ocMapper = require('../../src/opencode/mapper');
const codexMapper = require('../../../src/engines/codex/mapper');
const program = require('../../src/antigravity/program');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

function ended(error, engine, { turn = true } = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  if (turn) s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  return vm.reduce(s, { type: 'turnEnd', turnId: turn ? 't1' : '', reason: 'error', error, at: 2 }, 2);
}
const noticeOf = (s) => s.items.find((it) => it.kind === 'notice');

test("each agent's error that its program is not installed gives the notice Install, with the name the agent installs as", () => {
  const cases = [['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity CLI'], ['opencode', 'OpenCode']];
  for (const [engine, name] of cases) {
    const n = noticeOf(ended({ kind: 'notInstalled', message: `${name} is not installed.`, notInstalled: true, engine }, engine));
    assert.deepEqual(n.install, { engine, name }, engine);
    assert.equal(n.turnError, true, `${engine}: drawn as a failed turn, with Copy`);
    assert.equal(n.text, `${name} is not installed.`, `${engine}: the error's words with no label`);
  }
  assert.deepEqual(noticeOf(ended({ kind: 'notStarted', message: 'x', notInstalled: true, engine: 'codex' }, 'codex')).install, { engine: 'codex', name: 'Codex' },
    'notInstalled alone says so');
  assert.deepEqual(noticeOf(ended({ kind: 'notInstalled', message: 'x', engine: 'claude' }, 'claude')).install, { engine: 'claude', name: 'Claude Code' },
    "Claude Code's kind alone says so");
  assert.deepEqual(noticeOf(ended({ kind: 'notInstalled', message: 'x', notInstalled: true, engine: 'codex' }, 'opencode', { turn: false })).install,
    { engine: 'codex', name: 'Codex' }, 'also for a turn that ended before it began, from its error, not the page');
  for (const error of [{ kind: 'notStarted', message: 'Codex could not be started: /x does not exist.' }, { kind: 'unavailable', message: 'x' },
    { kind: 'notInstalled', message: 'x', notInstalled: true, engine: 'nobody' }, 'plain words']) {
    assert.equal(noticeOf(ended(error, 'codex')).install, undefined, JSON.stringify(error));
  }
  assert.equal(vm.installOf(null), null);
});

test("OpenCode's and Antigravity's turns that could not start a program not installed end with that error, from the start's own", () => {
  assert.deepEqual(ocMapper.toProviderError('Antigravity is not installed.', 'notStarted', 'antigravity'),
    { kind: 'notInstalled', message: 'Antigravity is not installed.', notInstalled: true, engine: 'antigravity' });
  assert.deepEqual(ocMapper.toProviderError('OpenCode could not be started', 'notStarted'), { kind: 'notStarted', message: 'OpenCode could not be started' });
  assert.deepEqual(ocMapper.notInstalledOf(Object.assign(new Error('x'), { code: 'notFound', notInstalled: true, engine: 'opencode' })), { notInstalled: true, engine: 'opencode' });
  assert.deepEqual(ocMapper.notInstalledOf(Object.assign(new Error('x'), { code: 'configuredNotFound' })), {});
  const m = ocMapper.createMapper({ dialect: 'antigravity' });
  m.begin('t1', 'hi', 1);
  const evs = m.end(null, { message: 'Antigravity is not installed.', code: 'notStarted', notInstalled: true, engine: 'antigravity' });
  const end = evs.find((e) => e.type === 'turnEnd');
  assert.deepEqual([end.reason, end.error], ['error', { kind: 'notInstalled', message: 'Antigravity is not installed.', notInstalled: true, engine: 'antigravity' }]);
});

test("Codex's turn that could not start a codex not installed ends with that error", () => {
  const e = Object.assign(new Error('Codex is not installed: no codex program.'), { code: 'notFound', notInstalled: true, engine: 'codex' });
  assert.deepEqual(codexMapper.errorOf(e), { kind: 'notInstalled', message: 'Codex is not installed: no codex program.', notInstalled: true, engine: 'codex' });
  assert.equal(codexMapper.errorOf(Object.assign(new Error('Codex could not be started: /x does not exist.'), { code: 'notFound' })).notInstalled, undefined);
});

test("agy not found where it is looked for is not installed; a channel's own program that is not there is not", () => {
  const opts = { env: { PATH: '' }, platform: 'linux', home: '/h', isExecutable: () => false, readVersion: () => null };
  assert.throws(() => program.findAgy(opts), (e) => e.code === 'notFound' && e.notInstalled === true && e.engine === 'antigravity'
    && /Install the Antigravity CLI \(agy\) with Agent Tower: Install an Agent/.test(e.message));
  assert.throws(() => program.findAgy({ ...opts, configured: '/nope/agy' }), (e) => e.code === 'notFound' && e.notInstalled !== true);
});

test("the page draws Install under such an error and asks the window for Install an Agent; the panel runs it with the page staying", async () => {
  assert.match(PAGE, /else fillNotice\(entry, item\);\n\s*paintInstall\(entry, item\);/, 'under a failed turn and under a notice alike');
  assert.match(PAGE, /function paintInstall\(entry, item\) \{[\s\S]*?const b = el\('button', 'error-way error-install', ''\);[\s\S]*?if \(w\) api\.postMessage\(\{ type: 'installAgent', engine: w, notice: b\.dataset\.notice \|\| '' \}\);/);
  assert.match(PAGE, /put\(entry\.installBtn, `Install \$\{String\(want\.name \|\| want\.engine\)\}`\);/);
  const vscode = createFakeVscode();
  const ran = [];
  vscode.commands.executeCommand = async (...args) => { ran.push(args); };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {}, now: () => 1 });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'installAgent', engine: 'codex' });
    panel.fromPage({ type: 'installAgent', engine: 'Not An Id!' });
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(ran.filter((a) => a[0] === 'agentTower.installAgent'), [['agentTower.installAgent', 'codex', { from: 'page' }]]);
  } finally { panel.dispose(); }
  void chat;
});
