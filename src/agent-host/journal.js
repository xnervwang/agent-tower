// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host keeps on disk of each conversation it has open, so that a host started after it (after a
 * crash, an upgrade or a restart) takes the conversation on with the same numbers. One folder per conversation,
 * run/<host>/conversations/<hash of "<engine>:<id>">/ (0700, files 0600):
 *
 *   meta.json              { format, key, engine, id, epoch, cwd, at, writer?, handedOver? }: `writer` the stamp of
 *                          the host that writes the folder (setWriter(), as runners.js stamps a checkpoint), and
 *                          `handedOver` set once that host let go of the conversation for the next host (handOver())
 *   history-<epoch>.jsonl  the events the conversation had when the host opened it, one per line ({ e }), then the
 *                          events trimmed off the log ({ s, e })
 *   events-<epoch>.jsonl   one line per event since then, { s: seq, e: event }, written before any window gets it
 *   pending.json           { epoch, open: [event], background: [event] }: the permission requests and questions still
 *                          open, and the background commands still running, as their events
 *   ops.json               { ops: [op] }: the operation ids of the messages windows sent (host.js send), newest last
 *
 * Seq numbers run on from 1 within an epoch. When the log passes maxBytes (32 MB) the oldest whole turns (up to a
 * turnEnd) move into the history file, so that the newest turn always stays in the log. A host that finds a folder
 * reads it with load(); a folder whose files do not agree (a seq missing, an epoch with no history) is not taken. A host
 * that takes a folder on (load()'s writer()) writes its own stamp into meta.json, so that the folder names the host
 * that writes it now.
 *
 * The host's ring of a conversation (ring.js) keeps only its newest events once it holds more than its limit, and
 * reads the rest back from these files (a writer's earlier()): the history and the events after a number, up to
 * another, each as it came. A writer also says how large the history is (baseBytes), as the ring counts it.
 *
 * A conversation a host relays from an earlier host that still runs it (relay.js) keeps no folder: that host writes
 * the conversation's own, and memory() gives a writer of the same calls that keeps the open requests and the
 * operation ids in memory only.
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

/* Whether request event `ev` (a permission or a question) of a conversation of `engine` outlives the turn it came in:
   any of such an engine's, and a Codex sub-agent's (`ev.subagent`, which the engine names), which belongs to the
   sub-agent's own thread and turn, as on Codex's page: the end of the parent's turn leaves it open, and the engine says
   when it ends. */
const requestOutlivesTurn = (engine, ev) => requestsOutliveTurns(engine)
  || (String(engine || '') === 'codex' && !!ev && !!ev.subagent && typeof ev.subagent.childId === 'string' && !!ev.subagent.childId);

/* The open requests and running background commands after `events`, folded into `into` ({ open, background } maps), for
   a conversation of `engine`. */
function foldPending(into, ev, engine) {
  if (!ev || typeof ev !== 'object') return false;
  if (ev.type === 'permission' || (ev.type === 'question' && !ev.settled)) { into.open.set(String(ev.requestId), ev); return true; }
  if (ev.type === 'permissionSettled' || ev.type === 'questionSettled') return into.open.delete(String(ev.requestId));
  if (ev.type === 'turnEnd') {
    let had = false;
    for (const [id, req] of [...into.open]) if (!requestOutlivesTurn(engine, req)) { into.open.delete(id); had = true; }
    return had;
  }
  if (ev.type === 'background' && ev.id) {
    if (ev.status === 'running') { into.background.set(String(ev.id), ev); return true; }
    return into.background.delete(String(ev.id));
  }
  return false;
}

/* The value of each line of `file`, up to one that does not parse; null when the file cannot be read. With `more`
   ({ sizes: [], spans: [] }), each line read also gives what eventSize() reads off it (more.sizeOf(), when given, in
   its place) and where it is in the file ([start, end] in bytes, its newline after `end`), and `more.buf` holds the
   file. */
function readLines(file, more = null) {
  let buf;
  try { buf = fs.readFileSync(file); } catch (_) { return null; }
  const out = [];
  const sizer = more && typeof more.sizeOf === 'function' ? more.sizeOf : eventSize;
  for (let from = 0; from < buf.length;) {
    const nl = buf.indexOf(10, from);
    const start = from;
    const end = nl < 0 ? buf.length : nl;
    from = end + 1;
    const line = buf.toString('utf8', start, end);
    if (!line.trim()) continue;
    let v;
    try { v = JSON.parse(line); } catch (_) { /* a line cut by a crash: the ones before it stand */ break; }
    out.push(v);
    if (more) { more.sizes.push(sizer(v, line)); more.spans.push([start, end]); }
  }
  if (more) more.buf = buf;
  return out;
}

const NL = Buffer.from('\n');
/* The log lines of `events` ([{ seq, ev, size }]) as append() writes them: each one whose line `spans` gives in `buf`
   as it is there, the others written anew. A turn told again keeps its log up to that turn this way, without
   serializing every event before it again (load() cutAt). */
function linesOf(events, spans, buf) {
  const parts = [];
  let run = null;
  events.forEach((x, i) => {
    const at = spans[i];
    if (at && x.size !== undefined) {
      if (run && run[1] + 1 === at[0]) run[1] = at[1];
      else { if (run) parts.push(buf.subarray(run[0], run[1]), NL); run = [at[0], at[1]]; }
      return;
    }
    if (run) { parts.push(buf.subarray(run[0], run[1]), NL); run = null; }
    parts.push(Buffer.from(`${JSON.stringify({ s: x.seq, e: x.ev })}\n`));
  });
  if (run) parts.push(buf.subarray(run[0], run[1]), NL);
  return Buffer.concat(parts);
}

/* The length of the event's JSON in a log line {"s":<seq>,"e":<event>} as append() writes it, which is what a ring
   counts the event as (ring.js push), read off the line so that the event is not serialized again; undefined for a line
   not of that form. */
function eventSize(v, line) {
  if (!v || typeof v !== 'object' || !Number.isSafeInteger(v.s) || !Object.prototype.hasOwnProperty.call(v, 'e')) return undefined;
  const head = `{"s":${v.s},"e":`;
  return line.startsWith(head) && line.endsWith('}') && Object.keys(v).length === 2 ? line.length - head.length - 1 : undefined;
}
/* The same for a line of the history file: one of the history ({"e":<event>}) or one trimmed off the log. */
function historySize(v, line) {
  if (v && typeof v === 'object' && Object.keys(v).length === 1 && Object.prototype.hasOwnProperty.call(v, 'e') && line.startsWith('{"e":') && line.endsWith('}')) return line.length - 6;
  return eventSize(v, line);
}

/* deps: dir (run/<host>/conversations), maxBytes, log. */
function createJournal({ dir, maxBytes = MAX_BYTES, log = () => {} }) {
  const folderOf = (key) => path.join(dir, hashOf(key));

  /* One conversation's files, written as it goes. `baseBytes`, the size of its history as a ring counts it; `lost`, set
     when the history could not be written, so that none is read back. */
  function writer(key, meta, { bytes = 0, pending = null, ops = [], baseBytes, lost = false } = {}) {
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
      get baseBytes() { return baseBytes; },
      /* Whether the history could not be written, so that none can be read back. */
      get lost() { return lost; },
      /* What the files hold before the ring's entries (ring.js older): { base, events }, `base` the history and any
         event numbered up to `from`, `events` [{ seq, ev }] numbered from `from` + 1 to `upTo`, each as it was
         written; null, logged, when the files cannot be read or one of those numbers is missing. */
      earlier(from, upTo) {
        const f = files();
        const hist = lost ? null : readLines(f.history);
        const logged = lost ? null : readLines(f.events);
        if (!hist || !logged) { log(`reading the earlier events of ${key} back: ${lost ? 'its history was not written' : 'its journal cannot be read'}`); return null; }
        const base = [];
        const events = [];
        let want = Number(from) + 1;
        for (const l of [...hist, ...logged]) {
          if (!l || typeof l !== 'object') continue;
          if (!Object.prototype.hasOwnProperty.call(l, 's') || Number(l.s) <= from) { if (l.e && typeof l.e === 'object') base.push(l.e); continue; }
          const s = Number(l.s);
          if (s > upTo || s < want) continue;
          if (s > want) break;
          events.push({ seq: s, ev: l.e });
          want += 1;
        }
        if (want !== Number(upTo) + 1) { log(`reading the earlier events of ${key} back: its journal has no event ${want}`); return null; }
        return { base, events };
      },
      /* Writes event `ev`, numbered `seq`, before any window gets it; `json`, when given, is JSON.stringify(ev), which
         the host has worked out already (host.js onEvent). */
      append(seq, ev, json) {
        if (closed) return;
        try {
          openLog();
          const line = typeof json === 'string' && json && Number.isSafeInteger(seq) ? `{"s":${seq},"e":${json}}\n` : `${JSON.stringify({ s: seq, e: ev })}\n`;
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
      /* The operation ids noted, oldest first. */
      ops: () => kept.slice(),
      /* The open requests and running background commands, as events. */
      pending: () => ({ open: [...state.open.values()], background: [...state.background.values()] }),
      close() { closed = true; if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* closed */ } fd = null; } },
      /* Notes that this host lets go of the conversation for the next host, which may remove the folder when it does not
         take the conversation on, whether this host still runs or not. */
      handOver() {
        if (closed || !meta.writer || meta.handedOver === true || !fs.existsSync(folder)) return;
        meta = { ...meta, handedOver: true };
        try { writeAtomic(path.join(folder, 'meta.json'), JSON.stringify(meta)); } catch (e) { log(`noting that ${key} was handed over: ${e.message}`); }
      },
      /* Removes the folder: the conversation is no longer open in any host. */
      remove() { this.close(); try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* left for the next host */ } },
    };
  }

  /* The stamp each meta.json written from now on carries (setWriter()), null until it is set. */
  let stamp = null;
  /* `meta` as this host writes it: with its stamp, and not handed over. */
  const stamped = (meta) => {
    const { writer: _w, handedOver: _h, ...rest } = meta;
    return stamp ? { ...rest, writer: stamp } : rest;
  };

  return {
    folderOf,
    /* The stamp of this host (runners.js setWriter()), which the folders it writes carry. */
    setWriter(s) { stamp = s && typeof s === 'object' ? { ...s } : null; },
    /*
     * Starts the files of a conversation opened with `base` as its history, under `epoch`; the folder's earlier
     * files go. Returns its writer.
     */
    start(key, { engine, id, cwd, epoch, base = [] }) {
      const folder = folderOf(key);
      try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* none */ }
      privateDir(folder);
      const meta = stamped({ format: FORMAT, key, engine, id: String(id), epoch, cwd: String(cwd || ''), at: Date.now() });
      /* Each line is {"e":<event>} and its newline: the event's JSON and seven characters more. */
      let baseBytes;
      let lost = false;
      try {
        const lines = base.map((e) => `${JSON.stringify({ e })}\n`).join('');
        baseBytes = lines.length - 7 * base.length;
        fs.writeFileSync(path.join(folder, `history-${safeEpoch(epoch)}.jsonl`), lines, { mode: 0o600 });
        fs.writeFileSync(path.join(folder, `events-${safeEpoch(epoch)}.jsonl`), '', { mode: 0o600 });
        writeAtomic(path.join(folder, 'meta.json'), JSON.stringify(meta));
      } catch (e) { lost = true; baseBytes = undefined; log(`starting the files of ${key}: ${e.message}`); }
      const pending = { open: new Map(), background: new Map() };
      for (const ev of base) foldPending(pending, ev, engine);
      return writer(key, meta, { pending, baseBytes, lost });
    },

    /*
     * The conversation kept in `folder` (a name in dir): { meta, base, start, events: [{ seq, ev, size }], ops, writer() },
     * `base` the history (its trimmed part included), `start` the seq before the first logged event, `size` the length
     * of the event's JSON as its line gives it (undefined when the line does not say); or null when the
     * files do not agree. With `cutAt` (a turnId) the log is cut before the last turnStart of that turn and the
     * conversation goes on under `epoch` (a new one): its windows read it again whole. With `cutAfter` ({ epoch, seq },
     * where an engine's checkpoint says the log stood when it was written: host.js markOf()) the events after that seq
     * are cut, and the conversation goes on under `epoch` (a new one), `cut` true; when the log ends there it stays as it
     * is, under its epoch; when the mark is of another epoch, before the events still logged, or past the last one, the log
     * stays as it is and `unplaced` is true.
     */
    load(folder, { cutAt = '', cutAfter = null, epoch = '' } = {}) {
      const at = path.join(dir, folder);
      const meta = readJson(path.join(at, 'meta.json'));
      if (!meta || meta.format !== FORMAT || !meta.key || !meta.epoch) return null;
      const histMore = { sizes: [], spans: [], buf: null, sizeOf: historySize };
      const hist = readLines(path.join(at, `history-${safeEpoch(meta.epoch)}.jsonl`), histMore);
      histMore.buf = null;
      const more = { sizes: [], spans: [], buf: null };
      const logged = readLines(path.join(at, `events-${safeEpoch(meta.epoch)}.jsonl`), more);
      if (!hist || !logged) return null;
      const base = hist.map((l) => l.e).filter((e) => e && typeof e === 'object');
      /* The history's size as a ring counts it, read off its lines; unknown when a line is not in a form append() or
         start() writes. */
      const baseBytes = histMore.sizes.every((n) => Number.isSafeInteger(n)) ? histMore.sizes.reduce((n, x) => n + x, 0) : undefined;
      const lastTrimmed = hist.reduce((m, l) => (Number(l.s) > m ? Number(l.s) : m), 0);
      const events = [];
      const spans = [];
      logged.forEach((l, i) => { if (Number(l.s) > lastTrimmed) { events.push({ seq: Number(l.s), ev: l.e, size: more.sizes[i] }); spans.push(more.spans[i]); } });
      for (let i = 1; i < events.length; i++) if (events[i].seq !== events[i - 1].seq + 1) return null;
      if (events.length && lastTrimmed && events[0].seq !== lastTrimmed + 1) return null;
      let kept = events;
      let m = meta;
      /* The seq before the first event logged, and the last one. */
      const first = events.length ? events[0].seq - 1 : lastTrimmed;
      const last = events.length ? events[events.length - 1].seq : lastTrimmed;
      let unplaced = false;
      let cut = false;
      if (cutAfter && !cutAt) {
        const at = Number(cutAfter.seq);
        if (String(cutAfter.epoch || '') !== String(meta.epoch) || !Number.isSafeInteger(at) || at < first || at > last) unplaced = true;
        else if (at < last) { kept = events.filter((x) => x.seq <= at); cut = true; }
      }
      if (cutAt || cut) {
        if (cutAt) {
          let i = events.length - 1;
          while (i >= 0 && !(events[i].ev && events[i].ev.type === 'turnStart' && events[i].ev.turnId === cutAt)) i -= 1;
          if (i >= 0) kept = events.slice(0, i);
        }
        m = { ...meta, epoch: epoch || `${meta.epoch}.r` };
        try {
          fs.renameSync(path.join(at, `history-${safeEpoch(meta.epoch)}.jsonl`), path.join(at, `history-${safeEpoch(m.epoch)}.jsonl`));
          writeAtomic(path.join(at, `events-${safeEpoch(m.epoch)}.jsonl`), linesOf(kept, spans, more.buf));
          try { fs.unlinkSync(path.join(at, `events-${safeEpoch(meta.epoch)}.jsonl`)); } catch (_) { /* gone */ }
          writeAtomic(path.join(at, 'meta.json'), JSON.stringify(m));
        } catch (e) { log(`starting ${meta.key} again ${cut ? 'from where its program was checkpointed' : 'from the turn it runs'}: ${e.message}`); return null; }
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
      /* Taken on: the folder names this host from now on. */
      const take = () => {
        const own = stamped(m);
        if (own.writer || m.writer || m.handedOver) { try { writeAtomic(path.join(at, 'meta.json'), JSON.stringify(own)); } catch (e) { log(`noting that this host has ${m.key}: ${e.message}`); } }
        return writer(own.key, own, { bytes, pending, ops, baseBytes });
      };
      return { meta: m, base, start, events: kept, ops, writer: take, ...(cut ? { cut: true } : {}), ...(unplaced ? { unplaced: true } : {}) };
    },

    /* A writer that writes nothing to disk, for a conversation relayed from an earlier host (relay.js). */
    memory({ engine, epoch, base = [] }) {
      const state = { open: new Map(), background: new Map() };
      for (const ev of base) foldPending(state, ev, engine);
      const kept = [];
      let closed = false;
      return {
        get epoch() { return epoch; },
        get bytes() { return 0; },
        append(seq, ev) { if (!closed) foldPending(state, ev, engine); },
        noteOp(op) { if (closed || !op) return; kept.push(String(op)); while (kept.length > OPS_KEPT) kept.shift(); },
        hasOp: (op) => kept.includes(String(op)),
        ops: () => kept.slice(),
        pending: () => ({ open: [...state.open.values()], background: [...state.background.values()] }),
        close() { closed = true; },
        handOver() {},
        remove() { closed = true; },
      };
    },

    /* The folders kept, by name. */
    list() {
      try { return fs.readdirSync(dir).filter((n) => /^[0-9a-f]{16}$/.test(n)); } catch (_) { return []; }
    },
    remove(folder) { try { fs.rmSync(path.join(dir, folder), { recursive: true, force: true }); } catch (_) { /* left */ } },
  };
}

module.exports = { createJournal, foldPending, requestsOutliveTurns, requestOutlivesTurn, MAX_BYTES };
