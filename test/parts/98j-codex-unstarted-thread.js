// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's Codex source tells a Codex conversation that has had no message yet (and so takes none from another
 * conversation, src/agent-host/codex-deliver.js unstarted) by whether Codex keeps a thread of it, as the conversation
 * says itself (hasThread()), as a new tab of Codex's own extension is told by having no thread: not by its title, which
 * one whose first message was only a file it mentions, with no words, does not have (Codex gives it no preview), nor by
 * Codex listing it, which Codex does not for one in a folder that is not one of the window's. Against the stand-in app-server of test/fake-codex-app-server.js and the
 * window's Codex source (chat/src/host/engine-source.js).
 */
const path = require('path');

const UNSTARTED = 'it has had no message yet, and Codex keeps no thread of it until its user sends the first one';
const OTHER = '01a20000-0000-7000-8000-0000000007a1';
const OLD = '01a20000-0000-7000-8000-0000000007d4';

module.exports = async ({ eq, tmp, root }) => {
  const line = require(path.join(root, 'chat', 'src', 'shared', 'message-line.js'));
  const body = line.compose({ title: 'Say hello', sourceId: 'codex', sessionId: OTHER, text: 'Hello from the other one.' });
  const cd = require(path.join(root, 'src', 'agent-host', 'codex-deliver.js'));

  /* ── The rule ── */
  const fresh = { named: false, lastUserAt: 0, lastReplyAt: 0 };
  eq([cd.unstarted('codex', fresh, () => false, true), cd.unstarted('codex', fresh, () => false, false), cd.unstarted('codex', { ...fresh, named: true }, () => true, false),
    cd.unstarted('codex', fresh, () => false, undefined), cd.unstarted('claude', fresh, () => false, false)],
  [false, true, true, true, false],
  'a Codex conversation that says Codex keeps a thread of it has had a message, and one that says Codex keeps none has not, whatever its title and listing; one that says nothing is told as before; another agent\'s never');

  /* ── What a Codex conversation says ── */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: path.join(tmp('codex-has-thread'), 'requests.jsonl') } }], env: process.env });
    try {
      const old = await engine.session(OLD, {});
      const conv = await engine.createSession('/w', {});
      const before = [typeof old.hasThread === 'function' && old.hasThread(), typeof conv.hasThread === 'function' && conv.hasThread()];
      await conv.send('hello');
      eq([...before, conv.hasThread && conv.hasThread()], [true, false, true],
        'one opened from Codex\'s records has a thread before any message is sent in it here; a new one has none until its first message, and one after it');
      old.dispose();
      conv.dispose();
    } finally {
      await engine.dispose();
    }
  }

  /* ── The window's facade of a conversation passes it on ── */
  {
    const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
    const inner = { id: 'x', engine: 'codex', on: () => () => {}, hasThread: () => true };
    const facade = withModelChoice(inner, {});
    eq(typeof facade.hasThread === 'function' && facade.hasThread(), true, 'the conversation a window\'s pages and sources get says it too');
  }

  /* ── A window's Codex source ── */
  {
    const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const X = '01a20000-0000-7000-8000-0000000007b9';
    const registered = [];
    const core = { registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
    const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
    const sent = [];
    /* Opened from Codex's records in a folder that is not one of the window's: its first message was only a file it
       mentions, with no words, so Codex gives it no preview and the window no title, and no message went to it here. */
    const snap = { sessionId: X, title: 'New conversation', named: false, cwd: '/elsewhere', activity: 'stopped', lastUserAt: 0, lastReplyAt: 0 };
    let thread = true;
    const conv = { runsUnasked: () => false, hasThread: () => thread };
    const manager = {
      has: (id) => id === X, snapshot: (id) => (id === X ? { ...snap } : null), list: () => [{ ...snap }], get: (id) => (id === X ? { conversation: conv } : null),
      panelOf: () => null, send: (id, text, extra) => sent.push([id, text, extra]), onDidChange: () => ({ dispose() {} }),
    };
    const one = registerAll({ vscode, core, manager, log: () => {}, env: {}, home: tmp('codex-has-thread-window'), folders: () => ['/w'],
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex' },
      open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      messages: { madeRequest: async () => true, draft: async () => ({ outcome: 'drafted' }) } });
    const codex = registered.find((s) => s.id === 'codex');
    await codex.listSessions({ folders: ['/w'] });
    eq([await codex.deliverAnswer(X, body), sent.length], [{ outcome: 'submitted' }, 1],
      'in a window, one Codex keeps a thread of takes a message from another conversation, with no title and not in the window\'s list');
    thread = false;
    eq([await codex.deliverAnswer(X, body), sent.length], [{ outcome: 'notReceived', reason: UNSTARTED }, 1], 'one Codex keeps none of takes none');
    one.dispose();
  }
};
