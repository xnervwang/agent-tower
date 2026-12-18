// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turns the stand-in app-server has started on a control file of lib/cx-composer-steady.js, for the window steps
 * that drive its turns a line at a time (lib/turn-end-pill.js, lib/narrow-row-frames.js). When a turn starts, the
 * stand-in counts the lines already in the file as an earlier turn's, and only then adds the turn's id to the file of
 * the same name with ".started" after it (cx-composer-steady.js handle()). A Codex page shows a turn running as soon as
 * its message is given back, before Codex starts the turn, so a line written once the page shows the turn running can
 * be counted as an earlier turn's, and the turn never ends. A step writes a turn's lines once the turn's id is there.
 */
const fs = require('fs');

/* How many turns the stand-in has started on control file `ctl`. */
function begun(ctl) {
  try { return fs.readFileSync(`${ctl}.started`, 'utf8').split('\n').filter(Boolean).length; } catch (_) { return 0; }
}

/* Resolves true once the stand-in has started more than `before` turns on `ctl`, or false after `ms`. `until` is the
   run's (fn, ms, every). */
async function startedAfter(until, ctl, before, ms = 30000) {
  return !!(await until(() => (begun(ctl) > before ? true : null), ms, 20));
}

module.exports = { begun, startedAfter };
