// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation made for a page that waits for its first message (createSession opts.standby), as the chat
 * sidebar's empty view has one, against the stand-in app-server with test/fake-codex/modes.js: no thread is started for
 * it, Codex is asked nothing about it, nothing of it is kept for a reload and the session list is not told of it; it
 * sends nothing; what is picked on it (approval mode, plan mode, model, effort, memory switches) is kept with it, and
 * the approval mode and the memory switches go to the next new conversation, which starts its thread with them. With no
 * folder open it is the conversation with no folder (no-folder.js), which nothing keeps either.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const NO_FOLDER = 'Please open a folder or workspace to continue';
const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

module.exports = async ({ eq, bad, tmp, root }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const log = path.join(tmp('codex-standby-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-standby-state'), 'state.json');
  const store = tmp('codex-standby-store');
  fs.writeFileSync(log, '');
  fs.writeFileSync(state, '{}');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  /* The record of the conversations sent no message (src/engines/unsent-ids.js), as its file has it. */
  const kept = () => { try { return fs.readFileSync(path.join(store, 'unsent.json'), 'utf8'); } catch (_) { return ''; } };
  const engine = createEngine({ home: tmp('codex-standby-home'), storageDir: store,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env });
  try {
    const told = [];
    engine.onDidChangeSessions((e) => told.push(String((e && e.sessionId) || '')));
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test', standby: true });
    const id = conv.id;
    const evs = [];
    conv.on((ev) => evs.push(ev));
    eq([typeof conv.standsBy === 'function' && conv.standsBy(), UUID7.test(id), conv.cwd, conv.getModel(), conv.sendBlocked(), conv.hasThread(), sent('thread/start').length],
      [true, true, '/w', 'codex/gpt-test', '', false, 0],
      'a conversation for a page that waits for its first message is made in its folder with the model asked for, an id of the shape of Codex\'s and no thread');
    eq([kept().includes(id), told.includes(id), await engine.owns(id)], [false, false, true],
      'nothing of it is kept for a reload and the session list is not told of it; the engine owns it while it is open');

    await conv.setOption('mode', 'full-access');
    await conv.setOption('collaborationMode', 'plan');
    await conv.setModel('codex/gpt-mini');
    await conv.setOption('effort', 'low');
    const memoriesTaken = await conv.setMemories({ generateMemories: false });
    const option = (k) => (conv.options().find((o) => o && o.id === k) || {}).value;
    eq([option('mode'), option('collaborationMode'), conv.getModel(), option('effort'), memoriesTaken, conv.memories().generateMemories, conv.runsUnasked()],
      ['full-access', 'plan', 'codex/gpt-mini', 'low', true, false, true], 'what is picked on it is kept with it');

    const r = await conv.send('hello');
    eq([r && r.type, r && r.reason, r && r.error && r.error.standby, sent('turn/start').length, evs.filter((e) => e.type === 'userMessage' || e.type === 'turnStart').length],
      ['turnEnd', 'error', true, 0, 0], 'a message sent to it reaches neither Codex nor the page\'s log');
    eq(await conv.sendNotice('[Agent Tower] a note'), null, 'nor does a notice');
    conv.dispose();

    const next = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const start = sent('thread/start').pop() || {};
    eq([sent('thread/start').length, start.approvalPolicy, start.permissions, start.config && start.config['memories.generate_memories']], [1, 'never', ':danger-full-access', false],
      'the next new conversation starts its thread in the approval mode and with the memory switches picked on it');
    eq(requests().filter((q) => q.params && q.params.threadId === id).map((q) => q.method), [], 'Codex was asked nothing about the one that waited');
    next.dispose();

    const none = await engine.createSession('', { standby: true });
    eq([none.sendBlocked(), UUID7.test(none.id), kept().includes(none.id), told.includes(none.id), sent('thread/start').length], [NO_FOLDER, true, false, false, 1],
      'with no folder open it is the conversation with no folder, which nothing keeps either');
    none.dispose();
  } catch (e) {
    bad(`a Codex conversation for a page that waits threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* config.toml setting how Codex asks, and no mode picked yet: the one that waits shows the mode those settings are, as
     the conversation its first message starts then reports. */
  const own = createEngine({ home: tmp('codex-standby-home2'), storageDir: tmp('codex-standby-store2'),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state,
      FAKE_MODES_CONFIG: JSON.stringify({ approval_policy: 'never', sandbox_mode: 'danger-full-access' }) } }],
    env: process.env });
  try {
    const conv = await own.createSession('/w', { standby: true });
    const mode = (conv.options().find((o) => o && o.id === 'mode') || {}).value;
    eq([mode, conv.runsUnasked()], ['full-access', true], 'with config.toml\'s approval settings it is in the mode they are');
    conv.dispose();
  } catch (e) {
    bad(`a Codex conversation for a page that waits, with config.toml's approval settings, threw: ${(e && e.stack) || e}`);
  } finally {
    await own.dispose();
  }
};
