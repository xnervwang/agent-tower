// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words for a conversation that more than one process has open, as the session list's hover and the Supervisor
 * panel put them: a line saying so, then one line for each process with its pid, when it started and where it runs.
 * The processes are a row's `procs` (src/session-list.js sessionOf), each with `where` worked out by the session list.
 */

/* "pid 4242, started 2026-03-01 09:12, in tmux session "x" in ~/p"; `stamp(ms)` writes the start. */
function processLine(p, stamp) {
  const at = p.startedAt ? `started ${stamp(p.startedAt)}` : 'started at an unknown time';
  return `pid ${p.pid}, ${at}, in ${p.where || p.label || 'another program'}`;
}

/* The lines for `procs` of a conversation of the agent `label` ("Claude Code"), [] for fewer than two processes. */
function processLines(label, procs, stamp) {
  if (!Array.isArray(procs) || procs.length < 2) return [];
  return [`${label || 'Its agent'} runs this conversation in ${procs.length} processes at once, and what is sent to it can reach any of them:`,
    ...procs.map((p) => processLine(p, stamp))];
}

/* Where process `p` runs, for its line: the window that shows the conversation when the engine runs it itself, the
   window whose extension host drives it when that window's entry is current, or what its source calls the place.
   `shownHere` says this window shows the conversation, `others` names the other windows that do and `windowOf(pid)`
   names the window of an extension host ('' when none is known). */
function placeOf(p, { shownHere = false, others = [], windowOf = () => '' } = {}) {
  if (p.kind === 'here') {
    const shown = shownHere ? 'this window' : others.length ? others.join(', ') : windowOf(p.host);
    return shown ? `${p.label || 'Agent Tower'}, in ${shown}` : p.label || 'Agent Tower';
  }
  if (p.kind === 'vscode') return windowOf(p.host) || p.label;
  return p.label;
}

module.exports = { processLine, processLines, placeOf };
