// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-focus-text]`, used by the window test of
 * Focus view with a reply between two runs of calls (lib/claude-focus-text.js). Before the last command's result it
 * waits for the step's `gate=<name>` gate (t7-bg-kit.js), so that the step can read the page while that command runs.
 *
 * `[turn:claude-focus-text] notice gate=<name>` instead runs one command in the background (FOCUS.watch) and answers
 * with one short line (FOCUS.started). Once that turn has ended and the step has opened the gate, the command's task
 * ends, as Claude Code reports a background command that finished between two turns: its task_notification, the
 * notice's record in the transcript, then a result with no turns (num_turns 0).
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');

const FOCUS = Object.freeze({
  first: Object.freeze([
    Object.freeze({ name: 'Bash', input: Object.freeze({ command: 'npm run lint', description: 'Lint the sources' }), output: 'No problems found.' }),
    Object.freeze({ name: 'Bash', input: Object.freeze({ command: 'git log --oneline -3', description: 'Show the last commits' }), output: 'a1b2c3d Retry the upload once\n9f8e7d6 Log the retry count\n5c4b3a2 Add the upload client' }),
    Object.freeze({ name: 'mcp__notes__search', input: Object.freeze({ query: 'retry budget' }), output: 'Retry budget: three tries, two seconds apart.' }),
  ]),
  write: Object.freeze({ file: 'retry-notes.md', content: '# Retries\n\nThree tries, two seconds apart.\n' }),
  report: [
    'I looked at how the upload client retries a failed request, and the short answer is that it retries once, '
      + 'with no wait between the two tries, while the notes the team keeps say three tries two seconds apart. The lint '
      + 'run is clean, so nothing in the sources hides the difference; it is simply that the code never caught up with '
      + 'the notes after the retry count started being logged in the second of the last three commits.',
    'The first thing to settle is which of the two is right. The notes were written when uploads went to one region '
      + 'only, and a second try two seconds later almost always landed. Since then the client also uploads to a second '
      + 'region, where a request that fails tends to fail for longer, so three quick tries may only add load without '
      + 'getting through. A single retry with a longer wait could serve both regions better than either rule we have.',
    'The second thing is what the caller sees. Today a request that fails twice gives back the error of the second '
      + 'try, which says nothing about the first one. If we keep more than one retry, the error should carry how many '
      + 'tries were made and how long they took in all, so that whoever reads the log can tell a slow region from a '
      + 'request that was wrong from the start. That is a small change in the client and does not touch its callers.',
    'I wrote the numbers from the notes into retry-notes.md beside the client so that they sit with the code. Before I '
      + 'change the client itself I would like you to pick one of the two rules: three tries two seconds apart as the '
      + 'notes say, or one retry after a longer wait for both regions. Either way I will add a test for the count of '
      + 'tries and the wait between them, run the whole suite, and keep the logged retry count as it is now.',
  ].join('\n\n'),
  last: Object.freeze({ name: 'Bash', input: Object.freeze({ command: 'npm test', description: 'Run the tests' }), output: 'All 12 tests passed.' }),
  done: 'The tests pass as they are.',
  started: 'The build watch runs in the background.',
  watch: Object.freeze({ command: 'npm run build -- --watch', description: 'Watch the build', run_in_background: true }),
  notice: Object.freeze({ taskId: 'bstandin1', summary: 'Background command "Watch the build" completed (exit code 0)' }),
});

const noticeText = () => ['<task-notification>', `<task-id>${FOCUS.notice.taskId}</task-id>`, '<status>completed</status>',
  `<summary>${FOCUS.notice.summary}</summary>`, '</task-notification>'].join('\n');

function notice(ctx, gateName) {
  const toolId = ctx.id('toolu');
  const taskId = FOCUS.notice.taskId;
  const description = FOCUS.watch.description;
  const file = kit.fileOf(`${taskId}.output`);
  fs.writeFileSync(file, '');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: FOCUS.watch }], 'tool_use');
  kit.started(ctx, { taskId, toolId, description });
  kit.backgroundResult(ctx, toolId, taskId, file);
  ctx.answer([{ type: 'text', text: FOCUS.started }], 'end_turn');
  ctx.end(FOCUS.started, { num_turns: 2 });
  (gateName ? kit.gate(gateName) : Promise.resolve('')).then((words) => {
    if (words === null) return;
    kit.ended(ctx, { taskId, toolId, description, file });
    ctx.keep({ type: 'user', message: { role: 'user', content: noticeText() }, origin: { kind: 'task-notification' } });
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0,
      usage: ctx.usage, num_turns: 0, result: '', ...ctx.base() });
  });
}

async function play(ctx, words) {
  const gateName = (/\bgate=([a-z0-9-]+)/.exec(String(words || '')) || [])[1] || '';
  if (/^\s*notice\b/.test(String(words || ''))) { notice(ctx, gateName); return; }
  const call = (blocks, name, input) => {
    const id = ctx.id('toolu');
    ctx.answer([...blocks, { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  const ran = (id, out) => ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  for (const c of FOCUS.first) {
    const id = call([], c.name, c.input);
    if (c.name === 'Bash') ran(id, c.output);
    else ctx.result(id, [{ type: 'text', text: c.output }]);
  }
  const file = path.join(ctx.cwd, FOCUS.write.file);
  const w = call([], 'Write', { file_path: file, content: FOCUS.write.content });
  ctx.result(w, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: FOCUS.write.content, structuredPatch: [] });
  const last = call([{ type: 'text', text: FOCUS.report }], FOCUS.last.name, FOCUS.last.input);
  if (gateName) await kit.gate(gateName);
  ran(last, FOCUS.last.output);
  ctx.answer([{ type: 'text', text: FOCUS.done }], 'end_turn');
  ctx.end(FOCUS.done, { num_turns: 6 });
}

module.exports = { play, FOCUS, noticeText };
