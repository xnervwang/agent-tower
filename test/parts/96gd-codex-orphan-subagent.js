// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent whose conversation is gone (src/engines/codex/session-list.js): Codex gives the spawned sub-agents
 * of a folder when asked by source kind, and the engine lists such a one as a sub-agent naming its parent, as Codex
 * Plus listed every sub-agent of the folder; one whose conversation is listed is listed under it. The app-server is
 * test/fake-codex-app-server.js with test/fake-codex/session-list.js, which filters by source kind as Codex does.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');
  const top = fs.realpathSync(tmp('codex-orphan-subagent'));
  const id = (n) => `01a2bbbb-0000-7000-8000-0000000000${n}`;
  const P = id('01'), K = id('02'), O = id('03'), GONE = id('09');
  const spawn = (parent, nick) => ({ subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_nickname: nick } } });
  const t = (n, more) => ({ id: n, sessionId: n, preview: 'Look into it', name: null, cwd: top, createdAt: 1797000000, updatedAt: 1797000100,
    recencyAt: 1797000090, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
  const file = path.join(top, 'threads.json');
  fs.writeFileSync(file, JSON.stringify({ threads: [t(P, { name: 'Parent' }), t(K, { agentNickname: 'Kid', source: spawn(P, 'Kid') }), t(O, { agentNickname: 'Orphan', source: spawn(GONE, 'Orphan') })],
    readStates: {}, turns: {}, sections: [] }));
  const home = path.join(top, 'codex-home');
  fs.mkdirSync(home);
  const engine = createEngine({ listReuseMs: 0, env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, CODEX_HOME: home } }] });
  try {
    const rows = new Map((await engine.listSessions({ folders: [top] })).map((r) => [r.id, r]));
    eq([K, O].map((x) => rows.get(x) && [rows.get(x).kind, rows.get(x).parentId, rows.get(x).title]), [['subagent', P, 'Kid'], ['subagent', GONE, 'Orphan']],
      'a sub-agent is listed naming its parent, one whose conversation is gone as well as one whose conversation is listed');
  } catch (e) { bad(`sub-agents: ${(e && e.stack) || e}`); }
  try { await engine.dispose(); } catch (_) { /* gone */ }
};
