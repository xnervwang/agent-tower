// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-odd]`, for the window test of
   how a command card marks the characters of a command that do not show as what they are (lib/claude-command-odd.js).
   The model asks to run ODD.command with Bash: five lines, the first a chain with a zero width space in one of its
   words, the second a plain chain, the third a direction mark written as an escape, the fourth a Cyrillic letter that
   looks like a Latin one and a soft hyphen, the fifth Chinese words and an emoji sequence. It waits for the answer,
   which gives no output when allowed, and then ends the turn. The characters are written by their code points, so that
   none of them is in this file as it is. */
const c = (...cps) => String.fromCodePoint(...cps);
const LINES = Object.freeze([
  `cd notes && grep --line-number al${c(0x200b)}pha file-one.txt | sort --reverse`,
  'echo done-now && ls -la',
  `printf '${String.fromCharCode(0x5c)}u202E' | od -c`,
  `echo c${c(0x430)}t && echo pass${c(0xad)}word`,
  `echo ${c(0x4f60, 0x597d)} && echo ${c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)}`,
]);
/* The escape a request card writes for code point `cp` (chat/media/command-odd.js visible). */
const code = (cp) => `\u{ab}U+${cp.toString(16).toUpperCase().padStart(4, '0')}\u{bb}`;
const ODD = Object.freeze({
  command: LINES.join('\n'),
  /* The command as the card shows it: the zero width space and the soft hyphen written by their code. */
  shown: LINES.join('\n').replace(c(0x200b), code(0x200b)).replace(c(0xad), code(0xad)),
  /* Which lines are chains split into steps, and the odd runs in order with the line each is on. */
  chains: Object.freeze([false, true, false, false, true]),
  odd: Object.freeze([[0, code(0x200b)], [2, `${String.fromCharCode(0x5c)}u202E`], [3, code(0xad)]].map(Object.freeze)),
  /* The words of the first line kept whole: no && or | goes with the word after it, as the line has no steps. */
  firstWords: Object.freeze(['--line-number', 'file-one.txt', '--reverse']),
  description: 'Check the odd characters',
  done: 'Asked to run one command.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run one command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: ODD.command, description: ODD.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: ODD.description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'The user refused this call.', is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: ODD.done }], 'end_turn');
  ctx.end(ODD.done);
}

module.exports = { play, ODD };
