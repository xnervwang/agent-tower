// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-hook-blocked]`, for the window test of
   a message a UserPromptSubmit hook blocked (lib/claude-hook-blocked.js): the program says, as Claude Code does, that
   the hook SCRIPT blocked the message for REASON and did not keep it, and the turn ends without the model. */
const SCRIPT = '~/.claude/hooks/check-words.sh';
const REASON = 'This message names a secret';

async function play(ctx, words) {
  ctx.out({ type: 'system', subtype: 'informational', level: 'warning', ...ctx.base(),
    content: `UserPromptSubmit operation blocked by hook:\n  [${SCRIPT}]: ${REASON}\n\nOriginal prompt: [turn:claude-hook-blocked] ${words}`,
    prompt_submit_outcome: { kind: 'blocked_by_hook', prompt_kept: false, reason: REASON } });
  ctx.end('');
}

module.exports = { play, SCRIPT, REASON };
