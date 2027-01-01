// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the checks of the OpenCode plugin's time limits. stoppedRuns(limitMs, run) sets AGENT_TOWER_CHAT_SCRIPT_TIMEOUT_MS
 * to `limitMs` (undefined: not set), ends every script the plugin starts during run() at once the way execFile ends one
 * it stopped at its time limit, and resolves to { result, limits }: what run() resolved to, and the time limit the
 * plugin gave each start. Nothing is started and nothing waits, so the usual 15 seconds are checked without waiting for
 * them; what a real script stopped at its limit does is left to the checks that start one.
 */
const childProcess = require('child_process');
const { EventEmitter } = require('events');

const NAME = 'AGENT_TOWER_CHAT_SCRIPT_TIMEOUT_MS';

async function stoppedRuns(limitMs, run) {
  const saved = process.env[NAME];
  if (limitMs === undefined) delete process.env[NAME]; else process.env[NAME] = String(limitMs);
  const execFile = childProcess.execFile;
  const limits = [];
  childProcess.execFile = (command, args, options, done) => {
    limits.push(options.timeout);
    const child = new EventEmitter();
    child.stdin = Object.assign(new EventEmitter(), { end() {} });
    child.kill = () => true;
    setImmediate(() => done(Object.assign(new Error(`Command failed: ${command}`), { killed: true, code: null, signal: 'SIGTERM' }), '', ''));
    return child;
  };
  try {
    return { result: await run(), limits };
  } finally {
    childProcess.execFile = execFile;
    if (saved === undefined) delete process.env[NAME]; else process.env[NAME] = saved;
  }
}

module.exports = { stoppedRuns, NAME };
