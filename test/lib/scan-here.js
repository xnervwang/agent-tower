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
 * each job of src/proc-scan-child.js here, its answer passed through JSON as the child's is, until restore(). Its `jobs`
 * lists the jobs run, for a check that the readings came here. withScansHere(part, jobs) is a part of test/check.js
 * that runs `part` so and then checks, on Linux, where each such part reads the processes, that each of `jobs` ran here.
 */
const procScan = require('../../src/proc-scan');
const { JOBS } = require('../../src/proc-scan-child');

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

function scanHere() {
  const was = procScan.runner;
  const here = createHereRunner();
  procScan.runner = () => here;
  here.restore = () => { procScan.runner = was; };
  return here;
}

function withScansHere(part, jobs) {
  return async (h) => {
    const here = scanHere();
    try {
      await part(h);
    } finally {
      here.restore();
    }
    if (process.platform !== 'linux') return;
    for (const job of jobs) h.eq(here.jobs.includes(job), true, `its ${job} readings ran in this process, not in a child that a loaded machine can keep past its time`);
  };
}

module.exports = { scanHere, withScansHere, createHereRunner };
