// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/t3-replies-reload.js, `[turn:t3-replies-reload]`,
   whose replies come seconds after the message, so that each row's time differs from the message's. The model's first
   answer says a short line (REMARK) and reads README.md in the same answer; a second answer is a short line alone
   (ALONE), after which a third answer of the same turn runs a command, as when a hook keeps the model going; a last
   answer ends the turn (CLOSING). A second passes between them. */
const path = require('path');

const FIRST_WAIT_MS = 3000;
const WAIT_MS = 1000;
const REMARK = 'Let me read the README first.';
const ALONE = 'The README holds one heading.';
const BASH = Object.freeze({ command: 'ls src', description: 'List the source folder', output: 'sum.js' });
const CLOSING = 'Both calls ran.';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function play(ctx) {
  await pause(FIRST_WAIT_MS);
  const read = ctx.id('toolu');
  const file = path.join(ctx.cwd, 'README.md');
  ctx.answer([{ type: 'text', text: REMARK }, { type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
  ctx.result(read, '     1\t# Demo project\n', { type: 'text', file: { filePath: file, content: '# Demo project\n', numLines: 1, startLine: 1, totalLines: 1 } });
  await pause(WAIT_MS);
  ctx.answer([{ type: 'text', text: ALONE }], 'end_turn');
  await pause(WAIT_MS);
  const bash = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: bash, name: 'Bash', input: { command: BASH.command, description: BASH.description } }], 'tool_use');
  ctx.result(bash, BASH.output, { stdout: BASH.output, stderr: '', interrupted: false, isImage: false });
  await pause(WAIT_MS);
  ctx.answer([{ type: 'text', text: CLOSING }], 'end_turn');
  ctx.end(CLOSING, { num_turns: 4 });
}

module.exports = { play, REMARK, ALONE, BASH, CLOSING, FIRST_WAIT_MS };
