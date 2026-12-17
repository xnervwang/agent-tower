// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-side-box-well]`, for the window test of
   the fills of a command's box, a change's box and a code block (lib/claude-side-well.js): the model runs a command with
   Bash, asks to Write BOX.file, a file that is not there yet, then Edits it, replacing BOX.old with BOX.new, as the
   program runs an edit it may make without asking, and replies with BOX.reply, which holds a code block. An allow
   writes the file, as the program would run the call; a deny is the error the program gives a declined call, and no
   Edit follows. Each play writes its own file, so that a second turn's Write card is one for a new file too. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const BOX = Object.freeze({
  opening: 'I will list the folder and write a note.',
  command: 'ls',
  description: 'List the folder',
  output: 'README.md',
  file: 'box-well/note.js',
  content: 'const LIMIT = 10;\nconst NAME = "box";\n',
  old: 'const NAME = "box";',
  new: 'const NAME = "well";',
  reply: 'The note is written. It reads:\n\n```js\nconst LIMIT = 10;\n```',
});
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const bash = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: BOX.opening },
    { type: 'tool_use', id: bash, name: 'Bash', input: { command: BOX.command, description: BOX.description } }], 'tool_use');
  ctx.result(bash, BOX.output, { stdout: BOX.output, stderr: '', interrupted: false, isImage: false });
  let file = path.join(ctx.cwd, BOX.file);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(ctx.cwd, BOX.file.replace(/\.js$/, `-${n}.js`));
  const input = { file_path: file, content: BOX.content };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', display_name: 'Write', input, tool_use_id: toolId, description: path.basename(file) });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, BOX.content);
    ctx.result(toolId, `File created successfully at: ${file}`,
      { type: 'create', filePath: file, content: BOX.content, structuredPatch: patchOf('', BOX.content), originalFile: null });
    const editId = ctx.id('toolu');
    const edit = { file_path: file, old_string: BOX.old, new_string: BOX.new, replace_all: false };
    ctx.answer([{ type: 'tool_use', id: editId, name: 'Edit', input: edit }], 'tool_use');
    const after = BOX.content.replace(BOX.old, BOX.new);
    fs.writeFileSync(file, after);
    ctx.result(editId, `The file ${file} has been updated successfully.`,
      { filePath: file, oldString: BOX.old, newString: BOX.new, originalFile: BOX.content, structuredPatch: patchOf(BOX.content, after), userModified: false, replaceAll: false });
  }
  ctx.answer([{ type: 'text', text: BOX.reply }], 'end_turn');
  ctx.end(BOX.reply);
}

module.exports = { play, BOX };
