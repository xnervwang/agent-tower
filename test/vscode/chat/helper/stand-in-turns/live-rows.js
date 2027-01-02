// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:live-rows]`, for the window step
 * lib/live-rows.js, with T7_BG_GATES set (t7-bg-kit.js gate()). The model runs a command whose result comes ROWS.runMs
 * later, so that its row's time is a span from its start to its end, then asks a question with AskUserQuestion, which
 * the step declines; the turn ends with ROWS.refused, or ROWS.done if the question was answered. ROWS.gapMs after that
 * the program begins a turn of its own for a background command that ended, as Claude Code does: the command's
 * notice, then the model's thinking, its first words written with the turn's start, so that they reach the page in one
 * update. The model thinks on until the step writes the gate ROWS.gate; then its reply ROWS.after ends that turn.
 */
const { DECLINED } = require('../claude-stand-in');
const kit = require('./t7-bg-kit');

const ROWS = Object.freeze({
  opening: 'Listing the totals folder first.',
  command: Object.freeze({ command: 'ls totals', description: 'List the totals folder', output: 'march.csv' }),
  runMs: 1500,
  ask: Object.freeze([Object.freeze({ question: 'Which total?', header: 'Total', multiSelect: false,
    options: Object.freeze([Object.freeze({ label: 'Net', description: 'After tax' }), Object.freeze({ label: 'Gross', description: 'Before tax' })]) })]),
  done: 'The totals folder holds march.csv.',
  refused: 'No answer, so the totals stay as they are.',
  gapMs: 800,
  notice: Object.freeze({ taskId: 'blive1', summary: 'Background command "Sum the totals" completed (exit code 0)' }),
  thought: 'The sum finished; checking it against the March file before I report it.',
  gate: 'live-rows-thought',
  after: 'The sum matches the March file.',
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* The turn the program begins on its own: the notice and the thinking at once, the reply once the step lets it go. */
async function ownTurn(ctx) {
  kit.sys(ctx, 'task_notification', { task_id: ROWS.notice.taskId, status: 'completed', summary: ROWS.notice.summary });
  const finish = kit.thinking(ctx, ROWS.thought);
  await kit.gate(ROWS.gate);
  finish([{ type: 'text', text: ROWS.after }], 'end_turn');
  ctx.end(ROWS.after);
}

async function play(ctx) {
  const run = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: ROWS.opening },
    { type: 'tool_use', id: run, name: 'Bash', input: { command: ROWS.command.command, description: ROWS.command.description } }], 'tool_use');
  await sleep(ROWS.runMs);
  ctx.result(run, ROWS.command.output, { stdout: ROWS.command.output, stderr: '', interrupted: false, isImage: false });
  const ask = ctx.id('toolu');
  const input = { questions: ROWS.ask };
  ctx.answer([{ type: 'tool_use', id: ask, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: ask });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  let words = ROWS.done;
  if (answers) {
    ctx.result(ask, `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}.`, { questions: ROWS.ask, answers });
  } else {
    const said = answer && typeof answer.message === 'string' && answer.message ? answer.message : DECLINED;
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: ask, content: said, is_error: true }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${said}` });
    words = ROWS.refused;
  }
  ctx.answer([{ type: 'text', text: words }], 'end_turn');
  ctx.end(words);
  setTimeout(() => { ownTurn(ctx).catch(() => {}); }, ROWS.gapMs);
}

module.exports = { play, ROWS };
