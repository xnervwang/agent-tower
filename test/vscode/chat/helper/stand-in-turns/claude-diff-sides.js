// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-diff-sides]`, for the window test of
   the line between the two columns of an edit drawn side by side and of the cell across from a line that has none
   (lib/claude-diff-sides.js). The model makes two Edits of FILE, held as BEFORE, without asking, as the program does
   when edits are accepted: GROW replaces one line with three, so its last two added lines have nothing on their left;
   SHRINK replaces three lines with one, so its last two removed lines have nothing on their right. Each call's result is
   the program's account of it, with its hunk. The model then replies with REPLY. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const FILE = 'sides/limits.js';
const BEFORE = "// The limits of the sides example.\nconst COLOURS = ['red', 'green'];\nconst LIMIT = 10;\nconst NAME = 'sides';\n"
  + 'const ALPHA = 1;\nconst BETA = 2;\nconst GAMMA = 3;\nmodule.exports = { COLOURS, LIMIT, NAME, ALPHA };\n';
const GROW = Object.freeze({ old: 'const LIMIT = 10;', new: 'const LIMIT = 12;\nconst FLOOR = 2;\nconst CEILING = 40;' });
const SHRINK = Object.freeze({ old: 'const ALPHA = 1;\nconst BETA = 2;\nconst GAMMA = 3;', new: 'const ALPHA = 7;' });
const REPLY = 'The limit is raised with a floor and a ceiling, and ALPHA alone is left.';

/* Runs an Edit of `rel` replacing `change.old` with `change.new` and gives its result as Claude Code accounts for it. */
function edit(ctx, rel, change) {
  const file = path.join(ctx.cwd, rel);
  const input = { file_path: file, old_string: change.old, new_string: change.new, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const before = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, before.replace(change.old, change.new));
  const structuredPatch = patchOf(before, fs.readFileSync(file, 'utf8'));
  ctx.result(toolId, `The file ${file} has been updated.`,
    { filePath: file, oldString: change.old, newString: change.new, originalFile: before, structuredPatch, userModified: false, replaceAll: false });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will raise the limit and keep ALPHA alone.' }], 'tool_use');
  edit(ctx, FILE, GROW);
  edit(ctx, FILE, SHRINK);
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, FILE, BEFORE, GROW, SHRINK, REPLY };
