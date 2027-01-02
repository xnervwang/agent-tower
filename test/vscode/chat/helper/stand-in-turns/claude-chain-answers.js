// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-chain-answers]`, for the window test of
   the answers of a request to run a chain of commands (lib/claude-chain-answers.js). The model asks to run one command
   with Bash and waits for its answer: CHAIN.long, a chain of 23 commands, for which the program suggests nothing to
   keep and so sends no permission_suggestions; or, when the words say `short`, CHAIN.short, a chain of 5, for which it
   suggests a rule for each command, kept for this project. An allowed command answers with no output, a denied one
   with the refusal; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const two = (i) => String(i).padStart(2, '0');
/* A chain of `n` commands on one line: a mkdir, then a touch for each file. */
const chainOf = (n) => [`mkdir -p notes/q/a00`, ...Array.from({ length: n - 1 }, (_, i) => `&& touch notes/q/a${two(i + 1)}`)].join(' ');
const SHORT_STEPS = [`mkdir -p notes/q/a00`, ...Array.from({ length: 4 }, (_, i) => `touch notes/q/a${two(i + 1)}`)];
const CHAIN = Object.freeze({
  long: chainOf(23),
  short: chainOf(5),
  description: 'Make the notes folder and its files',
  suggested: Object.freeze([Object.freeze({ type: 'addRules', rules: SHORT_STEPS.map((c) => ({ toolName: 'Bash', ruleContent: c })), behavior: 'allow', destination: 'localSettings' })]),
  done: 'Asked to run the chain.',
});

async function play(ctx, words) {
  const short = /\bshort\b/.test(String(words || ''));
  const toolId = ctx.id('toolu');
  const input = { command: short ? CHAIN.short : CHAIN.long, description: CHAIN.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: input.command.slice(0, 50),
    decision_reason_type: 'subcommandResults', permission_suggestions: short ? CHAIN.suggested : null });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: CHAIN.done }], 'end_turn');
  ctx.end(CHAIN.done);
}

module.exports = { play, CHAIN };
