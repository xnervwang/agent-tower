// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checkpoint a Codex app-server keeps with its runner in the conversation host (src/agent-host/runners.js), from
 * which a later host takes over the app-server (index.js adopt()). One for each app-server, written whole each time:
 *
 *   { engine: 'codex', format, channel, launch, hostPid, suspended, info, offset, nextId, threads: { <id>: thread } }
 *
 * `channel` is the channel the app-server was started for and `launch` how that channel launched Codex at the time
 * (index.js launchKey), `hostPid` the host that wrote it, `suspended` whether that host handed over (the last one its
 * suspend() wrote), `info` the app-server's answer to initialize, `offset` the byte of its output just past the last
 * line read, and `nextId` the id of the next request. `threads` has an entry for each open conversation loaded in it
 * (conversation.js durable()): the thread without its turns, its current settings, its state when its running turn
 * began and the output byte that turn began at (its current state and the byte past the last line read when no turn
 * runs, or when the start of the turn Codex has answered turn/start with is not read yet), the turn itself, the
 * requests the app-server has made of it, and the requests it sent that start or join a turn; and `mark`, the
 * conversation host's mark of its journal of the conversation (ctx.journalMark), taken with `offset`, which a later
 * host cuts that journal at when no turn runs (index.js checkpointOf, adoptNow() resumesAt). Only byte offsets, ids,
 * settings, journal marks and the conversation's own bookkeeping go in: no message text and nothing the app-server
 * said.
 *
 * Written at once as a turn starts or ends, the app-server asks something, a conversation opens or closes, before a
 * request that starts or joins a turn is written, and after an event that comes from no line of the output while no
 * turn runs (save); after an answer has been written to the app-server (saveAfter), so that if the host stops in
 * between, the host that takes over still has the request and asks it again instead of losing it; and within SOON_MS of
 * what changes between turns (saveSoon). A conversation has no mark in one written while a line of the output is being
 * taken, as the events of that line may not all have been given while `offset` is already past it (one written once the
 * line is handled follows, saveAfter), nor while what a command printed is held for an event still to come
 * (live-output.js). The format stays 1 with `mark`: a build that does not know it passes it over and tells the
 * conversation again from `offset`, as before.
 */

const FORMAT = 1;
/* How far past the checkpoint's last request id a host that takes over the app-server starts numbering its own
   requests. The previous host may have sent requests after its last checkpoint, and their answers are read again, so
   the new ids must stay clear of them. */
const ID_GAP = 1000000;
const SOON_MS = 500;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* null when `kept` is a checkpoint this module wrote and can take over, else the reason it is not. */
function unusable(kept) {
  if (!kept || typeof kept !== 'object') return 'no checkpoint';
  if (kept.engine !== 'codex') return `a checkpoint of ${String(kept.engine)}`;
  if (kept.format !== FORMAT) return `a checkpoint of format ${JSON.stringify(kept.format)}`;
  if (!kept.info || typeof kept.info !== 'object') return 'a checkpoint without the answer to initialize';
  if (!kept.threads || typeof kept.threads !== 'object') return 'a checkpoint without its conversations';
  if (!(Number(kept.offset) >= 0) || !(Number(kept.nextId) >= 1)) return 'a checkpoint without its place in the output';
  return null;
}

/* The conversations in checkpoint `kept` that can be taken over: the threads with a valid thread id. */
const threadsOf = (kept) => Object.values(kept && kept.threads && typeof kept.threads === 'object' ? kept.threads : {})
  .filter((t) => t && t.thread && THREAD_ID.test(String(t.thread.id || '')));

/*
 * The writes of one app-server's checkpoint: build() gives the state to write, or null for none, and write(state)
 * writes it (the handle's checkpoint()). save() writes now, saveSoon() within SOON_MS, saveAfter() once what is being
 * written now has gone out. hold() holds back every write (while the app-server's output is read again after a host
 * took it over) until release(), which writes once.
 */
function createSaver({ build, write, log = () => {}, soonMs = SOON_MS }) {
  let timer = null;
  let after = null;
  let held = false;
  let off = false;
  let failedSaid = false;
  function save() {
    if (off || held) return false;
    if (timer) { clearTimeout(timer); timer = null; }
    let state = null;
    try { state = build(); } catch (e) { log(`codex checkpoint: ${(e && e.stack) || e}`); return false; }
    if (!state) return false;
    const done = write(state) === true;
    if (!done && !failedSaid) { failedSaid = true; log('codex checkpoint could not be written'); }
    if (done) failedSaid = false;
    return done;
  }
  return {
    save,
    saveSoon() {
      if (off || held || timer) return;
      timer = setTimeout(() => { timer = null; save(); }, soonMs);
      if (typeof timer.unref === 'function') timer.unref();
    },
    saveAfter() {
      if (off || held || after) return;
      after = setImmediate(() => { after = null; save(); });
    },
    hold() { held = true; },
    release() { if (!held) return; held = false; save(); },
    get held() { return held; },
    /* Stops all writes, once the app-server has been released or has stopped. */
    stop() { off = true; if (timer) clearTimeout(timer); if (after) clearImmediate(after); timer = null; after = null; },
  };
}

module.exports = { FORMAT, ID_GAP, SOON_MS, unusable, threadsOf, createSaver };
