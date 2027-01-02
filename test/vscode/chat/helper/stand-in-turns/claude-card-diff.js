// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-diff]`, for the window test of
   the lines of Claude Code's request card for a file (lib/claude-card-diff.js). The model asks, one after the other and
   each waiting for its answer:
   - to Edit EDIT.file, held as EDIT.before, replacing EDIT.old with EDIT.new: a version raised by one digit;
   - to Write WRITE.file, held as WRITE.before, with WRITE.after: a line of code that gains a few words and, three
     lines further down, a number changed.
   An allow writes the file with the input the answer gives, as the program would run the call; the model then says
   what was written. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

/* The change from text `a` to text `b` as the program's structuredPatch gives it: one hunk { oldStart, oldLines,
   newStart, newLines, lines } from three lines before the first changed line to three after the last, each line
   marked ' ', '-' or '+'. */
function patchOf(a, b) {
  const lines = (t) => { const l = String(t).split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
  const x = lines(a);
  const y = lines(b);
  const L = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && x[i] === y[j]) { ops.push({ k: ' ', t: x[i], o: i, n: j }); i++; j++; } else if (i < x.length && (j >= y.length || L[i + 1][j] >= L[i][j + 1])) { ops.push({ k: '-', t: x[i], o: i, n: j }); i++; } else { ops.push({ k: '+', t: y[j], o: i, n: j }); j++; }
  }
  const changed = ops.map((o, i) => (o.k === ' ' ? -1 : i)).filter((i) => i >= 0);
  if (!changed.length) return [];
  const part = ops.slice(Math.max(0, changed[0] - 3), Math.min(ops.length, changed[changed.length - 1] + 4));
  return [{ oldStart: part[0].o + 1, oldLines: part.filter((o) => o.k !== '+').length, newStart: part[0].n + 1, newLines: part.filter((o) => o.k !== '-').length,
    lines: part.map((o) => o.k + o.t) }];
}

const EDIT = Object.freeze({
  file: 'cards/pyproject.toml',
  before: '[project]\nname = "expense-tracker"\nversion = "0.4.0"\nrequires-python = ">=3.9"\n',
  old: 'version = "0.4.0"',
  new: 'version = "0.5.0"',
});
const WRITE = Object.freeze({
  file: 'cards/total.js',
  before: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price;\n  return sum;\n}\n\nconst LIMIT = 10;\nmodule.exports = { total, LIMIT };\n',
  after: 'function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.price * item.count;\n  return sum;\n}\n\nconst LIMIT = 12;\nmodule.exports = { total, LIMIT };\n',
});
const DONE = 'The version and the total are updated.';

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it as Claude Code does. */
async function call(ctx, name, input, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  const allowed = !!answer && answer.behavior === 'allow';
  const used = allowed ? { ...input, ...(answer.updatedInput || {}) } : input;
  let account;
  if (allowed) {
    const before = fs.existsSync(used.file_path) ? fs.readFileSync(used.file_path, 'utf8') : null;
    apply(used);
    const now = fs.readFileSync(used.file_path, 'utf8');
    const structuredPatch = patchOf(before || '', now);
    account = name === 'Write'
      ? { type: before === null ? 'create' : 'update', filePath: used.file_path, content: used.content, structuredPatch, originalFile: before }
      : { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
  }
  ctx.result(toolId, allowed ? `The file ${used.file_path} has been updated.` : DECLINED, account);
  return allowed;
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will raise the version and count the items in the total.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: at(EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false },
    (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string)));
  await call(ctx, 'Write', { file_path: at(WRITE.file), content: WRITE.after }, (i) => fs.writeFileSync(i.file_path, i.content));
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, EDIT, WRITE, DONE, patchOf };
