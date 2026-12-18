// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine gives the session list (src/engines/claude/index.js listSessions, sessions.js), as the
 * other agents give it: where Claude Code's panel of another window has a conversation open. Against made-up
 * transcripts and session records, with made-up ids, in Claude Code folders of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4777-8777-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const at = (m) => `2026-12-06T10:${String(m).padStart(2, '0')}:00.000Z`;
  const iso = (ms) => (ms ? new Date(ms).toISOString() : 0);
  /* Records as Claude Code 2.1.346 writes them; `head` is what the first record carries (entry point, session kind). */
  const user = (id, uuid, content, when, cwd, head = {}) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content }, uuid, timestamp: when, origin: { kind: 'human' }, ...head });
  const reply = (id, uuid, parent, text, when, cwd, head = {}) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid, timestamp: when, ...head });

  /* ---------- Claude Code's panel of another window ---------- */
  {
    const home = path.join(path.sep, 'h');
    const folder = path.join(path.sep, 'srv', 'p');
    const panel = { pid: 7202, kind: 'interactive', entrypoint: 'claude-vscode', cwd: folder };
    const parents = { 7101: 7000, 7000: 500, 7202: 7200, 7200: 600 };
    const descends = (pid, pids) => { for (let p = pid, i = 0; p > 1 && i < 9; p = parents[p] || 0, i++) if (pids.includes(p)) return true; return false; };
    eq(S.placeOf(panel, { home, hostPids: [500], descends }),
      { kind: 'vscode', label: `another VS Code window in ${folder}`, detail: ['pid 7202'], running: false, pid: 7202, official: 'claude' },
      'a conversation in Claude Code\'s panel of another window is open in that VS Code window, named by its folder, with the panel\'s pid, as Codex\'s panel there');
    const deep = path.join(path.sep, 'srv', 'a'.repeat(80));
    eq(S.placeOf({ ...panel, cwd: deep }, { home, hostPids: [500], descends }),
      { kind: 'vscode', label: 'another VS Code window', detail: ['pid 7202', `in ${deep}`], running: false, pid: 7202, official: 'claude' },
      'a folder too long for the label is named in the hover instead');
    eq(S.placeOf({ ...panel, pid: 7101 }, { home, hostPids: [500], descends }).kind, 'other', 'the panel of the window the list is for is still Claude Code\'s panel in this window');
  }

  /* ---------- a last record longer than the tail ---------- */
  {
    const dir = tmp('cclist-long-last');
    const id = ID(30);
    const file = path.join(dir, `${id}.jsonl`);
    /* A pasted image of about 600 KB, as base64 in the last message. */
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(600 * 1024) } };
    fs.writeFileSync(file, user(id, ID(301), 'Look at the build', at(0), '/w')
      + reply(id, ID(302), ID(301), 'It passes.', at(1), '/w')
      + user(id, ID(303), [{ type: 'text', text: 'And this screen?' }, image], at(9), '/w'));
    const s = S.summarize(file);
    eq([iso(s.lastActiveAt), iso(s.lastUserAt), iso(s.lastReplyAt)], [at(9), at(9), at(1)],
      'when the tail holds no whole message, the transcript is read further back: the last activity and the user\'s last message are the long record\'s, the last reply the one before it');
  }
};
