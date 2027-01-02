// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-cap]`, for the window test of a
   long command held in its box on the command card (lib/claude-command-cap.js). The model asks to run, with Bash, one
   after another and each once the one before is answered, the commands the message's words name: `tall=<n>`, `echo`
   and a run of n letters (CAP.tall); `many`, a heredoc of CAP.lines lines (CAP.many); `mid=<m>`, `echo` and a run of m
   letters (CAP.mid). An allowed command gives no output, a denied one the refusal; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const CAP = Object.freeze({
  letters: 'abcdefghij',
  lines: 42,
  tallFile: 'notes/cap-tall.txt',
  manyFile: 'notes/cap-lines.txt',
  midFile: 'notes/cap-mid.txt',
  done: 'Asked to run the commands.',
});
const run = (n) => CAP.letters.repeat(Math.ceil(n / CAP.letters.length)).slice(0, n);
const tall = (n) => `echo ${run(n)} > ${CAP.tallFile}`;
const mid = (n) => `echo ${run(n)} > ${CAP.midFile}`;
/* The heredoc: its first line, the lines between and END, CAP.lines in all. */
const MANY = [`cat > ${CAP.manyFile} <<'END'`, ...Array.from({ length: CAP.lines - 2 }, (_, i) => `line ${String(i + 1).padStart(2, '0')} of the notes file`), 'END'].join('\n');
/* The number the words give `key` (`key=<n>`), at most 20,000; null when they do not name it. */
const count = (words, key) => {
  const m = new RegExp(`\\b${key}=(\\d+)`).exec(String(words || ''));
  return m ? Math.min(20000, Number(m[1])) : null;
};
/* The commands the words name, in order, each [command, description]. */
function asked(words) {
  const out = [];
  if (count(words, 'tall') !== null) out.push([tall(count(words, 'tall')), 'Write a long run of letters']);
  if (/\bmany\b/.test(String(words || ''))) out.push([MANY, 'Write numbered lines']);
  if (count(words, 'mid') !== null) out.push([mid(count(words, 'mid')), 'Write a shorter run of letters']);
  return out;
}

async function play(ctx, words) {
  const list = asked(words);
  ctx.answer([{ type: 'text', text: `I will run ${list.length === 1 ? 'one command' : `${list.length} commands`}.` }], 'tool_use');
  for (const [command, description] of list) {
    const toolId = ctx.id('toolu');
    const input = { command, description };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description });
    if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
        parent_tool_use_id: null, ...ctx.base() });
    }
  }
  ctx.answer([{ type: 'text', text: CAP.done }], 'end_turn');
  ctx.end(CAP.done);
}

module.exports = { play, asked, CAP: Object.freeze({ ...CAP, many: MANY, tall, mid }) };
