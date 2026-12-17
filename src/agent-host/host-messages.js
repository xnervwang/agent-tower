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
 * in a row is the one the windows write into pairs.json from their setting.
 *
 * start() takes requests until stop(): it watches the folder and looks again every pollMs, and removes what was left
 * behind every sweepMs. stop() resolves once the requests it was carrying out have their answers.
 *
 * No editor API here.
 */
const fs = require('fs');
const messages = require('../messages');
const { privateDir } = require('../files');

const POLL_MS = 2000;

/*
 * The conversations src/messages.js lists from rows of the host's session table (module-api.js sessions()): `open`
 * while a window shows one (`shown`), `background` while the host runs one that no window shows, which a message
 * still reaches, and `unstarted` for a Codex conversation that has had no message yet, which takes none.
 */
function indexOf(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object').map((r) => ({ sourceId: r.sourceId, sessionId: r.sessionId,
    title: r.title, label: r.label, open: !!r.shown, background: !!r.open && !r.shown, unstarted: r.unstarted === true, running: !!r.running,
    lastActiveAt: Number(r.lastActiveAt) || 0, lastUserAt: Number(r.lastUserAt) || 0 }));
}
const SWEEP_MS = 60000;
const STOP_WAIT_MS = 30000;

/*
 * api: the host's moduleApi(); checks: checks.js createChecks(); home: the shared folder (src/files.js sharedHome());
 * now(), log(line); claimLaterMs, verifyMs, pollMs, sweepMs as src/messages.js and this file take them.
 */
function createHostMessages(api, { checks, home, log = () => {}, now = Date.now, claimLaterMs, verifyMs, pollMs = POLL_MS, sweepMs = SWEEP_MS } = {}) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  let running = false;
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
    deliver: (t) => api.deliver(api.hostKeyOf(t.sourceId, t.sessionId), t.text),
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

module.exports = { createHostMessages, indexOf, POLL_MS, SWEEP_MS };
