// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A profile of the stand-in claude program (../claude-stand-in.js) for the background steps of the chat window test
 * (lib/t7-bg-*.js). It answers background_tasks, the request the engine sends for Run in background, as Claude Code
 * 2.1.346 does: { backgrounded: true } for a call running in the foreground that it moves, { backgrounded: false } for
 * one it does not. A turn of stand-in-turns/t7-bg-*.js says how a call of its own is to be answered with offer(), and
 * learns from the promise it gets back that the request came; a call no turn offered is not moved.
 */

/* The calls a turn offered, by tool_use id: { moves, heard }. */
const offered = new Map();

/* How the next background_tasks request for call `toolId` is answered: moved when `moves` is true, else not moved.
   Resolves with `moves` once that request has come. */
function offer(toolId, moves) {
  return new Promise((heard) => { offered.set(String(toolId), { moves: moves === true, heard }); });
}

function control(request) {
  if (!request || request.subtype !== 'background_tasks') return undefined;
  const o = offered.get(String(request.tool_use_id || ''));
  if (!o) return { backgrounded: false };
  offered.delete(String(request.tool_use_id));
  /* The answer goes out before the turn hears of it, as the program answers first and then sends the call's result. */
  o.heard(o.moves);
  return { backgrounded: o.moves };
}

module.exports = { control, offer };
