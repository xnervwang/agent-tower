// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-out-fold]`, for the window test of how
   a long command output folds on a Claude Code page (lib/claude-out-fold.js): the model runs each command of OUT.calls
   with Bash, one after another, each printing its output, and ends the turn with OUT.done. A script of twelve lines,
   its last too long for a row; a script of eleven lines; a listing of twelve; a script of 1234 lines; a listing of
   sixty, more rows than a press of its count shows. */
const PHRASE = 'the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills until the sun goes down';
const lines = (n, word, last) => Array.from({ length: n }, (_, i) => (i === n - 1 && last ? `${word} ${i + 1} of ${n}: ${last}` : `${word} ${i + 1} of ${n} prints a few words`));

const OUT = Object.freeze({
  opening: 'I will run the five commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'long', command: 'sh long.sh', description: 'Run the long script', output: lines(12, 'line', `${PHRASE}, ${PHRASE}`).join('\n') }),
    Object.freeze({ key: 'eleven', command: 'sh eleven.sh', description: 'Run the eleven script', output: lines(11, 'line').join('\n') }),
    Object.freeze({ key: 'listing', command: 'cat twelve.txt', description: 'Print twelve.txt', output: lines(12, 'row').join('\n') }),
    Object.freeze({ key: 'many', command: 'sh many.sh', description: 'Run the many script', output: Array.from({ length: 1234 }, (_, i) => `n ${i + 1}`).join('\n') }),
    Object.freeze({ key: 'tall', command: 'cat sixty.txt', description: 'Print sixty.txt', output: lines(60, 'entry').join('\n') }),
  ]),
  done: 'OUT-FOLD-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OUT.opening }], 'tool_use');
  for (const c of OUT.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    ctx.result(id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: OUT.done }], 'end_turn');
  ctx.end(OUT.done);
}

module.exports = { play, OUT };
