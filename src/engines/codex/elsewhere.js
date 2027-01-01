// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations open in another process (src/engines/codex/holders.js), the Codex engine's part kept in a file of its
 * own (src/engines/codex/features.js):
 *
 *   host record        this window's record in <engine folder>/hosts/<machine>: the conversations open here, the
 *                      ones closed here in the last minutes, and `stopping` once the engine is disposed, so that
 *                      another window can tell this one is letting a conversation go rather than keeping it open.
 *                      Written each time a conversation opens or closes here, with the pids of this window's
 *                      app-servers, and once a record is there, again every RECORD_BEAT_MS while the engine runs, so
 *                      that where there is no /proc one not written for longer is known to be of a window that has
 *                      gone, whichever process has its id by then (holders.js). Another machine's records are left
 *                      alone: machines that share a home folder share the engine folder, and its process ids mean
 *                      nothing here.
 *                      A beat more than BEAT_LATE_MS late, whether the beat itself or a reader of the records finds it
 *                      so, tells this window it was not running meanwhile: the machine slept or the process was
 *                      stopped. The other windows slept as long and may not have had their beat yet, so this window's
 *                      record is written again first, and until a beat has passed since, every reading of the other
 *                      windows' records here judges them by their extension host's id alone (holders.js recordRuns
 *                      `waking`; waking() below, which the engine's own readings ask too).
 *                      When the engine starts, the records of this machine's extension hosts that have gone are
 *                      removed once their app-servers have gone too. Where there is no lock list such a record is the
 *                      only sign that the app-server of the window before a reload still holds a conversation for a
 *                      moment, so one whose app-server still runs, or a record that names none, is kept for LET_GO_MS
 *                      (ctx.goneRecordMs) and removed then if its extension host is still gone; while this window has
 *                      just woken, it is looked at again a beat later. A window that starts as the machine wakes has no
 *                      beat of its own to go by, and judges the others' records by age before their beats come.
 *   held(id, holder)   called by the engine when it does not open `id` because another process holds it. The id is
 *                      watched, and once nothing else holds it, onDidChangeSessions gets { sessionId: id, released:
 *                      true }, for a tab showing it to open it now. Watched every 2 seconds for the first 2 minutes,
 *                      then every 15, for at most 8 hours, and at once when Codex removes or makes its lock file.
 *                      When this machine's lock list names the holder (off Linux, where there is no lock list, a host
 *                      record does), the conversation is released once that window has let it go for the minute Codex
 *                      keeps the lock. An unnamed holder, such as Codex's own panel off Linux or a process on another
 *                      machine sharing CODEX_HOME, is tracked through the conversation's lock file, which Codex removes
 *                      when it lets the conversation go: a lock file seen on one check and gone on a later one means the
 *                      conversation was released. Codex keeps the file open for as long as it holds the conversation, so
 *                      on Windows, where a file can be opened so as to share it with no other process (fileOpen), a lock
 *                      file no process has open is one its holder left behind as it ended without removing it (it
 *                      crashed or was killed): the conversation is released then too. With an unnamed holder and no lock
 *                      file on the first check, the conversation cannot be followed and is not watched.
 *                      While the conversation is held, the holder writes its rollout as turns run. Each check that
 *                      finds the rollout's size or time changed fires onDidChangeSessions { sessionId: id }, so that a
 *                      tab showing its history reads it again. The rollout's path comes from Codex, read quietly (no
 *                      app-server is started or kept for it).
 *   listed rows        each listed conversation another process holds gets `elsewhere`, a list of places { kind, label,
 *                      detail, running } (docs/protocol.md Session), one for each process that holds it, PLACES_MAX at
 *                      most, with `processes` and `procs` as Claude Code's engine gives them (processesOf). A holder
 *                      letting go is left out. `running` is whether a turn runs there: always for `codex exec`, which
 *                      holds a conversation only while it runs one; for another holder, whether the conversation's
 *                      newest turn has no end yet, as Codex reads it from the rollout the holder writes (it reports the
 *                      conversation itself as notLoaded). While a turn runs there the row's status is 'working', unless
 *                      it is 'waiting' for an approval asked there (waiting-marks.js). While the list has been read in
 *                      the last 10 minutes, the holders of its conversations and whether their turns run are read again
 *                      every 15 seconds, and onDidChangeSessions gets { sessionId } for each that changed; and a lock
 *                      Codex takes or lets go of (it makes the conversation's file in thread-writer-locks/ when it
 *                      takes the lock and removes it when it lets go) is told at once, so that a row whose conversation
 *                      another process has just opened is marked before it is clicked. The rows a listing gives again
 *                      with no app-server read get their places the same way (keptRows), and are watched from then on,
 *                      so that a row is marked while no Codex program runs for this window.
 *   describeDeletion(ids, { planDir })   engine method, Promise of [{ sessionId, what, scratch }]: what deleting each
 *                      removes, for the confirmation: the rollout and how many sub-agent conversations,
 *                      with their size on disk, or that Codex has none (one sent no message, which Codex never writes
 *                      down), the work plan and the wake-up in `planDir` when the caller, which removes those, gives it,
 *                      the long pastes it was sent (pasted.js), and a word when it or a sub-agent is open elsewhere and
 *                      so cannot be deleted now. `scratch` names the work plan plugin's scratch folders of it and its
 *                      sub-agents, which hold the text documents it was sent (documents.js): Agent Tower lists them and
 *                      removes them itself, as deleteSession(id, { keepScratch: true }) leaves them.
 *   stoppedPlaces()    not part of the engine: the places of the rows a window gives again while the user has the
 *                      conversation host stopped, and no engine runs to give them (below).
 *
 * ctx, besides what the engine reads: watchMs (in place of the 2-second watch), listScanMs (in place of 15 seconds),
 * snapshotMs (in place of SNAPSHOT_MS: how long the lock list read for one listing is reused by the listings after it),
 * goneRecordMs (in place of LET_GO_MS for the records kept after a reload), recordBeatMs (in place of RECORD_BEAT_MS),
 * now() (in place of Date.now() for the host records and for when this window woke), fileOpen(file) (in place of
 * fileOpen() below).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./holders');
const { pastesOf } = require('./pasted');
const { scratchFoldersOf } = require('./temporary');

const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WATCH_FAST_MS = 2000;
const FAST_FOR_MS = 120000;
const WATCH_SLOW_MS = 15000;
const WATCH_FOR_MS = 8 * 3600 * 1000;
/* The lock list read for one listing serves every row of it. The listed rows are looked at again every LIST_SCAN_MS,
   from the lock list of the reading the machine's windows share (background.js). */
const SNAPSHOT_MS = 1000;
const LIST_SCAN_MS = 12000;
const LIST_IDLE_MS = 10 * 60 * 1000;
/* The lock files that change within this time are told together. */
const LOCK_SETTLE_MS = 150;
/* How long after the lock folder could not be watched (not made yet, in a new CODEX_HOME) it is tried again. */
const WATCH_RETRY_MS = 10000;
/* How late this window's beat may come and still count as on time. A busy process runs a timer a little late; one later
   than this was most likely not running, and taking it so costs only a beat before a window that has gone is told. */
const BEAT_LATE_MS = 5000;
/* How long to wait before asking Codex again for a held conversation's rollout path when it gave none. */
const PATH_AGAIN_MS = 10000;
/* What thread/read answers for a conversation Codex has no record of: one of its own app-server's, or of another. */
const NOT_KEPT = /no rollout found|thread not loaded/i;
/* The protocol's limit on the places of one row (docs/protocol.md, Limits). */
const PLACES_MAX = 8;
/* The states Codex gives the newest turn of a conversation another process runs while that turn has not ended. */
const UNENDED = Object.freeze(['inProgress', 'interrupted']);

/*
 * The `processes` and `procs` fields of a listed row: how many processes have the conversation open, when that is more
 * than one, and each of them, oldest first, with its pid, its start, its place and, for another VS Code window's
 * process, that window's extension host. `hs` are the holders (holders.js holdersOfThread, each with a place). Codex's
 * writer lock is exclusive, so no app-server of this window has a conversation open while another process holds it, and
 * only the holders count. A holder named only by a host record has no Codex process of its own: it is counted but not
 * listed. A process of Codex's panel keeps `extensionHost` (holders.js forWindow).
 */
function processesOf(hs) {
  const procs = hs.filter((h) => !h.record && h.pid > 0).slice(0, PLACES_MAX).map((h) => ({
    pid: h.pid, startedAt: h.startedAt > 0 ? h.startedAt : 0, kind: h.place.kind, label: h.place.label,
    ...(h.place.kind === 'vscode' && h.host > 0 ? { host: h.host } : {}),
    ...('extensionHost' in h.place ? { extensionHost: h.place.extensionHost } : {}),
  })).sort((a, b) => (a.startedAt || Infinity) - (b.startedAt || Infinity) || a.pid - b.pid);
  return { ...(hs.length > 1 ? { processes: Math.min(hs.length, 99) } : {}), ...(procs.length ? { procs } : {}) };
}
/* A row's places as one string to compare: each one's process, label and whether a turn runs there. */
const signOf = (hs, runs) => hs.map((h) => `${h.pid}:${h.place.label}|${h.kind === 'exec' || runs}`).join('\n');

/* libuv's flag for opening a file shared with no other process, which Node names no constant for (UV_FS_O_EXLOCK, on
   Windows only). */
const SHARE_NONE = 0x10000000;
/* Whether a process has `file` open: true, false, or null where this system cannot tell or the file cannot be read.
   Only Windows tells, by refusing (EBUSY) to open it shared with no one while another process has it open. The file is
   closed again at once: a Codex process that opens it in that moment is refused, and reports that it could not open the
   lock file. */
function fileOpen(file, platform = process.platform) {
  if (platform !== 'win32') return null;
  let fd;
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | SHARE_NONE); } catch (e) { return e && e.code === 'EBUSY' ? true : null; }
  try { fs.closeSync(fd); } catch (_) { /* closed */ }
  return false;
}

/* A no-break space before the unit: VS Code's confirmation wraps its detail at spaces. */
const sizeText = (bytes) => (bytes < 1024 ? `${bytes}\u00a0B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 102.4) / 10}\u00a0KB` : `${Math.round(bytes / 104857.6) / 10}\u00a0MB`);

function create(api) {
  const { ctx, log } = api;
  const proc = ctx.proc || '/proc';
  const hostPid = Number(ctx.hostPid) || process.pid;
  /* The folder of the host records, in the engine's own folder for the whole machine (index.js). */
  const hosts = (ctx.dataDir || ctx.storageDir) ? path.join(ctx.dataDir || ctx.storageDir, H.HOSTS_DIR) : '';
  const sees = () => { try { return fs.existsSync(path.join(proc, 'locks')); } catch (_) { return false; } };
  const clock = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
  const beatMs = Number.isFinite(ctx.recordBeatMs) ? ctx.recordBeatMs : H.RECORD_BEAT_MS;
  const openNow = typeof ctx.fileOpen === 'function' ? ctx.fileOpen : fileOpen;
  /* Whether the window of record `rec` runs: from /proc where there is one, its extension host started by the time it
     last wrote the record, else as holders.js recordRuns() says, by its extension host's id alone while this window has
     just woken (`waking`). */
  const hostRuns = (rec, waking = false) => (sees() ? H.hostAlive(rec.pid, { proc, since: rec.at }) : H.recordRuns(rec, ctx.alive || H.pidAlive, clock(), { waking }));
  /* Whether a process runs, any process: from /proc where there is one, there and not a zombie. */
  const running = (pid) => {
    if (!sees()) return (ctx.alive || H.pidAlive)(pid);
    try { const st = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'utf8'); return !/^[ZXx]$/.test(st.slice(st.lastIndexOf(')') + 2).split(' ')[0]); } catch (_) { return false; }
  };
  /* What holders.js holderOfThread() is told: the records judged by their ids alone while this window has just woken. */
  const optsFor = (s, extra = {}) => ({ codexHome: api.codexHomeOf(s || (api.ownServers()[0] || null)), proc, hostPid, hosts, home: ctx.home,
    alive: ctx.alive || H.pidAlive, exclude: api.ownServers().map((o) => o.pid).concat(s && s.pid ? [s.pid] : []), now: clock(), waking: waking(), ...extra });
  let stopped = false;

  /* ── this window's host record ── */
  const openHere = new Set();
  const closedHere = {};
  let stopping = false;
  let recorded = false;
  const writeRecord = () => {
    if (!hosts) return;
    const servers = (typeof api.serverPids === 'function' ? api.serverPids() : typeof api.ownServers === 'function' ? api.ownServers().map((o) => o.pid) : []).map(Number).filter((p) => p > 0);
    if (!H.writeHostRecord(hosts, { pid: hostPid, open: [...openHere], closed: closedHere, stopping, servers }, { now: clock() })) log(`the host record in ${hosts} could not be written`);
    else recorded = true;
  };
  /* The beat: the record written again while the engine runs, once there is one, also when another window has removed it
     as one that took it for a window that has gone; and when this window last beat, and last woke. A window just started
     has not slept. */
  let beatAt = clock();
  let wokeAt = -Infinity;
  const overdue = (now) => now - beatAt > beatMs + BEAT_LATE_MS;
  function beat() {
    const now = clock();
    if (overdue(now)) wokeAt = now;
    beatAt = now;
    if (recorded && !stopped) writeRecord();
  }
  /* Whether this window has just woken, for each reading of another window's record: a reader that finds the beat
     overdue beats first. True until a beat has passed since: every other window's beat, due within a beat of the moment
     the machine woke, has come by then. */
  function waking() {
    if (!hosts) return false;
    if (overdue(clock())) beat();
    return clock() - wokeAt < beatMs;
  }
  /* The records of windows gone before this one started: dropped now once their app-servers have gone, the rest when
     Codex has let go of what those app-servers held. */
  const kept = new Set();
  for (const rec of H.readHostRecords(hosts)) {
    if (rec.pid === hostPid || hostRuns(rec, waking())) continue;
    if (rec.servers && !rec.servers.some(running)) H.dropHostRecord(hosts, rec.pid);
    else kept.add(rec.pid);
  }
  let keptTimer = null;
  const keepFor = (ms) => {
    keptTimer = setTimeout(sweepKept, ms);
    if (keptTimer.unref) keptTimer.unref();
  };
  function sweepKept() {
    keptTimer = null;
    if (stopped) return;
    const woke = waking();
    for (const pid of kept) { const rec = H.readHostRecord(hosts, pid); if (rec && !hostRuns(rec, woke)) H.dropHostRecord(hosts, pid); }
    if (!woke) return;
    log('this window has just woken: the records of windows gone before it started are looked at again in a beat');
    keepFor(beatMs);
  }
  if (kept.size) keepFor(Number.isFinite(ctx.goneRecordMs) ? ctx.goneRecordMs : H.LET_GO_MS);
  H.dropFlatRecords(hosts);
  if (hosts && H.readHostRecord(hosts, hostPid)) writeRecord();
  let beatTimer = hosts ? setInterval(beat, beatMs) : null;
  if (beatTimer && beatTimer.unref) beatTimer.unref();

  /* ── watching conversations held elsewhere ── */
  const watched = new Map();
  let watchTimer = null;
  const watchAgain = () => {
    if (watchTimer || !watched.size || stopped) return;
    const fast = [...watched.values()].some((w) => Date.now() - w.since < FAST_FOR_MS);
    const ms = Number.isFinite(ctx.watchMs) ? ctx.watchMs : fast ? WATCH_FAST_MS : WATCH_SLOW_MS;
    watchTimer = setTimeout(() => { watchTimer = null; watchTick().catch((e) => log(`watching held conversations: ${e.message}`)).then(watchAgain); }, ms);
    if (watchTimer.unref) watchTimer.unref();
  };
  /* Whether the rollout of `id`, which another process holds and writes, changed in size or time since watch `w` last
     checked it. Its path is read from Codex once; while Codex gives none, as before a conversation's first turn, it is
     asked again at most every PATH_AGAIN_MS. The first look only notes them. */
  async function changedThere(id, w) {
    if (!w.rollout) {
      if (Date.now() - (w.pathAt || 0) < PATH_AGAIN_MS) return false;
      w.pathAt = Date.now();
      try {
        const s = await api.quietly(() => api.server());
        const r = await s.request('thread/read', { threadId: id, includeTurns: false });
        w.rollout = (r && r.thread && typeof r.thread.path === 'string' && r.thread.path) || '';
      } catch (_) { w.rollout = ''; }
      if (!w.rollout) return false;
    }
    let sign = '';
    try { const st = await fs.promises.stat(w.rollout); sign = `${st.size}:${st.mtimeMs}`; } catch (_) { sign = ''; }
    const was = w.sign;
    w.sign = sign;
    return was !== undefined && sign !== was;
  }
  const lockFileOf = (id) => path.join(lockDir(), `${String(id).toLowerCase()}.lock`);
  async function watchTick() {
    let text = null;
    try { text = await fs.promises.readFile(path.join(proc, 'locks'), 'utf8'); } catch (_) { text = null; }
    for (const [id, w] of [...watched]) {
      if (api.open.has(id)) { watched.delete(id); continue; }
      if (Date.now() - w.since > WATCH_FOR_MS) { watched.delete(id); log(`stopped watching ${id}: still held elsewhere after ${WATCH_FOR_MS / 3600000} hours`); continue; }
      const h = H.holderOfThread(id, optsFor(null, text === null ? {} : { text, locks: H.heldLocks(text) }));
      if (h) w.known = true;
      /* A holder never named is followed by the lock file: without a lock list, one no record names; with one, a holder
         it does not list, which Codex's refusal showed is there. */
      let byFile = false;
      if (!h && !w.known) {
        const file = lockFileOf(id);
        byFile = fs.existsSync(file);
        if (byFile && openNow(file) === false) {
          watched.delete(id);
          log(`${id}: no process has its lock file open, so its holder ended without removing it: it can be opened here`);
          api.fireSessions({ sessionId: id, released: true });
          continue;
        }
        if (byFile && !w.file) { w.file = true; log(`${id}: its holder is not named here, so it is followed by its lock file`); }
        if (!byFile && !w.file) {
          watched.delete(id);
          log(text === null ? `${id}: its holder cannot be followed on this system: no lock file of it`
            : `${id}: no process in this machine's lock list holds it, as when another machine sharing its Codex home has it open, and it has no lock file here to follow`);
          continue;
        }
      }
      if (h || byFile) {
        if (await changedThere(id, w).catch(() => false) && !stopped && watched.get(id) === w) api.fireSessions({ sessionId: id });
        continue;
      }
      watched.delete(id);
      log(`${id} is no longer held elsewhere: it can be opened here`);
      api.fireSessions({ sessionId: id, released: true });
    }
  }

  /* ── listed rows ── */
  let snap = null;
  /* The part that reads /proc for what conversations left running, whose reading keeps the lock list. */
  const leftPart = () => (api.features || []).find((x) => x && typeof x.lockList === 'function' && typeof x.renewReading === 'function') || null;
  /* The lock list and the lock files now, read once for a listing: the list is read only while some lock file exists.
     A listing in the background (api.isQuiet()) takes it from the machine's shared reading while that is young enough
     and was made while one did. A window's listing reads /proc/locks itself, a small file, since that reading may be from
     before a process took its lock, as Codex's own panel does when it opens a conversation; it takes the shared reading
     only when /proc/locks cannot be read. */
  function snapshot() {
    const quietNow = typeof api.isQuiet === 'function' && api.isQuiet() === true;
    const keepMs = Number.isFinite(ctx.snapshotMs) ? ctx.snapshotMs : SNAPSHOT_MS;
    if (snap && Date.now() - snap.at < keepMs && (quietNow || !snap.shared)) return snap;
    const opts = optsFor(null);
    let files = new Set();
    try { files = new Set(fs.readdirSync(path.join(opts.codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), H.LOCK_DIR)).map((n) => n.replace(/\.lock$/i, '').toLowerCase())); } catch (_) { files = new Set(); }
    let text = null;
    let shared = false;
    if (sees()) {
      const fromShared = () => {
        const part = files.size ? leftPart() : null;
        const got = part ? part.lockList() : null;
        return got && typeof got.text === 'string' ? got.text : null;
      };
      if (quietNow) { text = fromShared(); shared = text !== null; }
      if (text === null) { try { text = files.size ? fs.readFileSync(path.join(proc, 'locks'), 'utf8') : ''; } catch (_) { text = null; } }
      if (text === null) { text = fromShared(); shared = text !== null; }
    }
    snap = { at: Date.now(), files, text, shared, opts: text === null ? opts : { ...opts, text, locks: H.heldLocks(text) } };
    return snap;
  }
  /* The holders of `id` that keep it open, [] for none. */
  const holdersNow = (id, sn) => {
    if (sn.text !== null && !sn.files.has(String(id).toLowerCase())) return [];
    return H.holdersOfThread(id, sn.opts).filter((h) => !h.leaving && h.place);
  };
  const fieldsOf = (hs, runs) => ({ elsewhere: hs.slice(0, PLACES_MAX).map((h) => ({ ...h.place, running: h.kind === 'exec' || runs })), ...processesOf(hs) });
  /* Whether the newest turn of `id` has not ended, kept by Codex's updatedAt of the conversation: id → { updatedAt,
     running }. `fresh` reads it again whatever was kept. */
  const turns = new Map();
  async function turnRuns(id, updatedAt, fresh = false) {
    const k = turns.get(id);
    if (k && !fresh && k.updatedAt === updatedAt) return k.running;
    let runs = false;
    try {
      const s = await api.server();
      const r = await s.request('thread/turns/list', { threadId: id, limit: 1, itemsView: 'notLoaded' });
      const t = r && Array.isArray(r.data) ? r.data[0] : null;
      runs = !!t && !t.completedAt && UNENDED.includes(t.status);
    } catch (_) { runs = false; }
    turns.set(id, { updatedAt: k && fresh ? k.updatedAt : updatedAt, running: runs });
    return runs;
  }
  /* What the list shows of `id` elsewhere now (signOf): '' when nothing else keeps it open. */
  async function stateNow(id, sn) {
    if (api.open.has(id)) return '';
    const hs = holdersNow(id, sn);
    if (!hs.length) return '';
    return signOf(hs, hs.every((h) => h.kind === 'exec') ? true : await turnRuns(id, undefined, true));
  }
  const listed = new Map();
  let listedAt = 0;
  let scanTimer = null;
  const scanAgain = () => {
    if (scanTimer || stopped || Date.now() - listedAt > LIST_IDLE_MS) return;
    /* A background read (quietly): it keeps no app-server running and starts none. */
    const run = typeof api.quietly === 'function' ? api.quietly : (fn) => fn();
    scanTimer = setTimeout(() => run(async () => {
      scanTimer = null;
      const part = leftPart();
      if (part) await Promise.resolve().then(() => part.renewReading()).catch(() => {});
      if (stopped) return;
      snap = null;
      const sn = snapshot();
      for (const [id, was] of [...listed]) {
        const now = await stateNow(id, sn).catch(() => was);
        if (stopped) return;
        if (now === was) continue;
        listed.set(id, now);
        api.fireSessions({ sessionId: id });
      }
      scanAgain();
    }), Number.isFinite(ctx.listScanMs) ? ctx.listScanMs : LIST_SCAN_MS);
    if (scanTimer.unref) scanTimer.unref();
  };

  /* ── Codex's lock folder: a lock taken or let go of is told at once ── */
  let lockWatch = null;
  let watchTriedAt = 0;
  const changedLocks = new Set();
  let lockTimer = null;
  const lockDir = () => path.join(optsFor(null).codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), H.LOCK_DIR);
  function onLockFile(name) {
    snap = null;
    const m = /^(.+)\.lock$/i.exec(String(name || ''));
    if (stopped || !m || !THREAD_ID.test(m[1])) return;
    const id = m[1].toLowerCase();
    /* A conversation a tab waits for: looked at now rather than at the next watch. */
    if ([...watched.keys()].some((w) => w.toLowerCase() === id)) {
      if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
      watchTick().catch((e) => log(`watching held conversations: ${e.message}`)).then(watchAgain);
    }
    if (Date.now() - listedAt > LIST_IDLE_MS) return;
    if (api.open.has(id)) return;
    changedLocks.add(id);
    if (lockTimer) return;
    lockTimer = setTimeout(() => {
      lockTimer = null;
      const ids = [...changedLocks];
      changedLocks.clear();
      for (const x of ids) api.fireSessions({ sessionId: x });
    }, LOCK_SETTLE_MS);
    if (lockTimer.unref) lockTimer.unref();
  }
  const unwatchLocks = () => { const w = lockWatch; lockWatch = null; if (w) { try { w.close(); } catch (_) { /* closed */ } } };
  function watchLocks() {
    if (lockWatch || stopped || Date.now() - watchTriedAt < WATCH_RETRY_MS) return;
    watchTriedAt = Date.now();
    try {
      lockWatch = fs.watch(lockDir(), (ev, name) => onLockFile(name));
      lockWatch.on('error', () => { unwatchLocks(); watchTriedAt = 0; });
      if (lockWatch.unref) lockWatch.unref();
    } catch (_) { lockWatch = null; }
  }

  return {
    /* For the engine's own readings of the host records (index.js holderInfo). */
    waking,
    conversation(conv) {
      const id = String(conv.id || '').toLowerCase();
      openHere.add(id);
      delete closedHere[id];
      writeRecord();
      watched.delete(conv.id);
      /* The record has to say the conversation is let go before Codex is asked to let it go. */
      const close = conv.dispose;
      if (typeof close === 'function') {
        conv.dispose = function dispose(...args) {
          if (openHere.delete(id)) { closedHere[id] = clock(); writeRecord(); }
          return close.apply(conv, args);
        };
      }
      return {};
    },
    held(id, holder) {
      if (!THREAD_ID.test(String(id || '')) || stopped) return;
      if (!watched.has(id)) watched.set(id, { since: Date.now(), known: !!holder });
      watchLocks();
      watchAgain();
    },
    sessionInfo(info, t) {
      listedAt = Date.now();
      watchLocks();
      const id = String((t && t.id) || '');
      if (!THREAD_ID.test(id)) return {};
      const hs = api.open.has(id) ? [] : holdersNow(id, snapshot());
      if (!hs.length) { listed.set(id, ''); scanAgain(); return {}; }
      /* Read once the listing's other parts have answered: a row waiting for an approval asked there stays waiting. */
      const fields = (runs) => {
        const got = fieldsOf(hs, runs);
        listed.set(id, signOf(hs, runs));
        scanAgain();
        return { ...got, ...(got.elsewhere.some((e) => e.running) && info.status !== 'waiting' ? { status: 'working' } : {}) };
      };
      return hs.every((h) => h.kind === 'exec') ? fields(true) : turnRuns(id, t && t.updatedAt).then(fields);
    },
    /* The rows a listing gives again with no app-server read (index.js quietRows, lastListed), changed in place: each
       one's place from the lock list now, with a turn running there as `codex exec` always has one and as the last
       reading of the conversation's turns said otherwise; and the rows watched from then on as a listing's are. */
    keptRows(rows) {
      listedAt = Date.now();
      watchLocks();
      const sn = snapshot();
      for (const info of Array.isArray(rows) ? rows : []) {
        const id = String((info && info.id) || '');
        if (!THREAD_ID.test(id)) continue;
        const hs = api.open.has(id) ? [] : holdersNow(id, sn);
        delete info.elsewhere;
        delete info.processes;
        delete info.procs;
        if (!hs.length) { listed.set(id, ''); continue; }
        const was = turns.get(id);
        const runs = !!(was && was.running);
        Object.assign(info, fieldsOf(hs, runs));
        if (info.elsewhere.some((e) => e.running) && info.status !== 'waiting') info.status = 'working';
        listed.set(id, signOf(hs, runs));
      }
      scanAgain();
    },
    engine: {
      async describeDeletion(ids, { planDir = '' } = {}) {
        const s = await api.server();
        const out = [];
        for (const id of (Array.isArray(ids) ? ids : []).map(String).filter((x) => THREAD_ID.test(x))) {
          const subs = await api.subAgentsOf(s, id);
          let bytes = 0;
          let kept = true;
          for (const x of [id, ...subs]) {
            const r = await s.request('thread/read', { threadId: x, includeTurns: false }).catch((e) => {
              if (x === id && NOT_KEPT.test(String((e && e.message) || ''))) kept = false;
              return null;
            });
            const file = r && r.thread && r.thread.path;
            let size = -1;
            if (file) { try { size = fs.statSync(file).size; } catch (_) { size = -1; } }
            if (size >= 0) bytes += size;
            /* Codex has it in memory only, as one its app-server started and was sent no message: it names the file it
               will write with the first turn, which is not there yet. A conversation it names no file for is taken as
               kept, its size unknown. */
            else if (x === id && file) kept = false;
          }
          let what = !kept ? 'nothing of Codex\'s: it was never sent a message, so Codex keeps no record of it'
            : `the rollout${subs.length ? ` and ${subs.length} sub-agent conversation${subs.length === 1 ? '' : 's'}` : ''}`;
          const side = [];
          if (planDir && fs.existsSync(path.join(planDir, `${id}.json`))) side.push('the work plan');
          if (planDir && fs.existsSync(path.join(planDir, `${id}.wakeup`))) side.push('the wake-up');
          const pastes = pastesOf(api.codexHomeOf(s), id).length;
          if (pastes) side.push(pastes === 1 ? 'the pasted text' : `${pastes} pasted texts`);
          if (side.length) what += `${kept ? ',' : '; and'} ${side.join(', ')}`;
          /* The scratch folders, which hold the documents its messages were sent with: named apart, for Agent Tower to
             list and remove, as the delete leaves them to it (keepScratch). */
          const scratch = [];
          const home = api.codexHomeOf(s);
          for (const x of [id, ...subs]) for (const rel of scratchFoldersOf(home, x)) scratch.push(path.join(home, rel));
          if (kept) what += ` (${sizeText(bytes)})`;
          for (const x of [id, ...subs]) {
            const h = H.holderOfThread(x, optsFor(s));
            if (!h) continue;
            const who = x === id ? 'it' : 'a sub-agent';
            what += h.leaving ? `; ${who} is still held by ${h.where}, so it cannot be deleted for about a minute`
              : `; ${who} is open in ${h.where}, so it is not deleted until it is closed there`;
            break;
          }
          out.push({ sessionId: id, what, scratch });
        }
        return out;
      },
    },
    /* The conversation host hands over (index.js suspend()): the record stays as it is, its conversations still open,
       and is no longer written; the host that takes the app-servers on writes its own (adoptedHost()). */
    suspend() {
      writeRecord();
      stopTimers();
    },
    /* Another conversation host (extension host `hostPid`) handed app-server `pid` and its conversations `threads` over
       to this one. They are dropped from that host's record, which is removed once it lists nothing, and added to this
       host's. */
    adoptedHost({ hostPid: was, pid, threads = [] } = {}) {
      if (!hosts) return;
      const ids = new Set(threads.map((x) => String(x).toLowerCase()));
      const rec = Number(was) > 0 && Number(was) !== hostPid ? H.readHostRecord(hosts, Number(was)) : null;
      if (rec) {
        const open = rec.open.filter((x) => !ids.has(x));
        const servers = (rec.servers || []).filter((x) => x !== Number(pid));
        if (!open.length && !servers.length) H.dropHostRecord(hosts, rec.pid);
        else H.writeHostRecord(hosts, { ...rec, open, servers }, { now: rec.at || clock() });
      }
      writeRecord();
    },
    dispose() {
      stopping = true;
      writeRecord();
      stopTimers();
    },
  };
  /* Nothing more is watched, swept or written on the beat. */
  function stopTimers() {
    stopped = true;
    if (watchTimer) clearTimeout(watchTimer);
    if (scanTimer) clearTimeout(scanTimer);
    if (lockTimer) clearTimeout(lockTimer);
    lockTimer = null;
    unwatchLocks();
    if (keptTimer) clearTimeout(keptTimer);
    if (beatTimer) clearInterval(beatTimer);
    watchTimer = scanTimer = keptTimer = beatTimer = null;
    watched.clear();
  }
}

/*
 * Where else the Codex conversations a window lists are open while the user has the conversation host stopped (Stop
 * Background Conversations): no host runs then, nor this engine in it, and the window gives again the rows it last heard
 * (src/agent-host/remote.js). Made in that window with the engine's context there ({ ctx, log, fire }):
 *   rows(rows, opts)   the rows, each a copy, with its place now from the machine's lock list (and, where there is none,
 *                      the windows' host records), as keptRows() gives it, for the window whose extension host is
 *                      opts.hostPid, so that Codex's panel in that window is its own; a turn runs there for `codex exec`,
 *                      and for another holder as the row last heard said for the same place. A row nothing else keeps
 *                      open has no place.
 *   dispose()          once a host runs again, whose engine marks the rows.
 * Meanwhile the lock folders of the rows' Codex homes are watched, a lock taken or let go of told however long ago the
 * rows were given, since with no host the list reads them only when told; and the rows are looked at again every
 * LIST_SCAN_MS while they were given in the last LIST_IDLE_MS, for a holder that has gone without removing its lock
 * file: fire({ sessionId }) for each whose place changed, for the list to read it.
 */
function stoppedPlaces({ ctx = {}, log = () => {}, fire = () => {} } = {}) {
  const proc = ctx.proc || '/proc';
  /* The folder of the host records, in the engine's own folder for the whole machine (index.js). */
  const hosts = (ctx.dataDir || ctx.storageDir) ? path.join(ctx.dataDir || ctx.storageDir, H.HOSTS_DIR) : '';
  const env = ctx.env || process.env;
  /* Codex's home of channel `name`, as an app-server of it names its own: the channel's CODEX_HOME, else the window's. */
  const homeOf = (name) => {
    let list = [];
    try { list = typeof ctx.channels === 'function' ? ctx.channels() || [] : []; } catch (_) { list = []; }
    const c = (name && list.find((x) => x && x.name === name)) || list[0];
    return (c && c.env && c.env.CODEX_HOME) || env.CODEX_HOME || path.join(ctx.home || os.homedir(), '.codex');
  };
  const lockText = () => { try { return fs.readFileSync(path.join(proc, 'locks'), 'utf8'); } catch (_) { return null; } };
  /* The holders that keep `id` open now; `text` is the lock list read once for all the rows, null where there is
     none. */
  const holdersAt = (id, codexHome, asker, text, locks) => H.holdersOfThread(id, { codexHome, proc, hostPid: asker, hosts, home: ctx.home,
    alive: ctx.alive || H.pidAlive, exclude: [], now: Date.now(), ...(text === null ? {} : { text, locks }) }).filter((h) => !h.leaving && h.place);
  /* id -> { codexHome, asker, places, sign } of the rows last given: `places` [{ label, running }], [] for one with no
     place, and `sign` what the list showed of them (signOf). */
  const listed = new Map();
  let listedAt = 0;
  let stopped = false;
  /* The fields of `id` now, as keptRows() gives them, or null. A turn is taken to run at a place other than
     `codex exec` if it ran at the place with the same label in the row last given (`was`, that row's list of
     places). */
  const placesNow = (id, codexHome, asker, was, text, locks) => {
    const hs = holdersAt(id, codexHome, asker, text, locks);
    if (!hs.length) return null;
    const runs = hs.map((h) => h.kind === 'exec' || (Array.isArray(was) ? was : []).some((w) => w && w.label === h.place.label && w.running === true));
    const fields = { elsewhere: hs.slice(0, PLACES_MAX).map((h, i) => ({ ...h.place, running: runs[i] })), ...processesOf(hs) };
    return { fields, sign: hs.map((h, i) => `${h.pid}:${h.place.label}|${runs[i]}`).join('\n') };
  };
  const note = (id, codexHome, asker, got) => listed.set(id, { codexHome, asker, sign: got ? got.sign : '',
    places: got ? got.fields.elsewhere.map((e) => ({ label: e.label, running: e.running })) : [] });

  const watchers = new Map();
  const changed = new Set();
  let lockTimer = null;
  function onLockFile(name) {
    const m = /^(.+)\.lock$/i.exec(String(name || ''));
    if (stopped || !m || !THREAD_ID.test(m[1])) return;
    const id = m[1].toLowerCase();
    const row = [...listed.keys()].find((x) => x.toLowerCase() === id);
    if (!row) return;
    changed.add(row);
    if (lockTimer) return;
    lockTimer = setTimeout(() => {
      lockTimer = null;
      const ids = [...changed];
      changed.clear();
      if (!stopped) for (const x of ids) fire({ sessionId: x });
    }, LOCK_SETTLE_MS);
    if (lockTimer.unref) lockTimer.unref();
  }
  function watchHome(codexHome) {
    const dir = path.join(codexHome, H.LOCK_DIR);
    const w = watchers.get(dir);
    if (w && (w.watch || Date.now() - w.triedAt < WATCH_RETRY_MS)) return;
    const entry = { watch: null, triedAt: Date.now() };
    watchers.set(dir, entry);
    try {
      entry.watch = fs.watch(dir, (ev, name) => onLockFile(name));
      entry.watch.on('error', () => { try { entry.watch.close(); } catch (_) { /* closed */ } entry.watch = null; entry.triedAt = 0; });
      if (entry.watch.unref) entry.watch.unref();
    } catch (_) { entry.watch = null; }
  }

  let scanTimer = null;
  const scanAgain = () => {
    if (scanTimer || stopped || Date.now() - listedAt > LIST_IDLE_MS) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (stopped) return;
      const text = lockText();
      const locks = text === null ? null : H.heldLocks(text);
      for (const [id, was] of [...listed]) {
        let got = null;
        try { got = placesNow(id, was.codexHome, was.asker, was.places, text, locks); } catch (e) { log(`reading where ${id} is open: ${e.message}`); continue; }
        if ((got ? got.sign : '') === was.sign) continue;
        note(id, was.codexHome, was.asker, got);
        fire({ sessionId: id });
      }
      scanAgain();
    }, Number.isFinite(ctx.listScanMs) ? ctx.listScanMs : LIST_SCAN_MS);
    if (scanTimer.unref) scanTimer.unref();
  };

  return {
    rows(rows, opts = {}) {
      if (stopped || !Array.isArray(rows)) return rows;
      listedAt = Date.now();
      const asker = Number(opts && opts.hostPid) || 0;
      const text = lockText();
      const locks = text === null ? null : H.heldLocks(text);
      const out = rows.map((r) => {
        const id = String((r && r.id) || '');
        if (!THREAD_ID.test(id)) return r;
        const codexHome = homeOf(r.channel);
        watchHome(codexHome);
        const row = { ...r };
        let got = null;
        try { got = placesNow(id, codexHome, asker, Array.isArray(r.elsewhere) ? r.elsewhere : null, text, locks); } catch (e) { log(`reading where ${id} is open: ${e.message}`); }
        delete row.elsewhere;
        delete row.processes;
        delete row.procs;
        if (got) {
          Object.assign(row, got.fields);
          if (row.elsewhere.some((e) => e.running) && row.status !== 'waiting') row.status = 'working';
        }
        note(id, codexHome, asker, got);
        return row;
      });
      scanAgain();
      return H.forWindow(out, asker);
    },
    dispose() {
      stopped = true;
      if (scanTimer) clearTimeout(scanTimer);
      if (lockTimer) clearTimeout(lockTimer);
      scanTimer = lockTimer = null;
      for (const w of watchers.values()) { if (w.watch) { try { w.watch.close(); } catch (_) { /* closed */ } } }
      watchers.clear();
      listed.clear();
    },
  };
}

module.exports = { create, stoppedPlaces, sizeText, fileOpen, LIST_SCAN_MS };
