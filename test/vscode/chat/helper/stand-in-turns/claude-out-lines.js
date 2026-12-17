// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-out-lines]`, for the window test of a
   command's output line by line (lib/claude-out-lines.js): the model runs each command of OUT.calls with Bash, one after
   another, each printing its output, and ends the turn with OUT.done. The outputs' lines are long enough to be cut on a
   narrow page: a listing of twelve lines, folded behind its count; five lines of a script, one of them set in by four
   spaces; three lines of a listing; three lines of a script; one line of 300 characters. */
const long = (n) => `line ${n}: the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills until the sun goes down ${n}`;
const NUMBERS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const PHRASE = 'the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills';

const OUT = Object.freeze({
  opening: 'I will run the five commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'listing', command: 'grep -n "" long.txt', description: 'Print long.txt with line numbers', output: NUMBERS.map((n, i) => `${i + 1}:${long(n)}`).join('\n') }),
    Object.freeze({ key: 'five', command: 'sh five.sh', description: 'Run the five script',
      output: ['one', `two: ${PHRASE} until the sun goes down`, 'three', `    four: indented, ${PHRASE}`, `five: ${PHRASE} until the sun goes down five`].join('\n') }),
    Object.freeze({ key: 'cat', command: 'cat short.txt', description: 'Print short.txt', output: ['alpha', `beta: ${PHRASE} until the sun goes down`, 'omega'].join('\n') }),
    Object.freeze({ key: 'short', command: 'sh short.sh', description: 'Run the short script', output: ['alpha', `beta: ${PHRASE} until the sun goes down`, 'omega'].join('\n') }),
    Object.freeze({ key: 'wide', command: "python3 -c \"print('x' * 300)\"", description: 'Print 300 x', output: 'x'.repeat(300) }),
  ]),
  done: 'OUT-LINES-DONE',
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
