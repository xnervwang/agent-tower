// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-failed-calls]`, for the window test
   of failed calls' rows (lib/claude-failed-calls.js). The model makes a call of each kind in CALLS, none of them asking
   permission first, and each ends in the error the program gives it, as Claude Code 2.1.347 run with stream-json sends
   them: a Read of a file that is not there, a Glob of a folder that is not there, a Grep whose pattern does not parse,
   a WebFetch of a page that is gone, a WebSearch whose service did not answer, a TodoWrite with a status the tool does
   not know, an MCP tool's call the server refused, a Skill that is not there, an LSP call with no server for the file,
   and a Bash command that exits with 1. The model then replies with DONE. Nothing is written to the disk. */
const path = require('path');

const DONE = 'Every call failed.';
const MCP = 'mcp__tracker__get_issue';
/* Each call: its tool, its input (`at` gives a path in the folder the program runs in), its error, and words of that
   error the page shows whatever the folder (`says`). */
const CALLS = Object.freeze([
  { name: 'Read', input: (at) => ({ file_path: at('missing/notes.md') }), error: (cwd) => `<tool_use_error>File does not exist. Note: your current working directory is ${cwd}.</tool_use_error>`, says: 'File does not exist.' },
  { name: 'Glob', input: (at) => ({ pattern: 'tests/**/*.spec.js', path: at('tests') }), error: (cwd) => `<tool_use_error>Path does not exist: ${path.join(cwd, 'tests')}</tool_use_error>`, says: 'Path does not exist:' },
  { name: 'Grep', input: (at) => ({ pattern: 'read(File', path: at('src'), output_mode: 'files_with_matches' }), error: () => '<tool_use_error>regex parse error: unclosed group</tool_use_error>', says: 'regex parse error: unclosed group' },
  { name: 'WebFetch', input: () => ({ url: 'https://example.com/gone', prompt: 'What does the page say?' }), error: () => '<tool_use_error>Request failed with status code 404</tool_use_error>', says: 'Request failed with status code 404' },
  { name: 'WebSearch', input: () => ({ query: 'stream a file line by line' }), error: () => '<tool_use_error>Web search failed: the search service did not answer</tool_use_error>', says: 'Web search failed: the search service did not answer' },
  { name: 'TodoWrite', input: () => ({ todos: [{ content: 'Stream large files', status: 'started', activeForm: 'Streaming large files' }, { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' }] }),
    error: () => '<tool_use_error>InputValidationError: todos[0].status must be one of pending, in_progress, completed</tool_use_error>', says: 'InputValidationError: todos[0].status must be one of' },
  { name: MCP, input: () => ({ id: 'PARSE-15' }), error: () => 'MCP error -32603: issue PARSE-15 is not visible to this token', says: 'issue PARSE-15 is not visible to this token' },
  { name: 'Skill', input: () => ({ skill: 'changelog' }), error: () => '<tool_use_error>Unknown skill: changelog</tool_use_error>', says: 'Unknown skill: changelog' },
  { name: 'LSP', input: (at) => ({ operation: 'hover', filePath: at('notes.txt'), line: 3, character: 5 }), error: () => '<tool_use_error>No LSP server is available for .txt files</tool_use_error>', says: 'No LSP server is available for .txt files' },
  { name: 'Bash', input: () => ({ command: 'ls nope', description: 'List a folder that is not there' }), error: () => "Exit code 1\nls: cannot access 'nope': No such file or directory", says: 'No such file or directory' },
]);

/* The words the page shows for each call's error: the program's, without its <tool_use_error> wrapper. */
const shown = (call, cwd) => call.error(cwd).replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1');

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  ctx.answer([{ type: 'text', text: 'I will try each tool once.' }], 'tool_use');
  for (const call of CALLS) {
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: call.name, input: call.input(at) }], 'tool_use');
    const content = call.error(ctx.cwd);
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${shown(call, ctx.cwd)}` });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, CALLS, MCP, DONE, shown };
