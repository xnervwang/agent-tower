// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-out-foot]`, used by the window test
   of the foot under a long command output and of a command's rows on a Claude Code page (lib/claude-out-foot.js). The
   model runs the commands of OUT.calls with Bash in turn, each printing its output, and ends the turn with OUT.done.
   The commands are a listing of thirty-six lines, a script of thirty, a one-line command long enough to wrap in a
   narrow box, and a command of two short lines. */
const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1} of ${n} prints a few words`);

const OUT = Object.freeze({
  opening: 'I will run the four commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'list', command: 'cat thirty-six.txt', description: 'Print thirty-six.txt', output: lines(36, 'row').join('\n') }),
    Object.freeze({ key: 'rows', command: 'sh thirty.sh', description: 'Run the thirty script', output: lines(30, 'line').join('\n') }),
    Object.freeze({ key: 'wrap', command: 'cat /var/tmp/a-folder-with-a-rather-long-name/and-a-file-whose-name-is-long-too.txt', description: 'Print the long-named file', output: 'one line of the file' }),
    Object.freeze({ key: 'two', command: 'echo first-line\necho second-line', description: 'Print two lines', output: 'first-line\nsecond-line' }),
  ]),
  done: 'OUT-FOOT-DONE',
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
