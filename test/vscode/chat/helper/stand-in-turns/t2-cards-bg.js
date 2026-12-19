// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-bg] <file>`, for the window test's
   Run in background on a call's card (lib/t2-cards-bg.js): the model runs SLEEP.command and starts a subagent
   (HELPER), both in the foreground, and the program says each has become a task it could move to the background
   (task_started, not backgrounded), as Claude Code says of a command that has run for a few seconds and of a subagent
   it starts. Both run until <file> appears in the folder, which the test writes once it has seen what it looks for, or
   for at most a minute; then their results come and the turn ends.
   How the program answers background_tasks meanwhile is up to the channel's profile (stand-in-profiles/t2-cards-bg.js). */
const fs = require('fs');
const path = require('path');

const SLEEP = Object.freeze({ command: 'sleep 30', description: 'Wait for the server', output: 'done' });
const HELPER = Object.freeze({ description: 'Check the server logs', prompt: 'Check the server logs for errors.', subagent_type: 'general-purpose', report: 'No errors in the logs.' });
const LONGEST_MS = 60000;

async function play(ctx, words) {
  const name = String(words || '').trim();
  const release = name && path.basename(name) === name ? path.join(ctx.cwd, name) : '';
  const toolId = ctx.id('toolu');
  const input = { command: SLEEP.command, description: SLEEP.description };
  const agentId = ctx.id('toolu');
  const agentTask = ctx.id('task');
  const agent = { description: HELPER.description, prompt: HELPER.prompt, subagent_type: HELPER.subagent_type };
  ctx.answer([{ type: 'text', text: 'I will wait for the server.' }, { type: 'tool_use', id: toolId, name: 'Bash', input }, { type: 'tool_use', id: agentId, name: 'Agent', input: agent }], 'tool_use');
  ctx.out({ type: 'system', subtype: 'task_started', task_id: ctx.id('task'), tool_use_id: toolId, task_type: 'local_bash', description: SLEEP.description,
    is_backgrounded: false, ...ctx.base() });
  ctx.out({ type: 'system', subtype: 'task_started', task_id: agentTask, tool_use_id: agentId, task_type: 'local_agent', description: HELPER.description,
    is_backgrounded: false, ...ctx.base() });
  for (const end = Date.now() + LONGEST_MS; Date.now() < end && !(release && fs.existsSync(release));) await new Promise((r) => setTimeout(r, 100));
  ctx.result(toolId, SLEEP.output, { stdout: SLEEP.output, stderr: '', interrupted: false, isImage: false });
  ctx.result(agentId, [{ type: 'text', text: HELPER.report }], { status: 'completed', prompt: HELPER.prompt, agentId: agentTask, content: [{ type: 'text', text: HELPER.report }],
    totalDurationMs: 1000, totalTokens: 100, totalToolUseCount: 0 });
  ctx.answer([{ type: 'text', text: 'The server is up.' }], 'end_turn');
  ctx.end('The server is up.');
}

module.exports = { play, SLEEP, HELPER };
