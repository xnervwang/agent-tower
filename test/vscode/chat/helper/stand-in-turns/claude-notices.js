// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-notices] <what>`, used by the window
 * tests of the warnings over a Claude Code page's message box (lib/claude-caching-off.js, lib/claude-sign-in-expiry.js):
 *   hello        a reply of REPLY and the turn's result
 *   expiry <h>   a reply of REPLY and a result whose credential_expires_at, as Claude Code 2.1.352 gives it, is <h> hours
 *                from now
 */
const REPLY = 'Hello from the stand-in.';

async function play(ctx, words) {
  const [what] = String(words || '').trim().split(/\s+/);
  if (what === 'expiry') {
    const hours = Number(String(words || '').trim().split(/\s+/)[1]);
    ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
    ctx.end(REPLY, Number.isFinite(hours) ? { credential_expires_at: new Date(Date.now() + hours * 3600000).toISOString() } : {});
    return;
  }
  if (what === 'hello') {
    ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
    ctx.end(REPLY);
    return;
  }
  ctx.end('');
}

module.exports = { play, REPLY };
