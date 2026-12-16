// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host keeps on disk of each conversation it has open, so that a host started after it (after a
 * crash, an upgrade or a restart) takes the conversation on with the same numbers. One folder per conversation,
 * run/<host>/conversations/<hash of "<engine>:<id>">/ (0700, files 0600):
 *
 *   meta.json              { format, key, engine, id, epoch, cwd, at }
 *   history-<epoch>.jsonl  the events the conversation had when the host opened it, one per line ({ e }), then the
 *                          events trimmed off the log ({ s, e })
 *   events-<epoch>.jsonl   one line per event since then, { s: seq, e: event }, written before any window gets it
 *   pending.json           { epoch, open: [event], background: [event] }: the permission requests and questions still
 *                          open, and the background commands still running, as their events
 *   ops.json               { ops: [op] }: the operation ids of the messages windows sent (host.js send), newest last
 *
 * Seq numbers run on from 1 within an epoch. When the log passes maxBytes (32 MB) the oldest whole turns (up to a
 * turnEnd) move into the history file, so that the newest turn always stays in the log. A host that finds a folder
 * reads it with load(); a folder whose files do not agree (a seq missing, an epoch with no history) is not taken.
 */
const fs = require('fs');
const path = require('path');
const { hashOf } = require('./dirs');
const { privateDir, readJson, writeAtomic } = require('./files');

const FORMAT = 1;
const MAX_BYTES = 32 * 1024 * 1024;
const OPS_KEPT = 100;

const safeEpoch = (e) => String(e).replace(/[^A-Za-z0-9._-]/g, '_');

/* The engines whose permission requests and questions can outlive the turn they came in, and which say when each of
   them ends (permissionSettled, questionSettled): a Claude Code subagent run in the background asks while the turns of
   its conversation begin and end, and the program waits for the answer. Another engine's requests end with their turn. */
const OUTLIVE_TURNS = Object.freeze(['claude']);
const requestsOutliveTurns = (engine) => OUTLIVE_TURNS.includes(String(engine || ''));

/* The open requests and running background commands after `events`, folded into `into` ({ open, background } maps), for
   a conversation of `engine`. */
function foldPending(into, ev, engine) {
  if (!ev || typeof ev !== 'object') return false;
  if (ev.type === 'permission' || (ev.type === 'question' && !ev.settled)) { into.open.set(String(ev.requestId), ev); return true; }
  if (ev.type === 'permissionSettled' || ev.type === 'questionSettled') return into.open.delete(String(ev.requestId));
  if (ev.type === 'turnEnd' && !requestsOutliveTurns(engine)) { const had = into.open.size > 0; into.open.clear(); return had; }
  if (ev.type === 'background' && ev.id) {
    if (ev.status === 'running') { into.background.set(String(ev.id), ev); return true; }
    return into.background.delete(String(ev.id));
  }
  return false;
}

function readLines(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch (_) { /* a line cut by a crash: the ones before it stand */ break; }
  }
  return out;
}

/* deps: dir (run/<host>/conversations), maxBytes, log. */
function createJournal({ dir, maxBytes = MAX_BYTES, log = () => {} }) {
  const folderOf = (key) => path.join(dir, hashOf(key));

  /* One conversation's files, written as it goes. */
  function writer(key, meta, { bytes = 0, pending = null, ops = [] } = {}) {
    const folder = folderOf(key);
    const files = () => ({ history: path.join(folder, `history-${safeEpoch(meta.epoch)}.jsonl`), events: path.join(folder, `events-${safeEpoch(meta.epoch)}.jsonl`) });
    let fd = null;
    let size = bytes;
    let closed = false;
    const state = pending || { open: new Map(), background: new Map() };
    const kept = ops.slice(-OPS_KEPT);
    const openLog = () => { if (fd === null) fd = fs.openSync(files().events, 'a', 0o600); };
    const writePending = () => {
      try {
        writeAtomic(path.join(folder, 'pending.json'), JSON.stringify({ epoch: meta.epoch, open: [...state.open.values()], background: [...state.background.values()] }));
      } catch (e) { log(`writing the open requests of ${key}: ${e.message}`); }
    };

    /* Moves the oldest whole turns into the history until the log is under three quarters of maxBytes. */
    function trim() {
      if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* closed */ } fd = null; }
      const f = files();
      const lines = readLines(f.events) || [];
      let cut = -1;
      let left = size;
      let sum = 0;
      for (let i = 0; i < lines.length - 1; i++) {
        sum += JSON.stringify(lines[i]).length + 1;
        if (lines[i].e && lines[i].e.type === 'turnEnd') { cut = i; left = size - sum; if (left <= maxBytes * 0.75) break; }
      }
      if (cut < 0) { openLog(); return; }
      const moved = lines.slice(0, cut + 1);
      fs.appendFileSync(f.history, moved.map((l) => `${JSON.stringify({ s: l.s, e: l.e })}\n`).join(''), { mode: 0o600 });
      const rest = lines.slice(cut + 1).map((l) => `${JSON.stringify(l)}\n`).join('');
      writeAtomic(f.events, rest);
      size = Buffer.byteLength(rest);
      log(`moved ${moved.length} events of ${key} into its history (the log keeps ${Math.round(size / 1024)} KB)`);
      openLog();
    }

    return {
      get epoch() { return meta.epoch; },
      get bytes() { return size; },
      /* Writes event `ev`, numbered `seq`, before any window gets it. */
      append(seq, ev) {
        if (closed) return;
        try {
          openLog();
          const line = `${JSON.stringify({ s: seq, e: ev })}\n`;
          fs.writeSync(fd, line);
          size += Buffer.byteLength(line);
          if (foldPending(state, ev, meta.engine)) writePending();
          if (size > maxBytes && ev && ev.type === 'turnEnd') trim();
        } catch (e) { log(`writing an event of ${key}: ${e.message}`); }
      },
      /* Notes a message a window sent; the host answers it once only, also after a restart. */
      noteOp(op) {
        if (closed || !op) return;
        kept.push(String(op));
        while (kept.length > OPS_KEPT) kept.shift();
        try { writeAtomic(path.join(folder, 'ops.json'), JSON.stringify({ ops: kept })); } catch (e) { log(`writing the messages of ${key}: ${e.message}`); }
      },
      hasOp: (op) => kept.includes(String(op)),
      /* The open requests and running background commands, as events. */
      pending: () => ({ open: [...state.open.values()], background: [...state.background.values()] }),
      close() { closed = true; if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* closed */ } fd = null; } },
      /* Removes the folder: the conversation is no longer open in any host. */
      remove() { this.close(); try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* left for the next host */ } },
    };
  }

  return {
    folderOf,
    /*
     * Starts the files of a conversation opened with `base` as its history, under `epoch`; the folder's earlier
     * files go. Returns its writer.
     */
    start(key, { engine, id, cwd, epoch, base = [] }) {
      const folder = folderOf(key);
      try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* none */ }
      privateDir(folder);
      const meta = { format: FORMAT, key, engine, id: String(id), epoch, cwd: String(cwd || ''), at: Date.now() };
      try {
        fs.writeFileSync(path.join(folder, `history-${safeEpoch(epoch)}.jsonl`), base.map((e) => `${JSON.stringify({ e })}\n`).join(''), { mode: 0o600 });
        fs.writeFileSync(path.join(folder, `events-${safeEpoch(epoch)}.jsonl`), '', { mode: 0o600 });
        writeAtomic(path.join(folder, 'meta.json'), JSON.stringify(meta));
      } catch (e) { log(`starting the files of ${key}: ${e.message}`); }
      const pending = { open: new Map(), background: new Map() };
      for (const ev of base) foldPending(pending, ev, engine);
      return writer(key, meta, { pending });
    },

    /*
     * The conversation kept in `folder` (a name in dir): { meta, base, start, events: [{ seq, ev }], ops, writer() },
     * `base` the history (its trimmed part included), `start` the seq before the first logged event; or null when the
     * files do not agree. With `cutAt` (a turnId) the log is cut before the last turnStart of that turn and the
     * conversation goes on under `epoch` (a new one): its windows read it again whole.
     */
    load(folder, { cutAt = '', epoch = '' } = {}) {
      const at = path.join(dir, folder);
      const meta = readJson(path.join(at, 'meta.json'));
      if (!meta || meta.format !== FORMAT || !meta.key || !meta.epoch) return null;
      const hist = readLines(path.join(at, `history-${safeEpoch(meta.epoch)}.jsonl`));
      const logged = readLines(path.join(at, `events-${safeEpoch(meta.epoch)}.jsonl`));
      if (!hist || !logged) return null;
      const base = hist.map((l) => l.e).filter((e) => e && typeof e === 'object');
      const lastTrimmed = hist.reduce((m, l) => (Number(l.s) > m ? Number(l.s) : m), 0);
      const events = logged.filter((l) => Number(l.s) > lastTrimmed).map((l) => ({ seq: Number(l.s), ev: l.e }));
      for (let i = 1; i < events.length; i++) if (events[i].seq !== events[i - 1].seq + 1) return null;
      if (events.length && lastTrimmed && events[0].seq !== lastTrimmed + 1) return null;
      let kept = events;
      let m = meta;
      if (cutAt) {
        let i = events.length - 1;
        while (i >= 0 && !(events[i].ev && events[i].ev.type === 'turnStart' && events[i].ev.turnId === cutAt)) i -= 1;
        if (i >= 0) kept = events.slice(0, i);
        m = { ...meta, epoch: epoch || `${meta.epoch}.r` };
        try {
          fs.renameSync(path.join(at, `history-${safeEpoch(meta.epoch)}.jsonl`), path.join(at, `history-${safeEpoch(m.epoch)}.jsonl`));
          writeAtomic(path.join(at, `events-${safeEpoch(m.epoch)}.jsonl`), kept.map((x) => `${JSON.stringify({ s: x.seq, e: x.ev })}\n`).join(''));
          try { fs.unlinkSync(path.join(at, `events-${safeEpoch(meta.epoch)}.jsonl`)); } catch (_) { /* gone */ }
          writeAtomic(path.join(at, 'meta.json'), JSON.stringify(m));
        } catch (e) { log(`starting ${meta.key} again from the turn it runs: ${e.message}`); return null; }
      }
      /* The seq before the first event kept: where a cut log goes on from, or the last trimmed one. */
      const start = events.length ? events[0].seq - 1 : lastTrimmed;
      const pending = { open: new Map(), background: new Map() };
      for (const ev of base) foldPending(pending, ev, m.engine);
      for (const x of kept) foldPending(pending, x.ev, m.engine);
      const opsFile = readJson(path.join(at, 'ops.json'));
      const ops = opsFile && Array.isArray(opsFile.ops) ? opsFile.ops.map(String) : [];
      let bytes = 0;
      try { bytes = fs.statSync(path.join(at, `events-${safeEpoch(m.epoch)}.jsonl`)).size; } catch (_) { bytes = 0; }
      return { meta: m, base, start, events: kept, ops, writer: () => writer(m.key, m, { bytes, pending, ops }) };
    },

    /* The folders kept, by name. */
    list() {
      try { return fs.readdirSync(dir).filter((n) => /^[0-9a-f]{16}$/.test(n)); } catch (_) { return []; }
    },
    remove(folder) { try { fs.rmSync(path.join(dir, folder), { recursive: true, force: true }); } catch (_) { /* left */ } },
  };
}

module.exports = { createJournal, foldPending, requestsOutliveTurns, MAX_BYTES };
