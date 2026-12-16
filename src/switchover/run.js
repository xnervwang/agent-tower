// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The gather as Agent Tower runs it, in a process of its own so that the window goes on meanwhile (index.js starts it,
 * at a lower priority). Its one argument is JSON:
 *
 *   { "userDir": <this window's VS Code User folder>, "extensionsDir": <its extensions folder>,
 *     "installed": [<ids of the old extensions running in the window>], "local": <the window is not a remote one> }
 *
 * It looks at what is on this machine, gathers when there is something to gather, keeps the switchover record
 * (state.js), and prints one line of JSON, its outcome:
 *
 *   { "outcome": "none" | "done" | "waiting" | "nothing-due" | "gathered" | "blocked",
 *     "final", "counts", "problems", "stamp", "why", "sync" }
 *
 *   none         nothing of the old extensions is on this machine; the record is done
 *   done         the record was done already
 *   waiting      a gather has run while the old extensions were installed, and they still are: the final gather waits
 *                until they are gone, so that what they write meanwhile comes over too
 *   nothing-due  every old place is in Agent Tower's already
 *   gathered     a gather ran, with `counts` (what it copied by kind) and `problems`; its backup is `stamp`
 *   blocked      another gather holds the lock (`why`)
 *
 * A gather is final when none of the old extensions is installed, here or in any extensions folder of the home folder:
 * a final gather that goes through without a problem makes the record done. A release of one of them that depends on
 * Agent Tower is one of Agent Tower's sources, as old-extensions.js has it, and does not count. A final gather also rewrites the paths in
 * the shared folder and brings OpenCode Agent Plus's downloads of OpenCode over, as the migration script's finish does, unless
 * Agent Plus's conversation host still runs; then the record stays as it is and the next start tries again. `sync` is
 * Settings Sync's switches in `userDir` (gather.syncState) when the window is a local one.
 */
const path = require('path');
const gather = require('./gather');
const record = require('./state');
const copies = require('../../chat/src/shared/installed-copies');
const { hostName } = require('../agent-host/dirs');

/* The installed copies of the old extensions in the extensions folders of the home folder and `extensionsDir`, but
   those whose manifest makes them depend on Agent Tower. */
function oldCopies(extensionsDir, home) {
  const tower = (dir) => {
    const deps = (gather.readJson(path.join(dir, 'package.json')) || {}).extensionDependencies;
    return Array.isArray(deps) && deps.some((d) => typeof d === 'string' && d.toLowerCase() === gather.TOWER_ID);
  };
  return copies.roots(extensionsDir, home).filter(gather.isDir).flatMap((r) => copies.liveCopies(r, gather.OLD_EXTENSIONS)).filter((d) => !tower(d));
}

/* Whether Agent Plus's conversation host runs on this machine: the process holding its lock or one of its instances. */
function oldHostRunning(c) {
  const run = path.join(c.ap, 'run', hostName());
  const pids = [];
  const lock = gather.readJson(path.join(run, 'host.lock', 'instance.json'));
  if (lock) pids.push(lock.pid);
  for (const n of gather.subdirs(path.join(run, 'instances'))) {
    const s = gather.readJson(path.join(run, 'instances', n, 'state.json'));
    if (s) pids.push(s.pid);
  }
  return pids.some((pid) => Number.isInteger(pid) && pid > 0 && c.alive(pid));
}

/* `home` and `env` stand in for this process's in the tests. */
async function gatherHere(o, { home, env } = {}) {
  const c = gather.discover({ vscodeUser: o.userDir ? [o.userDir] : [] }, { live: true, ...(home ? { home } : {}), ...(env ? { env } : {}) });
  const out = { outcome: '', final: false, counts: {}, problems: 0, stamp: '', why: '', sync: null };
  if (o.local && o.userDir) out.sync = gather.syncState(o.userDir);
  const now = () => new Date().toISOString();
  const before = record.read(c.home);
  if (before.done) { out.outcome = 'done'; return out; }
  const onDisk = oldCopies(o.extensionsDir, c.home);
  out.final = !(Array.isArray(o.installed) && o.installed.length) && !onDisk.length;
  if (!gather.oldPlaces(c).length) {
    record.update((d) => { d.done = d.done || now(); }, c.home);
    out.outcome = 'none';
    return out;
  }
  if (!out.final && before.gathers.length) { out.outcome = 'waiting'; return out; }
  const shared = out.final && !oldHostRunning(c);
  const dry = gather.makeRun(c, 'gather (Agent Tower, read only)', false);
  await gather.gatherSteps(dry, { shared });
  if (!Object.keys(dry.counts).length) {
    if (shared) record.update((d) => { d.done = d.done || now(); }, c.home);
    out.outcome = 'nothing-due';
    return out;
  }
  const run = gather.makeRun(c, `gather (Agent Tower${out.final ? ', final' : ''})`, true);
  try {
    await gather.gatherAll(run, { shared });
  } catch (e) {
    if (!(e instanceof gather.Blocked)) throw e;
    out.outcome = 'blocked';
    out.why = e.message;
    return out;
  }
  out.outcome = 'gathered';
  out.counts = run.counts;
  out.problems = run.problems.length;
  out.stamp = run.stampDir ? path.basename(run.stampDir) : '';
  record.update((d) => {
    d.gathers.push({ at: now(), stamp: out.stamp, final: out.final, shared, counts: out.counts, problems: out.problems, outcome: out.outcome });
    if (shared && !out.problems) d.done = now();
  }, c.home);
  return out;
}

if (require.main === module) {
  let o = {};
  try { o = JSON.parse(process.argv[2] || '{}'); } catch (_) { o = {}; }
  gatherHere(o).then((out) => { process.stdout.write(`${JSON.stringify(out)}\n`); }, (e) => {
    process.stdout.write(`${JSON.stringify({ outcome: 'failed', why: String((e && e.stack) || e) })}\n`);
    process.exitCode = 1;
  });
}

module.exports = { gatherHere, oldCopies, oldHostRunning };
