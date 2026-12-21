// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files, folders and git worktrees a conversation registered as its own (shared/plugin/hooks/resources.py writes
 * them), read and cleaned up from the extension's side: for the confirmation that deletes conversations
 * (src/session-list.js remove), for the temporary conversations and the archived ones the list deletes on its own, and
 * for the Resources view (src/resources-view.js).
 *
 * A registration is one file per conversation, <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/resources/<source
 * id>/<session id>.json, { format: 1, resources: [{ path, kind, added, machine, stat: { dev, ino }, note?, repo?, from? }] }.
 * A file of a newer format is read and never written. OpenCode's conversations may be under either of its two ids.
 *
 * `dev` and `ino` are decimal text, read and compared as exact integers against an lstat with bigint: NTFS gives a file
 * whose record was reused many times an id above 2^53, where neighbouring ids are one Number, so that the file renamed
 * over a registered one could pass for it. An earlier version wrote them as JSON numbers and reads only those: it takes
 * an entry with text for one without a stat, which it leaves unticked. A number is read as follows (idsAsText()):
 * resources.py wrote it as the exact integer, but this extension's own rewrite wrote back what JSON.parse had made of
 * it, a Number's digits. So a number a Number holds exactly, or one above 2^53 whose digits are its Number's own, is
 * kept a Number and compared as one, as it was when it was written, and an unchanged path is not taken for a changed
 * one; one above 2^53 whose digits a Number would change was written exactly, and is read as text. That rewrite wrote
 * every integer of an entry so, so beside such text (as Python 3.12 writes a dev on Windows) a number with its Number's
 * digits is exact as well (statIds()). A rewrite writes as text what is exact and leaves the other numbers as they are. The format stays 1: an earlier version reads the file
 * and only loses the stat of the entries with text, where a newer format would stop it from changing the file at all.
 * On Windows only the low 32 bits of `dev` are compared: Python from 3.12 gives the volume's 64-bit serial number, and
 * Node, like Python before 3.12, the 32-bit one, which is its low half.
 *
 * Which items a deletion removes unless the user unticks them (checked()): the conversation's scratch folder, a
 * worktree, and a file or folder whose resolved path is in the temporary folder, when all of these hold: it is still
 * the thing registered (its dev and ino are those recorded, and a worktree is still in `git worktree list` of its main
 * work tree), this machine made it, no other conversation holds it, and it is not a workspace folder or one above it.
 * One another machine made, or another conversation holds, is listed and cannot be ticked (`locked`); so is a path no
 * longer there (`missing`).
 *
 * Removing (remove()): a worktree only with `git -C <repo> worktree remove <path>`, through execFile and without
 * --force, so that git keeps one with changes or untracked files and says why. Anything else is never followed through
 * a symbolic link: a registered link is unlinked, and a folder is moved whole. It goes to the system's trash when the
 * window's file system has one; else into Agent Tower's trash folder on the same file system (for one in a temporary
 * folder <that folder>/.agent-tower-trash-<uid>/, elsewhere <chat home>/trash/), which purgeTrash() empties after TRASH_DAYS; and
 * only when neither can take it is it deleted outright, which the result says.
 *
 * Every write of a registration holds <file>.lock, the rule of plan_common.plan_lock: mkdir is atomic, a lock older than
 * LOCK_STALE_MS was left by a process that died, and after LOCK_WAIT_MS the write is given up. Each of this extension's
 * own edits that takes something out of a registration (unregister, forget) is then told to onDidChange's listeners,
 * so that the Resources view need not wait for the window's tick to read it again.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sourceIds = require('./source-ids');

const FORMAT = 1;
const KINDS = Object.freeze(['file', 'dir', 'worktree']);
const SCRATCH = 'scratch';
const LOCK_STALE_MS = 10000;
const LOCK_WAIT_MS = LOCK_STALE_MS + 1000;
const LOCK_POLL_MS = 25;
const TRASH_DAYS = 7;
const DAY_MS = 86400e3;
/* How far a folder's size is counted before it is shown as "at least". */
const SIZE_MS = 2000;
const SIZE_ENTRIES = 200000;
const GIT_MS = 10000;
/* Registrations read at most, over every conversation. */
const MAX_FILES = 5000;
const MAX_ENTRIES = 500;
const CLAUDE = 'claude-code';

const chatHome = () => process.env.AGENT_TOWER_CHAT_HOME || path.join(os.homedir(), '.agent-tower-chat');
const folderIds = (sourceId) => (sourceIds.isOpencode(sourceId) ? [sourceIds.opencodeId(), ...sourceIds.OPENCODE_IDS.filter((x) => x !== sourceIds.opencodeId())] : [String(sourceId)]);
const fileName = (sourceId, sessionId) => `${sourceId === CLAUDE ? String(sessionId).toLowerCase() : String(sessionId)}.json`;
const safeName = (s) => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/.test(String(s || '')) && !String(s).includes('..');
const fold = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
const within = (child, parent) => { const c = fold(child), p = fold(parent); return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep); };
const realOr = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const lstatOr = (p, bigint = false) => { try { return bigint ? fs.lstatSync(p, { bigint: true }) : fs.lstatSync(p); } catch (_) { return null; } };
const keyOf = (sourceId, sessionId) => `${sourceIds.isOpencode(sourceId) ? sourceIds.OPENCODE : sourceId}:${sourceId === CLAUDE ? String(sessionId).toLowerCase() : sessionId}`;

/* "1.2 GB", as the confirmations write a size. */
function sizeText(bytes) {
  if (!(bytes >= 1024)) return `${Math.max(0, Math.round(bytes || 0))} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024, u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[u]}`;
}

/* A stat's dev or ino as text, the digits of an integer up to 128 bits. */
const ID_TEXT = /^(0|[1-9][0-9]{0,38})$/;
/* Whether the integer written as `digits` is one a Number holds only as other digits: above 2^53 and not a Number's own. */
const loses = (digits) => { const n = Number(digits); return !Number.isSafeInteger(n) && String(n) !== digits; };

/* `text`, a registration, with each dev or ino written as an integer a Number would change put in quotes, so that
   JSON.parse keeps its digits. A string is passed over whole, so that digits inside one are never taken for a value. */
function idsAsText(text) {
  return text.replace(/"((?:[^"\\]|\\.)*)"(?:(\s*:\s*)([0-9]+)(?![0-9.eE]))?/g,
    (all, name, colon, digits) => (digits && (name === 'dev' || name === 'ino') && loses(digits) ? `"${name}"${colon}"${digits}"` : all));
}

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
/*
 * `stat`'s dev and ino, each text or a Number as JSON.parse(idsAsText()) read it. A Number above 2^53 is exact, its
 * digits written as they are, when the other is text above 2^53: only an integer written exactly is such text, and an
 * entry this extension's rewrite wrote had a Number's digits for each of its integers.
 */
function statIds(stat) {
  const exact = (v) => typeof v === 'string' && ID_TEXT.test(v) && BigInt(v) > MAX_SAFE;
  const unsafe = (v) => Number.isInteger(v) && !Number.isSafeInteger(v);
  let { dev, ino } = stat;
  if (exact(dev) && unsafe(ino)) ino = String(ino);
  else if (exact(ino) && unsafe(dev)) dev = String(dev);
  return { dev, ino };
}

/* A stat field as read: its text, a Number, or null. */
const idField = (v) => (typeof v === 'string' ? (ID_TEXT.test(v) ? v : null) : Number.isFinite(v) ? v : null);

/* Whether a registered dev or ino `kept` is `now`, an lstat's bigint: text exactly, a Number as a Number. */
const sameId = (kept, now) => (typeof kept === 'string' ? kept === String(now) : kept === Number(now));
const LOW32 = 0xffffffffn;
/* A registered dev's low 32 bits; null for a Number that is not an integer. */
const low32 = (kept) => (typeof kept === 'string' || Number.isInteger(kept) ? BigInt(kept) & LOW32 : null);

/* Whether `st`, an lstat with bigint, is the thing `stat` registered; `win`, on Windows, compares dev by its low 32 bits. */
const sameThing = (stat, st, win = false) => !!stat && (win ? low32(stat.dev) === (st.dev & LOW32) : sameId(stat.dev, st.dev)) && sameId(stat.ino, st.ino);

/* `raw`, an entry as written, with a dev or ino that is exact as a Number written as text. */
function withIdsAsText(raw) {
  if (!raw || typeof raw !== 'object' || !raw.stat || typeof raw.stat !== 'object') return raw;
  const text = (v) => (Number.isSafeInteger(v) && v >= 0 ? String(v) : v);
  const ids = statIds(raw.stat);
  const stat = Object.assign({}, raw.stat, { dev: text(ids.dev), ino: text(ids.ino) });
  return Object.assign({}, raw, { stat });
}

/* A registered resource as read, or null for one this version cannot use. */
function entryOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw.path;
  if (typeof p !== 'string' || !path.isAbsolute(p) || p.length > 4096) return null;
  if (!KINDS.includes(raw.kind)) return null;
  const read = raw.stat && typeof raw.stat === 'object' ? statIds(raw.stat) : null;
  const ids = read ? { dev: idField(read.dev), ino: idField(read.ino) } : null;
  const st = ids && ids.dev !== null && ids.ino !== null ? ids : null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return { path: p, kind: raw.kind, added: str(raw.added, 40), note: str(raw.note, 300), repo: raw.kind === 'worktree' && typeof raw.repo === 'string' && path.isAbsolute(raw.repo) ? raw.repo : '',
    from: str(raw.from, 240), machine: str(raw.machine, 255), stat: st };
}

/* The registration in `file`: { entries, format, readOnly, error }; a missing file is an empty registration. */
function readFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    return e && e.code === 'ENOENT' ? { entries: [], format: FORMAT, readOnly: false, error: '', missing: true } : { entries: [], format: FORMAT, readOnly: true, error: (e && e.message) || String(e) };
  }
  let data;
  try { data = JSON.parse(idsAsText(text)); } catch (e) { return { entries: [], format: FORMAT, readOnly: true, error: `${file} is not valid JSON` }; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.resources) || !Number.isInteger(data.format)) {
    return { entries: [], format: FORMAT, readOnly: true, error: `${file} is not a registration of resources` };
  }
  const entries = data.resources.slice(0, MAX_ENTRIES).map(entryOf).filter(Boolean);
  return { entries, format: data.format, readOnly: data.format > FORMAT, error: '', data };
}

function createResources({ home = chatHome, hostname = () => os.hostname(), tmpdirs = () => [os.tmpdir(), '/tmp'], uid = () => (typeof process.getuid === 'function' ? process.getuid() : os.userInfo().username),
  execFile = cp.execFile, systemTrash = null, rename = fs.renameSync, now = Date.now, lockWaitMs = LOCK_WAIT_MS, say = () => {}, platform = process.platform } = {}) {
  const root = () => path.join(home(), 'resources');
  const win = platform === 'win32';
  const listeners = new Set();
  const changed = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) { /* a listener's own trouble */ } } };
  const filesOf = (sourceId, sessionId) => (safeName(sessionId) ? folderIds(sourceId).filter(safeName).map((id) => path.join(root(), id, fileName(sourceId, sessionId))) : []);

  /* Every file holding the registration of one conversation, read and put together: { files, entries, readOnly, error }. */
  function read(sourceId, sessionId) {
    const files = filesOf(sourceId, sessionId);
    const entries = [];
    let readOnly = false, error = '';
    const found = [];
    for (const f of files) {
      const r = readFile(f);
      if (r.missing) continue;
      found.push(f);
      if (r.readOnly) readOnly = true;
      if (r.error && !error) error = r.error;
      for (const e of r.entries) if (!entries.some((x) => x.path === e.path)) entries.push(e);
    }
    return { files: found, file: found[0] || files[0] || '', entries, readOnly, error };
  }

  /* Every conversation's registration on this machine's home folder: [{ sourceId, sessionId, key, entries }]. */
  function all() {
    const out = [];
    let dirs = [];
    try { dirs = fs.readdirSync(root(), { withFileTypes: true }).filter((d) => d.isDirectory() && safeName(d.name)).map((d) => d.name); } catch (_) { return out; }
    for (const sourceId of dirs) {
      let names = [];
      try { names = fs.readdirSync(path.join(root(), sourceId)).filter((n) => n.endsWith('.json')); } catch (_) { continue; }
      for (const n of names) {
        if (out.length >= MAX_FILES) return out;
        const sessionId = n.slice(0, -5);
        if (!safeName(sessionId)) continue;
        const r = readFile(path.join(root(), sourceId, n));
        if (r.entries.length) out.push({ sourceId, sessionId, key: keyOf(sourceId, sessionId), entries: r.entries });
      }
    }
    return out;
  }

  /* Whether some conversation has a registration on this machine's home folder. A registration left with nothing in it
     is removed (rewrite), so any file of one in a source's folder is one. */
  function anyRegistered() {
    let dirs = [];
    try { dirs = fs.readdirSync(root(), { withFileTypes: true }).filter((d) => d.isDirectory() && safeName(d.name)).map((d) => d.name); } catch (_) { return false; }
    return dirs.some((d) => { try { return fs.readdirSync(path.join(root(), d)).some((f) => f.endsWith('.json') && safeName(f.slice(0, -5))); } catch (_) { return false; } });
  }

  /* The other conversations whose registration holds `p`, but for those in `except` (a set of keyOf()). */
  function holdersOf(p, except = new Set(), every = null) {
    return (every || all()).filter((h) => !except.has(h.key) && h.entries.some((e) => e.path === p)).map((h) => ({ sourceId: h.sourceId, sessionId: h.sessionId, key: h.key }));
  }

  /* Whether git still lists `p` as a worktree of `repo`. */
  function listedWorktree(repo, p) {
    return new Promise((resolve) => {
      try {
        execFile('git', ['-C', repo, 'worktree', 'list', '--porcelain'], { timeout: GIT_MS, windowsHide: true }, (err, stdout) => {
          if (err) { resolve(false); return; }
          const trees = String(stdout || '').split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
          resolve(trees.slice(1).some((t) => fold(realOr(t)) === fold(realOr(p))));
        });
      } catch (_) { resolve(false); }
    });
  }

  /* The temporary folder `p` is in, resolved, or ''. */
  const tempOf = (p) => { for (const t of tmpdirs().filter(Boolean)) { const r = realOr(t); if (within(realOr(p), r) && fold(realOr(p)) !== fold(r)) return r; } return ''; };
  const inTemp = (p) => !!tempOf(p);
  const trashDirs = () => [...new Set(tmpdirs().filter(Boolean).map((t) => path.join(realOr(t), `.agent-tower-trash-${uid()}`)))].concat(path.join(home(), 'trash'));

  /*
   * What a deletion offers for one registered entry: { path, kind, entry, missing, locked, picked, why, holders }.
   * `why` is '' or the reason it is not ticked; `holders` the other conversations that hold it. `ctx` is { except:
   * keys being deleted together, workspace: folders of this window, every: all() read once }.
   */
  async function judge(entry, { except = new Set(), workspace = [], every = null } = {}) {
    const item = { path: entry.path, kind: entry.kind, entry, missing: false, locked: false, picked: false, why: '', holders: [] };
    const st = lstatOr(entry.path, true);
    if (!st) return Object.assign(item, { missing: true, locked: true, why: 'no longer there' });
    if (!entry.machine || entry.machine !== hostname()) return Object.assign(item, { locked: true, why: entry.machine ? `made on ${entry.machine}` : 'made on another machine' });
    item.holders = holdersOf(entry.path, except, every);
    if (item.holders.length) return Object.assign(item, { locked: true, why: 'another conversation also holds it' });
    if (!sameThing(entry.stat, st, win)) return Object.assign(item, { why: 'changed since it was registered' });
    if ((workspace || []).some((w) => w && within(realOr(w), realOr(entry.path)))) return Object.assign(item, { why: 'a workspace folder is in it' });
    if (entry.kind === 'worktree') {
      if (!st.isDirectory() || !entry.repo || !(await listedWorktree(entry.repo, entry.path))) return Object.assign(item, { why: 'git no longer lists it as a worktree' });
      return Object.assign(item, { picked: true });
    }
    if (!inTemp(entry.path)) return Object.assign(item, { why: 'outside the temporary folder' });
    return Object.assign(item, { picked: true });
  }

  /* The scratch folder `p` as an item: ticked unless it is gone. */
  function scratchItem(p) {
    const st = lstatOr(p);
    if (!st) return null;
    return { path: p, kind: SCRATCH, entry: null, missing: false, locked: false, picked: true, why: '', holders: [] };
  }

  /*
   * What deleting each of `conversations` ([{ sourceId, sessionId, scratch: [paths] }]) offers, in the order given:
   * [{ sourceId, sessionId, key, items, readOnly, files }]. Conversations deleted together do not hold each other's
   * resources.
   */
  async function plan(conversations, { workspace = [] } = {}) {
    const list = (Array.isArray(conversations) ? conversations : []).filter((c) => c && c.sourceId && c.sessionId);
    const except = new Set(list.map((c) => keyOf(c.sourceId, c.sessionId)));
    const every = all();
    const out = [];
    for (const c of list) {
      const r = read(c.sourceId, c.sessionId);
      const items = [];
      for (const p of Array.isArray(c.scratch) ? c.scratch : []) { const it = typeof p === 'string' && path.isAbsolute(p) ? scratchItem(p) : null; if (it && !items.some((x) => x.path === it.path)) items.push(it); }
      for (const e of r.entries) if (!items.some((x) => x.path === e.path)) items.push(await judge(e, { except, workspace, every }));
      out.push({ sourceId: c.sourceId, sessionId: c.sessionId, key: keyOf(c.sourceId, c.sessionId), items, readOnly: r.readOnly, files: r.files });
    }
    return out;
  }

  /* The items of `planned` that a deletion nobody confirms removes: those ticked by default. */
  const checked = (planned) => planned.flatMap((p) => p.items.filter((i) => i.picked && !i.locked));

  /* ── the lock ── */
  async function locked(file, fn) {
    const lock = `${file}.lock`;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch (_) { /* the mkdir below says */ }
    const deadline = Date.now() + lockWaitMs;
    for (;;) {
      try { fs.mkdirSync(lock); break; } catch (e) {
        if (!e || e.code !== 'EEXIST') throw new Error(`could not make ${lock}: ${(e && e.message) || e}`);
      }
      try { if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lock); continue; } } catch (_) { continue; }
      if (Date.now() >= deadline) throw new Error(`${lock} was still held after ${lockWaitMs / 1000} seconds`);
      await new Promise((r) => setTimeout(r, LOCK_POLL_MS));
    }
    try { return await fn(); } finally { try { fs.rmdirSync(lock); } catch (_) { /* gone */ } }
  }

  /* Rewrites `file` without the entries `drop` names; a registration left empty is removed. Refuses a newer format. */
  async function rewrite(file, drop) {
    return locked(file, () => {
      const r = readFile(file);
      if (r.missing) return 0;
      if (r.readOnly) throw new Error(r.error || `${file} was written by a newer Agent Tower`);
      const kept = r.data.resources.filter((x) => !(x && typeof x === 'object' && drop(x))).map(withIdsAsText);
      const gone = r.data.resources.length - kept.length;
      if (!gone) return 0;
      if (!kept.length) fs.unlinkSync(file);
      else {
        const tmp = `${file}.${process.pid}.${Math.floor(Math.random() * 1e9)}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(Object.assign({}, r.data, { resources: kept }), null, 2) + '\n');
        fs.renameSync(tmp, file);
      }
      return gone;
    });
  }

  /* Takes `paths` out of one conversation's registration; nothing on disk changes. Resolves to how many went. */
  async function unregister(sourceId, sessionId, paths) {
    const want = new Set(paths);
    let n = 0;
    try {
      for (const f of read(sourceId, sessionId).files) n += await rewrite(f, (x) => want.has(x.path));
    } finally { if (n) changed(); }
    return n;
  }

  /* Removes the whole registration of each conversation, once it is deleted. */
  async function forget(sourceId, sessionId) {
    let gone = 0;
    try {
      for (const f of filesOf(sourceId, sessionId)) {
        if (!fs.existsSync(f)) continue;
        await locked(f, () => { const r = readFile(f); if (!r.readOnly) { fs.unlinkSync(f); gone++; } });
      }
    } finally { if (gone) changed(); }
  }

  /* Calls `fn` after each of this extension's edits that took something out of a registration; returns { dispose }. */
  function onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }

  /* ── removing ── */
  const trashDirFor = (p) => { const t = tempOf(path.dirname(p)) || tempOf(p); return t ? path.join(t, `.agent-tower-trash-${uid()}`) : path.join(home(), 'trash'); };

  /* Into Agent Tower's trash, on the same file system: { how: 'trashed' }, or null when it is on another. */
  function intoOwnTrash(p) {
    const top = trashDirFor(p);
    const slot = path.join(top, `${now()}-${process.pid}-${Math.floor(Math.random() * 1e6)}`);
    try { fs.mkdirSync(slot, { recursive: true }); } catch (_) { return null; }
    try {
      rename(p, path.join(slot, path.basename(p)));
      return { how: 'trashed', where: slot };
    } catch (e) {
      try { fs.rmdirSync(slot); } catch (_) { /* left for purgeTrash */ }
      if (e && (e.code === 'EXDEV' || e.code === 'EPERM' || e.code === 'EACCES')) return null;
      throw e;
    }
  }

  /* Removes item `it` ({ path, kind, entry }): { path, outcome: 'removed' | 'kept', how, reason }. */
  async function remove(it) {
    const p = it.path;
    const st = lstatOr(p, true);
    if (!st) return { path: p, outcome: 'removed', how: 'gone', reason: '' };
    if (it.entry && it.entry.stat && !sameThing(it.entry.stat, st, win)) return { path: p, outcome: 'kept', how: '', reason: 'it changed since it was registered' };
    if (it.kind === 'worktree') {
      const repo = it.entry && it.entry.repo;
      if (!repo) return { path: p, outcome: 'kept', how: '', reason: 'its repository is not known' };
      return new Promise((resolve) => {
        try {
          execFile('git', ['-C', repo, 'worktree', 'remove', p], { timeout: GIT_MS * 6, windowsHide: true }, (err, stdout, stderr) => {
            if (!err) { resolve({ path: p, outcome: 'removed', how: 'worktree', reason: '' }); return; }
            const line = String(stderr || (err && err.message) || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || 'git refused';
            resolve({ path: p, outcome: 'kept', how: '', reason: line.slice(0, 300) });
          });
        } catch (e) { resolve({ path: p, outcome: 'kept', how: '', reason: String((e && e.message) || e).slice(0, 300) }); }
      });
    }
    if (st.isSymbolicLink()) {
      try { fs.unlinkSync(p); return { path: p, outcome: 'removed', how: 'link', reason: '' }; } catch (e) { return { path: p, outcome: 'kept', how: '', reason: String(e.message).slice(0, 300) }; }
    }
    if (typeof systemTrash === 'function') {
      try { await systemTrash(p); if (!lstatOr(p)) return { path: p, outcome: 'removed', how: 'system trash', reason: '' }; } catch (_) { /* no trash in this window */ }
    }
    try {
      const own = intoOwnTrash(p);
      if (own) return { path: p, outcome: 'removed', how: 'Agent Tower trash', reason: '' };
      fs.rmSync(p, { recursive: true, force: false });
      return { path: p, outcome: 'removed', how: 'deleted outright', reason: '' };
    } catch (e) { return { path: p, outcome: 'kept', how: '', reason: String((e && e.message) || e).slice(0, 300) }; }
  }

  /* Removes each of `items`, saying in the output channel what is kept and why. */
  async function removeAll(items) {
    const out = [];
    for (const it of items) {
      if (it.locked) { out.push({ path: it.path, outcome: 'kept', how: '', reason: it.why || 'it cannot be removed from here' }); continue; }
      const r = await remove(it);
      out.push(r);
      if (r.outcome === 'kept') say(`resources: kept "${it.path}": ${r.reason}`);
      else if (r.how === 'deleted outright') say(`resources: "${it.path}" was deleted outright: no trash on its file system`);
    }
    return out;
  }

  /* Empties Agent Tower's trash folders of what went in more than TRASH_DAYS ago. */
  function purgeTrash() {
    let n = 0;
    for (const top of trashDirs()) {
      let names = [];
      try { names = fs.readdirSync(top); } catch (_) { continue; }
      for (const name of names) {
        const at = Number(String(name).split('-')[0]);
        const st = lstatOr(path.join(top, name));
        const when = Number.isFinite(at) && at > 0 ? at : st ? st.mtimeMs : now();
        if (now() - when <= TRASH_DAYS * DAY_MS) continue;
        try { fs.rmSync(path.join(top, name), { recursive: true, force: true }); n++; } catch (e) { say(`resources: the trash ${path.join(top, name)} could not be emptied: ${e.message}`); }
      }
    }
    return n;
  }

  /*
   * The size of `p`, counted without following a link, given up after SIZE_MS or SIZE_ENTRIES entries: { bytes, capped }.
   */
  async function sizeOf(p, { maxMs = SIZE_MS, maxEntries = SIZE_ENTRIES } = {}) {
    const until = Date.now() + maxMs;
    let bytes = 0, seen = 0, capped = false;
    const stack = [p];
    while (stack.length) {
      if (seen >= maxEntries || Date.now() > until) { capped = true; break; }
      const q = stack.pop();
      let st;
      try { st = await fs.promises.lstat(q); } catch (_) { continue; }
      seen++;
      if (st.isDirectory()) {
        let names = [];
        try { names = await fs.promises.readdir(q); } catch (_) { names = []; }
        for (const n of names) stack.push(path.join(q, n));
      } else bytes += st.size;
    }
    return { bytes, capped };
  }

  return { root, filesOf, read, all, anyRegistered, holdersOf, judge, plan, checked, unregister, forget, onDidChange, remove, removeAll, purgeTrash, sizeOf, trashDirFor, locked };
}

/* "worktree · 1.2 GB", the size "≥ 3.1 GB" when counting stopped early. */
function sizeLabel(size) {
  if (!size) return '';
  return `${size.capped ? '≥ ' : ''}${sizeText(size.bytes)}`;
}

module.exports = { createResources, readFile, entryOf, sizeText, sizeLabel, keyOf, chatHome, FORMAT, KINDS, SCRATCH, LOCK_STALE_MS, LOCK_WAIT_MS,
  TRASH_DAYS, SIZE_MS, SIZE_ENTRIES };
