// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window stage of run.js, run as a child of it. What the child prints is passed on as it comes and read for its
 * steps (`── <name>`), its checks and its summary line, which it prints last. A child that ends without that line, with
 * any exit status, stopped short: the checks of what it had still to do were never made. That fails the run, and the
 * line is then printed here, after a FAIL line that names the step the child was in. Each FAIL line, that one too, is
 * counted under the step it came in ('start' before the first), for run.js to run those steps alone afterwards.
 *
 * `live`, when given, gets the child (live.child) and the step it is in (live.step(), 'start' before the first), for
 * run.js to end the child when the run's time is up. Once run.js has set live.over, the child's end is said no more and
 * the promise is left pending: run.js has said why the child ended, and exits.
 */
const cp = require('child_process');
const { StringDecoder } = require('string_decoder');

const SUMMARY = /^(?:VS Code window|look run): \d+ passed/;
const HEAD = /^── (.+)$/;
const COUNTED = /^  (ok|FAIL|note)\s/;

/* Runs `script` with `args` in this Node, its output passed on to this process's. Resolves to the exit code for the
   run: 0 when the child printed its summary line and exited with 0, else 1. `label` starts the summary line printed here
   for a child that did not print its own, and `shots` is the screenshots folder it names. `failed`, a Map when given,
   gets the number of FAIL lines of each step, by its name, in the order the steps first failed. */
function windowStage(script, args, { label, shots, env = process.env, failed = null, live = null }) {
  return new Promise((resolve) => {
    const count = { ok: 0, FAIL: 0, note: 0 };
    let rest = '', at = '', ended = false, settled = false;
    const failedHere = () => { if (failed) failed.set(at || 'start', (failed.get(at || 'start') || 0) + 1); };
    const read = (raw) => {
      const line = raw.replace(/\r$/, '');
      const head = HEAD.exec(line);
      if (head) { at = head[1]; return; }
      if (SUMMARY.test(line)) { ended = true; return; }
      const m = COUNTED.exec(line);
      if (m) count[m[1]]++;
      if (m && m[1] === 'FAIL') failedHere();
    };
    const finish = (how) => {
      if (settled) return;
      settled = true;
      if (rest) read(rest);
      if (live && live.over) return;
      if (ended && how === 'exit status 0') { resolve(0); return; }
      if (ended) { resolve(1); return; }
      const where = at ? `in step ${at}` : 'before its first step';
      failedHere();
      console.log(`  FAIL  the window stage ran to its end: it stopped ${where}, before its summary line, with ${how}`);
      console.log(`\n${label}: ${count.ok} passed, ${count.FAIL + 1} failed, ${count.note} notes; screenshots in ${shots}`);
      resolve(1);
    };
    const decoder = new StringDecoder('utf8');
    const child = cp.spawn(process.execPath, [script, ...args], { stdio: ['inherit', 'pipe', 'inherit'], env });
    if (live) { live.child = child; live.step = () => at || 'start'; }
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      const lines = (rest + decoder.write(chunk)).split('\n');
      rest = lines.pop();
      lines.forEach(read);
    });
    child.on('error', (e) => finish(`no child started: ${e.message}`));
    child.on('close', (code, signal) => { rest += decoder.end(); finish(signal ? `signal ${signal}` : `exit status ${code}`); });
  });
}

module.exports = { windowStage, SUMMARY, HEAD };
