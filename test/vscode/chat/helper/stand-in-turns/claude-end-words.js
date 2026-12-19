// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-end-words]`, for the window test of
   the words a Claude Code page's rows end in where the program does or does not say what became of a call
   (lib/claude-end-words.js). Each call's result comes after it as the program gives it:
     - declined, with no word from the program for why the call did not run (an empty tool_result_meta, as an older
       program gives it): an Edit, a Write, a Bash, a Read and an MCP call;
     - declined, the program saying the user declined it (the stand-in's own entry): an Edit and a Bash;
     - a Write whose account tells no lines it added or removed, and one whose account says it made the file;
     - a Bash that failed naming its exit code on its last line, and one naming it on its first. */

const TEXT = '# Streaming\n\nFiles over 5 MB are read a line at a time.\n';
const ROWS = Object.freeze({
  opening: 'I will try each call once more.',
  edit: Object.freeze({ file_path: 'src/read.js', old_string: 'text.split("\\n")', new_string: 'lines(text)' }),
  write: Object.freeze({ file_path: 'docs/streaming.md', content: TEXT }),
  made: Object.freeze({ file_path: 'docs/made.md', content: TEXT }),
  push: Object.freeze({ command: 'git push origin main', description: 'Push the fix' }),
  pushAgain: Object.freeze({ command: 'git push origin main', description: 'Push the fix again' }),
  read: Object.freeze({ file_path: 'src/read.js' }),
  mcp: Object.freeze({ name: 'mcp__tracker__get_issue', input: Object.freeze({ id: 'PARSE-15' }) }),
  lint: Object.freeze({ command: 'npm run lint', description: 'Lint the sources' }),
  test: Object.freeze({ command: 'npm test', description: 'Run the tests' }),
  lintOut: "src/parse.js\n  14:7  error  'part9' is assigned a value but never used  no-unused-vars\n\n1 problem (1 error, 0 warnings)\nError: Exit code 1",
  testOut: 'Exit code 2\nnpm ERR! Test failed.  See above for more details.',
  done: 'That was each call once more.',
  text: TEXT,
});
/* What the program tells the model of a call the user declined, and its account of it. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const REJECTED = 'User rejected tool use';

async function play(ctx) {
  const call = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  /* The result of call `id`; `meta` its tool_result_meta, left to the stand-in when undefined. */
  const give = (id, content, isError, account, meta) => {
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, ...(meta !== undefined ? { tool_result_meta: meta } : {}) });
  };
  const unsaid = (id) => give(id, DECLINED, true, REJECTED, []);
  /* The program's tool_result_meta entry for a call the user declined, with its permission_decision. */
  const said = (id) => give(id, DECLINED, true, REJECTED, [{ id, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }]);

  unsaid(call('Edit', ROWS.edit, ROWS.opening));
  said(call('Edit', ROWS.edit));
  unsaid(call('Write', ROWS.write));
  unsaid(call('Bash', ROWS.push));
  said(call('Bash', ROWS.pushAgain));
  unsaid(call('Read', ROWS.read));
  unsaid(call(ROWS.mcp.name, ROWS.mcp.input));
  give(call('Write', ROWS.write), 'File created successfully at: docs/streaming.md', false, {});
  give(call('Write', ROWS.made), 'File created successfully at: docs/made.md', false,
    { type: 'create', filePath: 'docs/made.md', content: TEXT, structuredPatch: [], originalFile: null });
  give(call('Bash', ROWS.lint), ROWS.lintOut, true, { stdout: '', stderr: '', interrupted: false, isImage: false });
  give(call('Bash', ROWS.test), ROWS.testOut, true, { stdout: '', stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS };
