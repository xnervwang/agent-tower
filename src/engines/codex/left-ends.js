// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ends waiting to be told to their conversations (src/engines/codex/background.js): a detached command that is no
 * longer running, a `claude --bg` session that finished or waits for an answer. Every window of the machine sees the
 * same end, and the conversation may not be open in any of them when it happens, so each end is written down once, as
 * its own file in a folder the windows share, <folder>/<key>.json: written whole under a name of its own first and
 * then linked in place, so that it is there at most once and a window listing the folder never finds it still empty; a
 * window that has the conversation
 * open claims the files by renaming them, tells it, and leaves a `.done` file for each, so that no window writes the
 * end down again, and a `<thread>.sent` file, so that the conversation hears at most once every BATCH_MS. An end, a
 * `.done` and a `.sent` file are kept KEEP_MS; a claim left by a window that went away mid-send is given back after
 * CLAIM_STALE_MS, and one this process holds stays its own for as long as its notice waits (a notice may wait behind a
 * card in the message box). Without a shared folder the same is kept in this process.
 */
const fs = require('fs');
const path = require('path');

const KEEP_MS = 24 * 3600e3;
const CLAIM_STALE_MS = 5 * 60e3;
const SENDING = /\.\d+\.sending$/;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readJson(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
}
const ageOf = (file, now) => { try { return now - fs.statSync(file).mtimeMs; } catch (_) { return Infinity; } };
const unlink = (file) => { try { fs.unlinkSync(file); } catch (_) { /* gone */ } };
/* A key as a file name: what is not a letter, a digit, a dot or a dash becomes a dash. */
const safe = (k) => String(k).replace(/[^A-Za-z0-9.-]/g, '-').slice(0, 160);

/*
 * `folder()` is the shared folder for this kind of end, '' for none; `now()` the time. Each end is { thread, ... }, the
 * thread in lower case.
 *   record(key, end)    writes `end` down unless it is there or was told; whether it was written
 *   told(key)           whether the end `key` was written down already or told
 *   waiting()           Map of thread → [ends], each with its `key`, kept less than KEEP_MS
 *   claim(thread)       { ends, done(), back() }: the thread's ends, taken from the other windows until done() (told)
 *                       or back() (not told)
 *   sentAt(thread), markSent(thread)   when the thread was last told
 */
function createEnds({ folder = () => '', now = Date.now } = {}) {
  const mem = { ends: new Map(), done: new Map(), sent: new Map() };
  /* The claim files this process holds until it has told their ends or given them back. */
  const mine = new Set();
  let parts = 0;
  const dir = () => { try { return folder() || ''; } catch (_) { return ''; } };
  const ensure = (d) => { try { fs.mkdirSync(d, { recursive: true }); return true; } catch (_) { return false; } };

  function told(key) {
    const d = dir();
    const k = safe(key);
    if (!d) return mem.ends.has(k) || mem.done.has(k);
    if (fs.existsSync(path.join(d, `${k}.json`)) || fs.existsSync(path.join(d, `${k}.done`))) return true;
    try { return fs.readdirSync(d).some((n) => n.startsWith(`${k}.json.`) && SENDING.test(n)); } catch (_) { return false; }
  }

  function record(key, end) {
    const k = safe(key);
    if (!end || !THREAD_ID.test(String(end.thread || '')) || told(key)) return false;
    const e = { ...end, thread: String(end.thread).toLowerCase(), at: now() };
    const d = dir();
    if (!d) { mem.ends.set(k, { ...e, state: 'waiting' }); return true; }
    if (!ensure(d)) return false;
    const file = path.join(d, `${k}.json`);
    const part = path.join(d, `${k}.json.${process.pid}.${++parts}.part`);
    try { fs.writeFileSync(part, JSON.stringify(e), { flag: 'wx' }); } catch (_) { return false; }
    try {
      fs.linkSync(part, file);
      return true;
    } catch (err) {
      if (err && err.code === 'EEXIST') return false;
      /* A file system without hard links: made with O_EXCL and then written. */
      try { fs.writeFileSync(file, JSON.stringify(e), { flag: 'wx' }); return true; } catch (_) { return false; }
    } finally {
      unlink(part);
    }
  }

  function waiting() {
    const out = new Map();
    const add = (thread, e) => { if (!out.has(thread)) out.set(thread, []); out.get(thread).push(e); };
    const d = dir();
    if (!d) {
      for (const [k, at] of mem.done) if (now() - at > KEEP_MS) mem.done.delete(k);
      for (const [k, e] of mem.ends) {
        if (now() - e.at > KEEP_MS) { mem.ends.delete(k); continue; }
        if (e.state === 'waiting') add(e.thread, { ...e, key: k });
      }
      return out;
    }
    let names;
    try { names = fs.readdirSync(d); } catch (_) { return out; }
    for (const n of names) {
      const file = path.join(d, n);
      if (SENDING.test(n)) {
        if (mine.has(file)) continue;
        let st = null;
        try { st = fs.statSync(file); } catch (_) { /* gone */ }
        if (st && now() - st.mtimeMs > CLAIM_STALE_MS) { try { fs.renameSync(file, file.replace(SENDING, '')); } catch (_) { /* taken */ } }
        continue;
      }
      if (n.endsWith('.sent') || n.endsWith('.done')) {
        if (now() - (+(readJson(file) || {}).at || 0) > KEEP_MS) unlink(file);
        continue;
      }
      /* A part a writer left when it went away before linking it. */
      if (n.endsWith('.part')) { if (ageOf(file, now()) > CLAIM_STALE_MS) unlink(file); continue; }
      if (!n.endsWith('.json')) continue;
      /* One told already, given back by a window that took the claim for stale: told once. */
      if (fs.existsSync(path.join(d, `${n.slice(0, -5)}.done`))) { unlink(file); continue; }
      const e = readJson(file);
      /* One an older writer has made and not filled yet is left until it has stayed broken. */
      if (!e && ageOf(file, now()) <= CLAIM_STALE_MS) continue;
      if (!e || !THREAD_ID.test(String(e.thread)) || !(now() - (+e.at || 0) <= KEEP_MS)) { unlink(file); continue; }
      add(String(e.thread).toLowerCase(), { ...e, key: n.slice(0, -5) });
    }
    return out;
  }

  function claim(thread) {
    const id = String(thread).toLowerCase();
    const d = dir();
    if (!d) {
      const keys = [...mem.ends].filter(([, e]) => e.thread === id && e.state === 'waiting').map(([k]) => k);
      for (const k of keys) mem.ends.get(k).state = 'sending';
      const ends = keys.map((k) => ({ ...mem.ends.get(k), key: k }));
      return {
        ends,
        done() { for (const k of keys) { mem.ends.delete(k); mem.done.set(k, now()); } },
        back() { for (const k of keys) { const e = mem.ends.get(k); if (e) e.state = 'waiting'; } },
      };
    }
    const taken = [];
    for (const e of waiting().get(id) || []) {
      const from = path.join(d, `${e.key}.json`);
      const to = `${from}.${process.pid}.sending`;
      try { fs.renameSync(from, to); taken.push({ e, to }); mine.add(to); } catch (_) { continue; /* another window took it */ }
      /* A rename keeps the time the end was written down; a claim is stale from when it was taken. */
      try { const t = new Date(now()); fs.utimesSync(to, t, t); } catch (_) { /* gone */ }
    }
    return {
      ends: taken.map((t) => t.e),
      done() {
        for (const t of taken) {
          try { fs.writeFileSync(path.join(d, `${t.e.key}.done`), JSON.stringify({ at: now() })); } catch (_) { /* told again at worst */ }
          unlink(t.to);
          mine.delete(t.to);
        }
      },
      back() { for (const t of taken) { mine.delete(t.to); try { fs.renameSync(t.to, t.to.replace(SENDING, '')); } catch (_) { /* gone */ } } },
    };
  }

  function sentAt(thread) {
    const id = String(thread).toLowerCase();
    const d = dir();
    if (!d) return mem.sent.get(id) || 0;
    return +(readJson(path.join(d, `${id}.sent`)) || {}).at || 0;
  }
  function markSent(thread) {
    const id = String(thread).toLowerCase();
    const d = dir();
    if (!d) { mem.sent.set(id, now()); return; }
    if (ensure(d)) { try { fs.writeFileSync(path.join(d, `${id}.sent`), JSON.stringify({ at: now() })); } catch (_) { /* the next one is not held back */ } }
  }

  return { record, told, waiting, claim, sentAt, markSent };
}

module.exports = { createEnds, KEEP_MS, CLAIM_STALE_MS };
