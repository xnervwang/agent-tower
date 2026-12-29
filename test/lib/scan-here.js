// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scans of src/proc-scan.js run in this process, for the checks of what their callers do with a reading.
 *
 * Those callers read other processes' command lines and environments in a child process that has a few seconds to
 * answer (src/proc-scan.js TIMEOUT_MS). A machine busy with the whole suite can keep the child past that, and the caller
 * then goes on as if nothing was read: what the check meant to test does not happen, and it fails now and then. The
 * child itself, its time limit and what a reading that did not come means are tested on their own (proc-reads.test.js,
 * 96zzz-proc-scan-reads.js); these checks are about the rest.
 *
 * scanHere() makes src/proc-scan.js runner(), which every caller asks for its runner when it reads, give one that runs
 * here each job of src/proc-scan-child.js that reads a made-up /proc folder (its `proc` names a folder other than this
 * machine's /proc), its answer passed through JSON as the child's is. A job that reads the machine's own /proc still
 * goes to the child: such a read can sleep in the kernel for as long as another process holds its memory lock, which
 * is why src/proc-scan.js runs it away from the caller's thread, and here that thread is the check's. It does so for the
 * rest of the process, once per process, and for every copy of src/proc-scan.js the process loads from then on as well
 * as the one it has: test/fake-vscode.js fresh() drops the repository's modules from the require cache, so the callers
 * a check loads after it read through a copy loaded anew, which a replacement made on the first copy would miss. It
 * returns the runner that runs the jobs here; its `jobs` lists those it ran, in order. test/check.js does this before
 * its first part, and test/lib/scan-here-preload.js does it in each process of the chat's unit tests.
 *
 * realScans(fn) gives, while fn's promise is pending, each copy's own runner() back, for a check of that runner itself.
 * withScansHere(part, jobs) is a part of test/check.js that runs `part` so and then checks, on Linux, where each such
 * part reads the processes, that each of `jobs` ran here while it ran.
 */
const fs = require('fs');
const Module = require('module');
const path = require('path');

const SCAN = require.resolve('../../src/proc-scan');
const { JOBS } = require('../../src/proc-scan-child');

let here = null;
let real = 0;

function createHereRunner() {
  const jobs = [];
  return {
    jobs,
    async run(job, args = {}) {
      jobs.push(job);
      if (!Object.prototype.hasOwnProperty.call(JOBS, job)) return { ok: false, error: `no job named ${job}` };
      try {
        return JSON.parse(JSON.stringify({ ok: true, value: await JOBS[job](args, { skip: new Set() }) }));
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e).slice(0, 500) };
      }
    },
    skipped: () => [],
  };
}

/* This machine's /proc as its real path, which a made-up folder never resolves to; '/proc' where there is none. */
const realOf = (dir) => { try { return fs.realpathSync(dir); } catch (_) { return path.resolve(dir); } };
const PROC = realOf('/proc');

/* Whether a job given `args` reads this machine's /proc: every job reads /proc when its `proc` is not given. */
const readsMachine = (args) => realOf(String((args && args.proc) || '/proc')) === PROC;

/* Makes the runner() of src/proc-scan.js's exports `exports` give one that runs a job reading a made-up /proc folder
   with the runner of this process and one reading this machine's /proc with the copy's own runner(), or that own runner
   itself under realScans(). A copy whose runner() was made so already is left as it is. */
function divert(exports) {
  if (!exports || typeof exports.runner !== 'function' || exports.runner.diverted) return;
  const own = exports.runner;
  const split = {
    run: (job, args = {}) => (readsMachine(args) ? own().run(job, args) : here.run(job, args)),
    skipped: () => own().skipped(),
  };
  const runner = () => (real > 0 ? own() : split);
  runner.diverted = true;
  exports.runner = runner;
}

function scanHere() {
  if (here) return here;
  here = createHereRunner();
  const load = Module.prototype.load;
  Module.prototype.load = function (filename, ...rest) {
    const out = load.call(this, filename, ...rest);
    if (path.resolve(filename) === SCAN) divert(this.exports);
    return out;
  };
  divert(require(SCAN));
  return here;
}

async function realScans(fn) {
  real++;
  try {
    return await fn();
  } finally {
    real--;
  }
}

function withScansHere(part, jobs) {
  return async (h) => {
    const runner = scanHere();
    const from = runner.jobs.length;
    await part(h);
    if (process.platform !== 'linux') return;
    const ran = runner.jobs.slice(from);
    for (const job of jobs) h.eq(ran.includes(job), true, `its ${job} readings ran in this process, not in a child that a loaded machine can keep past its time`);
  };
}

module.exports = { scanHere, realScans, withScansHere, createHereRunner };
