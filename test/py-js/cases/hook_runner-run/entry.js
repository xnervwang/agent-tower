// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The entry script of test/py-js/cases/hook_runner-*.json, as an extension's entry script: runs hook_runner.main() with
 * the table, host, budget and folder its environment gives. HR_TABLE is the table with each script named without its
 * extension, which is this side's (.js). With HR_PROCESS_IO set, main() is given no io and reads and writes this
 * process's own streams. HR_PYCOMPAT tells the scripts where pycompat.js is.
 */
const path = require('path');

const HOOKS = path.join(__dirname, '..', '..', '..', '..', 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
const PYCOMPAT = path.join(HOOKS, 'pycompat.js');
const hook_runner = require(path.join(HOOKS, 'hook_runner.js'));
const { run_cli } = require(PYCOMPAT);

function main(argv, io) {
  io.env.HR_PYCOMPAT = PYCOMPAT;
  const table = {};
  for (const [event, scripts] of Object.entries(JSON.parse(io.env.HR_TABLE))) table[event] = scripts.map(([name, seconds]) => [`${name}.js`, seconds]);
  const options = { budget: JSON.parse(io.env.HR_BUDGET || 'null'), folder: io.env.HR_FOLDER };
  if (!io.env.HR_PROCESS_IO) options.io = io;
  return hook_runner.main(table, io.env.HR_HOST, options);
}

run_cli(main);
