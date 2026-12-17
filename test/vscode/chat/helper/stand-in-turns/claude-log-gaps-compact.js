// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-log-gaps-compact]`, used by the
   window test of a /compact the program refuses (lib/claude-log-gaps.js). It answers as the program answers a /compact
   with too few messages: a status saying it is compacting, a status saying the compaction failed with REFUSED, a reply
   of its own that gives REFUSED as a command's output, and the turn's end with no cost. */
const REFUSED = 'Not enough messages to compact.';

async function play(ctx) {
  ctx.out({ type: 'system', subtype: 'status', status: 'compacting', ...ctx.base() });
  ctx.out({ type: 'system', subtype: 'status', status: null, compact_result: 'failed', compact_error: REFUSED, ...ctx.base() });
  ctx.out({ type: 'assistant', message: { model: '<synthetic>', id: ctx.id('msg'), type: 'message', role: 'assistant', content: [{ type: 'text', text: REFUSED }] },
    parent_tool_use_id: null, local_command_source: `<local-command-stdout>${REFUSED}</local-command-stdout>`, ...ctx.base() });
  ctx.end(REFUSED);
}

module.exports = { play, REFUSED };
