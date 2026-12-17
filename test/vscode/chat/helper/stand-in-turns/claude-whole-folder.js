// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-whole-folder] <json>`, for the window
   test of a Claude Code row whose folder is written whole from the root (lib/claude-whole-folder.js). The words after
   the tag are { calls, done }: each call a Read of `path`, with `limit` where it has one, or an Edit of `path` that
   replaces OLD with NEW in it (or, with `fails`, text that is not there, which the program turns down), made in that
   order with the results Claude Code 2.1.346 gives them; then the reply `done`, which ends the turn. The step writes
   the files first, each of LINES lines of lineOf(n). */
const fs = require('fs');

const LINES = 40;
const OLD = 'line 3 of the sample notes';
const NEW = 'line three of the sample notes';
const MISSING = 'line 99 of the sample notes';
const OPENING = 'I will read and edit the files.';

const lineOf = (n) => `line ${n} of the sample notes`;
const textOf = () => `${Array.from({ length: LINES }, (_, i) => lineOf(i + 1)).join('\n')}\n`;

function read(ctx, file, limit) {
  const id = ctx.id('toolu');
  const content = fs.readFileSync(file, 'utf8');
  const all = content.split('\n').filter((l, i, a) => i < a.length - 1 || l);
  const shown = limit ? all.slice(0, limit) : all;
  ctx.answer([{ type: 'tool_use', id, name: 'Read', input: { file_path: file, ...(limit ? { limit } : {}) } }], 'tool_use');
  ctx.result(id, shown.map((l, i) => `${i + 1}\t${l}`).join('\n'),
    { type: 'text', file: { filePath: file, content: `${shown.join('\n')}\n`, numLines: shown.length, startLine: 1, totalLines: all.length + 1 } });
}

/* An Edit of `file` that replaces OLD with NEW; where `fails`, one whose text to replace is MISSING, which the program
   turns down with its error. */
function edit(ctx, file, fails) {
  const id = ctx.id('toolu');
  const input = { file_path: file, old_string: fails ? MISSING : OLD, new_string: NEW, replace_all: false };
  ctx.answer([{ type: 'tool_use', id, name: 'Edit', input }], 'tool_use');
  if (fails) {
    const words = `String to replace not found in file.\nString: ${MISSING}`;
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `<tool_use_error>${words}</tool_use_error>`, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${words}`, tool_result_meta: [{ id, file_refusal: { reason: 'text_not_found' } }] });
    return;
  }
  const before = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, before.replace(OLD, NEW));
  const structuredPatch = [{ oldStart: 2, oldLines: 3, newStart: 2, newLines: 3, lines: [` ${lineOf(2)}`, `-${OLD}`, `+${NEW}`, ` ${lineOf(4)}`] }];
  ctx.result(id, `The file ${file} has been updated successfully.`,
    { filePath: file, oldString: OLD, newString: NEW, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
}

async function play(ctx, words) {
  const said = JSON.parse(String(words || '{}'));
  ctx.answer([{ type: 'text', text: OPENING }], 'tool_use');
  for (const c of said.calls || []) {
    if (c.tool === 'Edit') edit(ctx, c.path, !!c.fails);
    else read(ctx, c.path, c.limit);
  }
  ctx.answer([{ type: 'text', text: said.done }], 'end_turn');
  ctx.end(said.done);
}

module.exports = { play, LINES, textOf };
