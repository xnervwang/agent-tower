// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line in the OUT box of a Bash or PowerShell call that runs on in the background, on a Claude Code page, as the
 * Claude Code panel's new look draws it in place of what the program said of it (claude-monitor-started.js paints it,
 * with its links):
 *
 *   the words    "Started in the background", or "Moved to the background" for a command the user or its timeout
 *                moved there, then " · timed out after 30s" for the latter; a click on them opens the call's whole text
 *                in an editor tab. The task's id is not written but is their hover ("ID: b1x2").
 *   Show output  at the right of the line while the command runs, which opens the agent map on the task's details.
 *   the rest     what the program said, out of sight for the eye but read out by a screen reader after the words, and
 *                any lines after its first under the line.
 *
 * A result is such a notice when its text starts with one of the program's sentences for it (NOTICES), has an id and
 * is at most MOST_LINES lines; a failed call's never is. It has no DOM, so the tests can require it; the page loads it as
 * window.ClaudeBgStarted before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeBgStarted = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const STARTED = 'Started in the background';
  const MOVED = 'Moved to the background';
  /* The program's sentences for a command in the background: the first for one it started there, the others for one
     moved there. */
  const NOTICES = Object.freeze([
    'Command running in background with ID: ',
    'Command was manually backgrounded by user with ID: ',
    'Command was moved to the background (ID: ',
    'Command did not complete within its ',
  ]);
  const MOST_LINES = 5;
  /* How much of the text the task's id is looked for in. */
  const ID_WITHIN = 2000;
  const ID = /^.*?\bID: ([\w-]{1,40})(?:[.)\n]|$)/;
  const TIMED_OUT = /^Command did not complete within its (\d{1,7}s) timeout /;
  const SHELLS = new Set(['Bash', 'PowerShell']);

  /* What call `name`'s result `result` says of a command in the background, { words, note, taskId, said, rest,
     hidesId }, or null for any other result, any other call and a failed one. */
  function began(name, result, state) {
    if (!SHELLS.has(name) || state === 'error' || typeof result !== 'string') return null;
    const text = result.replace(/^(?:[ \t]*\n)+/, '');
    const at = NOTICES.findIndex((n) => text.startsWith(n));
    if (at < 0) return null;
    const lines = text.trimEnd().split('\n');
    if (lines.length > MOST_LINES) return null;
    const taskId = (ID.exec(text.slice(0, ID_WITHIN)) || [])[1];
    if (!taskId) return null;
    const timed = TIMED_OUT.exec(lines[0]);
    return {
      words: at > 0 ? MOVED : STARTED,
      note: timed ? `timed out after\u00a0${timed[1]}` : '',
      taskId, said: lines[0], rest: lines.slice(1), hidesId: true,
    };
  }

  /* The line's text as the box keeps it before its parts are painted. */
  function line(b) {
    return [b.words, b.note].filter(Boolean).join(' · ');
  }

  return { began, line, NOTICES, MOST_LINES, STARTED, MOVED };
}));
