// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-edit-failure]`, for the window test
   of failed edits' and writes' rows (lib/claude-edit-failure.js). The model makes six calls the program turns down,
   none of them asking first, and each gets the error the program gives it, with its tool_result_meta entry naming the
   reason (file_refusal), as Claude Code 2.1.347 run with stream-json sends them:
   - an Edit of LIMIT.file whose text to replace is not in the file, the result the program's own words;
   - another Edit of it whose text is not there either, its result with a line after the program's words;
   - an Edit of SAME.file whose old and new text are the same;
   - an Edit of MISSING.file, which is not there, the program naming a file it may have meant;
   - a Read of FOLDER, a folder;
   - a Write of LIMIT.file, which was not read first.
   The model then replies with DONE. */
const path = require('path');

const LIMIT = Object.freeze({ file: 'failure/limit.js', before: 'const limit = 10;\nmodule.exports = limit;\n',
  old: 'const limit = 9;', new: 'const limit = 12;', other: 'module.exports = limit;', otherNew: 'module.exports = { limit };' });
const SAME = Object.freeze({ file: 'failure/same.js', before: 'let k = 1;\n', text: 'let k = 1;' });
const MISSING = Object.freeze({ file: 'failure/missing.js', meant: 'failure/limit.js' });
const FOLDER = 'failure';
const ADDED = 'A project hook noted that this file is generated.';
const DONE = 'None of the six changes could be made.';
const SENTENCES = Object.freeze({
  notFound: 'The text to replace isn’t in the file.',
  same: 'The old and new text are the same.',
  missing: `The file doesn’t exist. Did you mean ${MISSING.meant}?`,
  folder: 'This is a folder, not a file.',
  notRead: 'The file wasn’t read first.',
});

/* Calls `name` with `input` and gives it the program's error `words` for refusal `refusal`. */
function refuse(ctx, name, input, words, refusal) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `<tool_use_error>${words}</tool_use_error>`, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${words}`, tool_result_meta: [{ id: toolId, file_refusal: refusal }] });
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will raise the limit, export it, tidy two files and look at the folder.' }], 'tool_use');
  refuse(ctx, 'Edit', { file_path: at(LIMIT.file), old_string: LIMIT.old, new_string: LIMIT.new, replace_all: false },
    `String to replace not found in file.\nString: ${LIMIT.old}`, { reason: 'text_not_found' });
  refuse(ctx, 'Edit', { file_path: at(LIMIT.file), old_string: LIMIT.other, new_string: LIMIT.otherNew, replace_all: false },
    `String to replace not found in file.\nString: ${LIMIT.other}\n${ADDED}`, { reason: 'text_not_found' });
  refuse(ctx, 'Edit', { file_path: at(SAME.file), old_string: SAME.text, new_string: SAME.text, replace_all: false },
    'No changes to make: old_string and new_string are exactly the same.', { reason: 'no_change' });
  refuse(ctx, 'Edit', { file_path: at(MISSING.file), old_string: 'q', new_string: 'r', replace_all: false },
    `File does not exist. Note: your current working directory is ${ctx.cwd}. Did you mean ${MISSING.meant}?`, { reason: 'file_not_found', suggestion: MISSING.meant });
  refuse(ctx, 'Read', { file_path: at(FOLDER) }, `EISDIR: illegal operation on a directory, read '${at(FOLDER)}'`, { reason: 'is_folder' });
  refuse(ctx, 'Write', { file_path: at(LIMIT.file), content: 'const limit = 12;\n' }, 'File has not been read yet. Read it first before writing to it.', { reason: 'not_read' });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, LIMIT, SAME, MISSING, FOLDER, ADDED, DONE, SENTENCES };
