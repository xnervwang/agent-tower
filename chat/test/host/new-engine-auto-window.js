// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The New bar's agent at auto from the window's start (chat/index.js lookAuto, src/host/new-engine.js pick), for
 * new-engine-auto.test.js and new-engine-auto-host.test.js. Through extension.js with the window tests' fake backend for
 * OpenCode and a core whose session list has a New bar (src/host.js newAgent), in a home folder and on a PATH of this
 * run alone, so that Claude Code and Codex find no program: with Antigravity's channel naming one, the bar shows
 * Antigravity once the window has looked, before any conversation starts; with no channel naming one, it shows OpenCode
 * once the engine setting goes back to auto. With `inHost`, agentTower.chat.runInBackground is on and the window's
 * engines are the views of a conversation host started in this process (src/agent-host/), which answers their
 * program(); with `stopped` too, the user has the host stopped (src/agent-host/stopped.js), none runs, and the window
 * does not look, the bar keeping the first agent of the order. With `unanswered` too, the host answers each engine's
 * program() with an error until the test lets it answer: the window learns nothing of the programs then, and the bar
 * keeps the first agent of the order. Each test file is a process of its own, so the extension starts once in it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

function defineTests({ inHost = false, stopped = false, unanswered = false } = {}) {
  const ROOT = path.join(__dirname, '..', '..');
  const TOP = path.join(ROOT, '..');
  const { vscode, control } = fake.create();
  fake.install(vscode);
  const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'at-auto-'));
  const dir = (name) => { const p = path.join(BASE, name); fs.mkdirSync(p, { recursive: true }); return p; };
  process.env.HOME = dir('home');
  process.env.USERPROFILE = process.env.HOME;
  process.env.PATH = dir('path');
  process.env.AGENT_TOWER_CHAT_HOME = dir('chat');
  process.env.AGENT_TOWER_HOST_HOME = dir('h');
  process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(TOP, 'test', 'vscode', 'fake-backend.js');
  process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
  control.state.config['agentTower.chat.runInBackground'] = inHost;
  control.state.config['agentTower.chat.engine'] = 'auto';
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = '';
  /* The program is not there: the bar goes by the channel naming it, and nothing here starts agy. */
  control.state.config['agentTower.chat.antigravity.channels'] = [{ name: 'Test', program: path.join(BASE, 'agy', 'agy') }];

  /* The conversation host the window connects to, of the window's own version and build so that it asks for no
     handover; its engines are the real ones, under this run's home and PATH. */
  let host = null;
  let configured = 0;
  /* While set, the host answers program() with an error, as one whose engines could not say. */
  let refusing = unanswered;
  const startHost = async () => {
    const H = (f) => require(path.join(TOP, 'src', 'agent-host', f));
    const { createContexts } = H('context.js');
    const { createBackend: createRouter } = require(path.join(TOP, 'src', 'engines', 'index.js'));
    const d = H('dirs.js').dirs();
    const contexts = createContexts({ log: () => {}, d });
    host = H('host.js').createHost({ d, version: require(path.join(TOP, 'package.json')).version, build: H('remote.js').windowBuild(), log: () => {},
      idleConversationMs: 600000, idleHostMs: 600000, makeBackend: () => {
        const b = createRouter({ engines: contexts.contexts(), log: () => {} });
        const own = b.engines;
        b.engines = () => own().map((e) => ({ ...e, program: () => (refusing ? Promise.reject(new Error('the engine could not say')) : e.program()) }));
        return b;
      },
      onConfigure: (p) => { configured += 1; contexts.update(p); }, onExit: () => {} });
    assert.deepStrictEqual(await host.listen(), { listening: true }, 'the conversation host of this run listens');
  };

  const extension = require('../../index');
  test.after(async () => {
    extension.deactivate();
    if (host) await host.close({});
    try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (_) { /* left for the system's cleanup */ }
  });

  const bar = { defaults: [] };
  const core = {
    version: '1.20.0',
    features: [],
    registerSource() { return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    newAgent: { now: () => '', onDidChange: () => ({ dispose() {} }), choose: () => {}, setDefault: (id) => { bar.defaults.push(id); } },
  };
  const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
  const context = {
    subscriptions: [],
    secrets: control.secrets,
    extensionPath: ROOT,
    extensionUri: vscode.Uri.file(ROOT),
    globalStorageUri: vscode.Uri.file(dir('storage')),
    globalState: memento(new Map()),
    workspaceState: memento(new Map()),
    extension: { packageJSON: { version: '0.0.1' } },
  };
  const shown = () => [bar.defaults[bar.defaults.length - 1], control.state.context['agentTower.chat.newEngine']];
  const mode = inHost ? 'with the engines in the conversation host' : 'with the engines in the window';
  let api = null;

  if (unanswered) {
    test('at auto, while the conversation host cannot say where any agent\'s program is, the New bar keeps the first agent of the order', async () => {
      await startHost();
      api = extension.activate(context, { core });
      assert.strictEqual(await api.test.autoLook(), 'claude', 'the look gives the agent auto had');
      assert.deepStrictEqual([bar.defaults, api.test.hostStarts()], [['claude-code'], 0],
        'no answer moves the bar: not to Antigravity, whose channel names a program, past Claude Code, which may be there');
    });
    test('once the host answers again, the bar goes to the first agent whose program is there', async () => {
      refusing = false;
      control.setConfig('agentTower.chat.engine', 'codex');
      control.setConfig('agentTower.chat.engine', 'auto');
      assert.strictEqual(await api.test.autoLook(), 'antigravity', 'Claude Code and Codex have none, and Antigravity\'s channel names one');
      assert.deepStrictEqual(shown(), ['antigravity', 'antigravity'], 'the bar and the title bar\'s context key name Antigravity');
    });
    return;
  }

  if (stopped) {
    test('while the user has the conversation host stopped, the window does not look, and the bar keeps the first agent of the order', async () => {
      require(path.join(TOP, 'src', 'agent-host', 'stopped.js')).mark(require(path.join(TOP, 'src', 'agent-host', 'dirs.js')).dirs());
      api = extension.activate(context, { core });
      assert.strictEqual(await api.test.autoLook(), 'claude', 'the look gives the agent auto had');
      assert.deepStrictEqual([bar.defaults, api.test.hostStarts()], [['claude-code'], 0],
        'no host answers where the programs are, so the bar is not moved for programs none of the engines could look for, and no host started');
    });
    return;
  }

  test(`at auto the New bar shows Antigravity from the window's start when only its channel names a program, ${mode}`, async () => {
    if (inHost) await startHost();
    api = extension.activate(context, { core });
    assert.deepStrictEqual(bar.defaults, ['claude-code'], 'before the programs are looked for, the first agent of the order');
    await api.test.autoLook();
    assert.deepStrictEqual(shown(), ['antigravity', 'antigravity'],
      'once the window has looked, before any conversation starts: the bar and the title bar\'s context key name Antigravity');
    assert.deepStrictEqual([api.test.usesHost(), api.test.hostStarts(), configured > 0], [inHost, 0, inHost],
      inHost ? 'the engines asked were the host\'s: the window reached the host of this run and started none' : 'the engines asked were the window\'s own');
  });

  test(`with no program found at all it shows OpenCode, looked for again as the engine setting goes back to auto, ${mode}`, async () => {
    control.setConfig('agentTower.chat.antigravity.channels', [{ name: 'Test' }]);
    control.setConfig('agentTower.chat.engine', 'codex');
    assert.deepStrictEqual(shown(), ['codex', 'codex'], 'an agent in the setting is the bar\'s default');
    control.setConfig('agentTower.chat.engine', 'auto');
    await api.test.autoLook();
    assert.deepStrictEqual(shown(), ['opencode', 'opencode'], 'back at auto the window looks again, and finds none: OpenCode, which can be downloaded');
  });
}

module.exports = { defineTests };
