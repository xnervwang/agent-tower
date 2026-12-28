// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the session list keeps for one project, across all agents: groups (and whether each starts folded), archived,
 * pinned, title colours, the newest reply seen, the unread mark, and which sources were imported. One file per project in the shared folder
 * (sharedHome()/session-list/<key>.json), so every window and every editor on this machine with the project open
 * reads and writes the same one.
 *
 * Several windows change it at once, so a window never writes what it read back over the file. Each change is an
 * operation stamped with its time; a write takes the lock folder beside the file, reads the file as it is now, applies
 * the pending operations to it, writes the result and releases the lock. A field keeps the change made last, and the
 * newest reply seen only ever grows, so two windows changing different conversations, or different fields of the same
 * one, both keep their change. If the lock is taken, the write tries again shortly. A lock older than LOCK_STALE_MS was
 * left by a window that died while writing, and is taken over.
 *
 * A conversation is keyed by its source and id. A deleted group leaves a marker so that a window that had not seen
 * the deletion does not bring it back; its conversations read as ungrouped. A conversation the list deleted has its
 * record removed; a window that changes it later writes a record holding only the change.
 *
 * A temporary conversation (docs/protocol.md, Temporary conversations) has the field `t`: { by, addedAt, closedAt,
 * deleteAt, title }, or null once it is ordinary again. `closedAt` and `deleteAt` are 0 while it is open; `title` is
 * its title when it closed, which the list's countdown lines use once its source no longer lists it.
 *
 * Windows of several builds share these files. A file whose `format` is above FORMAT, as a later build would write it,
 * is left as it is: nothing here writes it, deletes it or writes this build's format over it, and none of its records
 * are taken up, since the list archives and deletes conversations by them and a later format may mean something else
 * by them. Changes made meanwhile show in the window that made them, as in Restricted Mode, and its hourly pass does not
 * run (newer(), src/session-list.js sweep). Builds before this one take a file of any other format as empty and write
 * theirs over it, so a later format is to be written to files of another name, leaving these to the format they have.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeAtomic, sharedHome } = require('./files');
const sourceIds = require('./source-ids');

const STORE_DIR = 'session-list';
const FORMAT = 1;
const LOCK_STALE_MS = 10000;
const RETRY_MS = 60;
const NAME_MAX = 100;
const GROUPS_MAX = 100;
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];

const keyOf = (sourceId, sessionId) => JSON.stringify([String(sourceId), String(sessionId)]);
/* The key the file keeps a conversation under: either of OpenCode's ids gives the one in use (src/source-ids.js). */
const storeKey = (sourceId, sessionId) => keyOf(sourceIds.canonical(String(sourceId)), sessionId);
const storeKeyOf = (k) => { try { const id = JSON.parse(k); return Array.isArray(id) && id.length === 2 ? storeKey(id[0], id[1]) : k; } catch (_) { return k; } };
const cleanName = (name) => [...String(name || '').replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('');

/* The project a window is on: its saved workspace file, else its first folder, else none. `label` is for people. */
function projectOf(folders, workspaceFile) {
  const id = workspaceFile ? `workspace:${workspaceFile}` : folders && folders.length ? `folder:${folders[0]}` : 'none';
  const label = workspaceFile ? path.basename(workspaceFile) : folders && folders.length ? path.basename(folders[0]) : '(no folder)';
  return { key: crypto.createHash('sha256').update(id).digest('hex').slice(0, 16), label, id };
}

const empty = () => ({ format: FORMAT, label: '', groups: {}, s: {}, imported: {}, sweepAt: 0 });
/* How many times the stores of this process have written their files: when it changes, every store looks at its file
   again (read() in createStore()). */
let writes = 0;

/* The record in `file`, and whether the file is of a later format than FORMAT (`newer`), whose records are not taken
   up. */
function load(file) {
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (d && typeof d === 'object' && typeof d.format === 'number' && d.format > FORMAT) return { d: empty(), newer: true };
    if (d && d.format === FORMAT && typeof d.s === 'object' && typeof d.groups === 'object') {
      return { d: inUse(Object.assign(empty(), d, { imported: d.imported && typeof d.imported === 'object' ? d.imported : {} })), newer: false };
    }
  } catch (_) { /* none yet, or unreadable: start empty */ }
  return { d: empty(), newer: false };
}
const readFile = (file) => load(file).d;

/* Records under OpenCode's other id, written before the move to its new id or by a window still on that id, are moved
   under the id in use; a record already there is merged with it, each field keeping its later change. The next write
   saves the file in this form. */
function inUse(d) {
  const s = {};
  for (const k of Object.keys(d.s)) {
    const key = storeKeyOf(k);
    const had = s[key], rec = d.s[k];
    if (!had || !rec || typeof rec !== 'object') { if (!had) s[key] = rec; continue; }
    const both = Object.assign({}, had);
    for (const f of Object.keys(rec)) {
      if (f === 'r') both.r = Math.max(+had.r || 0, +rec.r || 0);
      else if (Array.isArray(had[f]) && Array.isArray(rec[f])) both[f] = later(had[f], rec[f]);
      else if (!(f in had)) both[f] = rec[f];
    }
    s[key] = both;
  }
  const imported = {};
  for (const id of Object.keys(d.imported)) {
    const key = sourceIds.canonical(id);
    imported[key] = Math.max(+imported[key] || 0, +d.imported[id] || 0);
  }
  return Object.assign(d, { s, imported });
}

/* Who made a conversation temporary: the user from the New bar, its source, a supervisor, the user with Make
   Temporary on an open conversation, or a scheduled task's run, whose conversation the conversation host counts down
   and deletes until a window shows it (src/agent-host/schedule-temps.js), when it becomes the user's ('user'), or a
   supervisor that opened it in the conversation host ('supervisorHost', src/agent-host/host-supervisors.js), which the
   host keeps in the same way. A build that does not know 'schedule' or 'supervisorHost' reads it as 'user'. */
const TEMP_BY = ['user', 'source', 'supervisor', 'convert', 'schedule', 'supervisorHost'];
function tempOf(v) {
  if (!v || typeof v !== 'object') return null;
  const ms = (x) => (Number.isFinite(+x) && +x > 0 ? +x : 0);
  const title = typeof v.title === 'string' ? cleanName(v.title) : '';
  return { by: TEMP_BY.includes(v.by) ? v.by : 'user', addedAt: ms(v.addedAt), closedAt: ms(v.closedAt), deleteAt: ms(v.deleteAt), ...(title ? { title } : {}) };
}

/* Fields are [value, at], and the later change wins. */
const later = (have, next) => (!Array.isArray(have) || !(have[have.length - 1] > next[next.length - 1]) ? next : have);

/* Applies one operation to `d` in place. */
function apply(d, op) {
  const rec = (k) => (d.s[k] || (d.s[k] = {}));
  switch (op.type) {
    case 'group': for (const k of op.keys) rec(k).g = later(rec(k).g, [op.group || null, op.at]); break;
    case 'archive':
      for (const k of op.keys) {
        const had = rec(k).a;
        const first = op.on ? (had && had[0] && had[1] > 0 ? had[1] : op.since || op.at) : 0;
        rec(k).a = later(had, [!!op.on, first, op.at]);
        if (op.on) rec(k).g = later(rec(k).g, [null, op.at]);
        if (op.on && !op.keepPin) rec(k).p = later(rec(k).p, [false, op.at]);
      }
      break;
    case 'pin': for (const k of op.keys) rec(k).p = later(rec(k).p, [!!op.on, op.at]); break;
    case 'color': for (const k of op.keys) rec(k).c = later(rec(k).c, [COLORS.includes(op.color) ? op.color : null, op.at]); break;
    /* A conversation that goes on in another in its place, as a rewind's copy: the other takes its group and its pin,
       which it leaves, as Claude Code's panel puts the copy in the original's group, and its title colour too. */
    case 'takePlace': {
      const from = d.s[op.from];
      if (!from || op.from === op.to) break;
      const to = rec(op.to);
      if (Array.isArray(from.g) && from.g[0]) { to.g = later(to.g, [from.g[0], op.at]); from.g = later(from.g, [null, op.at]); }
      if (Array.isArray(from.p) && from.p[0]) { to.p = later(to.p, [true, op.at]); from.p = later(from.p, [false, op.at]); }
      if (Array.isArray(from.c) && COLORS.includes(from.c[0])) to.c = later(to.c, [from.c[0], op.at]);
      break;
    }
    case 'seen': {
      const r = rec(op.key);
      if (!(r.r >= op.replyAt)) r.r = op.replyAt;
      r.u = later(r.u, [false, op.at]);
      break;
    }
    case 'unread': for (const k of op.keys) rec(k).u = later(rec(k).u, [!!op.on, op.at]); break;
    case 'temp': for (const k of op.keys) rec(k).t = later(rec(k).t, [tempOf(op.value), op.at]); break;
    case 'newGroup': if (!d.groups[op.id]) d.groups[op.id] = { n: op.name, o: op.order, at: op.at }; break;
    case 'renameGroup': if (d.groups[op.id] && !d.groups[op.id].del && !(d.groups[op.id].at > op.at)) Object.assign(d.groups[op.id], { n: op.name, at: op.at }); break;
    case 'orderGroup': if (d.groups[op.id] && !d.groups[op.id].del) d.groups[op.id].o = op.order; break;
    case 'deleteGroup': if (d.groups[op.id]) Object.assign(d.groups[op.id], { del: true, at: op.at }); break;
    /* Whether the group starts folded; only the import from another list sets it, from that list's own fold. */
    case 'foldGroup': if (d.groups[op.id] && !d.groups[op.id].del) d.groups[op.id].f = later(d.groups[op.id].f, [!!op.on, op.at]); break;
    case 'imported': d.imported[sourceIds.canonical(op.sourceId)] = op.at; break;
    case 'sweep': d.sweepAt = Math.max(d.sweepAt || 0, op.at); break;
    /* The earliest start any window reports wins. */
    case 'since': if (op.since > 0 && !(d.since > 0 && d.since <= op.since)) d.since = op.since; break;
    case 'label': d.label = op.label; break;
    case 'forget': for (const k of op.keys) delete d.s[k]; break;
    default: break;
  }
}

/*
 * `dir` is the folder of the store files, `key` the project's (projectOf), and `log` reports a write that failed. While
 * `writable()` is false, as in Restricted Mode, changes show in this window and are written once it is true again.
 */
function createStore({ dir = path.join(sharedHome(), STORE_DIR), key, label = '', now = Date.now, log = () => {}, writable = () => true,
  localId = (id) => id }) {
  const file = path.join(dir, `${key}.json`);
  const lock = `${file}.lock`;
  let cache = null, cacheMtime = '', pending = [], timer = null, closed = false;
  /* Whether the file, as last read, is of a later format, and whether that was logged. */
  let newer = false, saidNewer = false;
  const leftNewer = () => {
    newer = true;
    if (!saidNewer) { saidNewer = true; log(`session list: ${file} is kept by a later build in a newer format; this window leaves it as it is and keeps its changes here`); }
  };
  const listeners = new Set();
  /*
   * A build of the session list reads the record of every row in one synchronous run, so the file is looked at once per
   * run: `looked` is cleared on the next microtask, and after a write from this process every one of its stores looks
   * again. The pending changes are applied to one copy per change to `pending` or to the file rather than per read,
   * since a copy of a project's record is tens of kilobytes and, while writing is not allowed, every read would make
   * one.
   */
  let looked = false, lookedAt = -1, edits = 0, view = null, viewOf = null, viewEdits = -1;

  /* A write puts a new file in place, so a changed inode shows a new version even when the clock's tick has not moved
     the modification time. */
  function read() {
    if (!looked || !cache || lookedAt !== writes) {
      let m = '';
      try { const st = fs.statSync(file, { throwIfNoEntry: false }); m = st ? `${st.ino}:${st.size}:${st.mtimeMs}` : 'none'; } catch (_) { m = 'none'; }
      /* Read again when OpenCode's id in use changes, since the records are keyed by it. */
      m += `:${sourceIds.opencodeId()}`;
      if (!cache || m !== cacheMtime) {
        const got = load(file);
        cache = got.d;
        newer = got.newer;
        cacheMtime = m;
      }
      lookedAt = writes;
      if (!looked) { looked = true; queueMicrotask(() => { looked = false; }); }
    }
    if (!pending.length) return cache;
    if (view && viewOf === cache && viewEdits === edits) return view;
    view = JSON.parse(JSON.stringify(cache));
    for (const op of pending) apply(view, op);
    viewOf = cache;
    viewEdits = edits;
    return view;
  }

  function takeLock() {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* the mkdir below says */ }
    try { fs.mkdirSync(lock); return true; } catch (_) { /* taken */ }
    try { if (now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lock); fs.mkdirSync(lock); return true; } } catch (_) { /* another took it */ }
    return false;
  }

  function flush() {
    timer = null;
    if (!pending.length) return true;
    if (!writable()) return false;
    if (!takeLock()) { if (!closed) timer = setTimeout(flush, RETRY_MS); return false; }
    try {
      const got = load(file);
      /* Kept by a later build: the changes wait here, and the next change tries again. */
      if (got.newer) { leftNewer(); return false; }
      newer = false;
      const d = got.d;
      const ops = pending;
      for (const op of ops) apply(d, op);
      writeAtomic(file, JSON.stringify(d) + '\n');
      pending = pending.slice(ops.length);
      edits++;
      writes++;
      cache = null;
      return true;
    } catch (e) {
      log(`session list: writing ${file}: ${(e && e.message) || e}`);
      if (!closed) timer = setTimeout(flush, RETRY_MS * 10);
      return false;
    } finally {
      try { fs.rmdirSync(lock); } catch (_) { /* gone */ }
    }
  }

  function change(op) {
    pending.push(Object.assign({ at: now() }, op));
    edits++;
    if (!timer && !closed) timer = setTimeout(flush, 0);
    for (const fn of listeners) { try { fn(); } catch (_) { /* a listener's own trouble */ } }
  }

  if (label) change({ type: 'label', label });
  change({ type: 'since', since: now() });

  const stamped = (op, at) => (Number.isFinite(at) && at > 0 ? Object.assign(op, { at }) : op);
  const keysOf = (list) => [...new Set((list || []).map((x) => (Array.isArray(x) ? storeKey(x[0], x[1]) : storeKeyOf(String(x)))))];

  return {
    file,
    record(sourceId, sessionId) {
      const r = read().s[storeKey(sourceId, sessionId)] || {};
      const v = (f, i = 0, d = null) => (Array.isArray(r[f]) ? r[f][i] : d);
      /* `archiveSetAt`: when it was last archived or unarchived, 0 when neither has happened; `setAt` the same for the
         group, the pin, the colour and the unread mark, 0 for a field never set, even to nothing. */
      const at = (f) => (Array.isArray(r[f]) ? +r[f][r[f].length - 1] || 0 : 0);
      return { group: v('g'), archived: !!v('a'), archivedAt: v('a') ? v('a', 1, 0) : 0, archiveSetAt: at('a'),
        pinned: !!v('p'), color: v('c'), seenAt: +r.r || 0, unreadMark: !!v('u'), temp: tempOf(v('t')),
        setAt: { group: at('g'), pin: at('p'), color: at('c'), unread: at('u') } };
    },
    /* Every temporary record, as [sourceId, sessionId, temp]. */
    temps() {
      const s = read().s;
      const out = [];
      for (const k of Object.keys(s)) {
        const t = Array.isArray(s[k].t) ? tempOf(s[k].t[0]) : null;
        if (!t) continue;
        try { const [a, b] = JSON.parse(k); out.push([localId(a), b, t]); } catch (_) { /* not a key this file writes */ }
      }
      return out;
    },
    /* Every conversation the store has something for, as [sourceId, sessionId]. */
    keys: () => Object.keys(read().s).map((k) => { try { const [a, b] = JSON.parse(k); return [localId(a), b]; } catch (_) { return null; } }).filter(Boolean),
    /* The groups in the user's order, deleted ones left out, each with its fold (`folded`, foldGroup) and `foldSet`. */
    groups() {
      const g = read().groups;
      return Object.keys(g).filter((id) => !g[id].del).map((id) => ({ id, name: g[id].n, order: +g[id].o || 0,
        folded: Array.isArray(g[id].f) && !!g[id].f[0], foldSet: Array.isArray(g[id].f) }))
        .sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id));
    },
    /* Whether `id` names a group, deleted or not. */
    groupKnown: (id) => !!read().groups[id],
    imported: (sourceId) => +read().imported[sourceIds.canonical(String(sourceId))] || 0,
    sweepAt: () => +read().sweepAt || 0,
    /* When this project's record began; a reply before then counts as seen, so that a first look does not show every old
       conversation as unread. */
    since: () => +read().since || 0,
    noteSince: (at) => change({ type: 'since', since: +at || 0 }),
    /* `at`, given only by the import from another list, stamps the change with that time instead of now: an import is
       stamped as older than any change, so that it fills only what was never set. */
    setGroup: (list, group, { at } = {}) => change(stamped({ type: 'group', keys: keysOf(list), group: group || null }, at)),
    /* Archiving takes it out of its group and unpins it unless `keepPin`; `since`, when known, is when it was archived. */
    archive: (list, on, { since = 0, keepPin = false, at } = {}) => change(stamped({ type: 'archive', keys: keysOf(list), on: !!on, since: +since || 0, keepPin: !!keepPin }, at)),
    pin: (list, on, { at } = {}) => change(stamped({ type: 'pin', keys: keysOf(list), on: !!on }, at)),
    color: (list, color, { at } = {}) => change(stamped({ type: 'color', keys: keysOf(list), color: color || null }, at)),
    /* Conversation `to` ([sourceId, sessionId]) goes on in the place of `from`: its group, pin and title colour. */
    takePlace: (from, to) => change({ type: 'takePlace', from: keysOf([from])[0], to: keysOf([to])[0] }),
    seen: (sourceId, sessionId, replyAt) => change({ type: 'seen', key: storeKey(sourceId, sessionId), replyAt: +replyAt || 0 }),
    markUnread: (list, on, { at } = {}) => change(stamped({ type: 'unread', keys: keysOf(list), on: !!on }, at)),
    /* `value` is a temporary record, or null to make the conversations ordinary. */
    setTemp: (list, value) => change({ type: 'temp', keys: keysOf(list), value: tempOf(value) }),
    /* Removes the records of conversations that no longer exist. */
    forget: (list) => change({ type: 'forget', keys: keysOf(list) }),
    /* A new group, last; resolves to its id, or '' with no room left. */
    newGroup(name) {
      const have = this.groups();
      if (have.length >= GROUPS_MAX) return '';
      const id = crypto.randomUUID();
      change({ type: 'newGroup', id, name: cleanName(name) || 'New group', order: (have.length ? have[have.length - 1].order : 0) + 1 });
      return id;
    },
    renameGroup(id, name) { const n = cleanName(name); if (n) change({ type: 'renameGroup', id, name: n }); return !!n; },
    deleteGroup: (id) => change({ type: 'deleteGroup', id }),
    foldGroup: (id, on, { at } = {}) => change(stamped({ type: 'foldGroup', id, on: !!on }, at)),
    /* Moves group `id` in front of group `before`, or to the end when `before` is not given. */
    moveGroup(id, before) {
      const list = this.groups().filter((g) => g.id !== id);
      const at = before ? list.findIndex((g) => g.id === before) : -1;
      list.splice(at < 0 ? list.length : at, 0, { id });
      list.forEach((g, i) => change({ type: 'orderGroup', id: g.id, order: i + 1 }));
    },
    markImported: (sourceId) => change({ type: 'imported', sourceId: String(sourceId) }),
    swept: () => change({ type: 'sweep' }),
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    flush,
    pending: () => pending.length,
    /* Whether the file is kept by a later build in a newer format, which this build leaves as it is. */
    newer: () => { read(); return newer; },
    dispose() { closed = true; if (timer) clearTimeout(timer); timer = null; flush(); },
  };
}

/*
 * The title colour of every conversation coloured in any project's record under `dir`, as a Map from storeKey() to a name
 * in COLORS. A conversation coloured in two projects keeps the later change, and a later clearing removes it. A file is
 * parsed again only when it changes.
 */
const colorFiles = new Map();
const STORE_FILE = /^[0-9a-f]{16}\.json$/;
function colorsIn(dir = path.join(sharedHome(), STORE_DIR)) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => STORE_FILE.test(n)); } catch (_) { names = []; }
  const latest = new Map(), seen = new Set();
  for (const n of names) {
    const file = path.join(dir, n);
    let sig = '';
    try { const st = fs.statSync(file); sig = `${st.ino}:${st.size}:${st.mtimeMs}:${sourceIds.opencodeId()}`; } catch (_) { continue; }
    seen.add(file);
    let got = colorFiles.get(file);
    if (!got || got.sig !== sig) {
      const s = readFile(file).s, colors = [];
      for (const k of Object.keys(s)) if (Array.isArray(s[k].c)) colors.push([k, s[k].c[0], +s[k].c[s[k].c.length - 1] || 0]);
      got = { sig, colors };
      colorFiles.set(file, got);
    }
    for (const [k, color, at] of got.colors) { const had = latest.get(k); if (!had || !(had.at > at)) latest.set(k, { color, at }); }
  }
  for (const file of [...colorFiles.keys()]) if (file.startsWith(dir + path.sep) && !seen.has(file)) colorFiles.delete(file);
  const out = new Map();
  for (const [k, v] of latest) if (COLORS.includes(v.color)) out.set(k, v.color);
  return out;
}

/*
 * The conversations archived in any project's record under `dir`, as a Set of storeKey(): for whichever carries the
 * supervisors' requests out with no session list of its own (the conversation host, src/agent-host/host-supervisors.js),
 * so that an archived supervisor gives up its leads there too. A conversation archived in one project and unarchived
 * in another keeps the later change. A file is parsed again only when it changes.
 */
const archiveFiles = new Map();
function archivedIn(dir = path.join(sharedHome(), STORE_DIR)) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => STORE_FILE.test(n)); } catch (_) { names = []; }
  const latest = new Map(), seen = new Set();
  for (const n of names) {
    const file = path.join(dir, n);
    let sig = '';
    try { const st = fs.statSync(file); sig = `${st.ino}:${st.size}:${st.mtimeMs}:${sourceIds.opencodeId()}`; } catch (_) { continue; }
    seen.add(file);
    let got = archiveFiles.get(file);
    if (!got || got.sig !== sig) {
      const s = readFile(file).s, marks = [];
      for (const k of Object.keys(s)) if (Array.isArray(s[k].a)) marks.push([k, s[k].a[0] === true, +s[k].a[s[k].a.length - 1] || 0]);
      got = { sig, marks };
      archiveFiles.set(file, got);
    }
    for (const [k, on, at] of got.marks) { const had = latest.get(k); if (!had || !(had.at > at)) latest.set(k, { on, at }); }
  }
  for (const file of [...archiveFiles.keys()]) if (file.startsWith(dir + path.sep) && !seen.has(file)) archiveFiles.delete(file);
  return new Set([...latest].filter(([, v]) => v.on).map(([k]) => k));
}

/*
 * The temporary conversations recorded in every project's record under `dir`, as a Map from storeKey() to { temp,
 * project }: `project` is the key of the project whose record has it, where the conversation became temporary. A
 * conversation temporary in one project's record and made ordinary in another's keeps the later change. A file is
 * parsed again only when it changes. A window on the same folder in another project (a workspace file, a multi-root
 * workspace) reads these to leave the conversation out of its list too.
 */
const tempFiles = new Map();
function tempsIn(dir = path.join(sharedHome(), STORE_DIR)) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => STORE_FILE.test(n)); } catch (_) { names = []; }
  const latest = new Map(), seen = new Set();
  for (const n of names) {
    const file = path.join(dir, n);
    let sig = '';
    try { const st = fs.statSync(file); sig = `${st.ino}:${st.size}:${st.mtimeMs}:${sourceIds.opencodeId()}`; } catch (_) { continue; }
    seen.add(file);
    let got = tempFiles.get(file);
    if (!got || got.sig !== sig) {
      const s = readFile(file).s, marks = [];
      for (const k of Object.keys(s)) if (Array.isArray(s[k].t)) marks.push([k, tempOf(s[k].t[0]), +s[k].t[s[k].t.length - 1] || 0]);
      got = { sig, marks, project: n.slice(0, -5) };
      tempFiles.set(file, got);
    }
    for (const [k, temp, at] of got.marks) { const had = latest.get(k); if (!had || !(had.at > at)) latest.set(k, { temp, at, project: got.project }); }
  }
  for (const file of [...tempFiles.keys()]) if (file.startsWith(dir + path.sep) && !seen.has(file)) tempFiles.delete(file);
  const out = new Map();
  for (const [k, v] of latest) if (v.temp) out.set(k, { temp: v.temp, project: v.project });
  return out;
}

/*
 * What project `key`'s record under `dir` has of one conversation, read from the file as it is now, without a store:
 * { found, temp }, `found` false when the record has nothing for it (as once a window deleted it and dropped its
 * record), `temp` its temporary record, null when it is ordinary (as once the user kept it). The conversation host,
 * which keeps no store, reads its scheduled runs' temporary conversations so.
 */
function recordIn(dir, key, sourceId, sessionId) {
  const r = readFile(path.join(dir, `${key}.json`)).s[storeKey(sourceId, sessionId)];
  if (!r || typeof r !== 'object') return { found: false, temp: null };
  return { found: true, temp: Array.isArray(r.t) ? tempOf(r.t[0]) : null };
}

module.exports = { createStore, projectOf, keyOf, storeKey, cleanName, tempOf, colorsIn, archivedIn, tempsIn, recordIn, STORE_DIR, FORMAT, LOCK_STALE_MS, COLORS, NAME_MAX, GROUPS_MAX, TEMP_BY };
