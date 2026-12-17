// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row time of a Codex conversation that Codex took in from a transcript put in its sessions folder and has not
 * opened since (src/engines/codex/session-list.js readReplies): Codex dates its recency_at and updated_at to when it
 * took the transcript in, and gives none of its turns (thread/turns/list answers an empty list until the conversation
 * is resumed), so the row reads its last turn from the rollout Codex names for it. Its row, the empty page's Recent
 * sessions and the hover's Last active then say when its last turn ended, not when Codex took it in. A conversation
 * Codex does give turns of, one with no rollout and one still running keep the times they had. Against the stand-in
 * app-server with test/fake-codex/session-list.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');

  const top = tmp('codex-cxrowtime');
  const proj = path.join(top, 'proj');
  fs.mkdirSync(proj, { recursive: true });
  const home = path.join(top, 'codex-home');
  const sessions = path.join(home, 'sessions', '2026', '12', '13');
  fs.mkdirSync(sessions, { recursive: true });

  const id = (n) => `01a2ffff-0000-7000-8000-${String(n).padStart(12, '0')}`;
  const TAKEN = id(1), READ = id(2), NONE = id(3), LIVE = id(4);
  /* The conversation's last turn, days before Codex took its transcript in. */
  const STARTED = 1797199800;
  const ENDED = 1797199824;
  const TOOK_IN = 1797505255;
  const iso = (s) => new Date(s * 1000).toISOString();
  const rollout = (n, rows) => {
    const file = path.join(sessions, `rollout-2026-12-13T22-10-00-${n}.jsonl`);
    fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    return file;
  };
  const turnRows = (turnId, start, end) => [
    { timestamp: iso(start), type: 'event_msg', payload: { type: 'task_started', turn_id: turnId, started_at: start } },
    { timestamp: iso(start), type: 'turn_context', payload: { turn_id: turnId, cwd: proj } },
    { timestamp: iso(start), type: 'event_msg', payload: { type: 'user_message', message: 'Add a budget check' } },
    { timestamp: iso(end), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done.' }] } },
    ...(end ? [{ timestamp: iso(end), type: 'event_msg', payload: { type: 'task_complete', turn_id: turnId, completed_at: end, last_agent_message: 'Done.' } }] : []),
  ];
  const meta = (n) => ({ timestamp: iso(STARTED - 60), type: 'session_meta', payload: { id: n, cwd: proj, timestamp: iso(STARTED - 60) } });
  const takenFile = rollout(TAKEN, [meta(TAKEN), ...turnRows('turn-a', STARTED - 50, STARTED - 30), ...turnRows('turn-b', STARTED, ENDED)]);
  const liveFile = rollout(LIVE, [meta(LIVE), ...turnRows('turn-c', STARTED, 0)]);

  const t = (n, more = {}) => ({ id: n, sessionId: n, preview: `Thread ${n.slice(-2)}`, name: `Budget check ${n.slice(-2)}`, cwd: proj, createdAt: STARTED - 60,
    updatedAt: TOOK_IN, recencyAt: TOOK_IN, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
  const fixture = {
    threads: [
      t(TAKEN, { path: takenFile }),
      t(READ, { path: takenFile }),
      t(NONE, { path: path.join(sessions, 'rollout-gone.jsonl') }),
      t(LIVE, { path: liveFile, status: { type: 'active', activeFlags: [] } }),
    ],
    readStates: {},
    turns: {
      [TAKEN]: [],
      [READ]: [{ id: 'turn-r', status: 'completed', startedAt: TOOK_IN - 20, completedAt: TOOK_IN - 10, items: [] }],
      [NONE]: [],
      [LIVE]: [],
    },
    sections: [],
  };
  const file = path.join(top, 'threads.json');
  fs.writeFileSync(file, JSON.stringify(fixture));
  const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, FAKE_CODEX_LOG: path.join(top, 'requests.jsonl'), CODEX_HOME: home };
  const engine = createEngine({ listReuseMs: 0, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: () => {} });
  try {
    const rows = new Map((await engine.listSessions({ folders: [proj] })).map((r) => [r.id, r]));
    const r = (x) => rows.get(x) || {};
    eq([r(TAKEN).lastActiveAt, r(TAKEN).lastUserAt],
      [ENDED * 1000, STARTED * 1000],
      'a conversation Codex took in and gives no turns of has the time its rollout\'s last turn ended, and that turn\'s start as the user\'s last message, not when Codex took it in');
    eq(r(READ).lastActiveAt, (TOOK_IN - 10) * 1000, 'a conversation Codex gives turns of keeps the end of its last turn as Codex gives it');
    eq(r(NONE).lastActiveAt, TOOK_IN * 1000, 'a conversation whose rollout cannot be read keeps the time Codex gives');
    eq(r(LIVE).lastActiveAt, TOOK_IN * 1000, 'a conversation whose turn is running keeps the time Codex gives');
  } catch (e) {
    bad(`listing: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
