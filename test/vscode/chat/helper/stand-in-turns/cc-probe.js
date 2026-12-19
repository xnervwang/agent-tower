// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns of the stand-in claude program (../claude-stand-in.js) for the probes of lib/cc-probe.js,
 * `[turn:cc-probe] <name>`, played the same on Claude Code's own panel and on Agent Tower's page:
 *   compact    the program compacts the conversation: a compacting status until gate `compact` opens, then its
 *              compact_boundary, the summary it carries on with and the end of the status
 *   todo       the model writes a task list of three items; once gate `todo` opens it updates the list (the first item
 *              done, the second started) and ends the turn
 *   stream     the model streams a reply of four paragraphs, a few words at a time, STEP_MS apart, then ends the turn
 *   stoppable  the model says what it is about to do and runs STOPPABLE.command, a long command; an interrupt request
 *              (the profile stand-in-profiles/cc-probe.js hears it: the page's stop button, or Escape) stops it while it
 *              runs, and the turn ends the way the program ends a turn stopped during a call: the call's result says it
 *              was stopped while running (STOPPED, its tool_result_meta call_ended stopped_during_run), then the
 *              message INTERRUPT and a result whose terminal reason is aborted_tools; with no interrupt, the command's
 *              output comes once gate `stoppable` opens and the turn ends with STOPPABLE.done
 *   substeps   the model starts a subagent in the foreground (SUBSTEPS.agent), which says SUBSTEPS.first; the gates
 *              `substeps-0` to `substeps-3` hold it between its steps. After gate 0 it reads a file, lists a folder
 *              with a command it gives no description of, calls LS (a tool Claude Code does not have) and starts
 *              SUBSTEPS.running; gate 1 ends that command, and the subagent searches with Grep. After gate 2 it runs
 *              SUBSTEPS.last, a command with no description; after gate 3 it hands back SUBSTEPS.report and the turn
 *              ends with SUBSTEPS.closing. While gate 1 is shut SUBSTEPS.running is the only call not done; at the
 *              other gates every call is done.
 *   bgbutton   the model runs BGBUTTON.command, a long command, and starts a subagent (BGBUTTON.agent), both in the
 *              foreground, in one answer; the subagent says BGBUTTON.first. The program reports the subagent as a
 *              task at once, as it does for a subagent run in the foreground, and the command only once gate
 *              `bgbutton-0` opens, as it does for a command that has run for a few seconds; once gate `bgbutton-1`
 *              opens both end, and the turn ends with BGBUTTON.closing
 * Each gate is a file in the folder T7_BG_GATES names (t7-bg-kit.js gate()).
 */
const path = require('path');
const kit = require('./t7-bg-kit');

const STEP_MS = 90;
const SUMMARY = 'This session is being continued from a previous conversation that ran out of context. The conversation is summarized below:\n\n'
  + 'The user asked to make the parser stream files over 5 MB. The parser now splits each file once.';
const TODOS = [
  { content: 'Split each file once', status: 'in_progress', activeForm: 'Splitting each file once' },
  { content: 'Stream files over 5 MB', status: 'pending', activeForm: 'Streaming files over 5 MB' },
  { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' },
];
const TODOS_NEXT = [
  { content: 'Split each file once', status: 'completed', activeForm: 'Splitting each file once' },
  { content: 'Stream files over 5 MB', status: 'in_progress', activeForm: 'Streaming files over 5 MB' },
  { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' },
];
const PARAGRAPHS = [
  'The parser reads the whole file before it splits it, so a file of a few hundred megabytes is held in memory twice while it runs.',
  'Reading it a line at a time with readline keeps one line in memory, and the split into words can run on each line as it comes.',
  'The tests read small files only, so they pass either way; a test with a file over 5 MB would show the difference in memory use.',
  'I would start with the reader, keep the old path for files under 5 MB, and compare the two on the benchmark before switching.',
];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const STOPPABLE = Object.freeze({ opening: 'I will run the integration tests, which take a few minutes.', command: 'npm run test:integration -- --runInBand --verbose',
  description: 'Run the integration tests', output: '96 passing (3m 12s)', done: 'The integration tests pass.' });
/* What the program tells the model of a call the user stopped while it ran, word for word as Claude Code 2.1.352
   writes it, and the message after it. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
const INTERRUPT = '[Request interrupted by user for tool use]';
/* The words, calls and gates of the substeps turn. */
const SUBSTEPS = Object.freeze({
  opening: 'I will ask a helper to look over the sources.',
  agent: Object.freeze({ description: 'Look over the sources', prompt: 'Look over the sources and report what you find.', subagent_type: 'general-purpose' }),
  first: 'Looking over the sources first.',
  read: 'src/a.js',
  plain: Object.freeze({ command: 'ls -la src' }),
  unknown: 'src',
  running: Object.freeze({ command: 'npm test', description: 'Run the tests' }),
  search: 'TODO',
  last: Object.freeze({ command: 'git status' }),
  report: 'The sources look fine.',
  closing: 'The helper looked over the sources.',
  gates: Object.freeze(['substeps-0', 'substeps-1', 'substeps-2', 'substeps-3']),
});

/* The words, calls and gates of the bgbutton turn. */
const BGBUTTON = Object.freeze({
  opening: 'I will run the integration tests and ask a helper to look over the docs meanwhile.',
  command: Object.freeze({ command: 'npm run test:integration -- --runInBand', description: 'Run the integration tests' }),
  agent: Object.freeze({ description: 'Look over the docs', prompt: 'Look over the docs and report what is out of date.', subagent_type: 'general-purpose' }),
  first: 'Reading the docs first.',
  output: '96 passing (3m 12s)',
  report: 'The docs are up to date.',
  closing: 'The integration tests pass and the docs are up to date.',
  gates: Object.freeze(['bgbutton-0', 'bgbutton-1']),
});

/* stopNow: whether an interrupt request came since the stoppable turn began; wake: what lets that turn go on. */
let stopNow = false;
let wake = null;
function interrupted() {
  stopNow = true;
  const w = wake;
  wake = null;
  if (w) w();
}

/* Sends one message of the model a few words at a time. */
async function slowAnswer(ctx, text) {
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  const words = text.split(/(?<= )/);
  for (let i = 0; i < words.length; i += 3) {
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words.slice(i, i + 3).join('') } });
    await wait(STEP_MS);
  }
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
}

async function play(ctx, words) {
  const what = String(words || '').trim().split(/\s+/)[0];
  if (what === 'compact') {
    ctx.out({ type: 'system', subtype: 'status', status: 'compacting', ...ctx.base() });
    await kit.gate('compact');
    ctx.out({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'manual', pre_tokens: 48210 }, ...ctx.base() });
    ctx.out({ type: 'user', isSynthetic: true, message: { role: 'user', content: [{ type: 'text', text: SUMMARY }] }, parent_tool_use_id: null, ...ctx.base() });
    ctx.out({ type: 'system', subtype: 'status', status: null, ...ctx.base() });
    ctx.end('');
  } else if (what === 'todo') {
    const first = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: 'I will keep the work in a task list.' }, { type: 'tool_use', id: first, name: 'TodoWrite', input: { todos: TODOS } }], 'tool_use');
    ctx.result(first, 'Todos have been modified successfully.', { oldTodos: [], newTodos: TODOS });
    await kit.gate('todo');
    const next = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: 'The first step is done.' }, { type: 'tool_use', id: next, name: 'TodoWrite', input: { todos: TODOS_NEXT } }], 'tool_use');
    ctx.result(next, 'Todos have been modified successfully.', { oldTodos: TODOS, newTodos: TODOS_NEXT });
    ctx.answer([{ type: 'text', text: 'Now on the streaming.' }], 'end_turn');
    ctx.end('Now on the streaming.');
  } else if (what === 'stoppable') {
    stopNow = false;
    const call = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: STOPPABLE.opening }, { type: 'tool_use', id: call, name: 'Bash', input: { command: STOPPABLE.command, description: STOPPABLE.description } }], 'tool_use');
    const stopped = stopNow ? Promise.resolve('stopped') : new Promise((resolve) => { wake = () => resolve('stopped'); });
    const how = await Promise.race([kit.gate('stoppable').then(() => 'ran'), stopped]);
    wake = null;
    if (how !== 'stopped') {
      ctx.result(call, STOPPABLE.output, { stdout: STOPPABLE.output, stderr: '', interrupted: false, isImage: false });
      ctx.answer([{ type: 'text', text: STOPPABLE.done }], 'end_turn');
      ctx.end(STOPPABLE.done);
      return;
    }
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: STOPPED, is_error: true }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
      tool_result_meta: [{ id: call, non_execution_kind: 'user-rejected', call_ended: 'stopped_during_run' }] });
    ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolCallEnded: 'stopped_during_run' });
    const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
    ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
    ctx.keep({ type: 'user', message: note });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
  } else if (what === 'substeps') {
    const S = SUBSTEPS;
    const agent = ctx.id('toolu');
    const task = ctx.id('task');
    const sub = (blocks, stop = 'tool_use') => ctx.answer(blocks, stop, agent);
    const done = (id, content) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: false }] },
      parent_tool_use_id: agent, ...ctx.base() });
    /* A call by the subagent: done with `content`, or left running when no `content` is given. */
    const call = (name, input, content) => {
      const id = ctx.id('toolu');
      sub([{ type: 'tool_use', id, name, input }]);
      if (content !== undefined) done(id, content);
      return id;
    };
    ctx.answer([{ type: 'text', text: S.opening }, { type: 'tool_use', id: agent, name: 'Agent', input: S.agent }], 'tool_use');
    kit.sys(ctx, 'task_started', { task_id: task, tool_use_id: agent, task_type: 'local_agent', is_backgrounded: false, description: S.agent.description });
    sub([{ type: 'text', text: S.first }]);
    await kit.gate(S.gates[0]);
    call('Read', { file_path: path.join(ctx.cwd, S.read) }, '     1\tmodule.exports = 1;');
    call('Bash', S.plain, 'a.js');
    call('LS', { path: path.join(ctx.cwd, S.unknown) }, '- src/\n  - a.js');
    const running = call('Bash', S.running);
    await kit.gate(S.gates[1]);
    done(running, '1 passing');
    call('Grep', { pattern: S.search, path: path.join(ctx.cwd, S.unknown) }, 'No matches found');
    await kit.gate(S.gates[2]);
    call('Bash', S.last, 'nothing to commit, working tree clean');
    await kit.gate(S.gates[3]);
    sub([{ type: 'text', text: S.report }], 'end_turn');
    ctx.result(agent, [{ type: 'text', text: S.report }], { status: 'completed', prompt: S.agent.prompt, agentId: task, content: [{ type: 'text', text: S.report }],
      totalDurationMs: 4000, totalTokens: 3000, totalToolUseCount: 6 });
    ctx.answer([{ type: 'text', text: S.closing }], 'end_turn');
    ctx.end(S.closing);
  } else if (what === 'bgbutton') {
    const B = BGBUTTON;
    const bash = ctx.id('toolu');
    const agent = ctx.id('toolu');
    const bashTask = ctx.id('task');
    const agentTask = ctx.id('task');
    ctx.answer([{ type: 'text', text: B.opening }, { type: 'tool_use', id: bash, name: 'Bash', input: B.command }, { type: 'tool_use', id: agent, name: 'Agent', input: B.agent }], 'tool_use');
    kit.sys(ctx, 'task_started', { task_id: agentTask, tool_use_id: agent, task_type: 'local_agent', is_backgrounded: false, description: B.agent.description });
    ctx.answer([{ type: 'text', text: B.first }], 'tool_use', agent);
    await kit.gate(B.gates[0]);
    kit.sys(ctx, 'task_started', { task_id: bashTask, tool_use_id: bash, task_type: 'local_bash', is_backgrounded: false, description: B.command.description });
    await kit.gate(B.gates[1]);
    kit.sys(ctx, 'task_updated', { task_id: bashTask, patch: { status: 'completed', end_time: Date.now() } });
    ctx.result(bash, B.output, { stdout: B.output, stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: B.report }], 'end_turn', agent);
    kit.sys(ctx, 'task_updated', { task_id: agentTask, patch: { status: 'completed', end_time: Date.now() } });
    ctx.result(agent, [{ type: 'text', text: B.report }], { status: 'completed', prompt: B.agent.prompt, agentId: agentTask, content: [{ type: 'text', text: B.report }],
      totalDurationMs: 4000, totalTokens: 3000, totalToolUseCount: 0 });
    ctx.answer([{ type: 'text', text: B.closing }], 'end_turn');
    ctx.end(B.closing);
  } else {
    for (const p of PARAGRAPHS) await slowAnswer(ctx, p);
    ctx.end(PARAGRAPHS[PARAGRAPHS.length - 1]);
  }
}

module.exports = { play, interrupted, SUMMARY, TODOS, TODOS_NEXT, PARAGRAPHS, STOPPABLE, STOPPED, INTERRUPT, SUBSTEPS, BGBUTTON };
