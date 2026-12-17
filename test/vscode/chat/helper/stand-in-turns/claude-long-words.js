// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-long-words]`, for the window test of
   where a call row's long words break (lib/claude-long-words.js). The model, without asking:
   - Writes WORDS.fetch, WORDS.order and WORDS.run, files that are not there yet, each a line of WORDS: a call with a
     path in it, a chain of arrows, and a command with flags, the last longer than five rows of a narrow box;
   - Edits WORDS.notes, a prose file the test puts there as BEFORE, replacing WORDS.old with WORDS.new, which holds
     arrows and a path; the line above it, which holds a path, is left as it is.
   Each result is the program's account of the call as Claude Code 2.1.347 gives it (a new file's Write of type
   'create' with no hunks, an Edit's structuredPatch in hunks). The model then replies WORDS.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const WORDS = Object.freeze({
  fetch: 'words/fetch.js',
  call: "    const page = await fetch('https://example.com/api/v2/items/list?page=1&size=20', options);",
  order: 'words/order.php',
  arrows: '$total = $order->customerAddress->postalCode->formatForTheShippingLabel($style, $locale);',
  run: 'words/run.sh',
  flags: 'exec ./bin/deploy --some-very-long-flag-name=production --region=us-west-2 --dry-run -v --config=./config/deploy/production.settings.yaml --timeout=600',
  notes: 'words/NOTES.md',
  see: 'See https://example.com/docs/shipping/postal-codes.html first.',
  old: 'Use $order->customerAddress->postalCode here.',
  new: 'Use $order->customerAddress->postalCode->format() from https://example.com/docs/labels.html here.',
  done: 'The three files are written and the notes say how to format the code.',
});
const BEFORE = `${WORDS.see}\n${WORDS.old}\n`;

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  for (const [rel, line] of [[WORDS.fetch, WORDS.call], [WORDS.order, WORDS.arrows], [WORDS.run, WORDS.flags]]) {
    const write = ctx.id('toolu');
    const target = at(rel);
    const text = `${line}\n`;
    ctx.answer([{ type: 'tool_use', id: write, name: 'Write', input: { file_path: target, content: text } }], 'tool_use');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
    ctx.result(write, `File created successfully at: ${target}`, { type: 'create', filePath: target, content: text, structuredPatch: [], originalFile: null });
  }

  const edit = ctx.id('toolu');
  const file = at(WORDS.notes);
  ctx.answer([{ type: 'tool_use', id: edit, name: 'Edit', input: { file_path: file, old_string: WORDS.old, new_string: WORDS.new, replace_all: false } }], 'tool_use');
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(WORDS.old, WORDS.new);
  fs.writeFileSync(file, now);
  ctx.result(edit, `The file ${file} has been updated successfully.`, { filePath: file, oldString: WORDS.old, newString: WORDS.new, originalFile: was,
    structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });

  ctx.answer([{ type: 'text', text: WORDS.done }], 'end_turn');
  ctx.end(WORDS.done);
}

module.exports = { play, WORDS, BEFORE, DONE: WORDS.done };
