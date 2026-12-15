// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's send button, as Codex's panel has it: the follow-up behavior the page names the
 * button by while a turn runs, sent with the Enter behavior (src/host/codex-cmds.js 'codexEnter' followUp), and Resume,
 * which the host offers on the page's codexReady when the conversation can resume an interrupted turn and runs on the
 * page's codexResume (src/host/codex-composer.js). The conversations here are stand-ins with the engine's
 * resumeInterrupted() or without it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const cmds = require('../../src/host/codex-cmds');
const X = require('../../src/host/codex-composer');

const ID = '01a20000-0000-7000-8000-0000000c0b51';
/* Lets every promise callback that is ready run. */
const drain = () => new Promise((r) => setImmediate(r));

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

/* Codex's commands with a VS Code whose agentTower.chat settings are `config`, by key. */
function commands(config = {}) {
  const st = { config, conf: new Emitter() };
  const vscode = {
    EventEmitter: Emitter,
    Uri: { file: (p) => ({ fsPath: p }) },
    CodeLens: class { constructor(range, command) { this.range = range; this.command = command; } },
    Range: class { constructor(a, b) { this.start = a; this.end = b; } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => undefined },
    languages: { registerCodeLensProvider: () => ({ dispose() {} }) },
    window: { tabGroups: { get activeTabGroup() { return { activeTab: undefined }; }, onDidChangeTabs: new Emitter().event }, activeTextEditor: undefined },
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({ get: (k, d) => (k in st.config ? st.config[k] : d) }),
      getWorkspaceFolder: (uri) => ({ uri: { fsPath: path.dirname(uri.fsPath) } }),
      onDidChangeConfiguration: st.conf.event,
      onDidGrantWorkspaceTrust: new Emitter().event,
    },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {},
    sidebar: { current: () => '', show: async () => {}, onDidChangeLook: new Emitter().event },
    newConversationId: async () => '',
    manager: { has: () => false, onDidChange: new Emitter().event },
    deliver: () => {},
    toFrontChat: async () => true,
    refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false,
    sessionOfUri: (u) => u.id,
    engineOf: () => 'codex',
    codexFound: () => true,
  });
  return { c, st };
}

/* A Codex page's composer part on a stand-in conversation `conv`, and what it posted. */
function composer(conv) {
  const posted = [];
  const logged = [];
  const part = X.createCodexComposer({ conversation: { id: ID, cwd: '/w', on: () => () => {}, ...conv }, engine: () => null,
    post: (m) => posted.push(m), vscode: { env: {}, window: {} }, log: (l) => logged.push(l) });
  return { part, posted, logged };
}

/* A promise settled from outside. */
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

test('a Codex page hears the follow-up behavior with its Enter: queue unless the setting says steer or interrupt', () => {
  for (const [value, followUp] of [[undefined, 'queue'], ['queue', 'queue'], ['steer', 'steer'], ['interrupt', 'steer'], ['other', 'queue']]) {
    const { c } = commands(value === undefined ? {} : { 'codex.followUpQueueMode': value });
    const posted = [];
    const p = c.page(null, { panel: { inSidebar: false, active: true }, post: (m) => posted.push(m) });
    p.onMessage({ type: 'codexCmdsReady' });
    assert.deepEqual(posted.find((m) => m.type === 'codexEnter'), { type: 'codexEnter', behavior: 'enter', followUp }, `followUpQueueMode ${value}`);
    p.dispose();
    c.dispose();
  }
});

test('the page hears the follow-up behavior again when agentTower.chat.codex.followUpQueueMode changes, and not for other settings', () => {
  const { c, st } = commands({ 'codex.followUpQueueMode': 'queue' });
  const posted = [];
  const p = c.page(null, { panel: { inSidebar: true, active: true }, post: (m) => posted.push(m) });
  p.onMessage({ type: 'codexCmdsReady' });
  const before = posted.length;
  st.config['codex.followUpQueueMode'] = 'interrupt';
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.codex.followUpQueueMode' });
  assert.deepEqual(posted.slice(before), [{ type: 'codexEnter', behavior: 'enter', followUp: 'steer' }]);
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.codex.reviewDelivery' });
  assert.equal(posted.length, before + 1, 'another Codex setting tells the page nothing');
  p.dispose();
  st.config['codex.followUpQueueMode'] = 'queue';
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.codex.followUpQueueMode' });
  assert.equal(posted.length, before + 1, 'a page that has gone is not told');
  c.dispose();
});

test('on its codexReady the page is offered Resume when the conversation can resume an interrupted turn', () => {
  const can = composer({ resumeInterrupted: async () => null });
  can.part.onMessage({ type: 'codexReady' });
  assert.deepEqual(can.posted.filter((m) => m.type === 'codexResumeOffer'), [{ type: 'codexResumeOffer', on: true }]);
  can.part.dispose();
  const cannot = composer({});
  cannot.part.onMessage({ type: 'codexReady' });
  assert.deepEqual(cannot.posted.filter((m) => m.type === 'codexResumeOffer'), [{ type: 'codexResumeOffer', on: false }],
    'a conversation without resumeInterrupted is not offered it');
  cannot.part.dispose();
});

test('Resume asks the conversation to resume once, and the page hears codexResumeEnd once the resumed turn is over', async () => {
  const turn = deferred();
  let asked = 0;
  const h = composer({ resumeInterrupted: () => { asked++; return turn.promise; } });
  assert.equal(h.part.onMessage({ type: 'codexResume' }), true, 'the composer takes the message');
  assert.equal(asked, 1);
  await drain();
  assert.deepEqual(h.posted.filter((m) => m.type === 'codexResumeEnd'), [], 'not while the turn runs');
  turn.resolve({ type: 'turnEnd', reason: 'done' });
  await drain();
  assert.deepEqual(h.posted, [{ type: 'codexResumeEnd' }]);
  h.part.dispose();
});

test('a Resume Codex refuses is said as a message that could not be sent, and the page still hears codexResumeEnd', async () => {
  const h = composer({ resumeInterrupted: async () => { throw new Error('Codex app-server exited'); } });
  h.part.onMessage({ type: 'codexResume' });
  await drain();
  assert.deepEqual(h.posted, [{ type: 'note', text: 'Error submitting message: Codex app-server exited' }, { type: 'codexResumeEnd' }]);
  assert.ok(h.logged.some((l) => l.includes('Codex app-server exited')), 'and the log has it');
  h.part.dispose();
});

test('a turn already running makes the conversation answer null, which ends the Resume as well', async () => {
  const h = composer({ resumeInterrupted: async () => null });
  h.part.onMessage({ type: 'codexResume' });
  await drain();
  assert.deepEqual(h.posted, [{ type: 'codexResumeEnd' }]);
  h.part.dispose();
});

test('without the engine\'s resumeInterrupted, codexResume is taken and does nothing', async () => {
  const h = composer({});
  assert.equal(h.part.onMessage({ type: 'codexResume' }), true);
  await drain();
  assert.deepEqual(h.posted, []);
  h.part.dispose();
});

test('a page that has gone hears nothing of a Resume that ends after it', async () => {
  const turn = deferred();
  const h = composer({ resumeInterrupted: () => turn.promise });
  h.part.onMessage({ type: 'codexResume' });
  h.part.dispose();
  turn.resolve(null);
  await drain();
  assert.deepEqual(h.posted, []);
});

test('through the part of Codex\'s commands a page has, codexReady and codexResume reach the composer', async () => {
  const { c } = commands();
  let asked = 0;
  const h = composer({ resumeInterrupted: async () => { asked++; return null; } });
  const page = c.page(h.part, { panel: { inSidebar: false, active: true }, post: (m) => h.posted.push(m) });
  page.onMessage({ type: 'codexReady' });
  assert.deepEqual(h.posted.filter((m) => m.type === 'codexResumeOffer'), [{ type: 'codexResumeOffer', on: true }]);
  assert.equal(page.onMessage({ type: 'codexResume' }), true);
  await drain();
  assert.equal(asked, 1);
  assert.deepEqual(h.posted.filter((m) => m.type === 'codexResumeEnd'), [{ type: 'codexResumeEnd' }]);
  page.dispose();
  c.dispose();
});
