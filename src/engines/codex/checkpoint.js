// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checkpoint a Codex app-server keeps with its runner in the conversation host (src/agent-host/runners.js), from
 * which a later host takes the app-server on (index.js adopt()). One for each app-server, written whole each time:
 *
 *   { engine: 'codex', format, channel, launch, hostPid, suspended, info, offset, nextId, threads: { <id>: thread } }
 *
 * `channel` and `launch` are the channel the app-server was started for and how that channel started Codex then
 * (index.js launchKey), `hostPid` the host that wrote it, `suspended` whether that host handed over (the last one its
 * suspend() wrote), `info` the app-server's answer to initialize, `offset` the byte of its output just past the last
 * line read, and `nextId` the id of the next request. Each open conversation loaded in it is one of `threads`
 * (conversation.js durable()): its thread without its turns, its settings now, its state when the turn it runs began
 * (or now, with none running), the byte that turn began at, that turn, the requests the app-server asked of it and the
 * requests it sent that start or join a turn. Only byte places, ids, settings and the conversation's own bookkeeping
 * go in: no message's words, nor what the app-server said.
 *
 * Written at once as a turn starts or ends, the app-server asks something, a conversation opens or closes, and before
 * a request that starts or joins a turn is written (save); after an answer has been written to the app-server, so that
 * a host that takes it on asks again rather than never (saveAfter); and within SOON_MS of what changes between turns
 * (saveSoon).
 */

const FORMAT = 1;
/* How far past the last request id it saw a host that takes the app-server on numbers its own requests: past those the
   host before sent after its last checkpoint, whose answers it reads again. */
const ID_GAP = 1000000;
const SOON_MS = 500;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Whether `kept` is a checkpoint this module wrote and can take on: null when it is, else why not. */
function unusable(kept) {
  if (!kept || typeof kept !== 'object') return 'no checkpoint';
  if (kept.engine !== 'codex') return `a checkpoint of ${String(kept.engine)}`;
  if (kept.format !== FORMAT) return `a checkpoint of format ${JSON.stringify(kept.format)}`;
  if (!kept.info || typeof kept.info !== 'object') return 'a checkpoint without the answer to initialize';
  if (!kept.threads || typeof kept.threads !== 'object') return 'a checkpoint without its conversations';
  if (!(Number(kept.offset) >= 0) || !(Number(kept.nextId) >= 1)) return 'a checkpoint without its place in the output';
  return null;
}

/* The conversations of checkpoint `kept` that can be taken on: [thread], each with a thread id. */
const threadsOf = (kept) => Object.values(kept && kept.threads && typeof kept.threads === 'object' ? kept.threads : {})
  .filter((t) => t && t.thread && THREAD_ID.test(String(t.thread.id || '')));

/*
 * The writes of one app-server's checkpoint: build() gives the state to write, or null for none, and write(state)
 * writes it (the handle's checkpoint()). save() writes now, saveSoon() within SOON_MS, saveAfter() once what is being
 * written now has gone out. hold() keeps every write back (while the app-server's output is read again after it was
 * taken on) until release(), which writes once.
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
    /* Nothing more is written: the app-server has been let go of or has stopped. */
    stop() { off = true; if (timer) clearTimeout(timer); if (after) clearImmediate(after); timer = null; after = null; },
  };
}

module.exports = { FORMAT, ID_GAP, SOON_MS, unusable, threadsOf, createSaver };
