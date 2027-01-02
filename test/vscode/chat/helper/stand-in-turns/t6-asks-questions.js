// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t6-asks-questions] <which>`: the model
 * calls AskUserQuestion, the program asks the engine whether the call may run (can_use_tool) as Claude Code 2.1.346
 * does, and the model then says what came back. `two` asks the two questions of QUESTIONS.two, `one` the one of
 * QUESTIONS.one. An answer allowed comes back as the call's result with the answers in the program's account of the
 * call; one refused comes back as a failed call whose result is the engine's words, and when the refusal says to
 * interrupt the turn (the card closed) the turn stops there as claude stops it, with the interrupted line and no reply.
 * The turn is also appended to the
 * conversation's transcript in the Claude Code folder, as the program writes it, so that the conversation read again
 * after a reload shows the questions as they were answered.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NAME = path.basename(__filename, '.js');
const QUESTIONS = Object.freeze({
  two: [
    { question: 'Which drink?', header: 'Drink', multiSelect: false, options: [{ label: 'Tea', description: 'Tea' }, { label: 'Coffee', description: 'Hot and strong' }] },
    { question: 'Which color?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'Like a stop sign' }, { label: 'Blue', description: 'Like the sky' }] },
  ],
  one: [{ question: 'Ship it now?', header: 'Ship', multiSelect: false, options: [{ label: 'Yes', description: 'Ship today' }, { label: 'No', description: 'Wait for the review' }] }],
});
const OPENING = 'A question first.';
const UNANSWERED = 'No answer, so I will wait.';
/* The line claude writes as the user's once a refusal interrupts the turn. */
const INTERRUPTED = '[Request interrupted by user for tool use]';
/* The reply once the answers come back: each question with its answer. */
const said = (answers) => `You answered: ${Object.entries(answers).map(([q, a]) => `${q} ${a}`).join('; ')}.`;

/* A writer of records into the transcript of the conversation the program runs, in the project folder Claude Code
   keeps for the folder it runs in. */
function transcript(ctx) {
  const sessionId = ctx.base().session_id;
  let cwd = ctx.cwd;
  try { cwd = fs.realpathSync(cwd); } catch (_) { /* as given */ }
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const file = path.join(dir, `${sessionId}.jsonl`);
  return (rec) => {
    const line = { isSidechain: false, cwd: ctx.cwd, sessionId, timestamp: new Date().toISOString(), uuid: crypto.randomUUID(), ...rec };
    try { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(file, `${JSON.stringify(line)}\n`); } catch (_) { /* no transcript */ }
  };
}

async function play(ctx, words) {
  const questions = QUESTIONS[words.trim()] || QUESTIONS.one;
  const write = transcript(ctx);
  const assistant = (content, stop) => write({ type: 'assistant', message: { id: ctx.id('msg'), role: 'assistant', model: ctx.model, content, stop_reason: stop } });
  write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: `[turn:${NAME}] ${words}` }] } });
  const toolId = ctx.id('toolu');
  const input = { questions };
  const call = { type: 'tool_use', id: toolId, name: 'AskUserQuestion', input };
  ctx.answer([{ type: 'text', text: OPENING }, call], 'tool_use');
  assistant([{ type: 'text', text: OPENING }, call], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput.answers : null;
  let reply;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    const account = { questions, answers };
    ctx.result(toolId, content, account);
    write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content }] }, toolUseResult: account });
    reply = said(answers);
  } else {
    const content = String((answer && answer.message) || 'The user declined to answer.');
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: true }] }, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${content}` });
    write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: true }] }, toolUseResult: `Error: ${content}` });
    /* Told to stop the turn with the refusal, as the page tells it when the card is closed, it stops as claude does:
       the interrupted line, in its transcript too, and an aborted end, no reply after it. */
    if (answer && answer.interrupt) {
      const stop = { role: 'user', content: [{ type: 'text', text: INTERRUPTED }] };
      ctx.out({ type: 'user', message: stop, parent_tool_use_id: null, ...ctx.base() });
      write({ type: 'user', message: stop });
      ctx.end('', { subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_tools' });
      return;
    }
    reply = UNANSWERED;
  }
  ctx.answer([{ type: 'text', text: reply }], 'end_turn');
  assistant([{ type: 'text', text: reply }], 'end_turn');
  ctx.end(reply);
}

module.exports = { play, QUESTIONS, OPENING, UNANSWERED, INTERRUPTED, said };
