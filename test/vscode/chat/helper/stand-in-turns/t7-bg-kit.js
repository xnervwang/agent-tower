// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the background turns of the stand-in claude program (../claude-stand-in.js) share: t7-bg-task.js, t7-bg-map.js
 * and t7-bg-focus.js, for the background steps of the chat window test (lib/t7-bg-*.js). They send what Claude Code
 * 2.1.346 sends about its background tasks, as src/engines/claude/background.js reads it:
 *
 *   background_tasks_changed  the whole list of the tasks running in the background, each time it changes
 *   task_started              a task of a call, in the background (is_backgrounded true) or in the foreground
 *   task_updated              a task moved to the background, or ended
 *   task_notification         a task that ended, with its status: 'completed', 'failed' or 'stopped'
 *
 * A turn waits for the step at its gates: gate(name) resolves once the step has written a file of that name into the
 * folder T7_BG_GATES names (the channel's environment gives it), with the file's words; a turn started without that
 * folder does not wait. Played as a turn of its own (`[turn:t7-bg-kit]`), it answers with the words it was given.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

/* How often a gate is looked at, and how long it is waited for at most. */
const GATE_EVERY_MS = 100;
const GATE_MAX_MS = 10 * 60000;

/* The tasks running in the background, by task id: { task_id, task_type, description, start_time }. */
const running = new Map();

const gates = () => process.env.T7_BG_GATES || '';

/* The words of gate `name` once the step has opened it, '' without a folder of gates, null after GATE_MAX_MS. */
function gate(name) {
  const dir = gates();
  if (!dir) return Promise.resolve('');
  const file = path.join(dir, name);
  const until = Date.now() + GATE_MAX_MS;
  return new Promise((resolve) => {
    const look = () => {
      if (fs.existsSync(file)) { resolve(fs.readFileSync(file, 'utf8').trim()); return; }
      if (Date.now() > until) { resolve(null); return; }
      setTimeout(look, GATE_EVERY_MS);
    };
    look();
  });
}

/* A file of the turn's own, beside the gates or in the system's temporary folder: a command's output. */
const fileOf = (name) => path.join(gates() || os.tmpdir(), name);

/* The Claude Code folder the engine reads the `claude --bg` sessions' records from. */
const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

const sys = (ctx, subtype, fields) => ctx.out({ type: 'system', subtype, ...fields, ...ctx.base() });
const listed = (ctx) => sys(ctx, 'background_tasks_changed', { tasks: [...running.values()] });

/* Task `taskId` of call `toolId` runs in the background from now on: listed, then started, as the program says it of a
   command run in the background. */
function started(ctx, { taskId, toolId, description }) {
  running.set(taskId, { task_id: taskId, task_type: 'local_bash', description, start_time: Date.now() });
  listed(ctx);
  sys(ctx, 'task_started', { task_id: taskId, tool_use_id: toolId, description, is_backgrounded: true, task_type: 'local_bash' });
}

/* Task `taskId` of call `toolId` runs in the foreground: the program can move it to the background now. */
const foreground = (ctx, { taskId, toolId, description }) =>
  sys(ctx, 'task_started', { task_id: taskId, tool_use_id: toolId, description, is_backgrounded: false, task_type: 'local_bash' });

/* Task `taskId`, which ran in the foreground, was moved to the background. */
function moved(ctx, { taskId, description }) {
  running.set(taskId, { task_id: taskId, task_type: 'local_bash', description, start_time: Date.now() });
  listed(ctx);
  sys(ctx, 'task_updated', { task_id: taskId, patch: { is_backgrounded: true } });
}

/* Task `taskId` of call `toolId` ended with `status` ('completed', 'failed' or 'stopped'); `file` is its output. */
function ended(ctx, { taskId, toolId, description, status = 'completed', file = '' }) {
  const how = status === 'failed' ? 'failed with exit code 1' : status === 'stopped' ? 'was stopped' : 'completed (exit code 0)';
  sys(ctx, 'task_updated', { task_id: taskId, patch: { status: status === 'stopped' ? 'killed' : status, end_time: Date.now() } });
  sys(ctx, 'task_notification', { task_id: taskId, tool_use_id: toolId, status, output_file: file, summary: `Background command "${description}" ${how}` });
  running.delete(taskId);
  listed(ctx);
}

/* Ends task `task` (as ended() takes it) once gate `name` opens, with the status the gate's words name. */
function endAt(ctx, name, task) {
  gate(name).then((words) => {
    if (words === null) return;
    ended(ctx, { ...task, status: ['completed', 'failed', 'stopped'].includes(words) ? words : 'completed' });
  });
}

/* The result of a Bash call run in the background, as the program gives it. */
const backgroundResult = (ctx, toolId, taskId, file) => ctx.result(toolId, `Command running in background with ID: ${taskId}. Output is being written to: ${file}`,
  { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: taskId, backgroundOutputPath: file });

/* An answer of the main thread's that opens with a thinking block of `words`, streamed as the program streams one, and
   stays open: the model thinks until the function it returns is called. That function, (blocks, stop), ends the
   thinking block, sends `blocks` (text and tool_use) after it and ends the answer with stop reason `stop`, as answer()
   in the stand-in sends them. */
function thinking(ctx, words) {
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  const whole = (block) => ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [block] }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: words } });
  return (blocks, stop) => {
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'c3RhbmQtaW4=' } });
    whole({ type: 'thinking', thinking: words, signature: 'c3RhbmQtaW4=' });
    stream({ type: 'content_block_stop', index: 0 });
    blocks.forEach((b, i) => {
      const index = i + 1;
      if (b.type === 'text') {
        stream({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
        stream({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } });
      } else {
        stream({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
        stream({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      }
      whole(b);
      stream({ type: 'content_block_stop', index });
    });
    stream({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: ctx.usage });
    stream({ type: 'message_stop' });
  };
}

async function play(ctx, words) {
  ctx.answer([{ type: 'text', text: words || 'Nothing to do.' }], 'end_turn');
  ctx.end(words);
}

module.exports = { play, gate, fileOf, claudeHome, sys, started, foreground, moved, ended, endAt, backgroundResult, thinking };
