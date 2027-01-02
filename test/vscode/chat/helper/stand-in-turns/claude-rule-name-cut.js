// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-rule-name-cut]`, for the window test of
   how the second answer of a request card shortens a long rule's name (lib/claude-rule-name-cut.js). The model asks to
   run CUT.command with Bash, a one-line python3 -c of 171 characters, suggesting that command as a rule in the
   project's local settings, as Claude Code does for a command it cannot cut to a prefix. It waits for the answer, which
   prints the two words when allowed, and then ends the turn. CUT.shown is the name the panel's new look shows for that
   rule: its first 28 and last 22 characters with " … " between them. */
const { DECLINED } = require('../claude-stand-in');
const WORDS = 'alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon';
const COMMAND = `python3 -c "print('${WORDS}', '${'W'.repeat(40)}')"`;
const CUT = Object.freeze({
  command: COMMAND,
  shown: `${COMMAND.slice(0, 28)} … ${COMMAND.slice(-22)}`,
  description: 'Print two long words',
  done: 'Asked to run one command.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run one command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: CUT.command, description: CUT.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: CUT.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: CUT.command }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') {
    const out = `${WORDS} ${'W'.repeat(40)}`;
    ctx.result(toolId, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: CUT.done }], 'end_turn');
  ctx.end(CUT.done);
}

module.exports = { play, CUT };
