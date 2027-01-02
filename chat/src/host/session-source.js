// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This extension's part of Agent Tower's session list (its docs/protocol.md, Session list): the conversations of the
 * window's folders as rows, and the actions on them.
 *
 *   rows       OpenCode's own records (src/opencode/session-index.js), with what this window knows of the ones it has
 *              open (src/host/session-manager.js: a turn, a prompt, background work) and what the other windows of
 *              this machine report (allConversations). A reading of the records that takes longer than READ_WAIT_MS
 *              gives the records read last, and the list reads again once it is done.
 *   elsewhere  the terminal interface, `opencode run`, the background service (src/opencode/elsewhere.js), read every
 *              SCAN_MS (SLOW_SCAN_MS on macOS and Windows, where a reading starts processes) while the list asks for
 *              rows, again when the terminal interface's tabs change, and again after OpenCode's database changes,
 *              but not within RESCAN_MS of the last reading; at once when a page saw the `opencode run` that writes
 *              its conversation start or end (processesChanged()). The core finds the other VS Code windows itself.
 *   kind       'subagent' for a session with a parent, 'background' for one an `opencode run` created, 'empty' for one
 *              with no message (it never ran a turn and is no fork), else 'user'.
 *   folders    the window's folders and the folders below them, and the linked worktrees of their repositories, which
 *              OpenCode keeps under its own data folder: a session moved into one is still this project's, and opens
 *              here. A row in a linked worktree has the worktree's name, and every row has the branch checked out
 *              in its folder.
 *   lastUserAt from this window or another one when they have the conversation open, as they saw each message sent;
 *              otherwise when OpenCode last began a turn of it.
 *   processes  this window, another VS Code window holding it, and each place elsewhere: more than one is a warning.
 *   live       while the conversation host keeps it open (hosted()), its tab closed or not: OpenCode keeps its program
 *              running while a conversation is open in it.
 *   delete     only a session that no VS Code window and no terminal interface has open, and that runs no turn
 *              anywhere, the conversation host included. One Stop... opened here with no page is let go of here first,
 *              once nothing runs in it. The core adds its own rules (archived, not pinned) before it asks.
 *   temporary  while Agent Tower keeps temporary conversations (src/host/temporary.js), create can start one. Delete
 *              with `temporary` removes a conversation only when Agent Tower has registered it as temporary and nothing
 *              has it open, and then removes only that conversation's own files.
 *   seen       written back to OpenCode's own record of what was read (/api/session/:id/view), which the terminal
 *              interface reads.
 *   rename     the user's from the list (`by` 'user', the default) is taken as typed; a supervisor's through Agent Tower
 *              (`by` 'supervisor', its session id in `steward`) must meet the rules of src/host/title-record.js.
 *   notice     why the rows could not be read, above the list: OpenCode not found (no rows, with a button to download
 *              it where a build exists for this platform), or the error; gone once a reading succeeds.
 *   stop       Stop... on a row open in this window while its turn runs or waits, or it runs background work of its
 *              own, and on one the conversation host runs with no window showing it while its turn runs or waits, or
 *              its background work runs there, which opens here with no page first (engine-source.js does the same):
 *              what src/host/conversation-stop.js stops for OpenCode. OpenCode's program, which other conversations
 *              share, goes on. A turn OpenCode's background service runs for another client (its web or desktop
 *              client, or a terminal interface whose tab has closed) is listed as running, and Stop... has the service
 *              interrupt it, as that client's own stop does.
 */

const fs = require('fs');
const path = require('path');
const { within } = require('../opencode/session-index');
const { realPath } = require('../../../src/folders');
const { descendants } = require('./temporary');
const { backgroundCount } = require('./background-count');
const conversationStop = require('./conversation-stop');
const titles = require('./title-record');
const { reasonOf } = require('../../../src/wait-reason');

const SCAN_MS = 30000;
const SLOW_SCAN_MS = 60000;
const RESCAN_MS = 10000;
const FEATURES = Object.freeze(['sessions', 'sessionImport', 'sessionSeen', 'sessionsNotice', 'accountInfo']);
const DB_POLL_MS = 3000;
/* The place a row the conversation host keeps open is open in (rowOf), as engine-source.js BACKGROUND_PLACE reads it. */
const HOST_PLACE = 'the Agent Tower background process';
/* A row's hover line while OpenCode's background service runs a turn of it for none of the places it lists, and what
   Stop... says interrupting that turn stops and leaves running. */
const SERVICE_LINE = "A turn runs in OpenCode's background service";
const SERVICE_PLAN = Object.freeze({ stops: ["its turn in OpenCode's background service"],
  keeps: ["OpenCode's background service, which runs the turns of OpenCode's other clients too"], held: [], kept: '' });
/* How long after a Stop... interrupted such a turn the listings read the service again each time, until it no longer
   runs it: the rows otherwise take it in only at the next scan (SCAN_MS). */
const INTERRUPT_READ_MS = 30000;
/* Where a session action's `args` from Agent Tower has a supervisor's conversation open: { background }, a tab behind
   the one in front; { unshown }, no tab; {} as the user opens it. */
const placeOf = (args) => (args && args.unshown === true ? { unshown: true } : args && args.background === true ? { background: true } : {});
/* The folder a supervisor's new conversation works in when it is not the window's (Agent Tower's create `folder`, the
   worktree made for it), absolute; {} for none. */
const folderOf = (args) => (args && typeof args.folder === 'string' && path.isAbsolute(args.folder) ? { folder: args.folder } : {});
/* A supervisor's create's `first` { text, supervisor: { sourceId, sessionId } } (docs/protocol.md), passed on as it came
   where it is well formed, for a start the window keeps while the agent is not installed (chat/src/host/kept-starts.js). */
const firstOf = (args) => {
  const f = args && args.first && typeof args.first === 'object' ? args.first : null;
  if (!f || typeof f.text !== 'string' || !f.text.trim()) return {};
  const s = f.supervisor && typeof f.supervisor === 'object' && typeof f.supervisor.sourceId === 'string' && typeof f.supervisor.sessionId === 'string'
    ? { sourceId: f.supervisor.sourceId, sessionId: f.supervisor.sessionId } : null;
  return { first: { text: f.text, supervisor: s } };
};
/* How long a conversation this window had open is listed from what the window last knew of it, while OpenCode's
   records do not have it yet. */
const KEEP_CLOSED_MS = 15 * 60e3;
/* How long a reading of OpenCode's records may hold back the rows, once an earlier reading for the same folders has
   records, or, before any reading, when this window knows conversations of its own. A reading can take as long as
   starting a private OpenCode for each page of the records (session-index.js), and every reading reads them all again
   once OpenCode's database has changed, as it does all the time while a turn runs anywhere. Past this wait the rows go
   out with the records read last (before the first reading, with none), and the list reads again once the reading
   is done. */
const READ_WAIT_MS = 1500;
const ACCOUNT_MS = 5000;
/* A reading of the rows that takes this long is logged with the time each part of it took. */
const SLOW_ROWS_MS = 2000;

function emitter() {
  const listeners = new Set();
  return {
    event(listener, thisArgs, disposables) {
      const fn = (v) => listener.call(thisArgs, v);
      listeners.add(fn);
      const d = { dispose: () => { listeners.delete(fn); } };
      if (Array.isArray(disposables)) disposables.push(d);
      return d;
    },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } },
    clear() { listeners.clear(); },
  };
}

const startOfDay = (now, timeZone) => {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timeZone || undefined, hour12: false, year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(now)).map((p) => [p.type, p.value]));
    const since = ((Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000 + (now % 1000);
    return now - since;
  } catch (_) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
};
const money = (usd) => (usd >= 0.01 || usd === 0 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`);
const count = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

/*
 * deps:
 *   index            src/opencode/session-index.js
 *   elsewhere        src/opencode/elsewhere.js
 *   git              optional: src/host/git-info.js, for branches and worktrees
 *   manager          src/host/session-manager.js
 *   ours(id)         whether this extension created the session
 *   isOpenCode(id)   optional: whether a conversation open here is OpenCode's; the others' (Claude Code's, Codex's) are
 *                    left to their own sources, also once their tabs close
 *   holder(id)       another window that holds the conversation's lock, or null
 *   locked()         optional: the ids that have a lock file (locks.js), or null; with it the rows ask holder() only for
 *                    those
 *   otherWindows()   optional: Promise of the conversations the other windows on this machine report
 *   hosted()         optional: Promise of the conversations the conversation host runs, [{ id, state, waitingFor }]
 *                    (src/agent-host/host.js `conversations`), or null; a row that neither this window nor another
 *                    one shows takes its state from there, as one whose tab or window closed during a turn
 *   goesOn(id)       optional: whether the conversation goes on with no page of it in this window, as in the
 *                    conversation host (chat/index.js outlivesPage)
 *   hostUnshown(id)  optional: whether the conversation host has it open with no window attached to it
 *   openUnshown(id)  optional: Promise, opens it here with no page (session-manager.js openUnshown), for Stop... on one
 *                    the conversation host runs with no window showing it; with goesOn and hostUnshown
 *   open(id, where, how)  Promise<boolean>: opens it here, `where` 'tab' or 'sidebar' (src/host/chat-sidebar.js); `how`
 *                    { background } for a tab behind the one in front, { unshown } for no tab, as Agent Tower opens one
 *                    for a supervisor
 *   firstPlace()     optional: 'sidebar' while a row of the list that names no place, and was not open before, opens in
 *                    the sidebar (agentTower.chat.preferredLocation), else 'tab'
 *   create(where, { temporary, model, effort, folder })  Promise<string>: starts a conversation here, in a tab or the
 *                    sidebar, with that model and effort when given, in `folder` instead of the window's when given,
 *                    and returns its id
 *   pickModel(engine, { model, effort })  optional: as chat/src/host/engine-source.js takes it; without it a create
 *                    that names a model is refused
 *   canRename()      whether OpenCode can rename (2.x)
 *   rename(id, t)    Promise
 *   records          optional: title-record.js createTitleRecords. With it the rename action writes who set the
 *                    title before renaming, and refuses a
 *                    supervisor's rename when the title is too wide, the user set the current one, or the last rename
 *                    by the conversation or a supervisor was less than a day ago
 *   remove(id, { keepScratch })  Promise: deletes it and its subagents' sessions; with keepScratch its scratch folder
 *                    stays, for Agent Tower to remove
 *   scratchOf(id)    optional: the path of its scratch folder, whether or not it exists; describeDeletion gives those
 *                    that exist, of it and its subagents, as `scratch`
 *   temporary        optional: src/host/temporary.js createTemporary, which conversations Agent Tower has registered as
 *                    temporary
 *   removeTemporary(id, { children, gone, keepScratch })  optional, needed with `temporary`: Promise, deletes a
 *                    temporary conversation and its own things (src/host/temporary.js remover); `children` its subagents'
 *                    session ids, `gone` when OpenCode no longer has it, `keepScratch` to leave the scratch folders
 *   tabbed(id)       optional: whether a tab of this window shows it, its page loaded or not, or the sidebar does
 *   closeTabs(id)    optional, needed with `tabbed` for the close action: Promise<boolean>, closes the chat tabs of this
 *                    window that show it as their close buttons do; false when VS Code did not close them
 *   canFork(id?)     whether the conversation's engine can fork it; without an id, whether OpenCode can
 *   fork(id)         Promise: opens a copy of the conversation
 *   markViewed(id, idle)  optional Promise: OpenCode's record that the turn that ended at `idle` was seen
 *   stats(from, to, timeZone)  optional Promise of OpenCode's session statistics for that span
 *   models()                 optional: { listed, count } of the model list last read
 *   providerName(id) optional: a provider id's display name
 *   timeZone()       optional: the user's IANA time zone
 *   canDownload()    optional: whether OpenCode can be downloaded for this platform
 *   configuredOpenCode()  optional: true when the path setting names the OpenCode to use
 *   missingNoted()   optional: whether the list says OpenCode is missing when it is; false leaves the note out, as
 *                    for a window where no OpenCode conversation has been started or opened
 *   commands         { download, logs, install }: the commands the notice's buttons run (install: Install an Agent)
 *   programRuns(id)  optional: whether the program of a conversation open in this window runs now, or null when that
 *                    is not known (chat/index.js programRunsHere): its row's `alive`
 *   stopCommand(id, entry)  optional: Promise of { ok, said }; stops one of the background commands of conversation
 *                    `id`'s snapshot (src/host/session-manager.js), by its pid, for Stop... (src/host/agent-stop.js)
 *   noted(records)   optional: called with OpenCode's records each time they are read for the list
 *   steward(id)      optional: true for a supervisor, whose row then has `steward: true`
 *   onPoll()         optional: called before each poll of OpenCode's database, every DB_POLL_MS once the list has
 *                    read rows
 *   now, setInterval, clearInterval, setTimeout, clearTimeout, log
 */
function createSessionSource(deps) {
  const now = deps.now || (() => Date.now());
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) {} };
  const changed = emitter();
  const accountChanged = emitter();
  const noticeChanged = emitter();
  let notice = null;
  const commands = deps.commands || {};
  function setNotice(next) {
    if (JSON.stringify(next) === JSON.stringify(notice)) return;
    notice = next;
    noticeChanged.fire();
  }
  /* The notice for an error reading the rows; true when the error means there is nothing to list (OpenCode not found,
     or too old to read from). */
  function noteFailure(e) {
    const text = String((e && e.message) || e).replace(/\s+/g, ' ').trim();
    /* Show logs, as Claude Code's notices word the button that opens the log. */
    const logs = commands.logs ? [{ label: 'Show logs', command: commands.logs, arguments: [] }] : [];
    /* The note has room for 300 characters: the whole message, which says where else to look, is in the log. */
    if (e && e.code === 'notFound') {
      if (!missing || old) { missing = true; old = ''; retellAccount(); }
      const can = !!(commands.download && deps.canDownload && deps.canDownload());
      /* Where no build is published for the machine, Install OpenCode says how to install it (Install an Agent). */
      const download = can ? [{ label: 'Download OpenCode', command: commands.download, arguments: [] }]
        : commands.install ? [{ label: 'Install OpenCode', command: commands.install, arguments: ['opencode'] }] : [];
      let noted = true;
      try { noted = typeof deps.missingNoted !== 'function' || deps.missingNoted() !== false; } catch (_) { noted = true; }
      if (!noted) { setNotice(null); log(text); return true; }
      /* The list draws the note as plain text. It reads the rows again on its own, which finds an OpenCode installed
         meanwhile. */
      setNotice({ text: `OpenCode was not found. ${can ? 'Download it with the button here' : 'Install it with the button here'}, or set the path of the one you have in agentTower.chat.opencode.path.`,
        actions: [...download, ...logs] });
      log(text);
      return true;
    }
    if (e && e.code === 'tooOld') {
      /* The list asks again on every pass and gets the same answer until OpenCode is updated, so it is logged once. */
      if (old !== text || missing) { old = text; missing = false; log(text); retellAccount(); }
      /* The downloaded copy is used in place of a too-old one found on PATH, not of one the path setting names. */
      let configured = false;
      try { configured = typeof deps.configuredOpenCode === 'function' && deps.configuredOpenCode() === true; } catch (_) { configured = false; }
      const can = !configured && !!(commands.download && deps.canDownload && deps.canDownload());
      const download = can ? [{ label: 'Download OpenCode', command: commands.download, arguments: [] }] : [];
      setNotice({ text: (can ? `${text} Or download it with the button here.` : text).slice(0, 300), actions: [...download, ...logs] });
      return true;
    }
    setNotice({ text: `Couldn't list OpenCode's conversations: ${text}`.slice(0, 300), actions: logs });
    return false;
  }
  let reading = { at: 0, procs: [], tabs: new Map(), active: new Set() };
  let readingKey = '';
  let pages = null;
  let timers = [];
  let dbStamp = '';
  let announced = '';
  /* The terminal interface's tabs as the last poll saw them (null before the first), when what runs elsewhere was last
     read, and whether the database has changed since then. */
  let tabsSeen = null;
  let scannedAt = 0;
  let rescanDue = false;
  /* Set when this window makes a change (changed() or an action): the next reading takes in OpenCode's database at
     once, where a change made elsewhere may wait (session-index.js holding()). */
  let own = false;
  const takeOwn = () => { const v = own; own = false; return v; };
  let today = { day: 0, at: 0, stamp: '', stats: null };
  let account = { id: null, at: 0, record: null };
  let accountReading = null;
  let accountKey = '';
  /* missing: the last listing did not find OpenCode. old: the too-old message of the last listing, or ''.
     statsFailed: today's statistics could not be read last time. */
  let missing = false, old = '', statsFailed = false;
  /* Tells the core when Account & usage would read differently. */
  function retellAccount() {
    const k = JSON.stringify(accountOf(account.id));
    if (k !== accountKey) { accountKey = k; accountChanged.fire(); }
  }

  const fire = () => changed.fire();

  /* Scans only while the list reads rows: the first listSessions call starts them. */
  function startWatching() {
    if (timers.length) return;
    const every = deps.setInterval || setInterval;
    timers.push(every(() => { rescanNow(); }, platform === 'linux' ? SCAN_MS : SLOW_SCAN_MS));
    timers.push(every(() => {
      try { if (typeof deps.onPoll === 'function') deps.onPoll(); } catch (e) { log(`a poll listener failed: ${e.message}`); }
      pollDb().catch(() => {});
    }, DB_POLL_MS));
    for (const t of timers) if (t && typeof t.unref === 'function') t.unref();
  }

  async function pollDb() {
    const s = typeof deps.index.stamp === 'function' ? await deps.index.stamp() : '';
    const tabs = typeof deps.elsewhere.tabsStamp === 'function' ? await deps.elsewhere.tabsStamp().catch(() => tabsSeen) : null;
    if (s && dbStamp && s !== dbStamp) rescanDue = true;
    if ((tabsSeen !== null && tabs !== tabsSeen) || (rescanDue && now() - scannedAt >= RESCAN_MS)) rescanNow();
    tabsSeen = tabs;
    const theirs = s && dbStamp && typeof deps.index.othersReading === 'function' ? await deps.index.othersReading(s).catch(() => '') : '';
    const news = !!theirs && theirs !== announced;
    if (s && dbStamp && (s !== dbStamp || news)) {
      /* While the change waits, dbStamp stays as it is, so the first poll after the wait announces it. */
      if (!news && typeof deps.index.holding === 'function' && (await deps.index.holding()) > 0) return;
      if (theirs) announced = theirs;
      account.at = 0; fire(); accountChanged.fire();
    }
    if (s) dbStamp = s;
  }

  const keyOf = (r) => JSON.stringify([r.procs.map((p) => [p.pid, p.role, p.folder]), [...r.tabs].map(([k, v]) => [k, [...v]]), [...r.active]]);

  const rescanNow = () => { rescan().catch((e) => log(`scanning for OpenCode elsewhere failed: ${e.message}`)); };

  async function rescan() {
    scannedAt = now();
    rescanDue = false;
    const r = await deps.elsewhere.scan();
    const k = keyOf(r);
    reading = r;
    if (k !== readingKey) { readingKey = k; fire(); }
    return r;
  }

  async function others() {
    if (typeof deps.otherWindows !== 'function') return new Map();
    try { return new Map(((await deps.otherWindows()) || []).filter((c) => c && c.sessionId).map((c) => [c.sessionId, c])); } catch (_) { return new Map(); }
  }

  /* What the host says of its conversations, by id: { activity, waitingFor } for one that runs a turn, waits for an
     answer or runs background work, in the shape of a window's report, and lastReplyAt when its last reply landed,
     which marks one that answered with no page of it unread before OpenCode's records are read again, and quietAt when
     its latest turn ended answering with quiet replies only, which lastReplyAt leaves out. Every one the
     host keeps open is there, with `kept`: OpenCode keeps its program running while a conversation is open in it, so
     the row is `live`. */
  async function hostRuns() {
    const out = new Map();
    if (typeof deps.hosted !== 'function') return out;
    let list = null;
    try { list = await deps.hosted(); } catch (_) { list = null; }
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || typeof c.id !== 'string' || !c.id) continue;
      const r = { kept: true };
      if (['working', 'waiting', 'background'].includes(c.state)) {
        r.activity = c.state;
        if (c.state === 'waiting' && c.waitingFor && typeof c.waitingFor === 'object') {
          r.waitingFor = reasonOf(c.waitingFor) || { kind: 'permission' };
        }
      }
      if (Number(c.lastReplyAt) > 0) r.lastReplyAt = Number(c.lastReplyAt);
      if (Number(c.quietAt) > 0) r.quietAt = Number(c.quietAt);
      out.set(c.id, r);
    }
    return out;
  }

  /* What this window last knew of each conversation it had open: { s, at }, its manager snapshot and when. A
     conversation that closes here before OpenCode's records have it, as a new one does when its first turn runs, is
     listed from that until they do, rather than missing from the list. */
  const lastHere = new Map();
  /* The records of the last reading that came within its wait, and the folders it read them for ({ key, records }):
     what a reading that takes longer than READ_WAIT_MS gives meanwhile. */
  let lastRecords = null;
  const wait = deps.setTimeout || setTimeout;
  const unwait = deps.clearTimeout || clearTimeout;
  /* { r } or { e } of promise `p` once it settles, or null when it has not within `ms`. */
  function soon(p, ms) {
    let t = null;
    return Promise.race([p.then((r) => ({ r }), (e) => ({ e })), new Promise((done) => { t = wait(() => done(null), ms); })]).finally(() => unwait(t));
  }
  /* The conversations this window saw a message sent in: none of them is an empty one, whatever OpenCode's records read
     before that message say. */
  const sentHere = new Set();
  const openCodes = (id) => { try { return typeof deps.isOpenCode !== 'function' || deps.isOpenCode(id) === true; } catch (_) { return false; } };
  const noteHere = (id) => {
    try {
      if (id && openCodes(id) && deps.manager.has(id)) {
        const snap = deps.manager.snapshot(id);
        if (snap) { lastHere.set(id, { s: snap, at: now() }); if (Number(snap.lastUserAt) > 0) sentHere.add(id); }
      }
    } catch (_) { /* not kept */ }
  };
  /* A record in session-index.js's shape from what the window knew; lastTurnAt says it ran a turn. */
  const recordOfHere = (id, snap) => ({ id, title: snap.named === false || snap.title === 'New conversation' ? '' : String(snap.title || ''), cwd: String(snap.cwd || ''),
    parentId: '', forkOf: '', createdAt: Number(snap.lastUserAt) || Number(snap.lastActiveAt) || 0, lastActiveAt: Number(snap.lastActiveAt) || 0,
    lastReplyAt: Number(snap.lastReplyAt) || 0, lastTurnAt: Number(snap.lastUserAt) || 0, viewedAt: 0, archivedAt: 0, busy: false, cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, model: '', outcome: '', fromWindow: true });

  /* The record of the conversation in front, and today's statistics, read for accountOf(). The record comes from the
     last reading of the list; the statistics are read on a new day, or, after OpenCode's database has changed, at
     most once a minute, as session-index.js holding() allows. */
  function readAccount(sessionId) {
    if (accountReading) return;
    accountReading = (async () => {
      const all = await deps.index.all().catch(() => []);
      const record = sessionId ? all.find((x) => x.id === sessionId) || null : null;
      if (typeof deps.stats === 'function' && !old) {
        const t = now();
        const zone = deps.timeZone ? deps.timeZone() : '';
        const day = startOfDay(t, zone);
        /* Taken before the reading: a write made while it runs is then read the next time. */
        const stamp = typeof deps.index.stamp === 'function' ? await deps.index.stamp().catch(() => '') : '';
        const held = async () => typeof deps.index.holding === 'function' && (await deps.index.holding().catch(() => 0)) > 0;
        const stale = statsFailed || !stamp || stamp !== today.stamp;
        if (today.day !== day || (t - today.at > 60000 && stale && !(today.stats && !statsFailed && await held()))) {
          try { today = { day, at: t, stamp, stats: await deps.stats(day, t, zone) }; statsFailed = false; } catch (e) {
            /* A failed reading also waits a minute before the next try: each try can start a private server. */
            today = { day, at: t, stamp: '', stats: today.day === day ? today.stats : null };
            statsFailed = true;
            log(`reading OpenCode's statistics failed: ${e.message}`);
          }
        }
      }
      account = { id: sessionId, at: now(), record };
    })().catch((e) => log(`reading Account & usage failed: ${e.message}`)).finally(() => {
      accountReading = null;
      retellAccount();
    });
  }

  /* The single row Account & usage shows, with the reason, when there is nothing else to show. Leaving the part out
     would look as if this extension had no usage figures at all. */
  function stateRow() {
    const m = typeof deps.models === 'function' ? deps.models() || {} : {};
    if (missing) return { label: 'OpenCode', value: 'Not found', tooltip: 'Install OpenCode 2, or set agentTower.chat.opencode.path to the one you have' };
    if (old) return { label: 'OpenCode', value: 'Too old', tooltip: old.slice(0, 300) };
    if (m.listed && !m.count) return { label: 'Provider', value: 'No provider configured', tooltip: 'Connect one from the model picker in a chat tab' };
    if (statsFailed) return { label: 'Usage', value: 'Not available', tooltip: 'OpenCode\'s statistics could not be read; Show Logs has the error' };
    return { label: 'Usage', value: account.at ? 'Nothing recorded today' : 'Reading' };
  }

  /* The OpenCode rows of Account & usage, built from the last reading. */
  function accountOf(sessionId) {
    /* Figures read before OpenCode went missing or became too old are not shown as current. */
    if (missing || old) return { rows: [stateRow()], bars: [], links: [] };
    const rows = [];
    const r = account.id === sessionId ? account.record : null;
    const here = sessionId && deps.manager.has(sessionId) ? deps.manager.snapshot(sessionId) : null;
    const model = (here && here.model) || (r && r.model) || '';
    if (model) {
      const provider = model.split('/')[0];
      rows.push({ label: 'Provider', value: (deps.providerName && deps.providerName(provider)) || provider });
      rows.push({ label: 'Model', value: model.slice(provider.length + 1) || model });
    }
    if (today.stats) rows.push({ label: 'Today, all conversations', value: money(Number(today.stats.cost) || 0), tooltip: 'What OpenCode recorded for every conversation since midnight' });
    const conversation = r ? {
      title: (here && here.title !== 'New conversation' && here.title) || r.title || 'New conversation',
      rows: [
        { label: 'Cost', value: money(r.cost) },
        { label: 'Tokens', value: `${count(r.tokens.input)} in · ${count(r.tokens.output)} out`, tooltip: `Cache read ${count(r.tokens.cacheRead)}, cache write ${count(r.tokens.cacheWrite)}, reasoning ${count(r.tokens.reasoning)}` },
      ],
    } : undefined;
    if (!rows.length && !conversation) rows.push(stateRow());
    return { rows: rows.slice(0, 12), bars: [], links: [], ...(conversation ? { conversation } : {}) };
  }

  function backgroundLines(list) {
    return (Array.isArray(list) ? list : []).slice(0, 6).map((b) => (b.kind === 'subagent'
      ? `Subagent still running: ${b.title || 'untitled'}`
      : `Command still running: ${b.title || 'a command'}${b.pid ? ` (process ${b.pid})` : ''}`).slice(0, 200));
  }

  const platform = deps.platform || process.platform;
  const same = (a, b) => within(a, b, platform) && within(b, a, platform);
  /* Whether `dir` is in one of `dirs`, as named or with the symbolic links on both sides resolved: Agent Tower passes
     the folders' real paths, while a conversation open here can name its folder through a link. */
  const inDirs = (dir, dirs) => dirs.some((d) => within(dir, d, platform)) || dirs.some((d) => within(realPath(dir), realPath(d), platform));

  /* The window's folders, plus the linked worktrees of their repositories that are not already among them. */
  async function scope(folders) {
    let trees = [];
    if (deps.git) {
      for (const f of folders) {
        for (const t of await deps.git.worktreesOf(f).catch(() => [])) {
          if (!folders.some((x) => same(x, t.dir)) && !trees.some((x) => same(x.dir, t.dir))) trees.push(t);
        }
      }
    }
    const dirs = [...folders, ...trees.filter((t) => !folders.some((f) => within(t.dir, f, platform))).map((t) => t.dir)];
    return { dirs, trees };
  }

  /* The worktree that holds a folder; with one worktree inside another, the innermost. */
  function treeOf(cwd, trees) {
    let best = null;
    for (const t of trees) if (within(cwd, t.dir, platform) && (!best || t.dir.length > best.dir.length)) best = t;
    return best ? best.name : '';
  }

  /* The engine's conversation open here, as the session manager holds it, or null. */
  const convOf = (id) => {
    try { const e = typeof deps.manager.get === 'function' ? deps.manager.get(id) : null; return (e && e.conversation) || null; } catch (_) { return null; }
  };
  /* Whether a row open here offers Stop...: its turn runs or waits, or it runs background work of its own. */
  const stoppableHere = (id, here) => conversationStop.canStop('opencode', convOf(id))
    && (['working', 'waiting'].includes(here.activity) || conversationStop.workOf(here).stops.length > 0);
  const outlives = (id) => { try { return typeof deps.goesOn === 'function' && deps.goesOn(id) === true; } catch (_) { return false; } };
  const hostUnshown = (id) => { try { return typeof deps.hostUnshown === 'function' && deps.hostUnshown(id) === true; } catch (_) { return false; } };
  const unshownHere = (id) => { try { return typeof deps.manager.unshown === 'function' && deps.manager.unshown(id) === true; } catch (_) { return false; } };
  /* One the conversation host runs with no window showing it opens here with no page, to be stopped. */
  const opensUnshown = (id) => outlives(id) && typeof deps.openUnshown === 'function' && hostUnshown(id);
  /* Whether it is open here, opening it with no page first when the host runs it with no window showing it. */
  async function loaded(id) {
    if (deps.manager.has(id)) return true;
    if (!opensUnshown(id)) return false;
    try { await deps.openUnshown(id); } catch (e) { log(`opening ${id} with no page failed: ${(e && e.message) || e}`); }
    return deps.manager.has(id);
  }
  /* Whether a row not open here offers Stop...: the host runs it with no window showing it, and its turn runs or waits
     there, or its background work runs. */
  const stoppableThere = (id, host) => !!host && ['working', 'waiting', 'background'].includes(host.activity) && opensUnshown(id);
  /* Whether OpenCode's background service runs a turn of record `r` for a client that none of its `places` is (its web
     or desktop client, or a terminal interface whose tab has closed), as reading `at` says: its row runs that turn, and
     Stop... interrupts it there (stopInService()), as that client's own stop does. */
  const inService = (r, places, at = reading) => !!r && r.busy === true && at.active.has(r.id) && !places.length && typeof deps.index.interrupt === 'function';
  /* The conversations whose turn the service was asked to interrupt, id -> when: each listing reads the service again
     until it no longer runs them, for at most INTERRUPT_READ_MS. */
  const interrupted = new Map();
  function rowOf(r, known, far, trees, branches, locked, hosted) {
    const here = deps.manager.has(r.id) ? deps.manager.snapshot(r.id) : null;
    const away = far.get(r.id);
    const host = (hosted && hosted.get(r.id)) || null;
    const places = deps.elsewhere.placesOf(r, reading, known);
    /* OpenCode records the reply of a turn that ended with quiet replies only, which leaves nothing to read: a record no
       later than the end of that turn (`quietAt`) as this window or the conversation host saw it is not the last reply,
       and the session list counts the conversation seen up to then (engine-source.js toSession does the same). */
    const quietAt = here ? Number(here.quietAt) || 0 : (host && Number(host.quietAt)) || 0;
    const listed = quietAt && r.lastReplyAt <= quietAt ? 0 : r.lastReplyAt;
    /* No message yet. Open in this window, it is listed as a new conversation of the user's (`blank`, titled New
       conversation), like the Claude Code and Codex sources' new conversations (engine-source.js). Otherwise it is
       `empty`, which the list leaves out while it hides background runs. */
    const unsent = deps.elsewhere.kindOf(r, known) === 'user' && !r.busy && !r.lastReplyAt && !r.lastTurnAt && !r.forkOf && !(here && here.lastUserAt) && !sentHere.has(r.id)
      && !(host && host.activity);
    const row = {
      sessionId: r.id,
      title: String((here && here.title !== 'New conversation' && here.title) || r.title || 'New conversation').slice(0, 500),
      cwd: r.cwd,
      createdAt: r.createdAt,
      lastActiveAt: Math.max(r.lastActiveAt, here ? here.lastUserAt || 0 : 0, here ? here.lastReplyAt || 0 : 0, (host && host.lastReplyAt) || 0),
      lastReplyAt: Math.max(listed, here ? here.lastReplyAt || 0 : 0, (host && host.lastReplyAt) || 0),
      kind: unsent && !here ? 'empty' : deps.elsewhere.kindOf(r, known),
    };
    if (unsent && here) row.blank = true;
    if (r.project) row.project = String(r.project).slice(0, 120);
    const sent = Math.max(here ? here.lastUserAt || 0 : 0, away ? away.lastUserAt || 0 : 0);
    if (sent || r.lastTurnAt) row.lastUserAt = sent || r.lastTurnAt;
    if (r.parentId) row.parentId = r.parentId;
    /* OpenCode's record of showing it, or this window's chat page shown in front later (session-manager.js viewed()). */
    const viewed = Math.max(Number(r.viewedAt) || 0, here ? Number(here.viewedAt) || 0 : 0);
    if (viewed) row.viewedAt = viewed;
    if (quietAt) row.quietAt = quietAt;
    const branch = branches.get(r.cwd);
    if (branch) row.branch = branch.slice(0, 200);
    const tree = treeOf(r.cwd, trees);
    if (tree) row.worktree = tree.slice(0, 100);
    const state = here || away || (host && host.activity ? host : null);
    if (state && ['working', 'waiting', 'background'].includes(state.activity)) {
      row.activity = state.activity;
      row.running = true;
      if (state.waitingFor) row.waitingFor = state.waitingFor;
    } else if (places.some((p) => p.running)) {
      row.activity = 'working';
      row.running = true;
    } else if (!state && inService(r, places)) {
      row.activity = 'working';
      row.running = true;
    } else {
      row.activity = 'stopped';
      row.running = false;
    }
    const service = !state && !places.length && row.running;
    if (places.length) row.elsewhere = places;
    if (host && host.kept) row.live = true;
    /* The conversation host holding it while this window has no page of it open is named as Claude Code's and Codex's
       rows name that process (engine-source.js BACKGROUND_PLACE) and marked `background`: with the row `live`, the
       session list takes it for the host this window runs it in (src/session-list.js inHost), so that a temporary
       conversation the host runs is not taken for closed, while the row is drawn and deleted as one its agent runs
       with no tab open, and opens here as one not open elsewhere. */
    if (host && host.kept && !here) {
      row.elsewhere = (row.elsewhere || []).concat({ kind: 'other', label: HOST_PLACE, detail: [], running: !!host.activity, background: true });
    }
    /* For one open here, whether its program runs now (`alive`, docs/protocol.md Session), which its row's icon shows. */
    if (here && typeof deps.programRuns === 'function') {
      let alive = null;
      try { alive = deps.programRuns(r.id); } catch (_) { alive = null; }
      if (typeof alive === 'boolean') row.alive = alive;
    }
    const processes = (here ? 1 : 0) + (locked && !locked.has(r.id) ? 0 : deps.holder(r.id) ? 1 : 0) + places.length;
    if (processes > 1) row.processes = processes;
    const hover = [...backgroundLines(here && here.background), ...(service ? [SERVICE_LINE] : [])];
    if (hover.length) row.hover = hover;
    /* Its backgroundCount, as engine-source.js toSession sets it. */
    const work = backgroundCount(here);
    if (work) row.backgroundCount = work;
    if (deps.canFork && deps.canFork(r.id) && !r.parentId) row.actions = ['fork'];
    if (here ? stoppableHere(r.id, here) : stoppableThere(r.id, host) || service) row.stoppable = true;
    let steward = false;
    try { steward = typeof deps.steward === 'function' && deps.steward(r.id) === true; } catch (_) { steward = false; }
    if (steward) row.steward = true;
    return row;
  }

  async function allRows(folders) {
    const t0 = now();
    const took = [];
    const mark = (what) => { took.push([what, now()]); };
    startWatching();
    if (!reading.at) { await rescan().catch(() => {}); mark('looking for OpenCode elsewhere'); }
    /* A turn Stop... interrupted in the background service leaves the rows as soon as the service no longer runs it. */
    if (interrupted.size) {
      await rescan().catch(() => {});
      for (const [id, at] of [...interrupted]) if (!reading.active.has(id) || now() - at > INTERRUPT_READ_MS) interrupted.delete(id);
    }
    const { dirs, trees } = await scope(folders);
    mark('the worktrees');
    let records;
    const read = deps.index.list({ folders: dirs, fresh: takeOwn() });
    let early = false;
    const ownIds = typeof deps.manager.ids === 'function' ? deps.manager.ids() : [];
    const key = JSON.stringify(dirs);
    const before = lastRecords && lastRecords.key === key ? lastRecords.records : null;
    if (before || ((lastHere.size || ownIds.length) && typeof deps.index.readStamp === 'function' && !deps.index.readStamp())) {
      /* A reading that takes longer than READ_WAIT_MS gives the records read last for these folders, or before the
         first reading none, beside the conversations this window knows; the list reads again once it is done. One that
         fails then says why above the list, as one that fails in time does, until a reading comes in time. */
      const quick = await soon(read, READ_WAIT_MS);
      if (!quick) { early = true; records = before || []; read.then(() => fire(), (e) => { noteFailure(e); fire(); }); }
      else if (quick.e) { if (noteFailure(quick.e)) return []; throw quick.e; }
      else records = quick.r;
    } else {
      try { records = await read; } catch (e) {
        if (noteFailure(e)) return [];
        throw e;
      }
    }
    mark("OpenCode's records");
    if (!early) {
      lastRecords = { key, records };
      setNotice(null);
      /* No statistics were read while OpenCode was too old; clearing account.at makes Account & usage read them when it
         next asks. */
      if (missing || old) { if (old) account.at = 0; missing = false; old = ''; retellAccount(); }
      if (typeof deps.noted === 'function') { try { deps.noted(records); } catch (e) { log(`noting OpenCode's records failed: ${e.message}`); } }
    }
    const known = deps.elsewhere.noteRuns(records, reading);
    const far = await others();
    mark('the other windows');
    const hosted = await hostRuns();
    mark('the conversation host');
    const branches = new Map();
    if (deps.git) {
      for (const cwd of new Set(records.map((r) => r.cwd).filter(Boolean))) branches.set(cwd, await deps.git.branchOf(cwd).catch(() => ''));
      mark(`the branches of ${branches.size} folder${branches.size === 1 ? '' : 's'}`);
    }
    if (now() - t0 >= SLOW_ROWS_MS) {
      let at = t0;
      log(`reading the rows took ${now() - t0} ms: ${took.map(([what, t]) => { const ms = t - at; at = t; return `${what} ${ms} ms`; }).join(', ')} (${records.length} record${records.length === 1 ? '' : 's'})`);
    }
    /* The stamp of the rows just listed, which is older than the database's while a change waits. */
    if (typeof deps.index.readStamp === 'function') dbStamp = deps.index.readStamp() || dbStamp;
    else if (typeof deps.index.stamp === 'function') dbStamp = await deps.index.stamp().catch(() => dbStamp);
    let locked = null;
    try { locked = typeof deps.locked === 'function' ? deps.locked() : null; } catch (_) { locked = null; }
    for (const id of typeof deps.manager.ids === 'function' ? deps.manager.ids() : []) noteHere(id);
    const listed = new Set(records.map((r) => r.id));
    const kept = [];
    for (const [id, k] of [...lastHere]) {
      if (listed.has(id) || now() - k.at > KEEP_CLOSED_MS) { lastHere.delete(id); continue; }
      /* A conversation from another project stays listed while its page is in this window, under that project's
         name. */
      const outside = !k.s.cwd || !inDirs(k.s.cwd, dirs);
      if (outside && !(k.s.cwd && deps.manager.has(id))) continue;
      kept.push(Object.assign(recordOfHere(id, k.s), outside ? { project: path.basename(k.s.cwd) || k.s.cwd } : {}));
    }
    return records.concat(kept).map((r) => rowOf(r, known, far, trees, branches, locked, hosted));
  }

  /* Why a conversation cannot be opened here or deleted now, or '' when nothing stops it. `held`, when given, gets in
     `openIn` the label of the program found to have it open. For a delete (`deleting`), one open here with no page, as
     Stop... opens one the conversation host runs, is let go of here once nothing runs in it, which its snapshot here
     says sooner than the host's state file does; and one the host still runs a turn, a wait or background work in is
     refused. */
  async function busyReason(id, held, { deleting = false } = {}) {
    let letGo = false;
    if (deps.manager.has(id)) {
      if (!deleting || !unshownHere(id)) return 'it is open in this window; close its tab first';
      const s = deps.manager.snapshot(id);
      if (s && ['working', 'waiting', 'background'].includes(s.activity)) return 'it is still running';
      deps.manager.letGo(id);
      if (deps.manager.has(id)) return 'it is open in this window; close its tab first';
      letGo = true;
    }
    if (deps.holder(id)) return 'it is open in another VS Code window; close it there first';
    if (deleting && !letGo) {
      const there = (await hostRuns()).get(id);
      if (there && there.activity) return 'it is still running in the Agent Tower background process';
    }
    /* The record's id and folder do not change, and it counts as running a turn only while the background service
       says so, so the last reading serves. */
    const r = typeof deps.index.find === 'function' ? await deps.index.find(id) : (await deps.index.all({ fresh: true })).find((x) => x.id === id);
    if (!r) return '';
    const fresh = await rescan().catch(() => reading);
    const places = deps.elsewhere.placesOf(r, fresh);
    if (places.length) {
      if (held) held.openIn = places[0].label;
      return `it is in use elsewhere (${places[0].label}); close it there first`;
    }
    if (r.busy && fresh.active.has(id)) return "it is running a turn in OpenCode's background service";
    return '';
  }

  /* Whether OpenCode's background service runs a turn of `id` now for none of the places it is open in, read afresh. */
  async function serviceTurn(id) {
    if (typeof deps.index.interrupt !== 'function') return false;
    const r = typeof deps.index.find === 'function' ? await deps.index.find(id) : (await deps.index.all({ fresh: true })).find((x) => x.id === id);
    if (!r) return false;
    const fresh = await rescan().catch(() => reading);
    return inService(r, deps.elsewhere.placesOf(r, fresh), fresh);
  }
  /* Stop... on such a turn: the service interrupts it (session-index.js interrupt()), as the terminal interface's Escape
     does. What it left running outside OpenCode goes on, and no message waits here to go in. */
  async function stopInService(id) {
    log(`stopping ${id} from the session list: interrupting its turn in OpenCode's background service`);
    try { await deps.index.interrupt(id); } catch (e) {
      const why = `OpenCode's background service did not interrupt it: ${String((e && e.message) || e).slice(0, 200)}`;
      log(`stopping ${id}: ${why}`);
      return { sessionId: id, outcome: 'failed', reason: why };
    }
    interrupted.set(id, now());
    own = true;
    await rescan().catch(() => {});
    return { sessionId: id, outcome: 'done', reason: '' };
  }

  const canTemporary = () => {
    try { return !!deps.temporary && typeof deps.removeTemporary === 'function' && deps.temporary.supported() === true; } catch (_) { return false; }
  };
  const canClose = () => typeof deps.tabbed === 'function' && typeof deps.closeTabs === 'function';

  /* Agent Tower asks for this delete once a temporary conversation's grace period has run out. */
  async function removeTemporary(id, args) {
    if (!canTemporary()) return { sessionId: id, outcome: 'refused', reason: 'Not deleted: this window does not keep temporary conversations.' };
    if (!deps.temporary.registered(id)) return { sessionId: id, outcome: 'refused', reason: 'Not deleted: it is not a temporary conversation.' };
    const why = (await busyReason(id)) || (deps.tabbed && deps.tabbed(id) ? 'it has a tab in this window; close it first' : '');
    if (why) return { sessionId: id, outcome: 'refused', reason: `Not deleted: ${why}.` };
    const all = await deps.index.all({ fresh: true });
    await deps.removeTemporary(id, { children: descendants(all, id), gone: !all.some((r) => r.id === id), ...(args && args.keepScratch === true ? { keepScratch: true } : {}) });
    lastHere.delete(id);
    sentHere.delete(id);
    deps.index.invalidate();
    return { sessionId: id, outcome: 'done' };
  }

  async function one(action, id, args) {
    switch (action) {
      case 'open': {
        const held = {};
        const why = await busyReason(id, held).catch(() => '');
        /* The program that has it open is named, so that the session list says it as of a row it lists open there. */
        if (why && !why.startsWith('it is open in this window')) return { sessionId: id, outcome: 'refused', reason: `Not opened: ${why}.`, ...(held.openIn ? { openIn: held.openIn } : {}) };
        /* Agent Tower's for a supervisor: `background`, its tab opens behind the one in front; `unshown`, no tab. */
        const how = placeOf(args);
        return (await deps.open(id, (args && args.where) || 'tab', how)) ? { sessionId: id, outcome: 'done' } : { sessionId: id, outcome: 'failed', reason: 'The conversation could not be opened.' };
      }
      case 'rename': {
        const by = args && args.by != null && args.by !== '' ? args.by : 'user';
        if (by !== 'user' && by !== 'supervisor') return { sessionId: id, outcome: 'refused', reason: `Not renamed: by is user or supervisor, not ${JSON.stringify(String(by).slice(0, 40))}.` };
        const steward = args && typeof args.steward === 'string' ? args.steward.trim() : '';
        const title = deps.records ? titles.cleanTitle(args && args.title) : String((args && args.title) || '').trim();
        if (!title) return { sessionId: id, outcome: 'refused', reason: 'A title cannot be empty.' };
        if (!deps.canRename()) return { sessionId: id, outcome: 'refused', reason: 'Renaming a conversation needs OpenCode 2.' };
        if (!deps.records) {
          await deps.rename(id, title);
        } else {
          if (by === 'supervisor') {
            const r = (await deps.index.all({ fresh: true })).find((x) => x.id === id);
            if (r) deps.records.noteListed([r]);
            /* Its reason as it is, as rename-record.js gives it: the supervisor's own tool says that nothing was done. */
            const why = titles.checkSource(deps.records.read(id), now()).reason || titles.checkWidth(title);
            if (why) return { sessionId: id, outcome: 'refused', reason: why };
          }
          await deps.records.rename(id, title, { by, steward }, deps.rename);
        }
        deps.index.invalidate();
        return { sessionId: id, outcome: 'done' };
      }
      case 'delete': {
        if (args && args.temporary === true) return removeTemporary(id, args);
        const why = await busyReason(id, null, { deleting: true });
        if (why) return { sessionId: id, outcome: 'refused', reason: `Not deleted: ${why}.` };
        /* keepScratch: the scratch folder stays, for Agent Tower to remove if the user leaves it ticked. */
        await (args && args.keepScratch === true ? deps.remove(id, { keepScratch: true }) : deps.remove(id));
        lastHere.delete(id);
        sentHere.delete(id);
        deps.index.invalidate();
        return { sessionId: id, outcome: 'done' };
      }
      /* Agent Tower's closeConversation() sends this only for a conversation that is not working, running background
         work or waiting for an answer, or once its caller has confirmed. Closing the last tab releases the conversation
         in this window; a running turn goes on in the conversation host and is stopped without one (session-manager.js
         detach). OpenCode keeps the conversation. */
      case 'close': {
        if (!canClose()) return { sessionId: id, outcome: 'refused', reason: 'Not closed: this window cannot close conversation tabs.' };
        if (!deps.tabbed(id)) return { sessionId: id, outcome: 'refused', reason: 'Not closed: it is not shown in this window.' };
        if ((await deps.closeTabs(id)) === false) return { sessionId: id, outcome: 'failed', reason: 'Its tab did not close.' };
        return { sessionId: id, outcome: 'done' };
      }
      case 'fork': {
        if (!deps.canFork || !deps.canFork(id)) return { sessionId: id, outcome: 'refused', reason: 'This version of OpenCode cannot fork conversations.' };
        await deps.fork(id);
        deps.index.invalidate();
        return { sessionId: id, outcome: 'done' };
      }
      /* Stop... once the user confirmed it (docs/protocol.md): the messages that wait to go in are dropped with
         `discardHeld`, and kept otherwise, to run once the turn has stopped. One the conversation host runs with no
         window showing it opens here with no page first (loaded()); a turn OpenCode's background service runs for
         another client is interrupted there (stopInService()). */
      case 'stop': {
        if (!deps.manager.has(id) && (await serviceTurn(id))) return stopInService(id);
        if (!(await loaded(id))) return { sessionId: id, outcome: 'refused', reason: 'Not stopped: it is not open in this window.' };
        const discard = !!args && args.discardHeld === true;
        log(`stopping ${id} from the session list${discard ? ', discarding the messages that wait to go in' : ''}`);
        const stopCommand = typeof deps.stopCommand === 'function' ? (entry) => deps.stopCommand(id, entry) : null;
        const r = await conversationStop.stopNow({ engine: 'opencode', conv: convOf(id), snap: deps.manager.snapshot(id), discard, stopCommand });
        if (r.outcome !== 'done') log(`stopping ${id}: ${r.reason}`);
        return { sessionId: id, ...r };
      }
      default:
        return { sessionId: id, outcome: 'refused', reason: `Agent Tower has no action named ${action}.` };
    }
  }

  const source = {
    get features() { return canTemporary() ? [...FEATURES, 'temporary'] : [...FEATURES]; },
    onDidChangeSessions: changed.event,
    onDidChangeAccountInfo: accountChanged.event,
    onDidChangeSessionsNotice: noticeChanged.event,
    sessionsNotice() { return notice ? { text: notice.text, actions: notice.actions.map((a) => ({ ...a })) } : null; },

    async listSessions({ folders = [], cursor = null, limit = 500 } = {}) {
      const max = Math.max(1, Math.min(Number(limit) || 500, 2000));
      if (!cursor || !pages) pages = await allRows((Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && f));
      const from = cursor ? Number(cursor) || 0 : 0;
      const sessions = pages.slice(from, from + max);
      const next = from + max < pages.length ? String(from + max) : null;
      if (!next) pages = cursor ? null : pages;
      return { sessions, cursor: next };
    },

    get sessionActions() {
      let first = 'tab';
      try { first = typeof deps.firstPlace === 'function' ? deps.firstPlace() : 'tab'; } catch (_) { /* a tab */ }
      /* The first place of `open` is where the list opens a row that names none and has no last place. */
      return Object.freeze({ open: first === 'sidebar' ? ['sidebar', 'tab'] : ['tab', 'sidebar'], openAsSet: true, create: ['tab', 'sidebar'],
        rename: !!deps.canRename(), delete: true, close: canClose(), stop: true,
        own: deps.canFork && deps.canFork() ? [{ id: 'fork', title: 'Fork Conversation' }] : [] });
    },

    async runSessionAction(action, sessionIds, args) {
      own = true;
      if (action === 'create') {
        const temporary = !!args && args.temporary === true;
        if (temporary && !canTemporary()) return { results: [{ sessionId: '', outcome: 'refused', reason: 'Not started: this window cannot start temporary conversations.' }] };
        try {
          /* A model or effort a supervisor named, checked against what OpenCode lists (deps.pickModel). */
          const want = { model: args && typeof args.model === 'string' ? args.model : '', effort: args && typeof args.effort === 'string' ? args.effort : '' };
          let picked = null;
          if (want.model || want.effort) {
            picked = typeof deps.pickModel === 'function' ? await deps.pickModel('opencode', want) : null;
            if (!picked || picked.why) return { results: [{ sessionId: '', outcome: 'refused', reason: (picked && picked.why) || 'OpenCode cannot start a conversation with a chosen model in this window' }] };
          }
          const chose = Object.assign(picked && picked.model ? { model: picked.model } : {}, picked && picked.effort ? { effort: picked.effort } : {});
          const id = await deps.create((args && args.where) || 'tab', Object.assign(temporary ? { temporary: true } : {}, placeOf(args), firstOf(args), folderOf(args), chose));
          if (temporary && id) deps.temporary.answered(id);
          fire();
          return { results: [Object.assign({ sessionId: id || '', outcome: 'done' }, chose)] };
        } catch (e) { return { results: [{ sessionId: '', outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) }] }; }
      }
      const results = [];
      for (const id of Array.isArray(sessionIds) ? sessionIds : []) {
        try { results.push(await one(action, String(id), args || {})); } catch (e) {
          results.push({ sessionId: String(id), outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) });
        }
      }
      fire();
      return { results };
    },

    async describeDeletion(sessionIds) {
      const ids = Array.isArray(sessionIds) ? sessionIds : [];
      let all = await deps.index.all().catch(() => []);
      if (ids.some((id) => !all.some((r) => r.id === id))) all = await deps.index.all({ fresh: true }).catch(() => all);
      /* The scratch folders of it and its subagents, named apart for Agent Tower to list: it sends keepScratch, and the
         delete leaves them to it. */
      const scratchOf = (x) => { try { const d = typeof deps.scratchOf === 'function' ? deps.scratchOf(x) : null; return d && fs.existsSync(d) ? [d] : []; } catch (_) { return []; } };
      return ids.map((id) => {
        const children = all.filter((r) => r.parentId === id).length;
        const scratch = [id, ...descendants(all, id)].flatMap(scratchOf);
        return { sessionId: id, what: children ? `The conversation and the sessions of its ${children} subagent${children === 1 ? '' : 's'}, from OpenCode's database` : "The conversation, from OpenCode's database", scratch };
      });
    },

    /* What Stop... stops and leaves running in each conversation open here, and the messages that wait to go in, for its
       confirmation (docs/protocol.md describeStop). One the conversation host runs with no window showing it opens here
       with no page first, as the 'stop' action opens it; a turn OpenCode's background service runs for another client
       is said as the one that stops; one that cannot be opened here is left out. */
    async describeStop(sessionIds) {
      const out = [];
      for (const id of (Array.isArray(sessionIds) ? sessionIds : []).map(String).slice(0, 20)) {
        if (!deps.manager.has(id) && (await serviceTurn(id).catch(() => false))) {
          out.push({ sessionId: id, stops: [...SERVICE_PLAN.stops], keeps: [...SERVICE_PLAN.keeps], held: [], kept: '' });
          continue;
        }
        const conv = (await loaded(id)) ? convOf(id) : null;
        if (!conversationStop.canStop('opencode', conv)) continue;
        try { out.push({ sessionId: id, ...(await conversationStop.planOf({ engine: 'opencode', conv, snap: deps.manager.snapshot(id) })) }); } catch (e) {
          log(`what stopping ${id} stops: ${(e && e.message) || e}`);
        }
      }
      return out;
    },

    /* Every row comes with its state already read. */
    wantSessionDetail() {},

    async importSessions({ folders = [] } = {}) {
      const records = await deps.index.list({ folders: (await scope((Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && f))).dirs, fresh: true });
      return { archived: records.filter((r) => r.archivedAt).map((r) => ({ sessionId: r.id, at: r.archivedAt })), groups: [], pinned: [], colors: {} };
    },

    async noteSeen(sessionIds, seen) {
      if (seen !== true || typeof deps.markViewed !== 'function') return;
      const all = await deps.index.all({ fresh: true }).catch(() => []);
      for (const id of Array.isArray(sessionIds) ? sessionIds : []) {
        const r = all.find((x) => x.id === id);
        if (!r || !r.lastReplyAt || r.viewedAt >= r.lastReplyAt) continue;
        try { await deps.markViewed(id, r.lastReplyAt); } catch (e) { log(`marking ${id} viewed in OpenCode failed: ${e.message}`); }
      }
    },

    /* Agent Tower does not wait for this: it returns the last reading, and reads again (firing onDidChangeAccountInfo
       when the result changes) when that reading is of another conversation or older than ACCOUNT_MS. */
    accountInfo({ sessionId = '' } = {}) {
      if (account.id !== sessionId || now() - account.at > ACCOUNT_MS) readAccount(sessionId);
      return accountOf(sessionId);
    },

    /* Called by the extension after a change it made; the next reading takes it in from OpenCode's database at once. */
    changed() { own = true; account.at = 0; fire(); accountChanged.fire(); },
    /* Called when a page saw the program that writes its conversation start or end (src/opencode/outside.js): what
       runs elsewhere is read again at once, also within RESCAN_MS of the last reading, so that the row runs there as
       the tab is held and stops running there as the tab lets go of it. Nothing is read while the list reads no rows. */
    processesChanged() { if (timers.length) rescanNow(); },
    /* Called with news of conversation `id`, such as a turn starting or ending, or its title being read again. The rows
       are built again, and OpenCode's database is read for them as for a change made elsewhere (session-index.js
       holding()), or at once when the last reading has no session `id`. */
    touched(id) {
      noteHere(id);
      if (id && !(typeof deps.index.known === 'function' && deps.index.known(id))) own = true;
      account.at = 0; fire(); accountChanged.fire();
    },
    dispose() {
      const clear = deps.clearInterval || clearInterval;
      for (const t of timers) clear(t);
      timers = [];
      changed.clear();
      accountChanged.clear();
      noticeChanged.clear();
    },
  };
  return source;
}

module.exports = { createSessionSource, startOfDay, SCAN_MS, SLOW_SCAN_MS, RESCAN_MS };
