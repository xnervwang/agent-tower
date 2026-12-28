// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation's own program runs, which its chat tab's icon, its session list row's icon, its row in the
 * Conversations view and its supervisor icon show: filled while it runs, framed once it has stopped, whether or not a
 * tab shows it.
 *
 * programRunsOf(manager, id) reads it for a conversation open in this window: its engine's conversation's runsNow()
 * (src/engines/contract.js), read through the conversation host for one that runs there. A turn that runs, waits or
 * runs background work runs it whatever runsNow() says. Null when the manager has no conversation of it or its engine
 * does not say.
 *
 * tabStateOf(lit, { running, programRuns }) is the icon state (src/host/logo.js ICON_STATES) of a tab whose dot gives
 * the started state `lit`: the framed one of that dot when `running` is false (a conversation that did not open) or
 * `programRuns` is false, else `lit`.
 */
const NOT_RUNNING = Object.freeze({ stopped: 'closed', working: 'closedWorking', background: 'closedWorking', waiting: 'closedWaiting' });
const BUSY = ['working', 'waiting', 'background'];

function programRunsOf(manager, id) {
  if (!manager || !id) return null;
  let e = null;
  try { e = manager.get(id); } catch (_) { e = null; }
  const c = e && e.conversation;
  if (!c || typeof c.runsNow !== 'function') return null;
  let s = null;
  try { s = manager.snapshot(id); } catch (_) { s = null; }
  if (s && BUSY.includes(s.activity)) return true;
  let v = null;
  try { v = c.runsNow(); } catch (_) { v = null; }
  return typeof v === 'boolean' ? v : null;
}

function tabStateOf(lit, { running, programRuns } = {}) {
  return running === false || programRuns === false ? NOT_RUNNING[lit] || 'closed' : lit;
}

module.exports = { programRunsOf, tabStateOf, NOT_RUNNING };
