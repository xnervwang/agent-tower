// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-map-task-title]`: the model leaves two
 * commands running in the background with Bash's run_in_background, each with a description too long for one line of
 * the Agent map. The program names the first by the whole of its description and the second by the start of it,
 * ending in "...", as it names a task whose description is long; the calls have the whole descriptions. The messages
 * are what t7-bg-kit.js sends for a background command (Claude Code 2.1.346).
 *
 * The step opens gate TITLE.end to end both tasks.
 */
const kit = require('./t7-bg-kit');

const TITLE = Object.freeze({
  opening: 'I will leave two long jobs running in the background.',
  closing: 'Both jobs go on in the background.',
  tasks: Object.freeze([
    Object.freeze({ command: 'sleep 900; echo first-done',
      description: 'Sleep for fifteen minutes and then print first-done so that the background task row has a long title that cannot fit on one line',
      shownWhole: true }),
    Object.freeze({ command: 'sleep 900; echo second-done',
      description: 'Wait for fifteen minutes, then print second-done, so that the details of this background task have a title long enough to '
        + 'need more than three lines of the dialog: it goes on about the build that runs first, the tests that follow it, the report that is '
        + 'written at the end of them, and the folder the report is kept in until the next run of the whole job starts again',
      shownWhole: false }),
  ]),
  /* How much of a description the program names a task by when it does not give all of it. */
  shownChars: 60,
  end: 'title-task-end',
});

async function play(ctx) {
  const running = [];
  for (const [i, t] of TITLE.tasks.entries()) {
    const toolId = ctx.id('toolu'), taskId = ctx.id('task');
    const file = kit.fileOf(`${taskId}.output`);
    const shown = t.shownWhole ? t.description : `${t.description.slice(0, TITLE.shownChars)}...`;
    const call = { type: 'tool_use', id: toolId, name: 'Bash', input: { command: t.command, description: t.description, run_in_background: true } };
    ctx.answer(i ? [call] : [{ type: 'text', text: TITLE.opening }, call], 'tool_use');
    kit.started(ctx, { taskId, toolId, description: shown });
    kit.backgroundResult(ctx, toolId, taskId, file);
    running.push({ taskId, toolId, description: shown, file });
  }
  ctx.answer([{ type: 'text', text: TITLE.closing }], 'end_turn');
  ctx.end(TITLE.closing);
  for (const task of running) kit.endAt(ctx, TITLE.end, task);
}

module.exports = { play, TITLE };
