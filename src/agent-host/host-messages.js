// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages between conversations (src/messages.js, docs/protocol.md "Messages between conversations") carried out
 * in the conversation host, so that one conversation's message reaches another with every VS Code window closed. The
 * requests are the same files in the same folder the windows take them from; the host takes one by renaming it, as a
 * window does, so a request is carried out once whichever side takes it, and modules.js lets only one side take them
 * at a time (owner.js).
 *
 * What a window gives src/messages.js the host gives from its own conversations: the sources are the checks' registry
 * (checks.js), whose madeRequest() reads the sender's own calls in its events; the index is the host's session table;
 * the sender counts as shown when the host has it open; a message goes to the conversation through the host's
 * deliver(), which holds it back while the conversation waits for an approval or an answer; and the limit of messages
 * between two conversations in ten minutes is the one the windows write into pairs.json from their setting.
 *
 * A message for a conversation the host does not have open, as one it let go of once it had nothing pending and no
 * window showed it, opens it here first (wake()), as a scheduled task does, and then goes to it. It is not opened when it
 * was archived, when it is a temporary conversation whose tab closed, when its user set Claude Code to take no messages
 * from other conversations, or when another process has it open; the message is then not received, with the reason.
 * The list names such conversations that were active in the last STOPPED_LISTED_MS, as not running.
 *
 * start() takes requests until stop(): it watches the folder and looks again every pollMs, and removes what was left
 * behind every sweepMs. stop() resolves once the requests it was carrying out have their answers.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const messages = require('../messages');
const { privateDir, sharedHome } = require('../files');
const sessionStore = require('../session-store');
const reasons = require('../../chat/src/host/engine-source');
const tempWords = require('../temp-words');
const { closedTemporary } = require('./closed-temps');

const POLL_MS = 2000;
/* How recently a conversation the host does not have open was active for the list to name it. */
const STOPPED_LISTED_MS = 24 * 3600e3;

/*
 * The conversations src/messages.js lists from rows of the host's session table (module-api.js sessions()): `open`
 * while a window shows one (`shown`), `background` while the host runs one that no window shows, which a message
 * still reaches, and `unstarted` for a Codex conversation that has had no message yet, which takes none.
 */
function indexOf(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object').map((r) => ({ sourceId: r.sourceId, sessionId: r.sessionId,
    title: r.title, label: r.label, open: !!r.shown, background: !!r.open && !r.shown, unstarted: r.unstarted === true, running: !!r.running,
    stopped: !r.open && !r.running, lastActiveAt: Number(r.lastActiveAt) || 0 }));
}

/* Archived in a window's session list, as the host reads every project's record (schedule-dispatch.js archivedIn). */
function archivedIn(sourceId, sessionId) {
  try {
    return sessionStore.archivedIn(path.join(sharedHome(), sessionStore.STORE_DIR)).has(sessionStore.storeKey(sourceId, sessionId));
  } catch (_) { return false; }
}
const SWEEP_MS = 60000;
const STOP_WAIT_MS = 30000;

/*
 * api: the host's moduleApi(); checks: checks.js createChecks(); home: the shared folder (src/files.js sharedHome());
 * now(), log(line); claimLaterMs, verifyMs, pollMs, sweepMs as src/messages.js and this file take them.
 */
/*
 * wakeOf(api, opts)({ sourceId, sessionId }): for a conversation the host does not have open, null once the host has
 * opened it, or what keeps a message from it ({ outcome: 'notReceived', reason, waiting?, elsewhere? }): it was
 * archived, it is a temporary conversation whose tab closed, another process has it open, or it could not be opened;
 * with `inbound` (another conversation's message), also when its user set Claude Code to refuse or hold messages from
 * other conversations, read before its program starts. A supervisor's message passes that setting, as deliver() has it.
 */
function wakeOf(api, { archived = archivedIn, closedTemp = closedTemporary, inbound: checkInbound = true, log = () => {} } = {}) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  const no = (reason, more = {}) => Object.assign({ outcome: 'notReceived', reason }, more);
  return async function wake(t) {
    const key = api.hostKeyOf(t.sourceId, t.sessionId);
    if (!key || api.record(key)) return null;
    const engine = key.slice(0, key.indexOf(':'));
    if (archived(t.sourceId, t.sessionId)) return no('its conversation was archived');
    if (closedTemp(engine, t.sessionId)) return no(tempWords.REFUSED);
    if (checkInbound) {
      let row = null;
      try { row = (api.sessions() || []).find((r) => r && r.sourceId === t.sourceId && r.sessionId === t.sessionId) || null; } catch (_) { row = null; }
      const inbound = api.inbound(engine, t.sessionId, { cwd: row ? String(row.cwd || '') : '', channel: row && typeof row.channel === 'string' ? row.channel : '' });
      if (inbound === 'refuse') return no(reasons.REFUSED);
      if (inbound === 'hold') return no(reasons.HELD);
    }
    try { await api.open(t.sessionId, { engine }); } catch (e) {
      const why = String((e && e.message) || e || '').replace(/\s+/g, ' ').slice(0, 200);
      if (e && e.code === 'elsewhere') return no(why, { waiting: true, elsewhere: true });
      return no(`it could not be opened in the conversation host: ${why}`);
    }
    if (!api.record(key)) return no('the conversation host could not open it');
    say(`message for ${key}: it was not running; opened it in the conversation host`);
    return null;
  };
}

function createHostMessages(api, { checks, home, log = () => {}, now = Date.now, claimLaterMs, verifyMs, pollMs = POLL_MS, sweepMs = SWEEP_MS,
  archived = archivedIn, closedTemp = closedTemporary } = {}) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  let running = false;
  const wake = wakeOf(api, { archived, closedTemp, log: say });
  let disposed = false;
  let watcher = null;
  let poll = 0;
  let sweep = 0;
  let soon = 0;

  const index = () => {
    let rows = [];
    try { rows = api.sessions() || []; } catch (_) { rows = []; }
    return indexOf(rows);
  };
  const opts = {
    home,
    registry: checks.registry,
    deliver: async (t) => (await wake(t)) || api.deliver(api.hostKeyOf(t.sourceId, t.sessionId), t.text),
    stoppedListedMs: STOPPED_LISTED_MS,
    index,
    showsSender: (sourceId, sessionId) => !!api.record(api.hostKeyOf(sourceId, sessionId)),
    max: () => messages.readPairs(home).max,
    claiming: () => running && !disposed,
    say,
    now,
  };
  if (claimLaterMs !== undefined) opts.claimLaterMs = claimLaterMs;
  if (verifyMs !== undefined) opts.verifyMs = verifyMs;
  const mailbox = messages.createMessages(opts);

  const pump = () => { try { mailbox.pump(); } catch (e) { say(`messages: ${(e && e.message) || e}`); } };
  const pumpSoon = () => {
    if (soon || !running) return;
    soon = setTimeout(() => { soon = 0; pump(); }, 50);
    if (typeof soon.unref === 'function') soon.unref();
  };
  const unwatch = () => { if (!watcher) return; try { watcher.close(); } catch (_) { /* closed */ } watcher = null; };
  const watch = () => {
    unwatch();
    try {
      const w = fs.watch(mailbox.dir, pumpSoon);
      watcher = w;
      w.on('error', () => { if (watcher === w) unwatch(); });
    } catch (e) { say(`the messages folder: ${(e && e.message) || e}`); }
  };

  function start() {
    if (running || disposed) return;
    running = true;
    try { privateDir(mailbox.dir); } catch (e) { say(`the messages folder: ${(e && e.message) || e}`); }
    try { mailbox.sweep(); } catch (_) { /* swept next time */ }
    watch();
    poll = setInterval(() => {
      if (!watcher) { try { privateDir(mailbox.dir); } catch (_) { /* tried again next time */ } watch(); }
      pump();
    }, pollMs);
    if (typeof poll.unref === 'function') poll.unref();
    sweep = setInterval(() => { try { mailbox.sweep(); } catch (_) { /* swept next time */ } }, sweepMs);
    if (typeof sweep.unref === 'function') sweep.unref();
    say('messages between conversations: the conversation host carries them out');
    pump();
  }

  function halt() {
    running = false;
    clearInterval(poll);
    clearInterval(sweep);
    clearTimeout(soon);
    poll = sweep = soon = 0;
    unwatch();
  }

  /* Stops taking requests; resolves once those taken have their answers, or after STOP_WAIT_MS. */
  async function stop() {
    const was = running;
    halt();
    const until = Date.now() + STOP_WAIT_MS;
    while (mailbox.handling() > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    if (was) say('messages between conversations: the conversation host no longer carries them out');
  }

  return {
    start,
    stop,
    pump,
    running: () => running,
    handling: () => mailbox.handling(),
    dir: mailbox.dir,
    dispose() { disposed = true; halt(); mailbox.dispose(); },
  };
}

module.exports = { createHostMessages, wakeOf, indexOf, POLL_MS, SWEEP_MS, STOPPED_LISTED_MS };
