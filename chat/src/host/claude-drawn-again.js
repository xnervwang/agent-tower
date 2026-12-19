// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code call stopped while its permission request still waited says once its conversation is drawn again.
 * The page that sees the turn stopped writes Interrupted at the call's end (the engine's toolResult or toolEnd, outcome
 * 'interrupted' with `cut` and `beforeRun`), as Claude Code's panel does then; a page that draws the conversation again
 * from its saved events (a tab opened again, a window reloaded, the conversation host sending its events again) writes
 * Declined, as the panel does once it reads the conversation from its transcript, which says the call never ran
 * (before_run). The events are the same whether the conversation host kept them or they were read from the transcript,
 * so the call says the same either way.
 */

/* Whether event `ev` ends a call cut off by a stop while its permission request was still waiting. */
const stoppedBeforeRun = (ev) => !!ev && (ev.type === 'toolResult' || ev.type === 'toolEnd') && ev.outcome === 'interrupted' && ev.beforeRun === true;

/* `events` as a page draws them again: each such end becomes declined, without `beforeRun` and `cut`, and the other
   events stay as they are. With no such end it returns `events` itself. */
function drawnAgain(events) {
  const list = Array.isArray(events) ? events : [];
  if (!list.some(stoppedBeforeRun)) return list;
  return list.map((ev) => {
    if (!stoppedBeforeRun(ev)) return ev;
    const out = { ...ev, outcome: 'declined' };
    delete out.beforeRun;
    delete out.cut;
    return out;
  });
}

module.exports = { drawnAgain, stoppedBeforeRun };
