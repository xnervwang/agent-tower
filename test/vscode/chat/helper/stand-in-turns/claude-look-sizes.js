// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-look-sizes]`: the model runs a command with
   Bash, then calls the editor's getDiagnostics tool (mcp__claude-vscode__getDiagnostics) with no arguments, whose
   result lists one problem of LOOK.file, and ends the turn. */
const path = require('path');
const { pathToFileURL } = require('url');

const LOOK = Object.freeze({
  opening: 'I will list the folder and read the editor\'s problems.',
  command: 'ls',
  description: 'List the folder',
  output: 'README.md',
  tool: 'mcp__claude-vscode__getDiagnostics',
  file: 'bad.ts',
  problem: "Type 'string' is not assignable to type 'number'.",
  closing: 'One problem.',
});

async function play(ctx) {
  const bash = ctx.id('toolu'), diag = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: LOOK.opening },
    { type: 'tool_use', id: bash, name: 'Bash', input: { command: LOOK.command, description: LOOK.description } }], 'tool_use');
  ctx.result(bash, LOOK.output, { stdout: LOOK.output, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'tool_use', id: diag, name: LOOK.tool, input: {} }], 'tool_use');
  const files = [{ uri: pathToFileURL(path.join(ctx.cwd, LOOK.file)).href, diagnostics: [{ message: LOOK.problem, severity: 'Error',
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }, source: 'ts', code: '2322' }] }];
  ctx.result(diag, [{ type: 'text', text: JSON.stringify(files) }]);
  ctx.answer([{ type: 'text', text: LOOK.closing }], 'end_turn');
  ctx.end(LOOK.closing);
}

module.exports = { play, LOOK };
