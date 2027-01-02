// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-end]`, for the window test of
   where a long command's box and the row under it meet on the command card (lib/claude-command-end.js). The model asks
   to run, with Bash, one after another and each once the one before is answered, the commands the message's words name:
   `long`, `echo` and a long run of letters, then a grep whose hyphenated words end the command (END.long); `notes`, 30
   make lines and three comments (END.notes); `steps=<n> pad=<k> wide=<w>`, a chain of n steps of 20 + w characters each
   and k short lines under it (END.steps). A command of CHAIN commands or more is asked for with no
   permission_suggestions, as the program asks for one, its card having no second answer; a shorter one with the
   stand-in program's own. An allowed command gives no output, a denied one the refusal; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const END = Object.freeze({
  letters: 'abcdefghij',
  file: 'notes/end-check.txt',
  makes: 30,
  done: 'Asked to run the commands.',
});
const LONG = `echo ${END.letters.repeat(110)} && grep --line-number --ignore-case alpha-beta-gamma file-one.txt file-two.txt > ${END.file}`;
const NOTES = [...Array.from({ length: END.makes }, (_, i) => `make part-${i}`), '# first note', '# second note', '# last note'].join('\n');
/* A chain of `n` steps of 20 + `wide` characters each, one line, each name `wide` letters longer, and `pad` short lines
   under it. */
const two = (i) => String(i).padStart(2, '0');
const steps = (n, pad, wide = 0) => {
  const name = (i) => `notes/q/a${two(i)}${'x'.repeat(wide)}`;
  return [[`mkdir -p ${name(0)}`, ...Array.from({ length: n - 1 }, (_, i) => `&& touch ${name(i + 1)}`)].join(' '),
    ...Array.from({ length: pad }, (_, i) => `touch notes/q/b${two(i)}`)].join('\n');
};
/* The fewest commands of a command the program asks for with no permission_suggestions (2.1.348: five steps of a chain
   come with a rule each, six or more with none). */
const CHAIN = 6;
/* The commands in `command`: its parts between &&, ||, ;, | and line ends, but for comment lines. */
const commandsIn = (command) => String(command || '').split(/&&|\|\||;|\||\n/).map((c) => c.trim()).filter((c) => c && !c.startsWith('#')).length;
/* The number the words give `key` (`key=<n>`), at most 99; null when they do not name it. */
const count = (words, key) => {
  const m = new RegExp(`\\b${key}=(\\d+)`).exec(String(words || ''));
  return m ? Math.min(99, Number(m[1])) : null;
};
/* The commands the words name, in order, each [command, description]. */
function asked(words) {
  const w = String(words || '');
  const out = [];
  if (/\blong\b/.test(w)) out.push([LONG, 'Write a long run of letters, then grep']);
  if (/\bnotes\b/.test(w)) out.push([NOTES, 'Make the parts']);
  if (count(w, 'steps') !== null) out.push([steps(Math.max(2, count(w, 'steps')), count(w, 'pad') || 0, count(w, 'wide') || 0), 'Make a folder and touch files in it']);
  return out;
}

async function play(ctx, words) {
  const list = asked(words);
  ctx.answer([{ type: 'text', text: `I will run ${list.length === 1 ? 'one command' : `${list.length} commands`}.` }], 'tool_use');
  for (const [command, description] of list) {
    const toolId = ctx.id('toolu');
    const input = { command, description };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description,
      ...(commandsIn(command) >= CHAIN ? { permission_suggestions: null } : {}) });
    if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
        parent_tool_use_id: null, ...ctx.base() });
    }
  }
  ctx.answer([{ type: 'text', text: END.done }], 'end_turn');
  ctx.end(END.done);
}

module.exports = { play, asked, commandsIn, CHAIN, END: Object.freeze({ ...END, long: LONG, notes: NOTES, steps }) };
