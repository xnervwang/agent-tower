// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-focus]`, used by the window test
   of the keyboard's focus on a Claude Code page's call rows (lib/claude-call-focus.js). The model reads FOCUS.read,
   calls a made-up MCP tool (FOCUS.mcp), and asks the editor's getDiagnostics tool about FOCUS.clean, which has no
   problems, and about FOCUS.bad, which has one (FOCUS.problem). It then edits FOCUS.edit, whose result comes right
   after the call, and ends the turn with FOCUS.done. Nothing is written to the disk. */
const path = require('path');
const { pathToFileURL } = require('url');

const FOCUS = Object.freeze({
  read: Object.freeze({ file: 'notes/focus.txt', text: 'one\ntwo\n' }),
  mcp: 'mcp__rates__lookup_rate',
  mcpInput: Object.freeze({ category: 'groceries' }),
  mcpResult: 'category: groceries\nrate: 0.07',
  diag: 'mcp__claude-vscode__getDiagnostics',
  clean: 'clean.ts',
  bad: 'bad.ts',
  problem: Object.freeze({ message: "Type 'string' is not assignable to type 'number'.", source: 'ts', code: 2322 }),
  edit: Object.freeze({ file: 'notes/rates.py', before: 'RATE = 1\nLIMIT = 5\n', old: 'RATE = 1', new: 'RATE = 2' }),
  done: 'Checked the rows.',
});

async function play(ctx) {
  const read = ctx.id('toolu'), mcp = ctx.id('toolu'), diag = ctx.id('toolu'), bad = ctx.id('toolu'), edit = ctx.id('toolu');
  const readPath = path.join(ctx.cwd, FOCUS.read.file);
  ctx.answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: readPath } }], 'tool_use');
  const lines = FOCUS.read.text.split('\n').filter(Boolean);
  ctx.result(read, lines.map((l, i) => `${i + 1}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: readPath, content: FOCUS.read.text, numLines: lines.length, startLine: 1, totalLines: lines.length + 1 } });
  ctx.answer([{ type: 'tool_use', id: mcp, name: FOCUS.mcp, input: FOCUS.mcpInput }], 'tool_use');
  ctx.result(mcp, [{ type: 'text', text: FOCUS.mcpResult }]);
  const uri = pathToFileURL(path.join(ctx.cwd, FOCUS.clean)).href;
  ctx.answer([{ type: 'tool_use', id: diag, name: FOCUS.diag, input: { uri } }], 'tool_use');
  ctx.result(diag, [{ type: 'text', text: JSON.stringify([{ uri, diagnostics: [] }]) }]);
  const badUri = pathToFileURL(path.join(ctx.cwd, FOCUS.bad)).href;
  ctx.answer([{ type: 'tool_use', id: bad, name: FOCUS.diag, input: { uri: badUri } }], 'tool_use');
  ctx.result(bad, [{ type: 'text', text: JSON.stringify([{ uri: badUri, diagnostics: [{ ...FOCUS.problem, severity: 'Error',
    range: { start: { line: 1, character: 4 }, end: { line: 1, character: 9 } } }] }]) }]);
  const e = FOCUS.edit;
  const editPath = path.join(ctx.cwd, e.file);
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: editPath, old_string: e.old, new_string: e.new, replace_all: false } }], 'tool_use');
  ctx.result(edit, `The file ${editPath} has been updated successfully.`, { filePath: editPath, oldString: e.old, newString: e.new, originalFile: e.before,
    structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${e.old}`, `+${e.new}`] }], userModified: false, replaceAll: false });
  ctx.answer([{ type: 'text', text: FOCUS.done }], 'end_turn');
  ctx.end(FOCUS.done);
}

module.exports = { play, FOCUS };
