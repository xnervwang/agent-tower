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
 *     [{ id, state, waitingFor, lastReplyAt, quietAt?, lastTurnByUser?, lastTurnBySupervisor? }] of `engine`'s conversations in the newest instance whose process runs; [] when none
 *     runs or its file cannot be read
 *   watchHost({ instancesDir, readStates, alive, everyMs, onChange, setInterval, clearInterval })
 *     reads the file every `everyMs` and calls onChange() when what a conversation does or how many windows show it
 *     has changed, a conversation came or went, or another instance took over; { dispose }. A window's list reads its
 *     rows again then, rather than at its next regular reading: a turn that ends in a closed tab, and a window that
 *     closes, show at once in every window.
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
    if (Number(c.lastReplyAt) > 0) row.lastReplyAt = Number(c.lastReplyAt);
    /* When its latest turn ended, when it answered with quiet replies only, which lastReplyAt leaves out. */
    if (Number(c.quietAt) > 0) row.quietAt = Number(c.quietAt);
    if (c.lastTurnByUser === false) row.lastTurnByUser = false;
    if (c.lastTurnBySupervisor === true) row.lastTurnBySupervisor = true;
    out.push(row);
  }
  return out;
}

/* What a change of the file's conversations is told by: their engine, id, state and the windows attached. */
function signatureOf(states, alive) {
  const live = (states || []).find((s) => s && Number.isInteger(s.pid) && s.pid > 0 && alive(s.pid));
  if (!live) return '';
  const rows = Object.values(live.conversations && typeof live.conversations === 'object' ? live.conversations : {})
    .filter((c) => c && typeof c === 'object').map((c) => `${c.engine}:${c.id}:${c.state}:${Number(c.attached) || 0}`).sort();
  return JSON.stringify([live.instanceId || live.pid, rows]);
}

function watchHost({ instancesDir, readStates, alive = processAlive, everyMs = 2000, onChange, setInterval: every = setInterval, clearInterval: stop = clearInterval }) {
  const read = () => { try { return signatureOf(readStates(instancesDir), alive); } catch (_) { return ''; } };
  let last = read();
  const timer = every(() => {
    const now = read();
    if (now === last) return;
    last = now;
    try { onChange(); } catch (_) { /* the next change tells again */ }
  }, everyMs);
  if (timer && typeof timer.unref === 'function') timer.unref();
  return { dispose() { stop(timer); } };
}

module.exports = { hostConversations, watchHost, processAlive };
