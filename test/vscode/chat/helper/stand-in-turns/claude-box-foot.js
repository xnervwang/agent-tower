// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-box-foot]`, used by the window test
   of the room under a Claude Code page's call boxes and of a declined command's edge (lib/claude-box-foot.js). The
   model edits a file, then reads another, so a row follows the edit's box; runs a command that the user declined, then
   one that fails with exit code 1, so a row follows the declined command's box; and ends with a reply under the failed
   command's box. The files are written first. */
const fs = require('fs');
const path = require('path');

const FOOT = Object.freeze({
  edited: 'foot/colors.txt',
  read: 'foot/animals.txt',
  declined: Object.freeze({ command: 'touch foot/flag.txt', description: 'Create an empty flag file' }),
  failed: Object.freeze({ command: 'cat foot/missing.txt', description: 'Show the missing file' }),
  failure: 'Exit code 1\ncat: foot/missing.txt: No such file or directory',
  done: 'The boxes are drawn.',
});
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const at = (rel) => `${ctx.cwd}/${rel}`;
  const put = (rel, text) => { fs.mkdirSync(path.dirname(at(rel)), { recursive: true }); fs.writeFileSync(at(rel), text); };
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const fail = (id, text) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${text}` });
  put(FOOT.edited, 'red\ngreen\nblue\n');
  put(FOOT.read, 'cat\ndog\n');
  const edit = call('Edit', { file_path: at(FOOT.edited), old_string: 'green', new_string: 'teal', replace_all: false });
  fs.writeFileSync(at(FOOT.edited), 'red\nteal\nblue\n');
  ctx.result(edit, `The file ${at(FOOT.edited)} has been updated successfully.`, { filePath: at(FOOT.edited), oldString: 'green', newString: 'teal',
    originalFile: 'red\ngreen\nblue\n', structuredPatch: [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 3, lines: [' red', '-green', '+teal', ' blue'] }],
    userModified: false, replaceAll: false });
  const read = call('Read', { file_path: at(FOOT.read) });
  ctx.result(read, '     1\tcat\n     2\tdog', { type: 'text', file: { filePath: at(FOOT.read), content: 'cat\ndog\n', numLines: 2, startLine: 1, totalLines: 2 } });
  /* A Bash call the user declines. The permission_decision in its result tells the page that the call never ran. */
  const declined = call('Bash', FOOT.declined);
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: declined, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
    tool_result_meta: [{ id: declined, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }] });
  fail(call('Bash', FOOT.failed), FOOT.failure);
  ctx.answer([{ type: 'text', text: FOOT.done }], 'end_turn');
  ctx.end(FOOT.done);
}

module.exports = { play, FOOT };
