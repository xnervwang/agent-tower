// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turn `[turn:claude-sub-progress]` of the stand-in claude program: the model starts a subagent in the foreground,
 * which reads a file, writes one and edits it, runs a command with a description and one without, searches with Grep
 * and with Glob, and calls a tool Claude Code does not have, each done at once, then hands back; the turn ends. For
 * claude-stand-in-progress.test.js, which reads the task_progress message the stand-in sends before each of the
 * subagent's calls, as the program does.
 */
const path = require('path');

const AGENT = Object.freeze({ description: 'Survey the sources', prompt: 'Look around the sources.', subagent_type: 'general-purpose' });
/* The subagent's calls, given its folder: [name, input]. */
const CALLS = (cwd) => [
  ['Read', { file_path: path.join(cwd, 'src', 'a.js') }],
  ['Write', { file_path: path.join(cwd, 'notes.txt'), content: 'first\n' }],
  ['Edit', { file_path: path.join(cwd, 'notes.txt'), old_string: 'first', new_string: 'second' }],
  ['Bash', { command: 'ls -la src', description: 'List files in src directory' }],
  ['Bash', { command: 'wc -l src/b.js' }],
  ['Grep', { pattern: 'TODO', path: path.join(cwd, 'src') }],
  ['Glob', { pattern: '**/*.md' }],
  ['LS', { path: cwd }],
];
const REPORT = 'The sources look fine.';

async function play(ctx) {
  const agent = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: agent, name: 'Agent', input: AGENT }], 'tool_use');
  for (const [name, input] of CALLS(ctx.cwd)) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use', agent);
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok', is_error: false }] }, parent_tool_use_id: agent, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: REPORT }], 'end_turn', agent);
  ctx.result(agent, [{ type: 'text', text: REPORT }], { status: 'completed', prompt: AGENT.prompt, content: [{ type: 'text', text: REPORT }] });
  ctx.answer([{ type: 'text', text: 'Done.' }], 'end_turn');
  ctx.end('Done.');
}

module.exports = { play, AGENT, CALLS, REPORT };
