// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The entry script of test/py-js/cases/run-event-table-*.json: requires Claude Code's run-event.js and prints what its
 * table() gives, with this script's own command line standing for run-event's (the data directory is its first
 * argument), and whether that is TABLE itself. RE_ARGV, when set, is JSON for the argv handed to table().
 */
const path = require('path');

const HOOKS = path.join(__dirname, '..', '..', '..', '..', 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
const run_event = require(path.join(HOOKS, 'run-event.js'));
const { json_dumps, run_cli } = require(path.join(HOOKS, 'pycompat.js'));

function main(argv, io) {
  const given = io.env.RE_ARGV;
  const got = given ? run_event.table(JSON.parse(given)) : run_event.table();
  io.out(`${json_dumps({ table: got, whole: got === run_event.TABLE })}\n`);
  return 0;
}

run_cli(main);
