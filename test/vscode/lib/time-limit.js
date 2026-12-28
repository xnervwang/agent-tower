// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time limit of a run of test/vscode/run.js, with the helpers of the chat window test's (chat/lib/run-deadline.js):
 *
 *   limitMs(value, steps)          the run's time limit in ms, from --time-limit or AGENT_TOWER_UI_TIME_LIMIT (`value`, in
 *                                  minutes, off for none: null), by default BASE_MIN and STEP_MIN for each of the
 *                                  `steps` the run takes. Throws on a value that is neither.
 *   stageWindow(live)              { kill() }, ending the window stage's child (live.child, lib/stage.js) and every
 *                                  process under it at once: the window's VS Code runs in that child's process group,
 *                                  so it is ended as a process tree.
 *   arm({ ms, live, say, exit })   a timer that does not keep the process alive; when `ms` have gone it says which step
 *                                  the window stage is in (live.step()), sets live.over (lib/stage.js then says no more
 *                                  of the child's end), ends that child's tree and, on Linux, the processes with the
 *                                  run's temporary folder live.root in their environment, and exits with 1. { disarm() }
 *
 * BASE_MIN is well over the time a run spends outside its steps (fetching VS Code, installing the package, opening
 * three windows: under half a minute on Linux and Windows) and the longest step (about 75 s on Linux, cx-notice-batch),
 * and STEP_MIN many times what a step takes in the middle: about 8 s on Linux and 34 s on Windows, where steps take
 * longest.
 */
const deadline = require('../chat/lib/run-deadline');

const BASE_MIN = 30;
const STEP_MIN = 2;
const NAMED = '--time-limit (or AGENT_TOWER_UI_TIME_LIMIT)';
const SAID = '--time-limit or AGENT_TOWER_UI_TIME_LIMIT';

const limitMs = (value, steps) => deadline.timeLimitMs(value, steps, { base: BASE_MIN, step: STEP_MIN, named: NAMED });

const stageWindow = (live) => ({ kill: () => (live.child ? deadline.stopTree(live.child.pid) : []) });

function arm({ ms, live, say = (line) => console.log(line), exit, wait }) {
  return deadline.armTimeLimit({ ms, onExpire: () => deadline.timeIsUp({ ms, step: live.step(), window: stageWindow(live), root: live.root, named: SAID, say,
    keep: () => { live.over = true; }, ...(exit ? { exit } : {}), ...(wait ? { wait } : {}) }) });
}

module.exports = { limitMs, stageWindow, arm, BASE_MIN, STEP_MIN };
