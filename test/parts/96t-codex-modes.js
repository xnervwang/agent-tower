// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The modes and per-turn settings of a Codex conversation, against the stand-in app-server with
 * test/fake-codex/modes.js: the context window the meter and the information box give, the approval modes and the
 * sandbox a conversation opened again runs with, plan mode, the IDE's context with a message, and forking or rolling
 * back from a turn.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-modes-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-modes-state'), 'state.json');
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const engineWith = (opts = {}) => createEngine({ storageDir: opts.storageDir, codexSettings: opts.settings ? () => opts.settings : undefined,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state, ...(opts.env || {}) } }],
    env: process.env });
  const row = (rows, label) => (rows.find((r) => r.label === label) || {}).value;

  await section('the context window', async () => {
    const storageDir = tmp('codex-modes-storage');
    /* Codex reports 95% of the window it is given, here 600,000. */
    const settings = { contextWindow: { 'gpt-test': 600000 } };
    let engine = engineWith({ storageDir, settings });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 570,000 (0%), compacts at 540,000', 'the box gives the window of the model call Codex reported');
      conv.dispose();
    } finally { await engine.dispose(); }

    /* Opened again in another window: Codex sends the count of the conversation's last run as it loads it. */
    fs.writeFileSync(state, JSON.stringify({ [id]: { last: 400000, turns: [] } }));
    engine = engineWith({ storageDir, settings });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, 570000, 540000],
        'the count Codex sends as it loads the conversation keeps its context in use, with the window Codex works with now rather than the last run\'s');
      eq(row(await conv.info(), 'Context'), '250 of 570,000 (0%), compacts at 540,000', 'and the box says the same window');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 570000, 'the model list gives the window Codex was seen working with for the model, opened with the window set for it');
      conv.dispose();
    } finally { await engine.dispose(); }
    eq(JSON.parse(fs.readFileSync(path.join(storageDir, 'codex-windows.json'), 'utf8')), { 'gpt-test|600000': 570000 },
      'the window seen for each model and the model_context_window given is kept in the engine\'s storage folder');

    /* Nothing seen for the model as it is opened now (another window set for it): the last run's window, said so. */
    engine = engineWith({ storageDir, settings: { contextWindow: { 'gpt-test': 700000 } } });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, undefined, undefined], 'a window not known yet is not given at all');
      eq(row(await conv.info(), 'Context'), '250 of 400,000 (0%), as of its last turn, compacts at 378,947', 'the box gives the last run\'s window, saying it is that');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 0, 'nor does the model list');
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 665,000 (0%), compacts at 630,000', 'until Codex reports the window in a model call');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
