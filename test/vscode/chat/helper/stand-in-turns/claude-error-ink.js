// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-error-ink]`, for the window test of the
   error ink of a getDiagnostics call's box (lib/claude-error-ink.js): the model calls the editor's getDiagnostics tool
   (mcp__claude-vscode__getDiagnostics) for the whole editor, whose result lists one error in ERR.file, and ends the
   turn. */
const path = require('path');
const { pathToFileURL } = require('url');

const ERR = Object.freeze({
  opening: 'I will read the editor\'s problems.',
  tool: 'mcp__claude-vscode__getDiagnostics',
  file: 'bad.ts',
  line: 1,
  column: 7,
  message: "Type 'string' is not assignable to type 'number'.",
  source: 'ts 2322',
  closing: 'One problem.',
});

async function play(ctx) {
  const diag = ctx.id('toolu');
  const uri = pathToFileURL(path.join(ctx.cwd, ERR.file)).href;
  ctx.answer([{ type: 'text', text: ERR.opening }, { type: 'tool_use', id: diag, name: ERR.tool, input: {} }], 'tool_use');
  const files = [{ uri, diagnostics: [{ message: ERR.message, severity: 'Error',
    range: { start: { line: ERR.line - 1, character: ERR.column - 1 }, end: { line: ERR.line - 1, character: ERR.column } }, source: 'ts', code: '2322' }] }];
  ctx.result(diag, [{ type: 'text', text: JSON.stringify(files) }]);
  ctx.answer([{ type: 'text', text: ERR.closing }], 'end_turn');
  ctx.end(ERR.closing);
}

module.exports = { play, ERR };
