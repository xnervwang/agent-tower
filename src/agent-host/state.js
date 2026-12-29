// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The state.json of one host instance (run/<host>/instances/<id>/state.json): what its conversations are doing, for
 * the windows' lists and notices, and for a supervisor or the plugin's scripts while no window shows them. Only that
 * host writes it; it goes with the instance's folder when the host exits. A reader takes the file of the instance whose
 * entry answers (readStates()).
 *
 *   { format: 1, instanceId, pid, version, protocol, startedAt, at, stoppedEarlier?,
 *     conversations: { "<engine>:<id>": { engine, id, state, waitingFor?, pending?, title, cwd, attached,
 *                                         lastActiveAt, lastReplyAt?, quietAt?, lastTurnByUser?, lastTurnBySupervisor?,
 *                                         standby?, empty?, endedWork?, failed? } } }
 *
 * `stoppedEarlier`, given only by a host that had the host of an earlier build stop all it ran as it took over from it
 * (host.js stopEarlier()): { at, from: { build, version }, to: { build, version }, keys }, when it first asked that host
 * to stop, the build and version that host ran ('' where not known) and this one's, and the keys ("<engine>:<id>") of the
 * conversations that host listed, each of which it stopped and closed, to open here. A supervisor's list reads it (the
 * work plan plugin's steward.js), to tell the supervisor once which of its conversations that move stopped. A host that
 * took over from one of its own build stopped nothing, and gives none.
 *
 * `state` is 'working', 'waiting' (on a permission request or a question: waitingFor { kind, tool }), 'background'
 * (the turn is over and background work goes on, listed in pending) or 'stopped'.
 * `lastTurnByUser` is false, and only then given, when the turn that ended last had no message from the user and one
 * from another conversation or a notice (chat/src/host/turn-owner.js). `lastTurnBySupervisor` is true, and only then
 * given, when the only messages of the user's in that turn were a supervisor's messages for the user. `quietAt`, given only then, is when the turn
 * that ended last ended, when it answered with quiet replies only (chat/src/host/quiet-turn.js); `lastReplyAt` then
 * leaves that reply out. `standby` is true, and only then given, for one made for a page that waits for its first
 * message, with no thread (host.js standsBy): no conversation yet, which the windows' lists leave out (alive.js).
 * `empty`, given only when true, marks any other conversation that has had no message yet (host.js unspoken): the
 * windows' lists leave it out while no window shows it (`attached` 0), and name it a new conversation while one does.
 * `endedWork`, given only when there is some, is the background work the conversation started that ended without
 * finishing, [{ key, running: false, why }] (src/supervisors/turn-ends.js), for the supervisors' notices of a window.
 * `failed`, given only then, says its latest turn ended with an error, { at, error }: when the host heard that turn's
 * end and the first line of its error's message (turn-ends.js createFailedTurns), for the same notices.
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');

/* self: { instanceId, pid, version, protocol }. Writes are put together over `delayMs`. */
function createState({ file, self, now = Date.now, log = () => {}, delayMs = 300 }) {
  const rows = new Map();
  let timer = null;
  let closed = false;
  let stopped = null;
  const startedAt = now();

  function write() {
    timer = null;
    if (closed) return;
    const body = { format: 1, instanceId: self.instanceId, pid: self.pid, version: self.version, protocol: self.protocol, startedAt, at: now(),
      ...(stopped ? { stoppedEarlier: stopped } : {}), conversations: Object.fromEntries(rows) };
    try { writeAtomic(file, `${JSON.stringify(body)}\n`); } catch (e) { log(`writing ${file} failed: ${e.message}`); }
  }
  const soon = () => {
    if (closed || timer) return;
    timer = setTimeout(write, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
  };

  return {
    /* Sets the row of conversation `key` ("<engine>:<id>"). */
    set(key, row) { rows.set(key, row); soon(); },
    drop(key) { if (rows.delete(key)) soon(); },
    /* Sets `stoppedEarlier`. */
    stoppedEarlier(value) { stopped = value; soon(); },
    flush() { if (timer) clearTimeout(timer); timer = null; write(); },
    close() { closed = true; if (timer) clearTimeout(timer); timer = null; },
  };
}

/* The state.json of every instance under `instancesDir`, newest first. */
function readStates(instancesDir) {
  let names = [];
  try { names = fs.readdirSync(instancesDir); } catch (_) { return []; }
  return names.map((n) => readJson(path.join(instancesDir, n, 'state.json'))).filter(Boolean).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
}

module.exports = { createState, readStates };
