// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The memories part of the settings (src/engines/codex/settings.js personalization(), setMemories()) reads Codex's
 * features with experimentalFeature/list with no thread, as Codex's page lists them, for a conversation as for the
 * window: one started with no folder, which has no thread Codex could be asked about, still finds the memories feature,
 * and nothing is logged; one that has run a turn is not read with its thread either. Against the stand-in app-server
 * with test/fake-codex/feature-list.js, which answers "thread not found" for a thread it has not loaded, as Codex 0.177.4
 * does.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'feature-list.js'), path.join(root, 'test', 'fake-codex', 'settings.js')].join(path.delimiter);
  const log = path.join(tmp('codex-feature-list'), 'requests.jsonl');
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, home: tmp('codex-feature-list-home'), storageDir: tmp('codex-feature-list-storage'), pendingCheckMs: 3600000,
  });
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  let mark = 0;
  /* The feature list's requests sent since the last call, as [cursor, threadId or '(none)']. */
  const reads = () => {
    const all = requests();
    const out = all.slice(mark).filter((q) => q.method === 'experimentalFeature/list')
      .map(({ params: p }) => [(p && p.cursor) || '', p && 'threadId' in p ? String(p.threadId) : '(none)']);
    mark = all.length;
    return out;
  };
  const ON = { available: true, enabled: true, featureEnabled: true, generate: true, use: true, fromToolAssisted: true, consolidatedThreads: 0, ready: true };
  const BOTH_PAGES = [['', '(none)'], ['f2', '(none)']];
  const notFoundLines = () => lines.filter((l) => /thread not found/i.test(l));
  try {
    /* A conversation started with no folder: no thread at all. */
    const bare = await engine.createSession('');
    reads();
    const shown = (await engine.personalization({ sessionId: bare.id })).memories;
    const shownReads = reads();
    const changed = await engine.setMemories({ sessionId: bare.id, fromToolAssisted: true });
    eq([bare.hasThread(), shown, shownReads, changed, reads(), notFoundLines()], [false, ON, BOTH_PAGES, ON, BOTH_PAGES, []],
      'for a conversation started with no folder the memories part finds the memories feature, read with no thread as Codex\'s page reads it, after a change too, and nothing is logged');

    /* A conversation in a folder that has run a turn: Codex has its thread loaded. */
    const ran = await engine.createSession('/w');
    const end = await ran.send('hello');
    reads();
    const ranShown = (await engine.personalization({ sessionId: ran.id })).memories;
    eq([end && end.type, ran.hasThread(), ranShown, reads()], ['turnEnd', true, ON, BOTH_PAGES],
      'for a conversation that has run a turn the features are read with no thread too, as Codex\'s page lists them for the window');

    /* The window, with no conversation. */
    eq([(await engine.personalization({})).memories, reads()], [ON, BOTH_PAGES], 'for the window the features are read with no thread');
    for (const c of [bare, ran]) c.dispose();
  } finally {
    await engine.dispose();
  }
};
