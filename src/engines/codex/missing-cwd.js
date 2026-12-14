// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose working folder is gone: the project folder was moved or deleted after the conversation last
 * ran there. Codex resumes it in that folder all the same, and then every command and every hook of it fails with "No
 * such file or directory (os error 2)", since Codex starts them there (Codex 0.177 measured).
 *
 * Codex's own panel resumes a conversation, and starts each of its turns, in the folder Codex recorded for it. It looks
 * at that folder only when it is one of Codex's own worktrees (under the worktrees folder of Codex's home, or under
 * the workspaces folder Codex keeps beside it): when such a worktree is gone and has no snapshot to restore, the page
 * says "This chat's working directory no longer exists" and takes no message. Any other folder it does not look at.
 * So here, for a conversation opened by a window that gives its folders (session()'s opts.folders):
 *   - one of Codex's own worktrees that is gone stays the conversation's folder, as in Codex's panel: the conversation
 *     says so and takes no message, rather than going on in the window's folder, the checkout that the worktree kept
 *     the agent's changes out of;
 *   - any other folder that is gone gives way to one of the window's folders (the one of the same name when there is
 *     one, else the first that is there), the conversation's folder from then on: Codex is told at once with
 *     thread/settings/update, whose cwd holds for every turn after it (the ones Codex starts itself, for a goal, and
 *     reviews too), or with the next turn/start's cwd where Codex lacks that method;
 *   - with no window folder to go on in, the conversation says so and goes on as before, in Codex's hands, until a
 *     window with a folder opens it.
 * The same is done when the folder goes while the conversation is open, as its next turn starts. A conversation opened
 * with no word of the window's folders (opts.folders not given) is left as it is. A folder that is gone is one this
 * system can tell is not there: an absolute path of this system that is not a folder.
 *
 * Each time, the page gets one row, in the conversation's history where it happened, and live when it happens to a
 * conversation already open:
 *   { type: 'other', kind: 'cwdMissing', id: 'cwdMissing:<n>', title, text, detail: { from, to, worktree },
 *     status: 'done' | 'failed', at }
 * `from` is the folder that is gone and `to` the one the conversation goes on in, or '' when it does not move
 * (status 'failed'); `worktree` is true for one of Codex's own worktrees.
 *
 *   createMissingCwd({ log, home, env, platform, stat })   the engine's part (index.js), with
 *     opened(s, id, thread, { folders, codexHome })   after thread/resume of `id` on handle `s`: Promise; a folder that
 *                              is gone is replaced in `thread` (Codex's answer) with the one it goes on in
 *     attach(conv)             once the conversation is made: its history gives the rows, and readOnly() and send()
 *                              refuse while it is a worktree of Codex's own that is gone
 *     reopened(conv, folders)  session() of a conversation already open, by a window with `folders`: Promise
 *     beforeTurn(conv, cwd)    a Promise of the folder turn/start carries ('' for none), or a rejection saying why the
 *                              turn cannot run; conversation.js's opts.turnCwd
 *     forget(id)               the conversation is closed
 *   gone(dir, { platform, stat }), inCodexWorktree(dir, { codexHome, home, env, platform }), pickFolder(from,
 *   folders, { platform, stat }), rowOf({ from, to, worktree }, n, at), KIND   for the checks
 */
const fs = require('fs');
const path = require('path');

const KIND = 'cwdMissing';
/* What Codex's panel says of a worktree of its own that is gone (worktreeRestoreBanner.missing). */
const WORKTREE_TITLE = 'Current working directory missing';
const WORKTREE_GONE = "This chat's working directory no longer exists";
const UNKNOWN_METHOD = /unknown (?:method|variant)|method not found/i;
const unknownMethod = (e) => !!e && (e.code === -32601 || UNKNOWN_METHOD.test(String(e.message || '')));

const pathsOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);
/* An absolute path of this system: a path of another one (Codex run elsewhere through a channel's wrapper) is left to
   Codex. */
const ownPath = (dir, platform) => (platform === 'win32' ? /^(?:[A-Za-z]:[\\/]|\\\\)/.test(dir) : dir.startsWith('/'));

function isFolder(dir, { platform = process.platform, stat = fs.statSync } = {}) {
  const d = String(dir || '');
  if (!d || !ownPath(d, platform)) return false;
  try { return stat(d).isDirectory(); } catch (_) { return false; }
}

function gone(dir, { platform = process.platform, stat = fs.statSync } = {}) {
  const d = String(dir || '');
  if (!d || !ownPath(d, platform)) return false;
  try { return !stat(d).isDirectory(); } catch (e) { return !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR'); }
}

/* Codex's worktrees: <CODEX_HOME>/worktrees, and the workspaces folder Codex keeps beside its home
   (~/.codex-workspaces, or %LOCALAPPDATA%\OpenAI\Codex\workspaces on Windows), as its panel lays them out. */
function inCodexWorktree(dir, { codexHome = '', home = '', env = process.env, platform = process.platform } = {}) {
  const p = pathsOf(platform);
  const key = (v) => { const n = p.normalize(String(v)).replace(/[\\/]+$/, ''); return platform === 'win32' ? n.toLowerCase() : n; };
  const roots = [];
  if (codexHome) roots.push(p.join(codexHome, 'worktrees'));
  if (home) roots.push(platform === 'win32' ? p.join((env && env.LOCALAPPDATA) || p.join(home, 'AppData', 'Local'), 'OpenAI', 'Codex', 'workspaces') : p.join(home, '.codex-workspaces'));
  const d = key(dir);
  return roots.some((r) => d.startsWith(`${key(r)}${p.sep}`));
}

/* The window's folder a conversation of `from` goes on in: the one of the same name (where the project was moved to,
   most likely), else the first that is there; '' for none. */
function pickFolder(from, folders, { platform = process.platform, stat = fs.statSync } = {}) {
  const p = pathsOf(platform);
  const there = (Array.isArray(folders) ? folders : []).map((f) => String(f || '')).filter((f) => isFolder(f, { platform, stat }));
  const base = (f) => { const b = p.basename(String(f || '').replace(/[\\/]+$/, '')); return platform === 'win32' ? b.toLowerCase() : b; };
  const name = base(from);
  return there.find((f) => name && base(f) === name) || there[0] || '';
}

function rowOf({ from, to = '', worktree = false }, n, at) {
  const title = to ? 'Working folder changed' : worktree ? WORKTREE_TITLE : 'Working folder missing';
  const text = to ? `${from} is no longer there, so Codex works in ${to} from now on.`
    : worktree ? `${WORKTREE_GONE}: ${from}` : `${from} is no longer there, so Codex's commands and hooks cannot run in it. Open a folder in this window to go on there.`;
  return { type: 'other', kind: KIND, id: `${KIND}:${n}`, title, text, detail: { from, to, worktree: !!worktree }, status: to ? 'done' : 'failed', at };
}

/* Why a worktree of Codex's own that is gone takes no message. */
const refusalOf = (from) => `${WORKTREE_GONE}: ${from}`;

/* `events` with `row` before the first turn that started after it, or at the end; once only. */
function placed(events, row) {
  if (events.some((e) => e && e.type === 'other' && e.id === row.id)) return events;
  const at = events.findIndex((e) => e && e.type === 'turnStart' && Number(e.at) >= row.at);
  const out = events.slice();
  if (at >= 0) out.splice(at, 0, row);
  else out.push(row);
  return out;
}

function createMissingCwd({ log = () => {}, home = '', env = process.env, platform = process.platform, stat = fs.statSync, now = Date.now } = {}) {
  /* By conversation id: { folders (null while no window said which it has), codexHome, owed (the folder the next
     turn/start carries), said (the folder gone the conversation last gave a row for without moving), worktree (that
     folder is a worktree of Codex's own), rows }. */
  const states = new Map();
  let made = 0;
  const check = { platform, stat };
  const stateOf = (id) => {
    if (!states.has(id)) states.set(id, { folders: null, codexHome: '', owed: '', said: '', worktree: false, rows: [] });
    return states.get(id);
  };
  const folderList = (folders) => (Array.isArray(folders) ? folders.map(String).filter(Boolean) : null);
  const blocked = (st) => !!(st.worktree && st.said && gone(st.said, check));

  /* The conversation's folder `from` is gone: the row (null when it said so already and nothing changed), and the folder
     it goes on in ('' for none). */
  function decide(id, st, from) {
    const worktree = inCodexWorktree(from, { codexHome: st.codexHome, home, env, platform });
    const to = worktree ? '' : pickFolder(from, st.folders, check);
    if (!to && st.said === from) return { row: null, to };
    st.said = to ? '' : from;
    st.worktree = !to && worktree;
    const row = rowOf({ from, to, worktree }, ++made, now());
    st.rows.push(row);
    log(`conversation ${id}: its folder ${from} is no longer there; ${to ? `it goes on in ${to}` : worktree ? 'a worktree of Codex\'s own, it stays there' : 'no folder of the window to go on in'}`);
    return { row, to };
  }

  /* Codex is told of the folder at once where it can be; else the next turn/start carries it. */
  async function tell(s, id, st, to) {
    try {
      await s.request('thread/settings/update', { threadId: id, cwd: to });
    } catch (e) {
      if (!unknownMethod(e)) log(`codex thread/settings/update of ${id}'s folder: ${e.message}`);
      st.owed = to;
    }
  }

  return {
    async opened(s, id, thread, { folders, codexHome } = {}) {
      const st = stateOf(id);
      st.codexHome = String(codexHome || '');
      st.folders = folderList(folders);
      const from = String((thread && thread.cwd) || '');
      if (!st.folders || !gone(from, check)) return;
      const { to } = decide(id, st, from);
      if (!to) return;
      await tell(s, id, st, to);
      thread.cwd = to;
    },
    attach(conv) {
      const st = stateOf(conv.id);
      const withRows = (events) => (Array.isArray(events) ? st.rows.reduce(placed, events) : events);
      const history = conv.history;
      const reload = conv.reload;
      if (typeof history === 'function') conv.history = async function rowsInHistory(...args) { return withRows(await history.apply(this, args)); };
      if (typeof reload === 'function') conv.reload = async function rowsInReload(...args) { return withRows(await reload.apply(this, args)); };
      const readOnly = conv.readOnly;
      conv.readOnly = () => (blocked(st) ? refusalOf(st.said) : (typeof readOnly === 'function' ? readOnly() : ''));
      const send = conv.send;
      conv.send = async (...args) => {
        if (blocked(st)) return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'unavailable', message: refusalOf(st.said) } };
        return send(...args);
      };
    },
    async reopened(conv, folders) {
      const st = stateOf(conv.id);
      const given = folderList(folders);
      if (!given) return;
      st.folders = given;
      const from = String(conv.cwd || '');
      if (!gone(from, check)) return;
      const { row, to } = decide(conv.id, st, from);
      if (to && conv._server) await tell(conv._server, conv.id, st, to);
      if (to && typeof conv._noteCwd === 'function') conv._noteCwd(to);
      if (row && typeof conv._emit === 'function') conv._emit(row);
    },
    async beforeTurn(conv, cwd) {
      const st = stateOf(conv.id);
      if (st.owed) { const to = st.owed; st.owed = ''; return to; }
      if (!st.folders || !gone(cwd, check)) return '';
      const { row, to } = decide(conv.id, st, cwd);
      if (row && typeof conv._emit === 'function') conv._emit(row);
      if (blocked(st)) throw new Error(refusalOf(st.said));
      return to;
    },
    forget(id) { states.delete(id); },
  };
}

module.exports = { createMissingCwd, gone, inCodexWorktree, pickFolder, rowOf, refusalOf, KIND };
