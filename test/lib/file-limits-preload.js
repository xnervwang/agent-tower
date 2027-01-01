// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Loaded with --require before a test file, in the process `node --test` starts for it (test/lib/file-limits.js says
 * how a run loads it). When the reporter test/lib/file-limits-reporter.js runs in that `node --test`, this writes the
 * process's pid where the reporter finds it, and REPORT_LEAD_MS before the file's limit writes what keeps its event
 * loop going (process.getActiveResourcesInfo(), without what the process had as this loaded, and the libuv handles
 * that keep it alive). A main thread stuck in a synchronous call runs no timer, and writes nothing: the reporter then
 * says so, and on Linux reads what the thread is in from /proc.
 *
 * `node --test` starts the first files' processes without waiting for its reporters, so a file's process can get here
 * before the reporter has made the folder they meet in: this makes the folder itself, and the reporter removes it at
 * the end of the run (loaded without the reporter, it is left in the temporary folder). It does nothing in the
 * `node --test` process itself, or in a process the test file starts with its own flags passed on
 * (child_process.fork()): the pid of a file is written once, by the first process that claims it.
 */
const fs = require('fs');
const path = require('path');
const limits = require('./file-limits');

(function claim() {
  const file = process.argv[1];
  if (!process.env.NODE_TEST_CONTEXT || !file || !/\.test\.[cm]?js$/.test(file)) return;
  const dir = limits.meetingDir(process.ppid);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { return; }
  const key = limits.keyOf(path.resolve(file));
  const slot = limits.slotOf(dir, key);
  try { fs.writeFileSync(`${slot}.pid`, String(process.pid), { flag: 'wx' }); } catch (_) { return; }
  /* The process's own standard output and error, which the report leaves out. */
  void process.stdout;
  void process.stderr;
  const baseline = limits.resources();
  const { ms } = limits.limitOf(limits.usualOf(limits.readRecord(), key));
  const timer = setTimeout(() => {
    const report = { resources: limits.resources(baseline), handles: limits.handles() };
    try { fs.writeFileSync(`${slot}.report.json`, JSON.stringify(report)); } catch (_) { /* the run has ended */ }
  }, Math.max(0, ms - limits.REPORT_LEAD_MS));
  timer.unref();
}());
