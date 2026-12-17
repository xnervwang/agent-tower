// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-out-fold]`, for the window test of the
   foot of a command's whole output (lib/claude-out-fold.js): the model writes a few paragraphs, runs each command of
   OUT.calls with Bash, one after another, each printing its output, the last one failing, and ends the turn with more
   paragraphs and OUT.done. The paragraphs give the log room to scroll above and below the boxes. The outputs: a listing
   of twelve long lines, folded behind its count; five lines of a script whose long lines are cut on a narrow page; twelve
   lines of a script that fails, folded behind its count. */
const long = (n) => `line ${n}: the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills until the sun goes down ${n}`;
const NUMBERS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const PHRASE = 'the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills';
const paragraphs = (word, n) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}: a few words that take up a line or two of the page, so that the log has room to scroll.`).join('\n\n');

const OUT = Object.freeze({
  opening: `I will run the three commands.\n\n${paragraphs('Before', 12)}`,
  calls: Object.freeze([
    Object.freeze({ key: 'listing', command: 'grep -n "" long.txt', description: 'Print long.txt with line numbers', output: NUMBERS.map((n, i) => `${i + 1}:${long(n)}`).join('\n') }),
    Object.freeze({ key: 'five', command: 'sh five.sh', description: 'Run the five script',
      output: ['one', `two: ${PHRASE} until the sun goes down`, 'three', `    four: indented, ${PHRASE}`, `five: ${PHRASE} until the sun goes down five`].join('\n') }),
    Object.freeze({ key: 'failed', command: 'sh fail.sh', description: 'Run the failing script', failed: true,
      output: `Exit code 1\n${NUMBERS.map((n) => `step ${n} failed: no such file`).join('\n')}` }),
  ]),
  closing: paragraphs('After', 16),
  done: 'OUT-FOLD-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OUT.opening }], 'tool_use');
  for (const c of OUT.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    if (c.failed) {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: c.output, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    } else ctx.result(id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: `${OUT.closing}\n\n${OUT.done}` }], 'end_turn');
  ctx.end(OUT.done);
}

module.exports = { play, OUT };
