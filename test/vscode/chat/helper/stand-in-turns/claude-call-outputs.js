// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-outputs]`: four commands whose
   output the Claude Code panel draws in a special way: a git add and commit that first prints a line ending warning
   for each of five files, a git status with git's hints among its lines, a git diff of one hunk, and a PowerShell
   listing of a folder. Every step is also written to the transcript. */
const OUTPUTS = Object.freeze({
  opening: 'I will commit the sums, look at the status, show the change and list the folder.',
  commit: Object.freeze({
    command: 'git add -A && git commit -m "Add the sums"',
    description: 'Commit the sums',
    output: [...['a', 'b', 'c', 'd', 'e'].map((n) => `warning: in the working copy of 'src/${n}.js', LF will be replaced by CRLF the next time Git touches it`),
      '[main 1a2b3c4] Add the sums', ' 5 files changed, 40 insertions(+)'].join('\n'),
  }),
  status: Object.freeze({
    command: 'git status',
    description: 'Show the working tree status',
    output: ['On branch main', "Your branch is up to date with 'origin/main'.", '', 'Changes not staged for commit:',
      '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)',
      '\tmodified:   src/sum.js', '\tmodified:   src/table.js', '', 'Untracked files:',
      '  (use "git add <file>..." to include in what will be committed)', '\tnotes.txt', '',
      'no changes added to commit (use "git add" and/or "git commit -a")'].join('\n'),
  }),
  diff: Object.freeze({
    command: 'git diff src/sum.js',
    description: 'Show the change to the sum',
    output: ['diff --git a/src/sum.js b/src/sum.js', 'index 1111111..2222222 100644', '--- a/src/sum.js', '+++ b/src/sum.js',
      '@@ -1,6 +1,6 @@', ' function sum(list) {', '-  let total = 0;', '+  let total = 0.0;', '   for (const x of list) total += x;',
      '   return total;', ' }', ' module.exports = sum;'].join('\n'),
  }),
  listing: Object.freeze({
    command: 'Get-ChildItem src',
    description: 'List the source folder',
    output: ['', '    Directory: C:\\w\\proj\\src', '', 'Mode                 LastWriteTime         Length Name',
      '----                 -------------         ------ ----', '-a---          12/1/2026  10:00 AM            120 sum.js',
      '-a---          12/1/2026  10:05 AM           2048 table.js', '-a---          12/1/2026  10:07 AM             64 notes.txt', ''].join('\n'),
  }),
  closing: 'Done.',
});

async function play(ctx) {
  const steps = [['Bash', OUTPUTS.commit], ['Bash', OUTPUTS.status], ['Bash', OUTPUTS.diff], ['PowerShell', OUTPUTS.listing]];
  steps.forEach(([name, s], i) => {
    const id = ctx.id('toolu');
    const call = { type: 'tool_use', id, name, input: { command: s.command, description: s.description } };
    ctx.answer(i ? [call] : [{ type: 'text', text: OUTPUTS.opening }, call], 'tool_use');
    ctx.result(id, s.output, { stdout: s.output, stderr: '', interrupted: false, isImage: false });
  });
  ctx.answer([{ type: 'text', text: OUTPUTS.closing }], 'end_turn');
  ctx.end(OUTPUTS.closing);
}

module.exports = { play, OUTPUTS };
