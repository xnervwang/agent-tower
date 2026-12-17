// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code's own session list and that of the extension xnervwang.claude-code-plus kept for each conversation,
 * for the session list's one-time import of a project (importSessions in index.js, docs/protocol.md importSessions).
 * Every file here is only read.
 *
 *   colours   Claude Code Plus's session-colors.json in its global storage folder, { colors: { <session id>: <name> } },
 *             the names being Claude Code's /color names; a name that is no title colour of the session list is left out
 *   pins      Claude Code Plus's session-pins.json there, { pinned: [<session id>], times }; `times` (the times the pins
 *             moved transcripts from, for its own list) is not taken: the session list reads a conversation's times
 *             from its records
 *   archive   Claude Code's hiddenSessionIds in its VS Code global state, [<session id>], with no time
 *   groups    Claude Code's sessionGroups:<scope> in its global state, [{ id, name, collapsed, sessionIds }] in the
 *             user's order, one list for each scope: the window's first folder, or the home folder without one, as
 *             its real path (NFC on macOS) with a trailing /.claude/worktrees/<name> taken off; `collapsed` true for a
 *             group shown folded, anything else read as false
 *   unread    Claude Code's sessionUnread:<scope> in its global state, the same scope as the groups': the session keys
 *             of the conversations it shows unread, oldest first, of which it reads the last UNREAD_MAX once repeats
 *             are dropped. A key is a conversation's session id, or REMOTE followed by the id for one that runs in the
 *             cloud, which has no transcript on this computer and is left out
 *
 * Claude Code Plus keeps no unread marks of its own: it marks a conversation unread through Claude Code's unread list,
 * above.
 *
 * Claude Code Plus kept its two files under the earlier id xnervwang.claude-code-extras until it copied them to its
 * own folder, so a file is read from the earlier folder only when its own has none. VS Code keeps an extension's global
 * state as one JSON text under the extension's id, in table ItemTable of a profile's state database, state.vscdb in the
 * profile's global storage folder, which also holds each extension's own folder. The global storage folder read first
 * is the one above the engine's storage folder (<that folder>/<this extension's id>/claude); when it is the default
 * profile's, the other profiles' under profiles/ follow, and for each conversation the first that has something for it
 * wins. The databases are read with ../codex/state-db.js's read-only query. In a remote window VS Code keeps the global
 * state on the computer the window runs on, not on the one this engine runs on, so there nothing is found.
 *
 *   read({ storageDir, folders, ids })   Promise of { lists, unreadable } or null when the reading takes longer than
 *                                        WAIT_MS. `lists` is the import's answer, { archived: [{ sessionId, at }],
 *                                        groups: [{ name, sessionIds, collapsed }], pinned: [id], colors: { id: colour },
 *                                        unread: [id] }, with only the conversations in Set `ids` (all, when it is
 *                                        null); `unreadable` the state databases that are there and could not be read
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { query } = require('../codex/state-db');

/* The title colours the shared session list knows (src/session-store.js COLORS), named here as the Codex engine's
   earlier-colors.js names them: the conversation host copies the engines' files, and that one is not among them. */
const COLORS = Object.freeze(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']);
/* Claude Code Plus's id, then its earlier one. */
const PLUS = Object.freeze(['xnervwang.claude-code-plus', 'xnervwang.claude-code-extras']);
const COLORS_FILE = 'session-colors.json';
const PINS_FILE = 'session-pins.json';
const OFFICIAL = 'anthropic.claude-code';
const ARCHIVED_KEY = 'hiddenSessionIds';
const GROUPS_KEY = 'sessionGroups:';
const UNREAD_KEY = 'sessionUnread:';
/* The mark in a session key that says its conversation runs in the cloud, how many keys Claude Code keeps and reads,
   and the longest key it reads, in UTF-16 units. */
const REMOTE = 'remote:';
const UNREAD_MAX = 500;
const KEY_MAX = 200;
/* Names no value from outside: the key is the extension's id. */
const SQL = `select value from ItemTable where key = '${OFFICIAL}'`;
const DB = 'state.vscdb';
const MAX_PROFILES = 50;
/* How long the reading may take: the import answers within the session list's wait for it (10 s). */
const WAIT_MS = 3000;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WORKTREE = /[/\\]\.claude[/\\]worktrees[/\\][^/\\]+$/;

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch (_) { return false; } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const isSession = (id) => typeof id === 'string' && SESSION.test(id);

/* The global storage folders to read for the engine's storage folder `storageDir`, its own first; none when it is not
   in a global storage folder. */
function globalDirsOf(storageDir) {
  if (!storageDir) return [];
  const global = path.dirname(path.dirname(path.resolve(String(storageDir))));
  if (path.basename(global) !== 'globalStorage') return [];
  const out = [global];
  const profiles = path.join(path.dirname(global), 'profiles');
  let names = [];
  try { names = fs.readdirSync(profiles).sort().slice(0, MAX_PROFILES); } catch (_) { names = []; }
  for (const n of names) if (isDir(path.join(profiles, n, 'globalStorage'))) out.push(path.join(profiles, n, 'globalStorage'));
  return out;
}

/* File `name` of Claude Code Plus in global storage folder `dir`: its own folder's, else its earlier id's; null when
   neither has one that parses. */
function plusFile(dir, name) {
  for (const id of PLUS) {
    const f = path.join(dir, id, name);
    if (isFile(f)) return readJson(f);
  }
  return null;
}

/* Claude Code Plus's colours and pins in global storage folders `dirs`. */
function plusLists(dirs) {
  const colors = {};
  const pinned = [];
  for (const dir of dirs) {
    const c = plusFile(dir, COLORS_FILE);
    const map = c && c.colors && typeof c.colors === 'object' && !Array.isArray(c.colors) ? c.colors : {};
    for (const [id, name] of Object.entries(map)) if (isSession(id) && !(id in colors) && COLORS.includes(name)) colors[id] = name;
    const p = plusFile(dir, PINS_FILE);
    for (const id of p && Array.isArray(p.pinned) ? p.pinned : []) if (isSession(id) && !pinned.includes(id)) pinned.push(id);
  }
  return { colors, pinned };
}

/* The scope Claude Code keeps a window's groups under, for its first folder `folder`. */
function scopeOf(folder, { platform = process.platform, home = os.homedir(), realpath = fs.realpathSync } = {}) {
  let p = typeof folder === 'string' && folder ? folder : home;
  try { p = realpath(p); } catch (_) { /* as given */ }
  if (platform === 'darwin') p = p.normalize('NFC');
  return p.replace(WORKTREE, '');
}

/* The session ids of Claude Code's unread list `keys`, parsed the way Claude Code parses it: the strings of up to
   KEY_MAX UTF-16 units, repeats dropped, the last UNREAD_MAX; then the keys that are a conversation's session id. */
function unreadIds(keys) {
  const seen = new Set();
  for (const k of Array.isArray(keys) ? keys : []) if (typeof k === 'string' && k.length > 0 && k.length <= KEY_MAX) seen.add(k);
  return [...seen].slice(-UNREAD_MAX).filter((k) => !k.startsWith(REMOTE) && isSession(k));
}

/* Claude Code's archive, and the groups and unread marks of `scope`, in the global state texts `values`: the first
   one's winning for a conversation, for the groups and for the unread marks. Windows paths are matched whatever their
   case. */
function officialLists(values, scope, platform = process.platform) {
  const archived = [];
  let groups = null;
  let unread = null;
  const same = platform === 'win32' ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
  const scoped = (state, prefix) => Object.keys(state).find((k) => k.startsWith(prefix) && same(k.slice(prefix.length), scope));
  for (const v of values) {
    let state = null;
    try { state = JSON.parse(typeof v === 'string' ? v : Buffer.from(v).toString('utf8')); } catch (_) { state = null; }
    if (!state || typeof state !== 'object' || Array.isArray(state)) continue;
    for (const id of Array.isArray(state[ARCHIVED_KEY]) ? state[ARCHIVED_KEY] : []) if (isSession(id) && !archived.includes(id)) archived.push(id);
    const marks = unread ? null : scoped(state, UNREAD_KEY);
    if (marks && Array.isArray(state[marks])) unread = unreadIds(state[marks]);
    if (groups) continue;
    const key = scoped(state, GROUPS_KEY);
    if (!key || !Array.isArray(state[key])) continue;
    groups = [];
    for (const g of state[key]) {
      const name = g && typeof g.name === 'string' ? g.name.replace(/\s+/g, ' ').trim() : '';
      const ids = g && Array.isArray(g.sessionIds) ? [...new Set(g.sessionIds.filter(isSession))] : [];
      if (name && ids.length) groups.push({ name, sessionIds: ids, collapsed: g.collapsed === true });
    }
  }
  return { archived, groups: groups || [], unread: unread || [] };
}

async function readAll({ storageDir, folders = [], ids = null, platform, home } = {}) {
  const dirs = globalDirsOf(storageDir);
  const plus = plusLists(dirs);
  const values = [];
  const unreadable = [];
  for (const dir of dirs) {
    const file = path.join(dir, DB);
    if (!isFile(file)) continue;
    const rows = await query(file, SQL).catch(() => null);
    if (!Array.isArray(rows)) { unreadable.push(file); continue; }
    for (const r of rows) if (r && r.value != null) values.push(r.value);
  }
  const first = Array.isArray(folders) ? folders.find((f) => typeof f === 'string' && f) : '';
  const official = officialLists(values, scopeOf(first, { platform, home }), platform);
  const ours = (id) => !(ids instanceof Set) || ids.has(id);
  const lists = {
    archived: official.archived.filter(ours).map((sessionId) => ({ sessionId, at: 0 })),
    groups: official.groups.map((g) => ({ name: g.name, sessionIds: g.sessionIds.filter(ours), collapsed: g.collapsed }))
      .filter((g) => g.sessionIds.length),
    pinned: plus.pinned.filter(ours),
    colors: Object.fromEntries(Object.entries(plus.colors).filter(([id]) => ours(id))),
    unread: official.unread.filter(ours),
  };
  return { lists, unreadable };
}

function read(opts) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), WAIT_MS); if (timer.unref) timer.unref(); });
  return Promise.race([readAll(opts).catch(() => null), late]).finally(() => clearTimeout(timer));
}

module.exports = { read, globalDirsOf, plusLists, scopeOf, officialLists, unreadIds, COLORS, PLUS, OFFICIAL, COLORS_FILE, PINS_FILE,
  WAIT_MS, UNREAD_MAX, REMOTE };
