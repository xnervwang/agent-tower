// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host says its conversations are doing, read from the state.json of the running instance
 * (src/agent-host/state.js), for the session list's rows of conversations that no window shows: one whose tab or
 * sidebar closed during a turn, or whose window closed. The file is read rather than the host asked, so that a window
 * that has not loaded the engines, as one opened only to look at the list, reads it too.
 *
 *   hostConversations({ instancesDir, engine, readStates, alive })
 *     [{ id, state, waitingFor }] of `engine`'s conversations in the newest instance whose process runs; [] when none
 *     runs or its file cannot be read
 */

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

function hostConversations({ instancesDir, engine, readStates, alive = processAlive }) {
  let states = [];
  try { states = readStates(instancesDir) || []; } catch (_) { return []; }
  const live = states.find((s) => s && Number.isInteger(s.pid) && s.pid > 0 && alive(s.pid));
  if (!live || !live.conversations || typeof live.conversations !== 'object') return [];
  const out = [];
  for (const c of Object.values(live.conversations)) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id || (engine && c.engine !== engine)) continue;
    const row = { id: c.id, state: String(c.state || '') };
    if (c.waitingFor && typeof c.waitingFor === 'object') row.waitingFor = c.waitingFor;
    out.push(row);
  }
  return out;
}

module.exports = { hostConversations, processAlive };
