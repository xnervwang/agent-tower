// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation that has had no message yet takes none from another conversation, as a new tab of Codex's own
 * extension, which has no thread until its first message, takes none: the sender is told in the words for a
 * conversation no window has open (src/agent-host/codex-deliver.js unstarted), and the conversation does not get its
 * title from the message's first line. Once it has had a message, or Codex lists it, it takes them; a supervisor's
 * message still reaches a new one, which is how a supervisor starts the conversation it opens. In the conversation host
 * (src/agent-host/module-api.js deliver) with the Codex engine and the stand-in app-server of
 * test/fake-codex-app-server.js, and in a window's Codex source (chat/src/host/engine-source.js).
 */
const path = require('path');

const NOT_OPEN = 'no VS Code window that has the conversation open took it within 15 seconds';
const OTHER = '01a20000-0000-7000-8000-0000000007a1';

module.exports = async ({ eq, tmp, root, wait }) => {
  const line = require(path.join(root, 'chat', 'src', 'shared', 'message-line.js'));
  const supervisorLine = require(path.join(root, 'chat', 'src', 'shared', 'supervisor-line.js'));
  const body = line.compose({ title: 'Say hello', sourceId: 'codex', sessionId: OTHER, text: 'Hello from the other one.' });
  const fromLead = supervisorLine.firstLine({ title: 'Lead', key: `codex:${OTHER}` }) + '\nStart on the parser.';

  /* ── The rule ── */
  {
    const cd = require(path.join(root, 'src', 'agent-host', 'codex-deliver.js'));
    const fresh = { named: false, lastUserAt: 0, lastReplyAt: 0 };
    const has = typeof cd.unstarted === 'function';
    eq(has && [cd.unstarted('codex', fresh, () => false), cd.unstarted('codex', fresh, () => true), cd.unstarted('codex', { ...fresh, named: true }, () => false),
      cd.unstarted('codex', { ...fresh, lastUserAt: 5 }, () => false), cd.unstarted('codex', { lastUserAt: 0 }, () => false), cd.unstarted('claude', fresh, () => false)],
    [true, false, false, false, false, false],
    'a Codex conversation with no title, no message and nothing that says Codex keeps it has had no message; a title, a message, a listing or not knowing say otherwise, and another agent\'s is never one');
  }

  /* ── The conversation host ── */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const { createContexts } = H('context.js');
    const remote = H('remote.js');
    const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
    const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const base = tmp('codex-unstarted');
    const d = dirs(base);
    const codexHome = tmp('codex-unstarted-home');
    const homeWas = process.env.CODEX_HOME;
    process.env.CODEX_HOME = codexHome;
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    let api = null;
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, descendants: async () => 0, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
      modules: [(a) => { api = a; return { dispose() {} }; }] });
    eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
    const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
      engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: path.join(base, 'requests.jsonl') } }], storageDir: base, codexSettings: () => ({}) } } });
    try {
      const conv = await window.createSession(base, {});
      const key = `codex:${conv.id}`;
      await until(() => api.record(key));
      const r1 = await api.deliver(key, body);
      eq([r1.outcome, r1.reason, /Message from/.test(String(api.record(key).title || ''))], ['notReceived', NOT_OPEN, false],
        'a new Codex conversation takes no message from another conversation, in the words for one no window has open, and takes no title from it');
      await conv.send('hello');
      await until(() => api.record(key).status === 'idle' && api.record(key).lastUserAt > 0);
      const r2 = await api.deliver(key, body);
      eq(r2.outcome, 'submitted', 'once it has had a message it takes one');
      await until(() => api.record(key).status === 'idle');

      /* A conversation Codex has from before, opened with no message sent in it here. */
      const old = await window.session('01a20000-0000-7000-8000-0000000007c3', { engine: 'codex' });
      const k0 = `codex:${old.id}`;
      await until(() => api.record(k0));
      const before = api.record(k0).lastUserAt;
      const r0 = await api.deliver(k0, body);
      eq([before, r0.outcome], [0, 'submitted'], 'one Codex has from before takes it, though no message went to it here');
      await until(() => api.record(k0).status === 'idle');
      old.dispose();

      const second = await window.createSession(base, {});
      const k2 = `codex:${second.id}`;
      await until(() => api.record(k2));
      const r3 = await api.deliver(k2, fromLead);
      eq(r3.outcome, 'submitted', "a supervisor's message reaches a new one, as when a supervisor opens a conversation with it");
      await until(() => api.record(k2).status === 'idle');
      conv.dispose();
      second.dispose();
    } finally {
      await window.dispose();
      await host.close({});
      if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
    }
  }

  /* ── A window's Codex source ── */
  {
    const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const X = '01a20000-0000-7000-8000-0000000007b2';
    const registered = [];
    const core = { registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
    const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
    const sent = [];
    let snap = { sessionId: X, title: 'New conversation', named: false, cwd: '/w', activity: 'stopped', lastUserAt: 0, lastReplyAt: 0 };
    const conv = { runsUnasked: () => false };
    let rows = [];
    const manager = {
      has: (id) => id === X, snapshot: (id) => (id === X ? { ...snap } : null), list: () => [{ ...snap }], get: (id) => (id === X ? { conversation: conv } : null),
      panelOf: () => null, send: (id, text, extra) => sent.push([id, text, extra]), onDidChange: () => ({ dispose() {} }),
    };
    const one = registerAll({ vscode, core, manager, log: () => {}, env: {}, home: tmp('codex-unstarted-window'), folders: () => ['/w'],
      backend: { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex' },
      open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      messages: { madeRequest: async () => true, draft: async () => ({ outcome: 'drafted' }) } });
    const codex = registered.find((s) => s.id === 'codex');
    eq([await codex.deliverAnswer(X, body), sent.length], [{ outcome: 'notReceived', reason: NOT_OPEN }, 0],
      'in a window, a new Codex conversation takes no message from another conversation either');
    eq([await codex.deliverAnswer(X, fromLead), sent.length], [{ outcome: 'submitted' }, 1], "while a supervisor's message reaches it");
    rows = [{ id: X, engine: 'codex', title: '', cwd: '/w', createdAt: 1, lastActiveAt: 2, status: 'idle' }];
    await codex.listSessions({ folders: ['/w'] });
    eq((await codex.deliverAnswer(X, body)).outcome, 'submitted', 'one Codex lists takes it');
    rows = [];
    await codex.listSessions({ folders: ['/w'] });
    snap = { ...snap, title: 'Say hello', named: true };
    eq((await codex.deliverAnswer(X, body)).outcome, 'submitted', 'and so does one with a title');
    one.dispose();
  }
};
