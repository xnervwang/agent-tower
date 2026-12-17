// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-failed-out]`, for the window test of
   what a failed command printed (lib/claude-failed-out.js): the model runs each call of FAILED.calls, one after another,
   and each fails with its output, as Claude Code gives a failed command's: its first line the exit code. Three Bash calls:
   a missing file's one line; five long lines, the last opening with "error:"; a short line, then a long one whose
   "error:" starts 150 characters in. Three PowerShell calls: two of Windows PowerShell's error records, one of them a
   message wrapped onto a second line, and git's fatal line. Then it ends the turn with FAILED.done. */
const PHRASE = 'the quick brown fox jumps over the lazy dog and keeps running past the old mill, the river bend and the far hills';
/* `tag` and then the phrase over and over, numbered, cut to `n` characters. */
const long = (tag, n) => {
  let s = tag;
  for (let i = 1; s.length < n; i++) s += ` ${PHRASE} (${i})`;
  return s.slice(0, n);
};
const ROWS = [long('step one:', 640), long('step two:', 640), long('step three:', 640), long('step four:', 640), `error: ${long('the build stopped because', 640)}`];
const FAR = ['running the checks', `${long('checking the package list of the release train', 150)} error: ${long('the index could not be read', 820)}`];
const GET_ITEM = [
  'Get-Item : Cannot find path \'C:\\missing-dir\' because it does not exist.',
  'At line:1 char:1',
  '+ Get-Item C:\\missing-dir',
  '+ ~~~~~~~~~~~~~~~~~~~~~~~~',
  '    + CategoryInfo          : ObjectNotFound: (C:\\missing-dir:String) [Get-Item], ItemNotFoundException',
  '    + FullyQualifiedErrorId : PathNotFound,Microsoft.PowerShell.Commands.GetItemCommand',
];
const COPY_ITEM = [
  'Copy-Item : Could not find a part of the path \'C:\\build\\output\\release\\packages\\app\\nested\\folder\\that\\does\\not\\exist\\yet\\',
  'notes.txt\'.',
  'At line:1 char:1',
  '+ Copy-Item notes.txt C:\\build\\output\\release\\packages\\app\\nested\\folder\\ ...',
  '+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '    + CategoryInfo          : NotSpecified: (:) [Copy-Item], DirectoryNotFoundException',
  '    + FullyQualifiedErrorId : System.IO.DirectoryNotFoundException,Microsoft.PowerShell.Commands.CopyItemCommand',
];

const FAILED = Object.freeze({
  opening: 'I will run the six commands.',
  calls: Object.freeze([
    Object.freeze({ key: 'missing', tool: 'Bash', command: 'ls missing-dir', description: 'List a missing path', code: 2,
      lines: ['ls: cannot access missing-dir: No such file or directory'] }),
    Object.freeze({ key: 'rows', tool: 'Bash', command: 'sh fail-rows.sh', description: 'Run the fail-rows script', code: 1, lines: ROWS }),
    Object.freeze({ key: 'far', tool: 'Bash', command: 'sh fail-far.sh', description: 'Run the fail-far script', code: 3, lines: FAR }),
    Object.freeze({ key: 'get', tool: 'PowerShell', command: 'Get-Item C:\\missing-dir', description: 'Read a missing path', code: 1, lines: GET_ITEM }),
    Object.freeze({ key: 'copy', tool: 'PowerShell', command: 'Copy-Item notes.txt C:\\build\\output\\release\\packages\\app\\nested\\folder\\that\\does\\not\\exist\\yet\\notes.txt',
      description: 'Copy the notes into the build folder', code: 1, lines: COPY_ITEM }),
    Object.freeze({ key: 'git', tool: 'PowerShell', command: 'git status', description: 'Show the git status', code: 128,
      lines: ['fatal: not a git repository (or any of the parent directories): .git'] }),
  ]),
  done: 'FAILED-OUT-DONE',
});

/* What the program gives a call `c` that failed: its exit code, then what it printed. */
const outputOf = (c) => `Exit code ${c.code}\n${c.lines.join('\n')}`;

async function play(ctx) {
  ctx.answer([{ type: 'text', text: FAILED.opening }], 'tool_use');
  for (const c of FAILED.calls) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: c.tool, input: { command: c.command, description: c.description } }], 'tool_use');
    const content = outputOf(c);
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${content}` });
    ctx.keep({ type: 'user', message, toolUseResult: `Error: ${content}` });
  }
  ctx.answer([{ type: 'text', text: FAILED.done }], 'end_turn');
  ctx.end(FAILED.done);
}

module.exports = { play, FAILED, outputOf };
