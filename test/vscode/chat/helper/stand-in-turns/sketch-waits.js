// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:sketch-waits]`, for the window step
   lib/sketch-pages.js: the model says WAITS.opening, then, once the file SKETCH_ASK_WHEN names exists (looked for every
   50 ms, for at most a minute), asks to run WAITS.command with Bash, a permission request that waits for its answer,
   which the step gives with Sketch open over the page and then shut. The call gets its result when allowed or the
   refusal, and the turn ends with WAITS.done. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');

const WAITS = Object.freeze({ opening: 'Getting ready to run one command.', command: 'echo sketch', description: 'Print a word', done: 'Done waiting.' });

/* Resolves once `file` exists, or after `ms`. */
function exists(file, ms) {
  const until = Date.now() + ms;
  return new Promise((resolve) => {
    const look = () => {
      if (!file || fs.existsSync(file) || Date.now() > until) { resolve(); return; }
      setTimeout(look, 50);
    };
    look();
  });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: WAITS.opening }], 'tool_use');
  await exists(process.env.SKETCH_ASK_WHEN || '', 60000);
  const id = ctx.id('toolu');
  const input = { command: WAITS.command, description: WAITS.description };
  ctx.answer([{ type: 'tool_use', id, name: 'Bash', input }], 'tool_use');
  const ran = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: id, display_name: 'Bash', description: WAITS.description });
  if (ran && ran.behavior === 'allow') ctx.result(id, 'sketch', { stdout: 'sketch', stderr: '', interrupted: false, isImage: false });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: WAITS.done }], 'end_turn');
  ctx.end(WAITS.done);
}

module.exports = { play, WAITS };
