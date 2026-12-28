// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages that reach the conversations this window's chat pages run, as their engines report them, for the
 * supervisors this window carries out (src/supervisors/window.js, typed.js createLastTyped): which message a supervisor
 * got last, and when a supervisor's message reached a conversation. The chat pages (chat/index.js) emit each
 * conversation's userMessage events here; nothing outside this extension reaches this module, so no other extension can
 * report a message as typed by the user. They also emit its `background` events and its Bash tool calls, from which
 * src/views.js learns of the background work it started that ended without finishing (turn-ends.js createEndedWork),
 * and its turnStart and turnEnd events, from which it learns whether its latest turn ended with an error
 * (createFailedTurns).
 *
 *   emit({ key, ev })   key as src/supervisors/keys.js makes it
 *   onEvent(fn)         { dispose }
 *
 * No editor API here.
 */
const listeners = new Set();

function emit(x) {
  if (!x || typeof x.key !== 'string' || !x.ev) return;
  for (const fn of [...listeners]) { try { fn(x); } catch (_) { /* the other listeners still run */ } }
}

function onEvent(fn) {
  if (typeof fn !== 'function') return { dispose() {} };
  listeners.add(fn);
  return { dispose: () => { listeners.delete(fn); } };
}

module.exports = { emit, onEvent };
