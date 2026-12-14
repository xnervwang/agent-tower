// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Handing the conversation host over to another build of Agent Tower. A build is the content hash of the scripts the
 * host runs (install.js buildOf); versions can stay the same while the files change. The newer of two builds is the one
 * a window loaded later: a window loads the extension that is installed when it starts, so a window started after an
 * update has the update.
 *
 * A window whose build differs from the host's, and that loaded after every window of the host's build that has
 * connected (the host's `buildAt`), first claims its build in run/<host>/build.json ({ build, at, main }: the build,
 * when its window loaded, and the main.js of its copy), then asks the host to `yield`. The host yields once it is
 * quiet: no conversation is working, waiting for an answer or running something in the background, and no request is
 * being answered. Until then it goes on and yields at the first quiet moment. A window that starts a host starts the
 * claimed build when that is newer than its own and its copy is there, so a window still running an older build
 * starts the newer host too, and the host never moves back.
 *
 * A host from before `yield` answers that it has no such request; the window then asks it to `stop` once every
 * conversation it lists is stopped, which ends it the same way.
 *
 * Host side: createHandoff({ quiet, leave, log, now }). want({ build, loadedAt }) notes a request and returns whether
 * the host leaves now; review() is called whenever the host may have become quiet. leave(wanted) is called once.
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');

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

/* Whether a window of `build` loaded at `loadedAt` is newer than a host of `hostBuild` whose own windows loaded by
   `hostBuildAt`. An unknown build on either side is never newer. */
function newer({ build, loadedAt }, { hostBuild, hostBuildAt }) {
  return !!build && !!hostBuild && build !== hostBuild && Number(loadedAt) > (Number(hostBuildAt) || 0);
}

const fileOf = (d) => path.join(d.run, FILE);

/* The claimed build ({ build, at, main }), or null. */
function readClaim(d) {
  const v = readJson(fileOf(d));
  return v && typeof v.build === 'string' && v.build ? { build: v.build, at: Number(v.at) || 0, main: String(v.main || '') } : null;
}

/* Claims `build` unless a later window has claimed another one; returns whether this claim stands. */
function claim(d, { build, at, main }) {
  const had = readClaim(d);
  if (had && had.build !== build && had.at > at) return false;
  if (had && had.build === build && had.at >= at && had.main === main) return true;
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(d), `${JSON.stringify({ build, at, main })}\n`);
  } catch (_) { return false; }
  return true;
}

/* The main.js a window of `build`, loaded at `loadedAt`, starts: the claimed build's when that is newer and its copy
   exists, otherwise null (the window installs and starts its own). */
function claimedMain(d, { build, loadedAt }, exists = fs.existsSync) {
  const c = readClaim(d);
  if (!c || !c.main || c.build === build || !(c.at > Number(loadedAt))) return null;
  return exists(c.main) ? c.main : null;
}

module.exports = { createHandoff, newer, readClaim, claim, claimedMain, FILE };
