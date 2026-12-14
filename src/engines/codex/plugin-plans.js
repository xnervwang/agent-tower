// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving work plans between folders without losing any: Codex Plus's plans into Agent Tower's plan directory when Agent
 * Tower takes Codex over, the same plans into a copy kept while Codex Plus still has them (the precopy), and Agent Tower's
 * plans into a backup before its plugin is removed. Only files are copied; no source is changed or deleted.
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
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');

/* The same suffixes as Codex Plus's src/workplan.js, whose plugin left these files. */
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

/* Codex Plus's plan directories that are folders of their own; a link (Codex Plus's from its earlier name) is passed
   over, since it leads to one of the others. */
function liveLegacyDirs(home) {
  return names.LEGACY.map((l) => path.join(names.dataRoot(home), l.dataDir)).filter((d) => kindAt(d) === 'dir');
}

/* Codex Plus's backups in `home`, oldest name first. */
function legacyBackups(home) {
  return namesIn(home).filter((e) => e.isDirectory() && names.LEGACY_BACKUP.test(e.name)).map((e) => path.join(home, e.name)).sort();
}

/* Every folder Codex Plus's plans can be in: its plan directories, the precopy, and the backups of its uninstall. */
function legacySources(home, agentTowerHome) {
  const precopy = names.precopyDir(agentTowerHome);
  return [...liveLegacyDirs(home), ...(kindAt(precopy) === 'dir' ? [precopy] : []), ...legacyBackups(home)];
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

/* The conversations whose plans in `sources` are not yet in `target` as new as they are there. */
function pendingIn(target, sources) {
  return plan(target, sources).want.map((g) => g.id);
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

module.exports = { SIDE_SUFFIXES, SIDE_FILE, CLOSED_DIR, groupsIn, liveLegacyDirs, legacyBackups, legacySources, pendingIn,
  mergePlans, backupPlans, kindAt };
