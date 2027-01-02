// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-asks] <case>`, for the window
   test of what a request card says (lib/claude-card-asks.js). The model calls one tool and waits for its request's
   answer; the case says which (ASKS): a chain of three or five commands, each kept as a rule, a command with a rule and
   a folder, a switch to plan mode alone, a write of a file with a long name or with a backslash in its name, a read
   outside the folder, one in a folder whose name has a mark that turns the direction of text, and one inside it, a Monitor of a command, one of a WebSocket, and an MCP tool's call. An allowed
   call answers with no output, a denied one with the refusal; then the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const path = require('path');

const rule = (c) => ({ toolName: 'Bash', ruleContent: c });
const kept = (rules) => [{ type: 'addRules', rules: rules.map(rule), behavior: 'allow', destination: 'localSettings' }];
const STEPS5 = ['mkdir -p notes/q/a00', 'touch notes/q/a01', 'touch notes/q/a02', 'touch notes/q/a03', 'touch notes/q/a04'];
const STEPS3 = ['mkdir -p notes/r', 'touch notes/r/one', 'touch notes/r/two'];
const LONG_NAME = 'quarterly-summary-for-the-north-east-region.txt';
const OUTSIDE = 'outside-notes';
/* Each case: the tool, its input (from the working folder `cwd`) and what the program suggests keeping. */
const ASKS = Object.freeze({
  five: { tool: 'Bash', input: () => ({ command: STEPS5.join(' && '), description: 'Make the five notes' }), suggest: () => kept(STEPS5) },
  three: { tool: 'Bash', input: () => ({ command: STEPS3.join(' && '), description: 'Make the three notes' }), suggest: () => kept(STEPS3) },
  folder: { tool: 'Bash', input: () => ({ command: 'mkdir -p made/here', description: 'Make a folder' }),
    suggest: (cwd) => [...kept(['mkdir -p made/here']), { type: 'addDirectories', directories: [path.join(cwd, 'made')], destination: 'localSettings' }] },
  mode: { tool: 'Bash', input: () => ({ command: 'ls plan-only', description: 'List the folder' }), suggest: () => [{ type: 'setMode', mode: 'plan', destination: 'session' }] },
  long: { tool: 'Write', input: (cwd) => ({ file_path: path.join(cwd, 'created', LONG_NAME), content: 'north east\n' }), suggest: () => null },
  backslash: { tool: 'Write', input: (cwd) => ({ file_path: path.join(cwd, 'created', 'we\\ird.txt'), content: 'weird\n' }), suggest: () => null },
  outside: { tool: 'Read', input: (cwd) => ({ file_path: path.join(path.dirname(cwd), OUTSIDE, 'note.txt') }),
    suggest: (cwd) => [{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: `/${path.join(path.dirname(cwd), OUTSIDE)}/**` }], behavior: 'allow', destination: 'session' }] },
  odd: { tool: 'Read', input: (cwd) => ({ file_path: path.join(path.dirname(cwd), `${OUTSIDE}-x\u2066y`, 'note.txt') }), suggest: () => 'none' },
  inside: { tool: 'Read', input: (cwd) => ({ file_path: path.join(cwd, 'README.md') }), suggest: () => 'none' },
  monitor: { tool: 'Monitor', input: () => ({ description: 'Ping localhost twice', timeout_ms: 300000, command: 'ping -c 2 127.0.0.1' }),
    suggest: () => [{ type: 'addRules', rules: [rule('ping -c 2 127.0.0.1')], behavior: 'allow', destination: 'localSettings' }] },
  ws: { tool: 'Monitor', input: () => ({ description: 'Watch the build feed', ws: 'wss://builds.example.test/feed', timeout_ms: 600000 }), suggest: () => null },
  mcp: { tool: 'mcp__notes__add_item', input: () => ({ title: 'Buy milk', count: 2, tags: ['home', 'today'] }),
    suggest: () => [{ type: 'addRules', rules: [{ toolName: 'mcp__notes__add_item' }], behavior: 'allow', destination: 'localSettings' }] },
});
const DONE = 'Asked about the call.';

async function play(ctx, words) {
  const name = String(words || '').trim().split(/\s+/)[0];
  const ask = ASKS[name] || ASKS.five;
  const toolId = ctx.id('toolu');
  const input = ask.input(ctx.cwd);
  ctx.answer([{ type: 'tool_use', id: toolId, name: ask.tool, input }], 'tool_use');
  const suggested = ask.suggest(ctx.cwd);
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: ask.tool, input, tool_use_id: toolId, display_name: ask.tool,
    description: input.description || ask.tool, ...(suggested === 'none' ? { permission_suggestions: null } : suggested ? { permission_suggestions: suggested } : {}) });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, ASKS, STEPS3, STEPS5, LONG_NAME, OUTSIDE, DONE };
