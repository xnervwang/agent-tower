// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Copying work plans between folders without losing any: the plans in the plan directory into a backup before the plugin
 * is removed from Codex. Only files are copied; no source is changed or deleted.
 *
 * A plan directory holds, per conversation, <thread id>.json and the side files the plugin keeps beside it
 * (SIDE_SUFFIXES), and closed/<thread id>.json for rows closed a day ago. A conversation's files are a group, and a group
 * moves whole: of all the sources and the target, the group whose files were written last is the one kept, and a target
 * group at least as new as every source's is left as it is. Copies keep their modification times, so running a merge
 * again finds every group already in place and copies nothing.
 *
 * Everything is copied into a temporary folder beside the target first and checked there: each plan parses, and each
 * file has the size of its source. Then the folder is renamed into place, or, when the target already exists, each file
 * is renamed into it, so a reader of the target finds a file whole or not at all. A plan that does not parse is passed
 * over for the newest source that has one that does; a conversation with none that parses is reported and not copied.
 *
 * An uninstall copies the plans into <CODEX_HOME>/agent-work-plan-plans-<time>/ (COPY_PREFIX) before it removes its
 * plugin, which may delete the plan directory: this extension's own (plugin.js uninstall) and the extension it replaces
 * name the folder alike. takeCopies() brings those copies' conversations back into the plan directory, each copy once,
 * and only adds: a conversation whose plan the directory has is left as it is, whichever copy is newer.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* Every file kept beside a conversation's plan in Codex's plan directory: the plugin's (the *_SUFFIX files of
   plan_common.py) and this extension's (its reply, lead supervisor, title, model and wake-up records). */
const SIDE_SUFFIXES = Object.freeze(['.json', '.offered', '.nudged', '.settled', '.turn', '.watermark', '.tz', '.wakeup', '.woke',
  '.compacted', '.briefed', '.injected', '.images-told', '.title.json', '.titling.json', '.steward.json', '.reply.json', '.skills',
  '.skills-seen', '.skill-search-told', '.model.json', '.model-pending.json']);
const SIDE_FILE = new RegExp(`^([0-9a-f][0-9a-f-]{7,})(${SIDE_SUFFIXES.map((s) => s.replace(/\./g, '\\.')).join('|')})$`, 'i');
const CLOSED_DIR = 'closed';
const CLOSED_FILE = /^([0-9a-f][0-9a-f-]{7,})\.json$/i;
/* Two times closer than this are the same write: a copy's time is set to the millisecond. */
const SAME_MS = 1;
const TEMP_TAG = '.merging-';
/* A temporary folder left by a merge that was killed: removed by the next merge into the same target. */
const TEMP_STALE_MS = 60 * 60 * 1000;

function kindAt(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { if (e && e.code === 'ENOENT') return 'none'; throw e; }
  return st.isSymbolicLink() ? 'link' : st.isDirectory() ? 'dir' : 'file';
}

function namesIn(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return []; throw e; }
}

const parses = (file) => {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return !!v && typeof v === 'object' && !Array.isArray(v); } catch (_) { return false; }
};

/*
 * The conversations' groups in `dir`: Map of thread id to { id, dir, files, time, plan }. `files` are paths relative to
 * `dir`; `time` is the newest modification time among them; `plan` is whether every plan of the group parses: its
 * <thread id>.json and closed/<thread id>.json, of which it may have either, both or neither.
 */
function groupsIn(dir) {
  const out = new Map();
  const add = (id, rel) => {
    let st;
    try { st = fs.statSync(path.join(dir, rel)); } catch (_) { return; }
    if (!st.isFile()) return;
    const key = id.toLowerCase();
    const g = out.get(key) || { id, dir, files: [], time: 0, plan: false };
    g.files.push(rel);
    g.time = Math.max(g.time, st.mtimeMs);
    out.set(key, g);
  };
  for (const e of namesIn(dir)) {
    if (!e.isFile()) continue;
    const m = SIDE_FILE.exec(e.name);
    if (m) add(m[1], e.name);
  }
  for (const e of namesIn(path.join(dir, CLOSED_DIR))) {
    const m = e.isFile() && CLOSED_FILE.exec(e.name);
    if (m) add(m[1], `${CLOSED_DIR}/${m[1]}.json`);
  }
  for (const g of out.values()) {
    const plans = g.files.filter((f) => f === `${g.id}.json` || f === `${CLOSED_DIR}/${g.id}.json`);
    g.plan = plans.every((f) => parses(path.join(dir, ...f.split('/'))));
    /* A side file that is JSON and does not parse is left behind rather than spoiling the rest. */
    g.files = g.files.filter((f) => !f.endsWith('.json') || plans.includes(f) || parses(path.join(dir, ...f.split('/'))));
  }
  return out;
}

function sweepTemps(target, now) {
  const parent = path.dirname(target);
  const prefix = `.${path.basename(target)}${TEMP_TAG}`;
  for (const e of namesIn(parent)) {
    if (!e.isDirectory() || !e.name.startsWith(prefix)) continue;
    const p = path.join(parent, e.name);
    try { if (now - fs.statSync(p).mtimeMs > TEMP_STALE_MS) fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* in use or gone */ }
  }
}

const newer = (a, b) => a > b + SAME_MS;

/*
 * Which group of each conversation in `sources` should be in `target`: those whose newest source group, with a plan that
 * parses, is newer than the target's. Returns { want: [group], kept: [id], skipped: [{ id, why }] }.
 */
function plan(target, sources) {
  const have = groupsIn(target);
  const all = new Map();
  for (const dir of sources) {
    for (const [key, g] of groupsIn(dir)) all.set(key, (all.get(key) || []).concat(g));
  }
  const want = [], kept = [], skipped = [];
  for (const [key, list] of all) {
    const good = list.filter((g) => g.plan).sort((a, b) => b.time - a.time);
    const mine = have.get(key);
    if (!good.length) {
      if (!mine) skipped.push({ id: list[0].id, why: 'no copy of its plan parses' });
      continue;
    }
    if (mine && mine.plan && !newer(good[0].time, mine.time)) { kept.push(mine.id); continue; }
    want.push(good[0]);
  }
  return { want, kept, skipped };
}

/*
 * Copy into `target` every conversation whose plan in `sources` is newer than the one there, as described at the top.
 * Returns { target, copied: [id], files, kept: [id], skipped: [{ id, why }] }; throws when the copy cannot be checked,
 * before anything is moved into `target` when the fault is in the copy itself.
 */
function mergePlans(target, sources, { now = Date.now() } = {}) {
  const { want, kept, skipped } = plan(target, sources);
  const out = { target, copied: [], files: 0, kept, skipped };
  if (!want.length) return out;
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true });
  sweepTemps(target, now);
  const temp = path.join(parent, `.${path.basename(target)}${TEMP_TAG}${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  const moved = [];
  try {
    fs.mkdirSync(temp);
    for (const g of want) {
      for (const rel of g.files) {
        const from = path.join(g.dir, ...rel.split('/'));
        const to = path.join(temp, ...rel.split('/'));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        const st = fs.statSync(from);
        fs.utimesSync(to, st.atime, st.mtime);
        moved.push({ rel, size: st.size, plan: rel === `${g.id}.json` || rel === `${CLOSED_DIR}/${g.id}.json` });
      }
    }
    const check = (root, where) => {
      for (const f of moved) {
        const p = path.join(root, ...f.rel.split('/'));
        let st;
        try { st = fs.statSync(p); } catch (_) { throw new Error(`${f.rel} is missing from ${where}`); }
        if (st.size !== f.size) throw new Error(`${f.rel} in ${where} has ${st.size} bytes, not ${f.size}`);
        if (f.plan && !parses(p)) throw new Error(`${f.rel} in ${where} does not parse`);
      }
    };
    check(temp, 'the copy');
    let whole = false;
    if (kindAt(target) === 'none') {
      try { fs.renameSync(temp, target); whole = true; } catch (_) { /* made meanwhile: moved file by file below */ }
    }
    if (!whole) {
      for (const f of moved) {
        const to = path.join(target, ...f.rel.split('/'));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.renameSync(path.join(temp, ...f.rel.split('/')), to);
      }
    }
    check(target, target);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  out.copied = want.map((g) => g.id);
  out.files = moved.length;
  return out;
}

/* Copies every conversation's files from `from` into a new folder `to`, with `note` beside them as WHAT-THIS-IS.txt.
   Returns `to`, or '' when there was nothing to copy. */
function backupPlans(from, to, note) {
  if (!groupsIn(from).size) return '';
  if (kindAt(to) !== 'none') throw new Error(`${to} is there already`);
  const r = mergePlans(to, [from]);
  if (r.copied.length) fs.writeFileSync(path.join(to, 'WHAT-THIS-IS.txt'), note, 'utf8');
  return r.copied.length ? to : '';
}

/* The folders an uninstall copies the plans into, in CODEX_HOME, and the file in the plan directory that names the ones
   taken from (takeCopies). */
const COPY_PREFIX = 'agent-work-plan-plans-';
const TAKEN_FILE = 'taken-plan-copies.json';

/* When the copy named `name` was made, from the time its name ends in, an ISO time with its colons and dot written as
   dashes (2026-12-15T14-20-30-123Z); -Infinity for a name without one, which so counts as the oldest. */
function copyTime(name) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})(?:-(\d{1,3}))?Z$/.exec(String(name).slice(COPY_PREFIX.length));
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +(m[7] || 0)) : -Infinity;
}

/** The folders uninstalls copied the plans into in CODEX_HOME `home`, oldest first: [{ name, dir }]. */
function uninstallCopies(home) {
  const names = namesIn(home).filter((e) => e.isDirectory() && e.name.startsWith(COPY_PREFIX)).map((e) => e.name);
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return names.sort((a, b) => (copyTime(a) - copyTime(b)) || byName(a, b)).map((name) => ({ name, dir: path.join(home, name) }));
}

/* Whether group `g` (groupsIn) has a plan: <thread id>.json or closed/<thread id>.json. */
const hasPlan = (g) => g.files.some((f) => f === `${g.id}.json` || f === `${CLOSED_DIR}/${g.id}.json`);

/* Copies `src` to `dst` with its modification time, unless `dst` is there: false then. The copy is made beside `dst`
   and linked into place, so that a file a hook writes meanwhile is not replaced and a hook never reads half of one. */
function copyNew(src, dst) {
  const st = fs.statSync(src);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const tmp = `${dst}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  try {
    fs.copyFileSync(src, tmp);
    fs.utimesSync(tmp, st.atime, st.mtime);
    if (fs.statSync(tmp).size !== st.size) throw new Error(`${src} was not copied whole`);
    try { fs.linkSync(tmp, dst); } catch (e) {
      if (e && e.code === 'EEXIST') return false;
      /* A file system without hard links: a copy that refuses an existing file. */
      try { fs.copyFileSync(tmp, dst, fs.constants.COPYFILE_EXCL); } catch (e2) { if (e2 && e2.code === 'EEXIST') return false; throw e2; }
      fs.utimesSync(dst, st.atime, st.mtime);
    }
    return true;
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) { /* gone */ }
  }
}

/*
 * Takes the conversations of the copies uninstalls left in CODEX_HOME `home` (uninstallCopies) into the plan directory
 * `target`, those of the copies TAKEN_FILE there does not name. A conversation's files come as a group from the newest
 * of those copies whose group has a plan that parses (the newest whose group parses, when none has a plan), and only
 * when `target` has no plan of that conversation; even then a file `target` has is not replaced. The copies are then
 * named in TAKEN_FILE, with when and how many files each gave, and are not read again. Returns { copies, files,
 * conversations }: the copies taken from now, the files copied, and the thread ids they belong to.
 */
function takeCopies(target, home, { now = Date.now() } = {}) {
  const recordFile = path.join(target, TAKEN_FILE);
  let rec = null;
  try { rec = JSON.parse(fs.readFileSync(recordFile, 'utf8')); } catch (_) { rec = null; }
  const taken = rec && typeof rec === 'object' && Array.isArray(rec.taken) ? rec.taken.filter((t) => t && typeof t.name === 'string') : [];
  const fresh = uninstallCopies(home).filter((c) => !taken.some((t) => t.name === c.name));
  if (!fresh.length) return { copies: [], files: 0, conversations: [] };
  const chosen = new Map();
  for (const c of fresh) {
    for (const [key, g] of groupsIn(c.dir)) {
      if (!g.plan) continue;
      const had = chosen.get(key);
      if (!had || hasPlan(g) || !hasPlan(had.g)) chosen.set(key, { g, from: c.name });
    }
  }
  const have = groupsIn(target);
  const gave = new Map(fresh.map((c) => [c.name, 0]));
  const conversations = [];
  let files = 0;
  for (const [key, { g, from }] of chosen) {
    const mine = have.get(key);
    if (mine && hasPlan(mine)) continue;
    let n = 0;
    for (const rel of g.files) if (copyNew(path.join(g.dir, ...rel.split('/')), path.join(target, ...rel.split('/')))) n++;
    if (!n) continue;
    files += n;
    gave.set(from, gave.get(from) + n);
    conversations.push(g.id);
  }
  const at = new Date(now).toISOString();
  const next = { taken: [...taken, ...fresh.map((c) => ({ name: c.name, at, files: gave.get(c.name) }))] };
  fs.mkdirSync(target, { recursive: true });
  const tmp = `${recordFile}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 1) + '\n');
  fs.renameSync(tmp, recordFile);
  return { copies: fresh.map((c) => c.name), files, conversations };
}

module.exports = { SIDE_SUFFIXES, SIDE_FILE, CLOSED_DIR, COPY_PREFIX, TAKEN_FILE, groupsIn, mergePlans, backupPlans, uninstallCopies, takeCopies, kindAt };
