// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-file]`, for the window test's
   request cards (lib/t2-cards-file.js). The model asks, one after the other and each waiting for its answer:
   - to Write WRITE.file, which the folder holds as WRITE.before, with WRITE.after: two changes four unchanged lines
     apart, the line before the first one longer than a card is wide;
   - to Write LIST.file, held as LIST.before, with LIST.after: a line changed, then two lines removed;
   - to Edit EDIT.file, held as EDIT.before, replacing EDIT.old with EDIT.new;
   - to Edit DEEP.file, held as DEEP.before, replacing DEEP.old with DEEP.new: a file in a folder whose path is longer
     than a card is wide, its folder names made of words joined with underscores, where a line does not break by
     itself, and long enough that, shown in full, it is taller than the folder box the card cuts it to, in any font;
   - to Edit BIDI.file, held as BIDI.before, replacing BIDI.old with BIDI.new: a file in a folder whose name holds
     characters that turn the direction of the text and one that draws nothing.
   An allow writes the file with the input the answer gives, as the program would run the call; the model then says
   what was written. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const LONG = 'host = localhost   # the address the server listens on; the card keeps this line on one row however long it gets and cuts it off at its end, as the panel does, rather than folding it over several rows';
const WRITE = Object.freeze({
  file: 'cards/settings.ini',
  long: LONG,
  before: `[server]\n${LONG}\nport = 8080\ntimeout = 30\nretries = 3\nlog = info\ncache = on\nmode = dev\n`,
  after: `[server]\n${LONG}\nport = 9090\ntimeout = 30\nretries = 3\nlog = info\ncache = on\nmode = prod\n`,
});
const LIST = Object.freeze({
  file: 'cards/list.txt',
  before: 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\n',
  after: 'one\nTWO\nthree\nfour\nfive\neight\nnine\n',
});
const EDIT = Object.freeze({
  file: 'cards/notes.md',
  before: '# Notes\n\n- first item\n- second item\n',
  old: '- second item\n',
  new: '- second item, revised\n- third item\n',
});
const DEEP = Object.freeze({
  file: ['cards', 'deep', 'the_first_level_of_a_long_folder', 'the_second_level_of_it', 'the_third_level_of_it', 'the_fourth_level_of_it',
    'the_fifth_level_of_it', 'the_sixth_level_of_it', 'a_level_between_the_sixth_and_the_seventh', 'another_level_between_the_sixth_and_the_seventh',
    'a_third_level_between_the_sixth_and_the_seventh', 'a_fourth_level_between_the_sixth_and_the_seventh', 'the_seventh_level_of_it',
    'the_eighth_level_of_it', 'the_ninth_level_of_it', 'deep.md'].join('/'),
  before: 'depth = 9\n',
  old: 'depth = 9\n',
  new: 'depth = 10\n',
});
/* A folder named with a right-to-left override (U+202E), a left-to-right isolate (U+2066) closed by its pop (U+2069)
   and a right-to-left mark (U+200F), which would draw its name in another order than its letters'. */
const BIDI = Object.freeze({
  file: 'cards/abc\u202Edef\u2066ghi\u2069\u200Fjkl/bidi.md',
  shown: 'cards/abc<U+202E>def<U+2066>ghi<U+2069><U+200F>jkl',
  before: 'side = left\n',
  old: 'side = left\n',
  new: 'side = right\n',
});
const DONE = 'The five files are written.';

/* The changes from text `a` to text `b` as the program's structuredPatch gives them: hunks { oldStart, oldLines,
   newStart, newLines, lines }, each line marked ' ', '-' or '+', with three unchanged lines of context and hunks that
   close ones run together. */
function patchOf(a, b) {
  const lines = (t) => { const l = String(t).split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
  const x = lines(a), y = lines(b);
  const L = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && x[i] === y[j]) ops.push([' ', x[i++], i - 1, j++]);
    else if (i < x.length && (j >= y.length || L[i + 1][j] >= L[i][j + 1])) ops.push(['-', x[i++], i - 1, j]);
    else ops.push(['+', y[j++], i, j - 1]);
  }
  const CONTEXT = 3, hunks = [];
  for (let k = 0; k < ops.length;) {
    if (ops[k][0] === ' ') { k++; continue; }
    let e = k;
    for (;;) {
      while (e < ops.length && ops[e][0] !== ' ') e++;
      let g = e;
      while (g < ops.length && ops[g][0] === ' ' && g - e <= 2 * CONTEXT) g++;
      if (g < ops.length && ops[g][0] !== ' ' && g - e <= 2 * CONTEXT) { e = g; continue; }
      break;
    }
    const part = ops.slice(Math.max(0, k - CONTEXT), Math.min(ops.length, e + CONTEXT));
    hunks.push({ oldStart: part[0][2] + 1, oldLines: part.filter((o) => o[0] !== '+').length, newStart: part[0][3] + 1, newLines: part.filter((o) => o[0] !== '-').length,
      lines: part.map((o) => o[0] + o[1]) });
    k = Math.min(ops.length, e + CONTEXT);
  }
  return hunks;
}

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it as Claude Code 2.1.346 does: for a Write its type, the content
   written, the file before it (originalFile) and the change (structuredPatch); for an Edit the strings, the file before
   and the change. */
async function call(ctx, name, input, apply, suggestions) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: suggestions });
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
  const session = [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }];
  const at = (rel) => path.join(ctx.cwd, rel);
  const write = (i) => fs.writeFileSync(i.file_path, i.content);
  ctx.answer([{ type: 'text', text: 'I will update the settings, the list and the notes.' }], 'tool_use');
  await call(ctx, 'Write', { file_path: at(WRITE.file), content: WRITE.after }, write, session);
  await call(ctx, 'Write', { file_path: at(LIST.file), content: LIST.after }, write, session);
  await call(ctx, 'Edit', { file_path: at(EDIT.file), old_string: EDIT.old, new_string: EDIT.new, replace_all: false },
    (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string)), session);
  await call(ctx, 'Edit', { file_path: at(DEEP.file), old_string: DEEP.old, new_string: DEEP.new, replace_all: false },
    (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string)), session);
  await call(ctx, 'Edit', { file_path: at(BIDI.file), old_string: BIDI.old, new_string: BIDI.new, replace_all: false },
    (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string)), session);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, WRITE, LIST, EDIT, DEEP, BIDI, DONE };
