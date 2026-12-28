// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a step leaves a chat page's log before a picture of it (test/vscode/chat/run.js shot()). A conversation longer
 * than the page shows one part of its log at a time, and which part depends on what the step did last: the log follows
 * its end while a turn runs, and a click, a hover or a step's own scrollIntoView() moves it. A picture whose expect
 * names the rows from the conversation's start is taken with the log at its top, where no message is pinned over them;
 * one about the conversation's end, with the log at its end.
 *
 * logAt(frame, where): scrolls the log of the page in `frame` to its top ('top') or to its end ('end'), then again once
 * the rows that came into view have been laid out, and waits two frames each time, for the pinned message to be placed.
 * Gives { top, height, scroll }, the log's scroll position, its height and the height of what it holds, or null where
 * the page has no log.
 */
async function logAt(frame, where) {
  return frame.evaluate(async (to) => {
    const log = document.getElementById('log');
    if (!log) return null;
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 2; i++) {
      log.scrollTop = to === 'top' ? 0 : log.scrollHeight;
      await frames();
    }
    return { top: log.scrollTop, height: log.clientHeight, scroll: log.scrollHeight };
  }, where).catch(() => null);
}

module.exports = { logAt };
