// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-own-cards] <case>`, for the window
   test of the request cards Claude Code's panel draws in words of their own (lib/claude-own-cards.js). The case says
   what the model asks (ASKS): a grep and a glob search outside the folder, a skill (its command listed first, as the
   program lists the skills it has), an MCP tool's call whose note is 60 lines, a command whose call has no row of its
   own, and a plan; or an MCP server's request to open a link or fill a form (LINK, FORM). A call allowed answers with no
   output, one denied with the refusal; then the turn ends. */
const path = require('path');

const OUTSIDE = 'own-cards-outside';
const NOTE_LINES = 60;
const NOTE = Array.from({ length: NOTE_LINES }, (_, i) => `line ${i + 1} of the quarterly note`).join('\n');
const SKILL = Object.freeze({ name: 'tidy', description: 'Tidies the notes folder by sorting its files. (project)' });
const PLAN = '# Plan\n\n1. Make hello.txt\n2. Write hello in it\n3. Read it back';
const outsideOf = (cwd) => path.join(path.dirname(cwd), OUTSIDE);
/* Each case: the tool, its input (from the working folder `cwd`), the folder the program says is outside, and whether
   the call is drawn as a row (`bare` for one whose call the program never shows). */
const ASKS = Object.freeze({
  grep: { tool: 'Grep', input: (cwd) => ({ pattern: '^total', path: outsideOf(cwd), glob: '*.txt', type: 'txt', output_mode: 'content' }), outside: outsideOf },
  glob: { tool: 'Glob', input: (cwd) => ({ pattern: `${outsideOf(cwd)}/*.txt` }), outside: outsideOf },
  skill: { tool: 'Skill', input: () => ({ skill: SKILL.name, args: 'notes first' }) },
  note: { tool: 'mcp__ledger__note', input: () => ({ title: 'Q3', text: NOTE }) },
  bare: { tool: 'Bash', input: () => ({ command: 'touch bare.txt', description: 'Make bare.txt' }), bare: true },
  plan: { tool: 'ExitPlanMode', input: () => ({ plan: PLAN }) },
});
const LINK = Object.freeze({ mcp_server_name: 'ledger', message: 'Sign in to the ledger to continue.', mode: 'url', url: 'https://example.com/ledger/sign-in?step=1', elicitation_id: 'e-link' });
const FORM = Object.freeze({ mcp_server_name: 'ledger', message: 'Which invoice should be read?', mode: 'form',
  requested_schema: { type: 'object', properties: { invoice: { type: 'string', title: 'Invoice number' } }, required: ['invoice'] } });
const DONE = 'Asked about it.';

async function play(ctx, words) {
  const name = String(words || '').trim().split(/\s+/)[0];
  if (name === 'link' || name === 'form') {
    await ctx.ask({ subtype: 'elicitation', ...(name === 'link' ? LINK : FORM) });
    ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
    ctx.end(DONE);
    return;
  }
  const ask = ASKS[name] || ASKS.grep;
  if (name === 'skill') ctx.out({ type: 'system', subtype: 'commands_changed', commands: [SKILL], ...ctx.base() });
  const toolId = ctx.id('toolu');
  const input = ask.input(ctx.cwd);
  if (!ask.bare) ctx.answer([{ type: 'tool_use', id: toolId, name: ask.tool, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: ask.tool, input, tool_use_id: toolId, display_name: ask.tool, description: input.description || ask.tool,
    ...(ask.outside ? { blocked_path: ask.outside(ctx.cwd) } : {}), permission_suggestions: null });
  if (!ask.bare) {
    if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'The user refused this call.', is_error: true }] },
        parent_tool_use_id: null, ...ctx.base() });
    }
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, ASKS, LINK, FORM, OUTSIDE, NOTE, NOTE_LINES, SKILL, PLAN, DONE };
