// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-heads]`: the model runs a Bash
   command with a long description that fails with exit code 1, calls a made-up MCP tool (HEADS.mcp) with three plain
   fields, calls the editor's getDiagnostics tool on HEADS.diagFile, reads a file in a folder whose name has a zero width
   space in it, runs a PowerShell command, and ends the turn. Every step is also written to the transcript, so that a
   transcript written with CLAUDE_STAND_IN_TRANSCRIPT=1 can be opened in another panel. */
const path = require('path');
const { pathToFileURL } = require('url');

const HEADS = Object.freeze({
  opening: 'I will run the script, look the rate up, read the editor\'s problems and the notes, and list the folder.',
  command: 'python3 -c "import nosuchmodule"',
  description: 'Import a module that is not installed to see how a failed command reads',
  failure: "Exit code 1\nTraceback (most recent call last):\n  File \"<string>\", line 1, in <module>\nModuleNotFoundError: No module named 'nosuchmodule'",
  mcp: 'mcp__rates__lookup_rate',
  mcpInput: Object.freeze({ query: 'groceries', region: 'us-west', limit: 3 }),
  mcpResult: 'category: groceries\nrate: 0.07\ncurrency: USD',
  diag: 'mcp__claude-vscode__getDiagnostics',
  diagFile: 'src/bad.ts',
  problem: "Type 'string' is not assignable to type 'number'.",
  /* The folder of the file the Read call reads, with U+200B between its two words. */
  oddFolder: 'notes\u200Bdir',
  readFile: 'todo.txt',
  readContent: 'buy milk',
  psCommand: 'Get-ChildItem src',
  psDescription: 'List the source folder',
  psOutput: 'Hello from PowerShell\nsum.js\ntable.js',
  closing: 'Done.',
});

async function play(ctx) {
  const bash = ctx.id('toolu'), mcp = ctx.id('toolu'), diag = ctx.id('toolu'), read = ctx.id('toolu'), ps = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: HEADS.opening },
    { type: 'tool_use', id: bash, name: 'Bash', input: { command: HEADS.command, description: HEADS.description } }], 'tool_use');
  const failed = { role: 'user', content: [{ type: 'tool_result', tool_use_id: bash, content: HEADS.failure, is_error: true }] };
  ctx.out({ type: 'user', message: failed, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${HEADS.failure}` });
  ctx.keep({ type: 'user', message: failed, toolUseResult: `Error: ${HEADS.failure}` });
  ctx.answer([{ type: 'tool_use', id: mcp, name: HEADS.mcp, input: HEADS.mcpInput }], 'tool_use');
  ctx.result(mcp, [{ type: 'text', text: HEADS.mcpResult }], [{ type: 'text', text: HEADS.mcpResult }]);
  const uri = pathToFileURL(path.join(ctx.cwd, HEADS.diagFile)).href;
  ctx.answer([{ type: 'tool_use', id: diag, name: HEADS.diag, input: { uri } }], 'tool_use');
  const files = JSON.stringify([{ uri, diagnostics: [{ message: HEADS.problem, severity: 'Error',
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }, source: 'ts', code: '2322' }] }]);
  ctx.result(diag, [{ type: 'text', text: files }], [{ type: 'text', text: files }]);
  const file = path.join(ctx.cwd, HEADS.oddFolder, HEADS.readFile);
  ctx.answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
  ctx.result(read, `     1\t${HEADS.readContent}\n`, { type: 'text', file: { filePath: file, content: `${HEADS.readContent}\n`, numLines: 1, startLine: 1, totalLines: 1 } });
  ctx.answer([{ type: 'tool_use', id: ps, name: 'PowerShell', input: { command: HEADS.psCommand, description: HEADS.psDescription } }], 'tool_use');
  ctx.result(ps, HEADS.psOutput, { stdout: HEADS.psOutput, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: HEADS.closing }], 'end_turn');
  ctx.end(HEADS.closing);
}

module.exports = { play, HEADS };
