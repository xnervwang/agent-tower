// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The contextWindow setting changed while Codex conversations are open, against the stand-in app-server: a new
 * conversation gets the new window, one opened again after it was closed gets it too, and contextWindowsKept() names
 * the open conversations that keep the window Codex loaded them with, which Codex does not change for a conversation
 * it has loaded. Also through the conversation host's contexts, where the settings are the ones the latest configure
 * carried.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-context-window-log'), 'requests.jsonl');
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const windowOf = (p) => (p && p.config ? p.config.model_context_window : undefined);
  const channel = () => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } });
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const brief = (list) => (Array.isArray(list) ? list.map((c) => [c.model, c.window, c.next]) : list);

  const settings = { contextWindow: { 'gpt-test': '200K' } };
  const engine = createEngine({ channels: () => [channel()], env: process.env, codexSettings: () => settings, storageDir: tmp('codex-context-window-store') });
  try {
    await section('a change of the setting while a conversation is open', async () => {
      eq([typeof engine.contextWindowsKept, (engine.remoteCalls || []).includes('contextWindowsKept')], ['function', true],
        'the engine says which open conversations keep their window, and a window reaches that through the conversation host');
      const first = await engine.createSession('/w');
      eq(windowOf(sent('thread/start').slice(-1)[0]), 200000, 'a new conversation gets the window the setting gives its model');
      eq(await engine.contextWindowsKept(), [], 'while the setting gives what Codex loaded each open conversation with, none keeps another');
      await first.send('hello');
      settings.contextWindow = { 'gpt-test': '300K' };
      const kept = await engine.contextWindowsKept();
      eq(brief(kept), [['gpt-test', 200000, 300000]], 'after a change, an open conversation keeps the window Codex loaded it with, and says the one it would get');
      eq([kept[0].sessionId, kept[0].reported], [first.id, 400000], 'with its id and the window Codex last reported for it');
      eq(brief(await engine.contextWindowsKept({ 'gpt-test': 250000 })), [['gpt-test', 200000, 250000]],
        'the setting can come with the call, as a window has it before the conversation host does');

      const second = await engine.createSession('/w');
      eq(windowOf(sent('thread/start').slice(-1)[0]), 300000, 'a conversation started after the change gets the new window');
      eq((await engine.contextWindowsKept()).map((c) => c.sessionId), [first.id], 'and is not one that keeps another');

      const id = first.id;
      first.dispose();
      await until(() => sent('thread/unsubscribe').some((p) => p.threadId === id));
      const again = await engine.session(id);
      eq(windowOf(sent('thread/resume').filter((p) => p.threadId === id).slice(-1)[0]), 300000,
        'a conversation closed and opened again is loaded with the new window, which Codex takes once the conversation was let go');
      eq(await engine.contextWindowsKept(), [], 'then no open conversation keeps an older window');

      settings.contextWindow = {};
      eq(brief(await engine.contextWindowsKept()).sort(), [['gpt-test', 300000, 0], ['gpt-test', 300000, 0]],
        "with the setting emptied, both keep the window they were given until opened again, and would get Codex's own");
      again.dispose();
      second.dispose();
    });

    await section('through the conversation host', async () => {
      const { createContexts } = require(path.join(root, 'src', 'agent-host', 'context.js'));
      const contexts = createContexts({});
      const pack = (contextWindow) => ({ engines: { codex: { channels: [channel()], storageDir: tmp('codex-context-window-host'), codexSettings: { contextWindow, skillsListBudget: 0, disabledSkills: [] } } } });
      contexts.update(pack({ 'gpt-test': '150K' }));
      const hosted = createEngine(contexts.contexts().codex);
      try {
        const conv = await hosted.createSession('/w');
        eq(windowOf(sent('thread/start').slice(-1)[0]), 150000, 'in the host, a conversation gets the window of the settings the window configured it with');
        contexts.update(pack({ 'gpt-test': '180K' }));
        eq(brief(await hosted.contextWindowsKept()), [['gpt-test', 150000, 180000]], 'a later configure carries the changed setting, which the engine reads at once');
        const next = await hosted.createSession('/w');
        eq(windowOf(sent('thread/start').slice(-1)[0]), 180000, 'and the next conversation started gets it');
        conv.dispose();
        next.dispose();
      } finally {
        await hosted.dispose();
      }
    });
  } finally {
    await engine.dispose();
  }
};
