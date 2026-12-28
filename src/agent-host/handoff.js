// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Handing the conversation host over to another build of Agent Tower. A build is the content hash of the scripts the
 * host runs (install.js buildOf); versions can stay the same while the files change. Which of two builds is newer goes
 * by the builds, as for the work plan plugin's copy (build-order.js): the one VS Code installed later, else the one of
 * the higher version. When neither tells them apart, as for two builds of one version that VS Code did not install,
 * neither is newer: the claim that stands stays, and the host stays with the build it runs. The time a window loaded
 * says only which window was reloaded last, not which build is newer, so it decides nothing. So a window of an older build,
 * still installed in another editor and reloaded there, does not take the host back.
 *
 * Each side of a comparison is { build, installed, version, at }: the build, its install stamp and version, and `at`,
 * when the window loaded or, for the host, when the newest window of its build that has connected loaded (`buildAt`).
 * A window of a newer build than the host's first claims it in run/<host>/build.json ({ build, at, main, installed,
 * version }, `main` the main.js of its copy), then asks the host to `yield`. The host yields once that cuts off
 * nothing: no request is being answered, no message handed to a conversation waits to be taken, no conversation runs
 * a turn or waits in one for its user's answer, and none of an engine that cannot leave its programs to the next host
 * (suspend()) has work running in the background, or a message queued behind a turn that ended, whose own turn its
 * program starts by itself (host.js noteDue()). What such a conversation's program had taken and not answered when
 * the host goes anyway is carried to the next host (carried.js). Background work of an engine that suspends does not hold it: what
 * goes on is that engine's suspend()'s to say, as when the restart command restarts the host. Until then the host goes
 * on and yields at the first such moment. A window that starts a host starts the
 * claimed build when that is newer than its own and its copy is there, so a window still running an older build
 * starts the newer host too, and the host never moves back. A host keeps the claimed build's copy when it removes the
 * others (main.js). When that copy is gone all the same, the window starts its own build, and leaves word for the
 * claimed build's windows in run/<host>/behind.json ({ format, build, claimed, pid, at }: the build it started, the one
 * claimed), which they watch: one of them reaches that host at once and has it hand over to its build (remote.js).
 *
 * A host hands over to a build whose host may not take on all it leaves: one of an earlier release takes no Codex
 * program on, nor reads carried.json. The copy of each build says what its host takes on (TAKES, in its manifest,
 * install.js); takesOf() reads that of the build a host hands over to, and the host leaves to it only the programs of
 * the engines it takes on (host.js).
 *
 * A host from before `yield` answers that it has no such request; the window then asks it to `stop` once every
 * conversation it lists is stopped, which ends it the same way.
 *
 * Host side: createHandoff({ quiet, leave, log, now }), quiet() saying whether leaving now cuts off nothing (as above).
 * want({ build, loadedAt }) notes a request and returns whether the host leaves now; review() is called whenever that
 * may have changed. leave(wanted) is called once.
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');
const { newerBuild } = require('../build-order');
const carried = require('./carried');

const FILE = 'build.json';
const BEHIND = 'behind.json';
const BEHIND_FORMAT = 1;

/* What a host of this build takes on from the host that hands over to it: the engines whose programs it adopts, each
   left running by the earlier host's suspend(), and the format of carried.json it reads (carried.js). Every engine that
   runs in the host (remote.js HOST_ENGINES, src/engines/registry.js inHost) is one. */
const TAKES = Object.freeze({ programs: require('../engines/registry').ids((d) => d.inHost), carried: carried.FORMAT });
/* For a copy whose manifest says nothing of what its host takes on, a build from before TAKES: the engines whose
   programs its host adopts only where the copy has the file named here (Codex's checkpoint, which its adopt() reads;
   the Antigravity engine, which no build from before TAKES has). Claude Code's and OpenCode's are adopted by the host
   of every released build. Its host reads carried.json, of format 1, where the copy has carried.js. */
const PROGRAMS_BY_FILE = Object.freeze({ codex: 'src/engines/codex/checkpoint.js', antigravity: 'src/engines/antigravity/index.js' });
const CARRIED_FILE = 'src/agent-host/carried.js';

function createHandoff({ quiet, leave, log = () => {}, now = Date.now }) {
  let wanted = null;
  let left = false;
  function review() {
    if (!wanted || left) return left;
    let q = false;
    try { q = quiet() === true; } catch (_) { q = false; }
    if (!q) return false;
    left = true;
    const w = wanted;
    log(`handing the host over to build ${w.build || 'unknown'}${w.now ? ' (asked to restart)' : ''}`);
    leave(w);
    return true;
  }
  return {
    get wanted() { return wanted; },
    get left() { return left; },
    /* A newer window's request, or { now: true } to leave whatever runs (the restart command). */
    want(p) {
      const o = p && typeof p === 'object' ? p : {};
      if (left) return true;
      if (o.now === true) {
        left = true;
        wanted = { build: String(o.build || ''), loadedAt: Number(o.loadedAt) || 0, at: now(), now: true };
        log('restarting the host as asked');
        leave(wanted);
        return true;
      }
      wanted = { build: String(o.build || ''), loadedAt: Number(o.loadedAt) || 0, at: now() };
      return review();
    },
    review,
  };
}

/* Whether build `a` is newer than build `b`, each { build, installed, version, at }. An unknown build on either side
   is never newer, nor is the same build, nor either of two that their install stamps and versions do not tell apart. */
function newer(a, b) {
  if (!a || !b || !a.build || !b.build || a.build === b.build) return false;
  const x = { installed: Number(a.installed) || 0, version: String(a.version || '') };
  const y = { installed: Number(b.installed) || 0, version: String(b.version || '') };
  return newerBuild(x, y);
}

const fileOf = (d) => path.join(d.run, FILE);

/* The claimed build ({ build, at, main, installed, version }), or null. A claim from before builds were compared has
   no install stamp or version. */
function readClaim(d) {
  const v = readJson(fileOf(d));
  if (!v || typeof v.build !== 'string' || !v.build) return null;
  return { build: v.build, at: Number(v.at) || 0, main: String(v.main || ''), installed: Number(v.installed) || 0, version: typeof v.version === 'string' ? v.version : '' };
}

/* Claims build `mine` ({ build, at, main, installed, version }) unless another build is claimed that `mine` is not
   newer than; returns whether this claim stands. */
function claim(d, mine) {
  const { build, at, main } = mine;
  const had = readClaim(d);
  if (had && had.build !== build && !newer(mine, had)) return false;
  if (had && had.build === build && had.at >= at && had.main === main) return true;
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(d), `${JSON.stringify({ build, at, main, installed: Number(mine.installed) || 0, version: String(mine.version || '') })}\n`);
  } catch (_) { return false; }
  return true;
}

/* The folder of a copy's main.js (install.js: <copy>/src/agent-host/main.js). */
const copyOfMain = (main) => path.resolve(path.dirname(main), '..', '..');
/* Whether the copy of build `build` whose main.js is `main` is whole (install.js wholeCopy()): a copy whose removal
   stopped part way can keep its main.js and lose files its host loads. */
const copyWhole = (main, build) => require('./install').wholeCopy(copyOfMain(main), build);

/* The main.js a window of build `mine` ({ build, at, installed, version }) starts: the claimed build's when that is
   newer and its copy is whole (`whole(main, build)`), otherwise null (the window installs and starts its own). */
function claimedMain(d, mine, whole = copyWhole) {
  const c = readClaim(d);
  if (!c || !c.main || c.build === mine.build || !newer(c, mine)) return null;
  return whole(c.main, c.build) ? c.main : null;
}

/*
 * What the host of build `build` takes on from a host that hands over to it ({ programs, carried }, as TAKES), read
 * from the manifest of a whole copy of it (install.js wholeCopy()): the claimed build's copy (build.json `main`), else
 * a folder named after the build under d.host, or under d.legacyHost, where builds before this layout made theirs
 * (dirs.js). A broken copy is passed over: on Windows one that could not be moved stays under its name beside the whole
 * one (install.js), and its manifest may be gone. A manifest from before TAKES says it by the files the copy has
 * (PROGRAMS_BY_FILE, CARRIED_FILE). Null when no whole copy of the build is there: what it takes on is not known.
 */
function takesOf(d, build) {
  if (!build) return null;
  const { wholeCopy } = require('./install');
  let dir = '';
  const c = readClaim(d);
  if (c && c.build === build && c.main && wholeCopy(copyOfMain(c.main), build)) dir = copyOfMain(c.main);
  else {
    for (const under of [d.host, d.legacyHost].filter(Boolean)) {
      try {
        const n = fs.readdirSync(under).sort().find((x) => x.endsWith(`-${build}`) && wholeCopy(path.join(under, x), build));
        if (n) { dir = path.join(under, n); break; }
      } catch (_) { /* none there */ }
    }
  }
  const m = dir ? readJson(path.join(dir, 'MANIFEST.json')) : null;
  if (!m || m.hash !== build || !Array.isArray(m.files)) return null;
  const t = m.takes;
  if (t && typeof t === 'object' && Array.isArray(t.programs)) return { programs: t.programs.map(String), carried: Number(t.carried) || 0 };
  const files = new Set(m.files);
  const programs = TAKES.programs.filter((e) => !PROGRAMS_BY_FILE[e] || files.has(PROGRAMS_BY_FILE[e]));
  return { programs, carried: files.has(CARRIED_FILE) ? 1 : 0 };
}

const behindOf = (d) => path.join(d.run, BEHIND);

/* Leaves word for the windows of build `claimed` that a window started a host of build `build`, older, as the copy of
   `claimed` was gone (behind.json). */
function noteBehind(d, { build, claimed, pid = 0 }, now = Date.now()) {
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(behindOf(d), `${JSON.stringify({ format: BEHIND_FORMAT, build: String(build || ''), claimed: String(claimed || ''), pid: Number(pid) || 0, at: now })}\n`);
    return true;
  } catch (_) { return false; }
}

/* The build behind.json names as claimed, '' when there is none. Read whatever its format: it only says that a window
   of that build should look at the host. */
function readBehind(d) {
  const v = readJson(behindOf(d));
  return v && typeof v.claimed === 'string' ? v.claimed : '';
}

module.exports = { createHandoff, newer, readClaim, claim, claimedMain, takesOf, noteBehind, readBehind, behindOf, TAKES, FILE, BEHIND };
