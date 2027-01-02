// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:host-mix] <how>`, for the window test of a
   newer build that comes while an older conversation host has work going (lib/host-mix.js). `hold <file>` calls Bash
   with a command that does not end until <file> exists, then ends the turn with HOLD.done; `ask` calls Bash through a
   permission request and ends the turn with ASK.allowed or ASK.denied as the request is answered. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');

const HOLD = Object.freeze({ command: 'sleep 3600 # held by the host-mix step', done: 'The held command ended.' });
const ASK = Object.freeze({ command: 'echo asked by the host-mix step', allowed: 'The approved command ran.', denied: 'The command was refused.' });

const waitFor = (file) => new Promise((resolve) => {
  const look = () => { if (fs.existsSync(file)) resolve(); else setTimeout(look, 200); };
  look();
});

async function play(ctx, words) {
  const [how, ...rest] = String(words || '').trim().split(/\s+/);
  if (how === 'hold') {
    const file = rest.join(' ');
    ctx.answer([{ type: 'text', text: 'Running a long command.' }], 'tool_use');
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: HOLD.command, description: 'Wait' } }], 'tool_use');
    await waitFor(file);
    ctx.result(toolId, 'done', { stdout: 'done', stderr: '', interrupted: false });
    ctx.answer([{ type: 'text', text: HOLD.done }], 'end_turn');
    ctx.end(HOLD.done);
    return;
  }
  ctx.answer([{ type: 'text', text: 'Asking to run a command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: ASK.command, description: 'Echo' };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId });
  const allowed = !!answer && answer.behavior === 'allow';
  if (allowed) ctx.result(toolId, 'asked by the host-mix step', { stdout: 'asked by the host-mix step', stderr: '', interrupted: false });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  const last = allowed ? ASK.allowed : ASK.denied;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, HOLD, ASK };
