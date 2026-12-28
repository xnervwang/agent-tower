// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary conversations, Claude Code's part (Agent Tower's docs/protocol.md, Temporary conversations). Agent Tower
 * records which conversations are temporary and asks for one to be deleted once it has been closed for its grace
 * period; the chat pages draw the hourglass. A temporary conversation is an ordinary Claude Code conversation: Claude
 * Code has no conversation it keeps for a while only, and Keep is Agent Tower's alone.
 *
 * deleteTemporary(id) deletes one:
 *   refused   while it is still open here with a turn or background work running, or another process has it open
 *             (index.js elsewhereNow: a terminal, Claude Code's panel, another window of this extension)
 *   deleted   as deleteSession() deletes a conversation (index.js): the program this engine runs it in is stopped first,
 *             with the commands and background subagents it still runs, even one still finishing after the
 *             conversation was let go of (deleteSession() waits for it to exit); then its transcript and the folder
 *             beside it (its subagents' transcripts and saved tool output), what Claude Code keeps for it besides
 *             (sessions.js sessionFilesOf: its file checkpoints, session environment, todo lists and debug log), the
 *             work plan plugin's files for it (sessions.js planFilesOf), and what this engine kept for it; one with no
 *             transcript, never sent a message or deleted already, counts as deleted
 *   left      its repository files, worktrees, and the `claude --bg` sessions it started, which are conversations of
 *             their own.
 * It resolves to { sessionId, outcome: 'done' | 'refused' | 'failed', reason, gone, children, removed } and never
 * rejects: `gone` says there was no transcript, `children` is empty (a Claude Code subagent is no conversation of its
 * own, and its transcript goes with its conversation's), and `removed` lists what was deleted, relative to the Claude
 * Code folder it was in.
 *
 * api: { open (the engine's conversations by id), elsewhereNow(id), located(id) ({ file, home: { dir } } or null),
 * deleteSession(id, { keepScratch }), log(line) }. deleteTemporary(id, { keepScratch }) passes keepScratch on, which leaves
 * the conversation's scratch folders for Agent Tower to remove (docs/protocol.md, Temporary conversations).
 */
const path = require('path');
const sessions = require('./sessions');

function create(api) {
  const log = (line) => { try { api.log(line); } catch (_) { /* not logged */ } };
  const result = (sessionId, outcome, reason, more = {}) => ({ sessionId, outcome, reason, gone: false, children: [], removed: [], ...more });

  /* What deleting conversation `id`, whose transcript is `l`, removes: paths relative to its Claude Code folder. */
  function removedOf(l, id) {
    if (!l) return [];
    const dir = l.home.dir;
    const rel = (p) => path.relative(dir, p).split(path.sep).join('/');
    const beside = l.file.replace(/\.jsonl$/, '');
    const out = [rel(l.file), ...sessions.sessionFilesOf(dir, id, l.file).filter((f) => path.dirname(f.path) !== beside).map((f) => rel(f.path))];
    if (sessions.measure(beside)) out.splice(1, 0, rel(beside));
    out.push(...sessions.planFilesOf(sessions.planDirOf(dir), id).map((f) => rel(f.path)));
    return out;
  }

  async function deleteTemporary(id, { keepScratch = false } = {}) {
    if (!sessions.SESSION_ID.test(id)) return result(id, 'refused', 'Not deleted: it is not a Claude Code conversation.');
    const c = api.open.get(id);
    if (c && !c.letGo && c.status !== 'idle') return result(id, 'refused', 'Not deleted: it is running a turn. Stop it first.');
    /* Deleting a conversation that is still open here would end the work its program is running for the tab or window
       showing it. One that was let go of goes on to deleteSession(): its tab was closed, or the conversation host
       closed it so that it could be deleted. */
    if (c && !c.letGo && typeof c.hasWork === 'function' && c.hasWork()) {
      return result(id, 'refused', 'Not deleted: its program is still running work in this conversation. Stop it first.');
    }
    const where = await api.elsewhereNow(id);
    if (where) return result(id, 'refused', `Not deleted: it is open in ${where}. Close it there first.`);
    const l = api.located(id);
    const removed = removedOf(l, id);
    try { await api.deleteSession(id, keepScratch ? { keepScratch: true } : undefined); } catch (e) {
      if (e && e.code === 'elsewhere') return result(id, 'refused', `Not deleted: ${String(e.message || '').slice(0, 300)}`);
      return result(id, 'failed', `Not deleted: ${String((e && e.message) || e).slice(0, 300)}`);
    }
    log(`deleted temporary conversation ${id}${l ? '' : ', which had no transcript,'} and ${removed.length ? removed.join(', ') : 'nothing else'}`);
    return result(id, 'done', '', { gone: !l, removed });
  }

  return {
    engine: {
      canTemporary: () => true,
      deleteTemporary: (id, opts) => Promise.resolve().then(() => deleteTemporary(String(id || ''), opts && typeof opts === 'object' ? opts : {}))
        .catch((e) => result(String(id || ''), 'failed', `Not deleted: ${String((e && e.message) || e).slice(0, 300)}`)),
    },
  };
}

module.exports = { create };
