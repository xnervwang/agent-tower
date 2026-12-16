// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-focus]`, for Focus view's folded row:
 * the model reads the folder's README.md, thinks until the step opens gate FOCUS.think, and runs the tests in the
 * foreground with Bash. The tests' command becomes a task the program can move to the background at once, and the
 * stand-in's profile t7-bg-move moves it when the engine asks (Run in background); the call's result then says it was
 * moved, the model's last reply waits for gate FOCUS.reply, and the turn ends while the tests run on, until gate
 * FOCUS.end ends their task with the status its words name.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');
const move = require('../stand-in-profiles/t7-bg-move');

const FOCUS = Object.freeze({
  opening: 'I will read the README, think it over and run the tests.',
  file: 'README.md',
  content: '# Demo project',
  thought: 'The README is short, so the tests are what to look at next.',
  command: 'npm test',
  description: 'Run the tests',
  closing: 'The tests go on in the background.',
  think: 'focus-think',
  reply: 'focus-reply',
  end: 'focus-end',
});
/* How long the tests wait in the foreground for Run in background. */
const WAIT_MS = 5 * 60000;

async function play(ctx) {
  const read = ctx.id('toolu'), tests = ctx.id('toolu'), taskId = ctx.id('task');
  const file = path.join(ctx.cwd, FOCUS.file);
  ctx.answer([{ type: 'text', text: FOCUS.opening }, { type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
  ctx.result(read, `     1\t${FOCUS.content}\n`, { type: 'text', file: { filePath: file, content: `${FOCUS.content}\n`, numLines: 1, startLine: 1, totalLines: 1 } });
  const rest = kit.thinking(ctx, FOCUS.thought);
  await kit.gate(FOCUS.think);
  rest([{ type: 'tool_use', id: tests, name: 'Bash', input: { command: FOCUS.command, description: FOCUS.description } }], 'tool_use');
  const moved = move.offer(tests, true);
  kit.foreground(ctx, { taskId, toolId: tests, description: FOCUS.description });
  /* A step that never asks to move it has the tests end in the foreground. */
  if (!(await Promise.race([moved, new Promise((r) => setTimeout(() => r(false), WAIT_MS))]))) {
    ctx.result(tests, 'Tests: 12 passed', { stdout: 'Tests: 12 passed', stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: 'The tests passed.' }], 'end_turn');
    ctx.end('The tests passed.');
    return;
  }
  const out = kit.fileOf(`${taskId}.output`);
  fs.writeFileSync(out, 'running 12 tests\n');
  kit.moved(ctx, { taskId, description: FOCUS.description });
  ctx.result(tests, `Command was manually backgrounded by user with ID: ${taskId}. Output is being written to: ${out}`,
    { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: taskId, backgroundOutputPath: out });
  await kit.gate(FOCUS.reply);
  ctx.answer([{ type: 'text', text: FOCUS.closing }], 'end_turn');
  ctx.end(FOCUS.closing);
  kit.endAt(ctx, FOCUS.end, { taskId, toolId: tests, description: FOCUS.description, file: out });
}

module.exports = { play, FOCUS };
