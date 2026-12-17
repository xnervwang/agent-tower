// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's home page while Codex is the agent of new conversations (home() of src/host/codex-cmds.js) is Codex's
 * sign-in page while Codex wants a sign-in, and has the approval modes and the model of a new conversation; with
 * agentTower.chat.runInBackground too, when the page is drawn before the window is connected to the conversation host.
 * The window's backend is src/host/backend.js as chat/index.js makes it, its engines src/agent-host/remote.js with a
 * host started here (src/agent-host/host.js), or the window's own. Codex is the stand-in app-server
 * (test/fake-codex-app-server.js) with its account answers (test/fake-codex/account.js): no account, and its model
 * provider takes an OpenAI sign-in, so signInState answers needed; its model/list lists gpt-test as the default.
 *
 * With the host, the engine the home page asks is the host's as the window sees it, whose further calls
 * (newConversationMode, newConversationModel and signInState among them) come with the host's hello and answer through
 * a connection: before the first one the view has none of them. The view's connect() connects as making a
 * conversation would, bounded by the connection's own time limit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBackend } = require('../../src/host/backend');
const cmds = require('../../src/host/codex-cmds');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const ACCOUNT_FAKE = path.join(ROOT, 'test', 'fake-codex', 'account.js');
const H = (f) => require(path.join(ROOT, 'src', 'agent-host', f));
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-hsg-')));
const SIGNED_OUT = { account: { account: null, requiresOpenaiAuth: true } };
const SIGNED_IN = { account: { account: { type: 'apiKey' }, requiresOpenaiAuth: false } };

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

/*
 * A window whose Codex channel A is the stand-in with `account`. With `host` true its conversations run in a
 * conversation host started here; with `host` 'none' no host listens and none is started.
 */
async function windowWith(host, account) {
  const base = tmp();
  const said = [];
  const say = (l) => said.push(String(l));
  const codex = { channels: () => [{ name: 'A', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: ACCOUNT_FAKE, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(account) } }],
  storageDir: path.join(base, 'store'), codexSettings: () => ({}), onDidChangeSettings: () => ({ dispose() {} }) };
  const d = H('dirs.js').dirs(path.join(base, 'h'));
  const hosts = [];
  const startHost = async () => {
    const runners = H('runners.js').createRunners({ d, node: process.execPath, log: say });
    const contexts = H('context.js').createContexts({ log: say, spawn: runners.spawn, d });
    const { createBackend: createRouter } = require(path.join(ROOT, 'src', 'engines', 'index.js'));
    const h = H('host.js').createHost({ d, version: 't', log: say, runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: contexts.contexts(), log: say }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    hosts.push(h);
    assert.deepEqual(await h.listen(), { listening: true }, 'the conversation host listens');
  };
  let backend;
  if (host) {
    if (host !== 'none') await startHost();
    const remote = H('remote.js');
    const { createClient } = H('client.js');
    backend = createBackend({ host: true, options: { engines: { codex }, log: say },
      load: () => ({ createBackend: (o) => remote.createBackend({ ...o, dirs: d, version: 't', start: () => {}, makeClient: createClient, reconnectMs: 100, connectMs: host === 'none' ? 400 : 3000 }) }) });
  } else {
    backend = createBackend({ options: { engines: { codex }, log: say }, load: () => require(path.join(ROOT, 'src', 'engines', 'index.js')) });
  }
  assert.equal(backend.usesHost, !!host, host ? 'the window uses the conversation host' : 'the window runs its conversations itself');
  /* What the window does once it is up (lookAuto): the engines it has, which makes the backend and asks the host nothing. */
  assert.ok(backend.engines().some((x) => x.id === 'codex'), 'the window has Codex');
  return { said, backend, hosts, async close() { await backend.dispose(); for (const h of hosts) await h.close({}).catch(() => {}); } };
}

/* Codex's commands of the window, as chat/index.js makes them: Codex is the agent of new conversations, and the engine
   they ask is the window's backend.engine('codex'). */
function cmdsOf(w) {
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }), parse: (s) => s },
    env: { openExternal: async () => true, clipboard: { writeText: async () => {} } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, dv) => dv }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const memo = new Map();
  return cmds.createCodexCmds({
    vscode, log: (l) => w.said.push(String(l)), sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: () => true, refreshHome: () => {} },
    newConversationId: async () => '', manager: { has: () => false, onDidChange: new Emitter().event },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => 'codex', codexEngine: () => w.backend.engine('codex'), conversationOf: () => null, newModel: () => '',
    memo: { get: (k, dv) => (memo.has(k) ? memo.get(k) : dv), update: async (k, v) => { memo.set(k, v); } },
  });
}

/* The model the home page shows: told at once, or said to be loading with `later`, after which the page is told again
   (src/host/chat-sidebar.js tellHome) and has it. */
async function modelShown(c, info) {
  if (info.modelState === 'loading') {
    assert.equal(typeof (info.later && info.later.then), 'function', 'the model loading, with the promise the page is told again after');
    await info.later;
    return (await c.home()).model;
  }
  return info.model;
}

for (const host of [true, false]) {
  const where = host ? 'with the conversation host, drawn before the window is connected to it' : 'without the conversation host';

  test(`${where}, the Codex home page is the sign-in page while Codex wants a sign-in, with the approval modes and the model`, { timeout: 60000 }, async () => {
    const w = await windowWith(host, SIGNED_OUT);
    const c = cmdsOf(w);
    try {
      const e = w.backend.engine('codex');
      assert.ok(e, 'the engine the home page asks for Codex');
      if (host) assert.notEqual(typeof e.signInState, 'function', 'which has none of the host engine\'s further calls before the host\'s hello');
      const info = await c.home();
      assert.ok(info, 'Codex\'s home page');
      assert.equal(info.signIn, true, 'the sign-in page, where Codex runs wanting a sign-in');
      assert.ok(info.modes.length > 0, 'with Codex\'s approval modes');
      const model = await modelShown(c, info);
      assert.ok(model, 'and the model of a new conversation');
      assert.equal(model.model, 'codex/gpt-test', 'Codex\'s default');
    } finally { c.dispose(); await w.close(); }
  });

  test(`${where}, the Codex home page is not the sign-in page while Codex is signed in`, { timeout: 60000 }, async () => {
    const w = await windowWith(host, SIGNED_IN);
    const c = cmdsOf(w);
    try {
      const info = await c.home();
      assert.ok(info, 'Codex\'s home page');
      assert.equal('signIn' in info, false, 'the home page as it is');
      assert.ok(info.modes.length > 0, 'with Codex\'s approval modes');
      const model = await modelShown(c, info);
      assert.equal(model && model.model, 'codex/gpt-test', 'and the model of a new conversation');
    } finally { c.dispose(); await w.close(); }
  });
}

test('with the conversation host and no host answering, the Codex home page waits no longer than the connection\'s time limit, and is drawn without what the host would answer', { timeout: 60000 }, async () => {
  const w = await windowWith('none', SIGNED_OUT);
  const c = cmdsOf(w);
  try {
    const info = await c.home();
    assert.ok(info, 'Codex\'s home page');
    assert.equal('signIn' in info, false, 'not the sign-in page: no answer said Codex wants one');
    assert.deepEqual(info.modes, [], 'no approval modes');
    assert.equal('model' in info, false, 'and no model');
  } finally { c.dispose(); await w.close(); }
});
