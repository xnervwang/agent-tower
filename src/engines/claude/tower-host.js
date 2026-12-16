// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent Tower background process of this machine (the conversation host, src/agent-host/host.js), as the state.json
 * of each of its running instances says (src/agent-host/state.js): read from those files only, the host never connected
 * to and never started. A window that runs its conversations itself (agentTower.chat.runInBackground off) finds in the
 * engine's processes file the claude processes that host started, their entries naming its pid; the engine tells them
 * by it (processes.js driverOf()) from those of another window.
 *
 *   createTowerHost({ instancesDir, readStates, alive, everyMs, now })
 *     pids()              the pids of its running instances, a Set
 *     shows(sessionId)    whether a window that uses the host shows Claude Code conversation `sessionId` now
 *   instancesDir is src/agent-host/dirs.js dirs().instances, looked up at each reading by default, so that it follows
 *   AGENT_TOWER_HOST_HOME as the host does. The files are read again at most every `everyMs`.
 */
const EVERY_MS = 2000;

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

function createTowerHost({ instancesDir, readStates, alive = processAlive, everyMs = EVERY_MS, now = Date.now } = {}) {
  let at = -Infinity;
  let live = [];
  const read = () => {
    if (now() - at < everyMs) return live;
    at = now();
    let states = [];
    try {
      const dir = instancesDir !== undefined ? instancesDir : require('../../agent-host/dirs').dirs().instances;
      const readAll = readStates || require('../../agent-host/state').readStates;
      states = (dir && readAll(dir)) || [];
    } catch (_) { states = []; }
    live = (Array.isArray(states) ? states : []).filter((s) => s && Number.isInteger(s.pid) && s.pid > 0 && alive(s.pid));
    return live;
  };
  return {
    pids: () => new Set(read().map((s) => s.pid)),
    shows(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return false;
      return read().some((s) => {
        const c = s.conversations && typeof s.conversations === 'object' ? s.conversations[`claude:${sessionId}`] : null;
        return !!c && Number(c.attached) > 0;
      });
    },
  };
}

module.exports = { createTowerHost, EVERY_MS };
