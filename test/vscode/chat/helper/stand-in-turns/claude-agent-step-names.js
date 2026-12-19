// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-agent-step-names]`, used by the
 * window test of a Claude Code page's calls (lib/claude-bash.js): the model calls Agent, whose subagent calls
 * PowerShell, TodoWrite and an MCP tool, each call's result sent as the program sends a subagent's, and then says
 * REPLY; the Agent call's result comes, and the model ends its turn with CLOSING. The page heads each of the
 * subagent's calls under the Agent row as Claude Code's panel heads its row: the names in STEPS, then the call's
 * words (WORDS), an MCP tool's after its server's name. The ids and words are made up.
 */
const RUN = Object.freeze({
  agent: Object.freeze({ description: 'List the scripts', prompt: 'List the scripts in this folder and note what is left to do.', subagent_type: 'general-purpose' }),
  calls: Object.freeze([
    Object.freeze({ name: 'PowerShell', input: { command: 'Get-ChildItem *.ps1', description: 'List the scripts' }, result: 'build.ps1\ntest.ps1' }),
    Object.freeze({ name: 'TodoWrite', input: { todos: [{ content: 'Read the scripts', status: 'completed', activeForm: 'Reading the scripts' }] },
      result: 'Todos have been modified successfully.' }),
    Object.freeze({ name: 'mcp__rates__lookup_rate', input: { item: 'groceries' }, result: '{"rate":0.05}' }),
  ]),
  reply: 'Two scripts: build.ps1 and test.ps1.',
  result: 'build.ps1 and test.ps1.',
  closing: 'The subagent listed the scripts.',
});
/* The names the page gives the subagent's calls, in order, and the words after each name. */
const STEPS = Object.freeze(['PowerShell', 'Update todos', 'Rates MCP']);
const WORDS = Object.freeze(['List the scripts', '', 'lookup rate']);

function play(ctx) {
  const agent = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: agent, name: 'Agent', input: RUN.agent }], 'tool_use');
  for (const c of RUN.calls) {
    const call = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: call, name: c.name, input: c.input }], 'tool_use', agent);
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: c.result, is_error: false }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: agent, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: RUN.reply }], 'end_turn', agent);
  ctx.result(agent, [{ type: 'text', text: RUN.result }], { status: 'completed', prompt: RUN.agent.prompt, content: [{ type: 'text', text: RUN.result }] });
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing, { num_turns: 2 });
}

module.exports = { play, RUN, STEPS, WORDS };
