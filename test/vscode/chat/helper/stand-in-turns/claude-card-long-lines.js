// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-long-lines]`, for the window test
   of how Claude Code's request card draws a long line of a change (lib/claude-card-long-lines.js). The model asks to
   Edit CARD.file, which the test puts there as CARD.before, replacing its three lines, CARD.old, with CARD.new: the
   second of them, indented 4 spaces and 392 characters long, with one word in its middle changed. It waits for the
   answer: an allow runs the call, its result the program's account of it as Claude Code 2.1.347 gives it; a deny is
   the error the program gives a declined call. The model then replies CARD.done. */
const fs = require('fs');
const path = require('path');
const { hunksOf } = require('./claude-row-context');

const WORDS = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu'.split(' ');
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve';
/* The long line, with `month` the word the edit changes. */
const lineOf = (month) => `    const message = "${WORDS.join(' ')} ${WORDS.slice(0, 8).join(' ').toUpperCase()} then the month of ${month}" + label("${NUMBERS} ${
  WORDS.slice(18).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')}");`;
const CARD = Object.freeze({
  file: 'cardlong/show.js',
  oldLine: lineOf('march'),
  newLine: lineOf('april'),
  old: `function show() {\n${lineOf('march')}\n}`,
  new: `function show() {\n${lineOf('april')}\n}`,
  done: 'The month is left as it was.',
});
const BEFORE = `${CARD.old}\n`;
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const file = path.join(ctx.cwd, CARD.file);
  const input = { file_path: file, old_string: CARD.old, new_string: CARD.new, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (answer && answer.behavior === 'allow') {
    const was = fs.readFileSync(file, 'utf8');
    const now = was.replace(CARD.old, CARD.new);
    fs.writeFileSync(file, now);
    ctx.result(toolId, `The file ${file} has been updated.`, { filePath: file, oldString: CARD.old, newString: CARD.new, originalFile: was,
      structuredPatch: hunksOf(was, now), userModified: false, replaceAll: false });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: CARD.done }], 'end_turn');
  ctx.end(CARD.done);
}

module.exports = { play, CARD, BEFORE, DONE: CARD.done };
