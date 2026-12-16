// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation made for a page that waits for its first message and that VS Code brings back after a restart,
 * as it does a tab (createSession opts.standby with opts.reopens), against the stand-in app-server: no thread is
 * started for it and the session list is not told of it, but it is kept with the conversations sent no message, so that
 * an engine started anew owns it and session() makes it again as it was, with the id it had and still no thread, Codex
 * asked nothing about it. The conversation started in its place (opts.replaces) takes its record away. Without
 * opts.reopens nothing of it is kept, as for the chat sidebar's empty view.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const log = path.join(tmp('codex-reopens-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-reopens-state'), 'state.json');
  const store = tmp('codex-reopens-store');
  const home = tmp('codex-reopens-home');
  fs.writeFileSync(log, '');
  fs.writeFileSync(state, '{}');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  /* The record of the conversations sent no message (src/engines/unsent-ids.js), as its file has it. */
  const kept = () => { try { return JSON.parse(fs.readFileSync(path.join(store, 'unsent.json'), 'utf8')); } catch (_) { return {}; } };
  const make = () => createEngine({ home, storageDir: store,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env });

  let id = '';
  const first = make();
  try {
    const told = [];
    first.onDidChangeSessions((e) => told.push(String((e && e.sessionId) || '')));
    const conv = await first.createSession('/w', { model: 'codex/gpt-mini', effort: 'low', standby: true, reopens: true });
    id = conv.id;
    const entry = kept()[id] || {};
    eq([conv.standsBy(), conv.hasThread(), sent('thread/start').length, told.includes(id), entry.standby, entry.cwd, entry.model, entry.effort],
      [true, false, 0, false, true, '/w', 'gpt-mini', 'low'], 'it waits with no thread and the session list is not told of it, but it is kept, with its folder, model and effort');
    const plain = await first.createSession('/w', { standby: true });
    eq(Object.prototype.hasOwnProperty.call(kept(), plain.id), false, 'one made without reopens is not kept');
    plain.dispose();
    conv.dispose();
  } catch (e) {
    bad(`a Codex conversation that waits and is kept threw: ${(e && e.stack) || e}`);
  } finally {
    await first.dispose();
  }

  /* An engine started anew, as after VS Code restarts with the tab. */
  const second = make();
  try {
    eq(await second.owns(id), true, 'an engine started anew owns it');
    const back = await second.session(id, { cwd: '/w' });
    eq([back.id, back.standsBy(), back.hasThread(), back.cwd, back.getModel(), sent('thread/start').length],
      [id, true, false, '/w', 'codex/gpt-mini', 0], 'session() makes it again as it was: the same id, the model it had, still no thread');
    eq(requests().filter((q) => q.params && q.params.threadId === id).map((q) => q.method), [], 'Codex was asked nothing about it');
    const r = await back.send('hello');
    eq([r && r.reason, r && r.error && r.error.standby, sent('turn/start').length], ['error', true, 0], 'it sends nothing, as one that waits');
    back.dispose();
    const next = await second.createSession('/w', { model: 'codex/gpt-mini', replaces: id });
    eq([sent('thread/start').length, Object.prototype.hasOwnProperty.call(kept(), id), next.standsBy()], [1, false, false],
      'the conversation started in its place starts its thread and takes its record away');
    next.dispose();
  } catch (e) {
    bad(`opening a kept Codex conversation that waits threw: ${(e && e.stack) || e}`);
  } finally {
    await second.dispose();
  }
};
