// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-box]`: the model runs a command
   with Bash that fails with exit code 1, calls a made-up MCP tool (BOX.mcp) whose result is four short lines, then the
   editor's getDiagnostics tool, whose result lists one problem of BOX.file, and ends the turn. */
const path = require('path');
const { pathToFileURL } = require('url');

const BOX = Object.freeze({
  opening: 'I will run the script, look the rate up and read the editor\'s problems.',
  command: 'python3 -c "import nosuchmodule"',
  description: 'Import a missing module',
  failure: "Exit code 1\nTraceback (most recent call last):\n  File \"<string>\", line 1, in <module>\nModuleNotFoundError: No module named 'nosuchmodule'",
  mcp: 'mcp__rates__lookup_rate',
  mcpInput: { category: 'groceries' },
  mcpResult: 'category: groceries\nrate: 0.07\ncurrency: USD\nupdated: 2026-12-01',
  diag: 'mcp__claude-vscode__getDiagnostics',
  file: 'bad.ts',
  problem: "Type 'string' is not assignable to type 'number'.",
  closing: 'Done.',
});

async function play(ctx) {
  const bash = ctx.id('toolu'), mcp = ctx.id('toolu'), diag = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: BOX.opening },
    { type: 'tool_use', id: bash, name: 'Bash', input: { command: BOX.command, description: BOX.description } }], 'tool_use');
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: bash, content: BOX.failure, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${BOX.failure}` });
  ctx.answer([{ type: 'tool_use', id: mcp, name: BOX.mcp, input: BOX.mcpInput }], 'tool_use');
  ctx.result(mcp, [{ type: 'text', text: BOX.mcpResult }]);
  ctx.answer([{ type: 'tool_use', id: diag, name: BOX.diag, input: { uri: pathToFileURL(path.join(ctx.cwd, BOX.file)).href } }], 'tool_use');
  const files = [{ uri: pathToFileURL(path.join(ctx.cwd, BOX.file)).href, diagnostics: [{ message: BOX.problem, severity: 'Error',
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }, source: 'ts', code: '2322' }] }];
  ctx.result(diag, [{ type: 'text', text: JSON.stringify(files) }]);
  ctx.answer([{ type: 'text', text: BOX.closing }], 'end_turn');
  ctx.end(BOX.closing);
}

module.exports = { play, BOX };
