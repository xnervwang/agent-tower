// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What the stand-in claude program (../claude-stand-in.js) does for `[turn:stop-relaunch]`, in the window test of a
   channel changed while a conversation is busy (lib/stop-claude-relaunch.js). `long <ms>`: the model says
   it runs a long command, calls Bash on it, and its result, LONG.output, comes `ms` milliseconds later; then the turn
   ends with LONG.done. `ask`: the model puts ASK.question to the user through AskUserQuestion, waits for the answer and ends the turn
   with ASK.done and the answer. When its input closes, the stand-in finishes the turn it started, as the real program
   does. */
const LONG = Object.freeze({ said: 'Running the long command.', command: 'sleep 8 && echo LONG-DONE', description: 'Wait for the long job',
  output: 'LONG-DONE', done: 'The long command finished.' });
const ASK = Object.freeze({
  question: { question: 'Which side?', header: 'Side', multiSelect: false, options: [{ label: 'Left', description: 'The left one' }, { label: 'Right', description: 'The right one' }] },
  said: 'One question first.',
  done: 'Answered:',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function play(ctx, words) {
  const w = String(words || '').trim();
  if (w.startsWith('long')) {
    const ms = Math.max(500, Math.min(60000, Number(w.split(/\s+/)[1]) || 8000));
    ctx.answer([{ type: 'text', text: LONG.said }], 'tool_use');
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: LONG.command, description: LONG.description } }], 'tool_use');
    await sleep(ms);
    ctx.result(toolId, LONG.output, { stdout: `${LONG.output}\n`, stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: LONG.done }], 'end_turn');
    ctx.end(LONG.done);
    return;
  }
  ctx.answer([{ type: 'text', text: ASK.said }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { questions: [ASK.question] };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: toolId });
  const picked = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? Object.values(answer.updatedInput.answers)[0] : 'none';
  ctx.result(toolId, `User has answered your questions: "${ASK.question.question}"="${picked}".`, { questions: [ASK.question], answers: { [ASK.question.question]: picked } });
  const last = `${ASK.done} ${picked}`;
  ctx.answer([{ type: 'text', text: last }], 'end_turn');
  ctx.end(last);
}

module.exports = { play, LONG, ASK };
