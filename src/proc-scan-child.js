// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The child process of src/proc-scan.js. It reads { job, args, skip } as JSON from its standard input, runs JOBS[job]
 * with `args` and, for the reads of other processes' command lines and environments, `skip` (the processes found stuck
 * before, as { pid, start }: those that still have that start time are not read), writes { ok: true, value } or
 * { ok: false, error } as JSON to its standard output, and exits. A job's answer is made of plain values; one that
 * holds Maps or Sets gives them as arrays, and its caller turns them back.
 *
 * Each job is a scan its module also runs where no child is wanted (the checks): this file only calls it.
 */
const fs = require('fs');
const { startOf } = require('./proc-scan');

const JOBS = {
  /* chat/src/opencode/elsewhere.js linuxProcesses(): the OpenCode processes. */
  opencode: (a, o) => require('../chat/src/opencode/elsewhere').linuxProcesses(a.proc || '/proc', fs, o),
  /* chat/src/host/detached.js scanSessions(): each conversation's detached commands and runs, as [[id, found]]. */
  sessions: (a, o) => [...require('../chat/src/host/detached').scanSessions({ ...a, ...o })],
  /* chat/src/host/agent-stop.js: what stopping a process of a conversation signals, and every process of one. */
  ownedTree: (a, o) => require('../chat/src/host/agent-stop').ownedTree({ ...a, ...o }),
  sessionProcesses: (a, o) => require('../chat/src/host/agent-stop').sessionProcesses({ ...a, ...o }),
};

/* The pids of `list` ([{ pid, start }]) that still have that start time in `proc`. */
function stillThere(list, proc = '/proc') {
  const out = new Set();
  for (const s of Array.isArray(list) ? list : []) {
    const pid = Number(s && s.pid);
    if (pid > 0 && String(startOf(proc, pid)) === String(s.start)) out.add(pid);
  }
  return out;
}

const answer = (v) => new Promise((resolve) => { process.stdout.write(JSON.stringify(v), () => resolve()); });

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  let req;
  try { req = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { await answer({ ok: false, error: `no job: ${e.message}` }); return; }
  const fn = req && Object.prototype.hasOwnProperty.call(JOBS, req.job) ? JOBS[req.job] : null;
  if (!fn) { await answer({ ok: false, error: `no job named ${req && req.job}` }); return; }
  const args = req.args && typeof req.args === 'object' ? req.args : {};
  const skip = stillThere(req.skip, args.proc || '/proc');
  let out;
  try { out = { ok: true, value: await fn(args, { skip }) }; } catch (e) { out = { ok: false, error: String((e && e.message) || e).slice(0, 500) }; }
  await answer(out);
}

if (require.main === module) main().then(() => process.exit(0), () => process.exit(1));

module.exports = { JOBS, stillThere };
