// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ask-escape] <how>`, for the window
   step lib/claude-ask-escape.js, with the profile stand-in-profiles/claude-ask-escape.js and the transcript on
   (CLAUDE_STAND_IN_TRANSCRIPT=1). The model says ASK.opening and asks with AskUserQuestion: the one question of
   ASK.one, or both of ASK.two when <how> holds "two". With CLAUDE_STAND_IN_LOG set, the answer goes to that log as a
   line { pid, ask, answered, interruptedBefore }, and an interrupt request heard while it waits for the answer as {
   pid, ask, interrupt }. An allow ends the turn with ASK.done. A deny ends the call in an error whose words are the
   ones the answer gave; then, when <how> holds "stops" and the answer asks to interrupt, the turn ends as the program
   ends one the user's answer stopped: the message "[Request interrupted by user for tool use]" and a result whose
   terminal reason is aborted_tools. Otherwise the model goes on with ASK.refused and the turn ends as any does. The
   transcript keeps the call's error and that message, as the program keeps them. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');

const ASK = Object.freeze({
  opening: 'One question before I start.',
  one: [{ question: 'Which fruit?', header: 'Fruit', multiSelect: false, options: [{ label: 'Apple', description: 'A crisp one' }, { label: 'Banana', description: 'A soft one' }] }],
  two: [{ question: 'Which fruit?', header: 'Fruit', multiSelect: false, options: [{ label: 'Apple', description: 'A crisp one' }, { label: 'Banana', description: 'A soft one' }] },
    { question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red' }, { label: 'Green' }] }],
  done: 'Answered.',
  refused: 'No answer, so I went on without one.',
});
const INTERRUPT = '[Request interrupted by user for tool use]';

const note = (line) => {
  if (!process.env.CLAUDE_STAND_IN_LOG) return;
  try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, ask: true, at: Date.now(), ...line })}\n`); } catch (_) { /* no log */ }
};
let running = false;
let stopped = false;
/* An interrupt request heard, passed on by the profile's control(). */
function interrupted() {
  if (!running) return;
  stopped = true;
  note({ interrupt: true });
}

async function play(ctx, words) {
  running = true;
  stopped = false;
  const how = String(words || '');
  const questions = /\btwo\b/.test(how) ? ASK.two : ASK.one;
  const toolId = ctx.id('toolu');
  const input = { questions };
  ctx.answer([{ type: 'text', text: ASK.opening }, { type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  note({ answered: answer, interruptedBefore: stopped });
  running = false;
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(toolId, content, { questions, answers });
    ctx.answer([{ type: 'text', text: ASK.done }], 'end_turn');
    ctx.end(ASK.done);
    return;
  }
  const said = answer && typeof answer.message === 'string' && answer.message ? answer.message : DECLINED;
  const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: said, is_error: true }] };
  ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${said}` });
  ctx.keep({ type: 'user', message, toolUseResult: `Error: ${said}` });
  if (/\bstops\b/.test(how) && answer && answer.interrupt === true) {
    const mark = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
    ctx.out({ type: 'user', message: mark, parent_tool_use_id: null, ...ctx.base() });
    ctx.keep({ type: 'user', message: mark });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
    return;
  }
  ctx.answer([{ type: 'text', text: ASK.refused }], 'end_turn');
  ctx.end(ASK.refused);
}

module.exports = { play, interrupted, ASK, INTERRUPT };
