// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A hook script of test/py-js/cases/hook_runner-*.json: each run takes the next of the event's steps and does what it
 * says. shared.loads has the arguments of each time this file was loaded, shared.done the steps taken.
 */
const shared = require('./hr_shared');
const { SystemExit, json_dumps } = require(process.env.HR_PYCOMPAT);

shared.loads.push(process.argv.slice(2));

class ValueError extends Error {}

function main(argv, io) {
  const event = JSON.parse(io.stdin());
  const step = event.steps[shared.done.length];
  shared.done.push(step);
  if ('err' in step) io.err(step.err);
  if ('meddle' in step) {
    argv.push('extra');
    process.argv.push('extra');
    io.env.HR_MEDDLE = 'set';
    process.chdir('/');
    io.stdin = null;
    io.out('not JSON\n');
  }
  if ('report' in step) {
    const env = io.env.HR_MEDDLE === undefined ? '-' : io.env.HR_MEDDLE;
    io.out(`${json_dumps({ systemMessage: `cwd=${process.cwd()} env=${env} argv=${json_dumps(argv)} process=${json_dumps(process.argv.slice(2))} loads=${json_dumps(shared.loads)}` })}\n`);
  }
  if ('context' in step) io.out(`${json_dumps({ hookSpecificOutput: { hookEventName: 'X', additionalContext: `A ${event.say} ${json_dumps(shared.loads)}` } })}\n`);
  if ('answer' in step) io.out(`${json_dumps(step.answer)}\n`);
  if ('out' in step) io.out(step.out);
  if ('raise' in step) throw new ValueError(step.raise);
  if ('exit' in step) throw new SystemExit(step.exit);
  return 0;
}

module.exports = { main };
