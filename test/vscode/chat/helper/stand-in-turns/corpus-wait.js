// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The `[turn:corpus-wait]` turn of the stand-in claude program (../claude-stand-in.js), used by the corpus steps of the
 * chat window test (lib/corpus-windows.js): the model says it is at work and calls Bash, whose result comes once the
 * step opens gate WAIT.gate (t7-bg-kit.js gate()); then the turn ends with WAIT.done. So the conversation is still
 * working while the step closes its tab and looks for it in the session list of another window.
 */
const kit = require('./t7-bg-kit');

const WAIT = Object.freeze({ opening: 'Working through the corpus folder.', command: 'sleep 600', description: 'Wait for the corpus folder',
  output: 'The corpus folder is ready.', gate: 'corpus-go', done: 'Finished with the corpus folder.' });

async function play(ctx) {
  const call = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: WAIT.opening }, { type: 'tool_use', id: call, name: 'Bash', input: { command: WAIT.command, description: WAIT.description } }], 'tool_use');
  await kit.gate(WAIT.gate);
  ctx.result(call, WAIT.output, { stdout: WAIT.output, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: WAIT.done }], 'end_turn');
  ctx.end(WAIT.done);
}

module.exports = { play, WAIT };
