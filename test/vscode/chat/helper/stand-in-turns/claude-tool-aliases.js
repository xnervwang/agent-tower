// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-tool-aliases]`, used by the window
 * test of a Claude Code page's calls (lib/claude-bash.js): the model calls Task, Agent's older name, whose subagent
 * calls ToolSearch and then SendUserFile with one file, and says REPLY; the Task call's result comes; the model then
 * calls ToolSearch, SendUserFile with two files in the conversation's folder and SendUserFile with no file, each with
 * its result, and ends its turn with CLOSING. The page names the Task call's row Agent, draws no row for either
 * ToolSearch, names each SendUserFile "Send" and the names of its files (ROWS, STEPS), or SendUserFile for the one
 * that sends none. The ids and words are made up.
 */
const path = require('path');

const RUN = Object.freeze({
  task: Object.freeze({ description: 'Send the chart', prompt: 'Find the chart and send it to me.', subagent_type: 'general-purpose' }),
  search: Object.freeze({ query: 'select:SendUserFile', max_results: 1 }),
  searched: 'Found 1 tool',
  subFiles: Object.freeze(['out/chart.png']),
  sent: '1 file delivered to user.',
  reply: 'The chart is sent.',
  result: 'Sent out/chart.png.',
  files: Object.freeze(['out/chart.png', 'notes.txt']),
  caption: 'The chart and the notes',
  noFile: Object.freeze({ caption: 'Nothing to send' }),
  closing: 'The chart and the notes are sent.',
});
/* The rows the page draws for the turn's calls, in order, and the names of the subagent's calls under the first. */
const ROWS = Object.freeze([
  Object.freeze({ name: 'Agent', summary: RUN.task.description }),
  Object.freeze({ name: 'Send', summary: 'chart.png, notes.txt', links: RUN.files }),
  Object.freeze({ name: 'SendUserFile', summary: '' }),
]);
const STEPS = Object.freeze([Object.freeze({ name: 'Send', words: 'chart.png' })]);

function play(ctx) {
  const inFolder = (files) => files.map((f) => path.join(ctx.cwd, f));
  const task = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: task, name: 'Task', input: RUN.task }], 'tool_use');
  const sub = (name, input, content) => {
    const call = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: call, name, input }], 'tool_use', task);
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content, is_error: false }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: task, ...ctx.base() });
  };
  sub('ToolSearch', RUN.search, RUN.searched);
  sub('SendUserFile', { files: inFolder(RUN.subFiles) }, RUN.sent);
  ctx.answer([{ type: 'text', text: RUN.reply }], 'end_turn', task);
  ctx.result(task, [{ type: 'text', text: RUN.result }], { status: 'completed', prompt: RUN.task.prompt, content: [{ type: 'text', text: RUN.result }] });
  const call = (name, input, content) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use');
    ctx.result(id, content);
  };
  call('ToolSearch', RUN.search, RUN.searched);
  call('SendUserFile', { files: inFolder(RUN.files), caption: RUN.caption }, `${RUN.files.length} files delivered to user.`);
  call('SendUserFile', RUN.noFile, 'No file to send.');
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing, { num_turns: 3 });
}

module.exports = { play, RUN, ROWS, STEPS };
