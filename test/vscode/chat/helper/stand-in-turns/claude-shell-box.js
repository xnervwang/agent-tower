// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-shell-box]`, for the window test of a
   shell call's box (lib/claude-shell-box.js): the model runs each command of BOX.calls with Bash, one after another,
   each printing two lines, and ends the turn with BOX.done. Two commands take one row of their box, as the Claude Code
   panel counts one, a short one and one of 40 characters; one of 41 characters and one of two lines do not. */
const BOX = Object.freeze({
  opening: 'I will run the four commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'short', command: 'ls src', description: 'List the source folder', output: 'sum.js\nsum.test.js', oneRow: true }),
    Object.freeze({ key: 'forty', command: 'ls -la src && echo "src has been listed"', description: 'List the source folder in full', output: 'sum.js\nsrc has been listed', oneRow: true }),
    Object.freeze({ key: 'longer', command: 'ls -la src && echo "all of src is listed"', description: 'List the source folder and say so', output: 'sum.js\nall of src is listed', oneRow: false }),
    Object.freeze({ key: 'lines', command: 'echo one\necho two', description: 'Print two lines', output: 'one\ntwo', oneRow: false }),
  ]),
  done: 'SHELL-BOX-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: BOX.opening }], 'tool_use');
  for (const c of BOX.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    ctx.result(id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: BOX.done }], 'end_turn');
  ctx.end(BOX.done);
}

module.exports = { play, BOX };
