// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-out-more]`, for the window test of a
   command output's foot and of PowerShell output on a Claude Code page (lib/claude-out-more.js): the model runs each
   call of OUT.calls, one after another, each printing its output, and ends the turn with OUT.done. A listing of twelve
   lines with Bash; a PowerShell listing of twelve; a PowerShell script of twelve. */
const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1} of ${n} prints a few words`);

const OUT = Object.freeze({
  opening: 'I will run the three commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'listing', tool: 'Bash', command: 'cat twelve.txt', description: 'Print twelve.txt', output: lines(12, 'row').join('\n') }),
    Object.freeze({ key: 'ps-list', tool: 'PowerShell', command: 'Get-ChildItem | Format-Table', description: 'List the folder', output: lines(12, 'item').join('\n') }),
    Object.freeze({ key: 'ps-run', tool: 'PowerShell', command: './build.ps1', description: 'Run the build script', output: lines(12, 'step').join('\n') }),
  ]),
  done: 'OUT-MORE-DONE',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: OUT.opening }], 'tool_use');
  for (const c of OUT.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: c.tool, input: { command: c.command, description: c.description } }], 'tool_use');
    ctx.result(id, c.output, { stdout: c.output, stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: OUT.done }], 'end_turn');
  ctx.end(OUT.done);
}

module.exports = { play, OUT };
