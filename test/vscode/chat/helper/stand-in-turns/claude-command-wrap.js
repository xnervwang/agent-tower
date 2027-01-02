// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-wrap]`, for the window test of
   how a command card wraps a long command (lib/claude-command-wrap.js). The model asks to run WRAP.command with Bash:
   two lines, the first a chain of commands with options that have hyphens in them, a pipe, a ; and a run of digits
   longer than two lines of a narrow card's command box, the second a long line of plain words. It waits for the
   answer, which gives no output when allowed, and then ends the turn. */
const { DECLINED } = require('../claude-stand-in');
const WRAP = Object.freeze({
  first: 'cd notes && grep --line-number --ignore-case alpha-beta-gamma file-one.txt file-two.txt | sort --reverse --numeric-sort | head -n 20 ; echo '
    + '0123456789'.repeat(9) + ' one two three four five six seven eight nine ten eleven twelve > wrap-one.txt',
  second: 'echo second-line-of-two one two three four five six seven eight nine ten eleven twelve thirteen > wrap-two.txt',
  /* The words kept whole, each with a hyphen in it, and the && or | with the word after it. */
  words: Object.freeze(['&& grep', '--line-number', '--ignore-case', 'alpha-beta-gamma', 'file-one.txt', 'file-two.txt', '| sort', '--reverse',
    '--numeric-sort', '| head', '-n', 'wrap-one.txt', 'second-line-of-two', 'wrap-two.txt']),
  /* A step of the chain short enough to stay on one line of the box. */
  step: '| sort --reverse --numeric-sort',
  description: 'Search the notes and write two lines to files',
  done: 'Asked to run one command.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run one command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: `${WRAP.first}\n${WRAP.second}`, description: WRAP.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: WRAP.description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: WRAP.done }], 'end_turn');
  ctx.end(WRAP.done);
}

module.exports = { play, WRAP: Object.freeze({ ...WRAP, command: `${WRAP.first}\n${WRAP.second}` }) };
