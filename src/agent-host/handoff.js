// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Handing the conversation host over to another build of Agent Tower. A build is the content hash of the scripts the
 * host runs (install.js buildOf); versions can stay the same while the files change. Which of two builds is newer goes
 * by the builds, as for the work plan plugin's copy (build-order.js): the one VS Code installed later, else the one of
 * the higher version. Only when neither tells them apart, as for two builds VS Code did not install, is it the one a
 * window loaded later. So a window of an older build, still installed in another editor and reloaded there, does not
 * take the host back.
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
 * starts the newer host too, and the host never moves back.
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

const FILE = 'build.json';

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
   is never newer, nor is the same build. */
function newer(a, b) {
  if (!a || !b || !a.build || !b.build || a.build === b.build) return false;
  const x = { installed: Number(a.installed) || 0, version: String(a.version || '') };
  const y = { installed: Number(b.installed) || 0, version: String(b.version || '') };
  if (newerBuild(x, y)) return true;
  if (newerBuild(y, x)) return false;
  return Number(a.at) > (Number(b.at) || 0);
}

const fileOf = (d) => path.join(d.run, FILE);

/* The claimed build ({ build, at, main, installed, version }), or null. A claim from before builds were compared has
   no install stamp or version. */
function readClaim(d) {
  const v = readJson(fileOf(d));
  if (!v || typeof v.build !== 'string' || !v.build) return null;
  return { build: v.build, at: Number(v.at) || 0, main: String(v.main || ''), installed: Number(v.installed) || 0, version: typeof v.version === 'string' ? v.version : '' };
}

/* Claims build `mine` ({ build, at, main, installed, version }) unless a newer build is claimed; returns whether this
   claim stands. */
function claim(d, mine) {
  const { build, at, main } = mine;
  const had = readClaim(d);
  if (had && had.build !== build && newer(had, mine)) return false;
  if (had && had.build === build && had.at >= at && had.main === main) return true;
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(d), `${JSON.stringify({ build, at, main, installed: Number(mine.installed) || 0, version: String(mine.version || '') })}\n`);
  } catch (_) { return false; }
  return true;
}

/* The main.js a window of build `mine` ({ build, at, installed, version }) starts: the claimed build's when that is
   newer and its copy exists, otherwise null (the window installs and starts its own). */
function claimedMain(d, mine, exists = fs.existsSync) {
  const c = readClaim(d);
  if (!c || !c.main || c.build === mine.build || !newer(c, mine)) return null;
  return exists(c.main) ? c.main : null;
}

module.exports = { createHandoff, newer, readClaim, claim, claimedMain, FILE };
