// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-late-record]`, for the window test of a
   reply whose transcript record comes after its turn ended (lib/claude-late-record.js): the reply is printed and the
   turn ends with its result, and only LATE.ms later is the reply's record added to the transcript, under the uuid the
   printed reply had, as Claude Code writes its transcript in batches, after printing the messages in them. */
const LATE = Object.freeze({ reply: 'This reply was recorded late.', ms: 1500 });

async function play(ctx) {
  const { uuid, session_id: sessionId } = ctx.base();
  const message = { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant', content: [{ type: 'text', text: LATE.reply }],
    stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage };
  ctx.out({ type: 'assistant', message, parent_tool_use_id: null, session_id: sessionId, uuid });
  ctx.end(LATE.reply);
  await new Promise((resolve) => setTimeout(resolve, LATE.ms));
  ctx.keep({ type: 'assistant', uuid, message });
}

module.exports = { play, LATE };
