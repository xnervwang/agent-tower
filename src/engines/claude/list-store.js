// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation list read from each transcript, kept in the engine's folder for the machine (sessions.js
 * setListFolder), so that an engine started again, the conversation host at each of its starts or a window, lists from
 * it and reads only the transcripts that changed meanwhile. An entry is kept under the transcript's path with the size
 * and modification time the transcript had when it was read, and is used only while the transcript still has both; a
 * transcript that changed is read again and its entry replaced. An entry holds what the list shows of a conversation:
 * `s`, the times, folders, branch, first prompt and titles its records give (sessions.js FACTS), null for a transcript
 * with no messages, and `k`, the kind of its session (sessions.js kindOf), null for one with no record linked to a
 * parent yet; never the records themselves.
 *
 * The file is <folder>/<FORMAT>-<code>.json, `code` a digest of the source of the modules that read the transcripts
 * (codeStamp): a build whose code reads them otherwise never takes up what another build read, and two builds that run
 * at once, as VS Code and VS Code Insiders can, keep a file each. It holds { format, code, files: { <projects folder>:
 * { <project>/<id>.jsonl: { size, mtimeMs, s?, k? } } } }; a file of any other format or code, or one that does not
 * parse, is taken as empty. FORMAT goes up whenever the fields of `s` change.
 *
 * The windows and the conversation host keep the same file. A write is made SAVE_MS after a change, and when the engine
 * stops (flush()), holding the lock folder beside the file (<file>.lock): it reads the file as it is then, unless it is
 * still the one this process last read or wrote, puts in the entries this process read or dropped since its last write,
 * of two entries for one transcript the one of its later modification time, and writes the whole of it to a temporary
 * file renamed into place (files.js writeAtomic). So a reader always finds a whole file, the older one or the newer,
 * and what another process wrote meanwhile is kept. A lock older than LOCK_STALE_MS was left by a process that stopped
 * while writing, and is taken over; while another process holds it, the write tries again RETRY_MS later, and flush()
 * waits for it up to FLUSH_WAIT_MS.
 *
 * The file holds at most KEPT entries, those of the transcripts written to most lately: an entry is under a kilobyte
 * for a usual transcript, and one with a text longer than TEXT_MAX is not kept (sessions.js keepFacts), so the file
 * stays under about ten megabytes, which a process reads once; a transcript left out is read again, as it was before
 * any of it was kept. At the first write of a process and then every SWEEP_MS, the entries whose transcripts are gone
 * are left out, and the files of other builds that none has written for PRUNE_MS are removed.
 *
 * A session's kind (`k`) does not depend on the rest of the code the stamp covers, and reading it means reading the head
 * of each transcript, hundreds of megabytes at the first listing of a build: a process that finds no file of its own
 * build takes the kinds from the latest file of another build whose `kinds` is KINDS, each with the size and time it
 * was kept at. KINDS goes up whenever the way a kind is read changes (sessions.js kindOfLines and what it uses).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const files = require('../../files');

const FORMAT = 1;
const KINDS = 1;
const KEPT = 10000;
const TEXT_MAX = 2000;
const SAVE_MS = 10000;
const RETRY_MS = 250;
const LOCK_STALE_MS = 10000;
const FLUSH_WAIT_MS = 1000;
const SWEEP_MS = 60 * 60 * 1000;
const PRUNE_MS = 14 * 24 * 60 * 60 * 1000;
const OWN_NAME = /^\d+-[0-9a-f]+\.json$/;

/*
 * A digest of the source of `entry` and of every module it requires by a relative name, and those modules' own, as the
 * files read: what decides what an entry holds is the code of sessions.js and of what it reads records with. A module
 * that cannot be read counts by its name alone. Made once per process for each `entry`.
 */
const stamps = new Map();
function codeStamp(entry) {
  const key = path.resolve(entry);
  if (!stamps.has(key)) stamps.set(key, digestOf(key));
  return stamps.get(key);
}
function digestOf(entry) {
  const hash = crypto.createHash('sha256');
  const base = path.dirname(entry);
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { text = ''; }
    hash.update(`${path.relative(base, file).split(path.sep).join('/')}\0${text}\0`);
    const named = /require\(\s*'(\.{1,2}\/[^']+)'\s*\)/g;
    for (let m = named.exec(text); m; m = named.exec(text)) {
      let next = path.resolve(path.dirname(file), m[1]);
      if (!next.endsWith('.js')) next = fs.existsSync(`${next}.js`) ? `${next}.js` : path.join(next, 'index.js');
      visit(next);
    }
  };
  visit(path.resolve(entry));
  return hash.digest('hex').slice(0, 16);
}

const finite = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const entryOk = (e) => !!e && typeof e === 'object' && finite(e.size) && finite(e.mtimeMs)
  && (e.s === undefined || e.s === null || (typeof e.s === 'object' && !Array.isArray(e.s))) && (e.k === undefined || e.k === null || typeof e.k === 'string');
/* Of two entries for one transcript, the one of the later modification time, then of the larger size. */
const newer = (a, b) => a.mtimeMs > b.mtimeMs || (a.mtimeMs === b.mtimeMs && a.size > b.size);
const same = (a, b) => a.size === b.size && a.mtimeMs === b.mtimeMs;

/*
 * createListStore({ dir, code, entry, now, setTimer, clearTimer, saveMs, kept, exists, log }) gives
 *   get(file, size, mtimeMs)        the entry kept for transcript `file` as it was at that size and time, or undefined
 *   put(file, size, mtimeMs, part)  keeps `part` ({ s } or { k }) for it, beside what is kept for the same size and time
 *   drop(file)                      forgets it
 *   flush()                         writes what is not written yet, now; false when it could not
 *   dispose()                       flush(), and no write after
 *   file()                          the file's path
 * `code` stands for codeStamp(entry) in the checks; `exists` tells whether a transcript is still there.
 */
function createListStore({ dir, code, entry = path.join(__dirname, 'sessions.js'), now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  saveMs = SAVE_MS, kept = KEPT, exists = (f) => fs.existsSync(f), log = () => {} } = {}) {
  let stamp = typeof code === 'string' && code ? code : '';
  let file = '';
  const fileOf = () => {
    if (!file) {
      if (!stamp) stamp = codeStamp(entry);
      file = path.join(dir, `${FORMAT}-${stamp}.json`);
    }
    return file;
  };
  /* What this process knows, by transcript; what it read or dropped since its last write (null: dropped). */
  let mem = null;
  const dirty = new Map();
  /* The file as this process last read or wrote it, ino:size:mtime, so that a write reads it again only when another
     process wrote it since. */
  let seenAs = '';
  /* `ok`: whether the last write that ended wrote the file; a write that cannot be made is not tried again. */
  let timer = null, closed = false, sweptAt = 0, said = false, ok = true;
  const statOf = () => { try { const st = fs.statSync(fileOf()); return `${st.ino}:${st.size}:${st.mtimeMs}`; } catch (_) { return 'none'; } };

  /* The entries of the file, by transcript; none for a file that is not there, does not parse, or is of another format
     or code. */
  const read = () => {
    const out = new Map();
    let d = null;
    try { d = JSON.parse(fs.readFileSync(fileOf(), 'utf8')); } catch (_) { return out; }
    if (!d || d.format !== FORMAT || d.code !== stamp || !d.files || typeof d.files !== 'object') return out;
    for (const [root, list] of Object.entries(d.files)) {
      if (!list || typeof list !== 'object') continue;
      for (const [rel, e] of Object.entries(list)) if (entryOk(e)) out.set(path.join(root, rel), e);
    }
    return out;
  };
  const load = () => {
    if (mem) return;
    seenAs = statOf();
    mem = read();
    if (!mem.size) takeKinds();
  };
  /* The kinds kept by the build that wrote last among the others whose `kinds` is KINDS (see above): put in as read
     here, so that this build's file keeps them once written. */
  const takeKinds = () => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => OWN_NAME.test(n) && n !== path.basename(fileOf())); } catch (_) { return; }
    const by = names.map((n) => { try { return { p: path.join(dir, n), at: fs.statSync(path.join(dir, n)).mtimeMs }; } catch (_) { return null; } })
      .filter(Boolean).sort((a, b) => b.at - a.at);
    for (const { p } of by) {
      let d = null;
      try { d = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { continue; }
      if (!d || d.kinds !== KINDS || !d.files || typeof d.files !== 'object') continue;
      for (const [root, list] of Object.entries(d.files)) {
        if (!list || typeof list !== 'object') continue;
        for (const [rel, e] of Object.entries(list)) {
          if (!entryOk(e) || typeof e.k !== 'string') continue;
          const k = { size: e.size, mtimeMs: e.mtimeMs, k: e.k };
          mem.set(path.join(root, rel), k);
          dirty.set(path.join(root, rel), k);
        }
      }
      if (dirty.size) later(saveMs);
      return;
    }
  };

  const text = (map) => {
    const byRoot = {};
    for (const [f, e] of map) {
      const root = path.dirname(path.dirname(f));
      (byRoot[root] || (byRoot[root] = {}))[path.relative(root, f)] = e;
    }
    return JSON.stringify({ format: FORMAT, code: stamp, kinds: KINDS, files: byRoot });
  };

  const lock = () => `${fileOf()}.lock`;
  /* Whether this process holds the lock now; throws where the folder cannot hold one. */
  const takeLock = () => {
    try { fs.mkdirSync(lock()); return true; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
    try { if (now() - fs.statSync(lock()).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lock()); fs.mkdirSync(lock()); return true; } } catch (_) { /* another took it */ }
    return false;
  };

  /* The files in the folder no build has written for PRUNE_MS, but this build's own. */
  const prune = () => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    const own = path.basename(fileOf());
    for (const n of names) {
      if (n === own || n === `${own}.lock` || !(OWN_NAME.test(n) || /\.json(\.lock|\..+\.tmp)$/.test(n))) continue;
      const p = path.join(dir, n);
      try {
        const st = fs.statSync(p);
        if (now() - st.mtimeMs < PRUNE_MS) continue;
        if (st.isDirectory()) fs.rmdirSync(p); else fs.unlinkSync(p);
      } catch (_) { /* gone, or in use */ }
    }
  };

  /* Writes the entries read or dropped since the last write into the file as it is now; true when it did, or had
     nothing to write. */
  const save = () => {
    timer = null;
    const sweep = !sweptAt || now() - sweptAt >= SWEEP_MS;
    if (!dirty.size) return true;
    const failed = (e) => {
      if (!said) { said = true; log(`the conversation list's record of what it read, ${fileOf()}, could not be written: ${(e && e.message) || e}`); }
      dirty.clear();
      ok = false;
      return true;
    };
    let held = false;
    try {
      /* What the list shows of the conversations, their first prompts among it, is the user's alone. */
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      held = takeLock();
    } catch (e) { return failed(e); }
    if (!held) return false;
    try {
      load();
      const at = statOf();
      const merged = at === seenAs ? new Map(mem) : read();
      for (const [f, e] of dirty) {
        if (e === null) { merged.delete(f); continue; }
        const d = merged.get(f);
        if (!d || newer(e, d)) merged.set(f, e);
        else if (same(e, d)) merged.set(f, { ...d, ...e });
      }
      if (sweep) {
        for (const f of [...merged.keys()]) if (!exists(f)) merged.delete(f);
        sweptAt = now();
        prune();
      }
      let out = merged;
      if (merged.size > kept) out = new Map([...merged].sort((a, b) => b[1].mtimeMs - a[1].mtimeMs).slice(0, kept));
      files.writeAtomic(fileOf(), text(out));
      dirty.clear();
      mem = out;
      seenAs = statOf();
      ok = true;
      return true;
    } catch (e) {
      return failed(e);
    } finally {
      try { fs.rmdirSync(lock()); } catch (_) { /* gone */ }
    }
  };
  const later = (ms) => {
    if (timer || closed) return;
    timer = setTimer(() => { if (!save() && !closed) later(RETRY_MS); }, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
  };

  const nap = new Int32Array(new SharedArrayBuffer(4));
  return {
    file: fileOf,
    get(f, size, mtimeMs) {
      load();
      const e = mem.get(f);
      return e && e.size === size && e.mtimeMs === mtimeMs ? e : undefined;
    },
    put(f, size, mtimeMs, part) {
      load();
      const had = mem.get(f);
      const e = had && had.size === size && had.mtimeMs === mtimeMs ? { ...had, ...part } : { size, mtimeMs, ...part };
      mem.set(f, e);
      dirty.set(f, e);
      later(saveMs);
    },
    drop(f) {
      load();
      if (!mem.has(f) && !dirty.has(f)) return;
      mem.delete(f);
      dirty.set(f, null);
      later(saveMs);
    },
    flush() {
      if (timer) { clearTimer(timer); timer = null; }
      const until = Date.now() + FLUSH_WAIT_MS;
      for (;;) {
        if (save()) return ok;
        if (Date.now() >= until) return false;
        Atomics.wait(nap, 0, 0, 20);
      }
    },
    dispose() {
      const done = this.flush();
      closed = true;
      return done;
    },
  };
}

module.exports = { createListStore, codeStamp, FORMAT, KINDS, KEPT, TEXT_MAX, SAVE_MS, LOCK_STALE_MS, SWEEP_MS, PRUNE_MS };
