// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-perch]`, for the window test of the
   figure on the top edge of an open request card (lib/claude-perch.js). The model writes PERCH.rows, forty short lines
   that fill the log, then asks to run PERCH.command with Bash and waits for the answer; allowed, the command prints
   PERCH.printed. Then it asks PERCH.question with AskUserQuestion and waits again; an answer comes back as the call's
   result, a cancelled card as the error the program gives a declined call. Then the turn ends with PERCH.done. */
const PERCH = Object.freeze({
  rows: Array.from({ length: 40 }, (_, i) => `row ${i + 1}`).join('\n\n'),
  command: 'python3 -c "print(\'perch\')"',
  description: 'Print a word',
  printed: 'perch',
  question: Object.freeze({ question: 'Which colour comes next?', header: 'Colour', multiSelect: false,
    options: [{ label: 'Red', description: 'The red one' }, { label: 'Blue', description: 'The blue one' }] }),
  done: 'The figure was looked at.',
});
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const refused = (ctx, id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINE, is_error: true }] },
  parent_tool_use_id: null, ...ctx.base() });

async function play(ctx) {
  ctx.answer([{ type: 'text', text: PERCH.rows }], 'tool_use');
  const runId = ctx.id('toolu');
  const input = { command: PERCH.command, description: PERCH.description };
  ctx.answer([{ type: 'tool_use', id: runId, name: 'Bash', input }], 'tool_use');
  const ran = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: runId, display_name: 'Bash', description: PERCH.description });
  if (ran && ran.behavior === 'allow') ctx.result(runId, PERCH.printed, { stdout: PERCH.printed, stderr: '', interrupted: false, isImage: false });
  else refused(ctx, runId);
  const askId = ctx.id('toolu');
  const questions = [PERCH.question];
  ctx.answer([{ type: 'tool_use', id: askId, name: 'AskUserQuestion', input: { questions } }], 'tool_use');
  const asked = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: askId });
  const answers = asked && asked.behavior === 'allow' && asked.updatedInput && asked.updatedInput.answers && typeof asked.updatedInput.answers === 'object' ? asked.updatedInput.answers : null;
  if (answers) {
    ctx.result(askId, `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with the user's answers in mind.`, { questions, answers });
  } else refused(ctx, askId);
  ctx.answer([{ type: 'text', text: PERCH.done }], 'end_turn');
  ctx.end(PERCH.done);
}

module.exports = { play, PERCH };
