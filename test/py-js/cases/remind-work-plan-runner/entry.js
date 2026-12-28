// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The entry script of test/py-js/cases/remind-work-plan-runner-*.json: runs hook_runner.main() over Claude Code's
 * hooks folder with the table and host its environment gives, so that remind-work-plan runs inside the runner's process
 * as an extension's entry script runs it. HR_TABLE is the table with each script named without its extension, which is
 * this side's (.js).
 */
const path = require('path');

const HOOKS = path.join(__dirname, '..', '..', '..', '..', 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
const hook_runner = require(path.join(HOOKS, 'hook_runner.js'));
const { run_cli } = require(path.join(HOOKS, 'pycompat.js'));

function main(argv, io) {
  const table = {};
  for (const [event, scripts] of Object.entries(JSON.parse(io.env.HR_TABLE))) table[event] = scripts.map(([name, seconds]) => [`${name}.js`, seconds]);
  return hook_runner.main(table, io.env.HR_HOST, { folder: HOOKS, io });
}

run_cli(main);
