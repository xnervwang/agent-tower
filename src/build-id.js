// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which package of Agent Tower a copy is. The marketplaces take only an x.y.z version, so packages made from different
 * commits, or from one commit at different times, can carry the same version. build/pack-stage.js writes build-id.json
 * beside package.json each time it makes a package, and a window names the id where it names the version: the core's
 * log line as it starts and Show Status (src/host.js), and the chat pages' log line as they activate (chat/index.js). A
 * copy that runs from its source folder has none.
 *
 * The id names a build; it does not order two. Which of two builds is newer stays with src/build-order.js, from the
 * version and the time VS Code installed each: released versions do not read this file, and an order they do not share
 * would have each of two windows take itself for the newer one.
 *
 *   make({ commit, dirty, at })  the record of a package made at `at` (ms, default now) from `commit`, with changes not
 *                                committed when `dirty`: { id, commit, dirty, packed }. The id is the commit's first 12
 *                                digits, + when there were changes, a dot and the UTC time to the millisecond:
 *                                34db0a2da164.20261220T031512345Z
 *   write(root, ext, opts)       makes the record of the repository at `root` and writes it into the package's folder
 *                                `ext`; opts.atCommit takes the commit's own time, so that the same commit makes the same
 *                                record, and opts.holds(rel) says which changes not committed count
 *   read(dir)                    the record in the copy at `dir` (this copy's by default), or null
 *   id(dir)                      its id, '' for none
 *   statusLine(dir)              the line Show Status gives for it
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const FILE = 'build-id.json';
const OWN = path.join(__dirname, '..');
const ID = /^(?:[0-9a-f]{12}|nocommit)\+?\.\d{8}T\d{9}Z$/;

/* The UTC time `ms` as the id has it: 20261220T031512345Z. */
const compact = (ms) => new Date(ms).toISOString().replace(/[-:.]/g, '');

/* The time of the last record made in this process with no time given: a second one in the same millisecond takes the
   next, so that two packages made one after the other never share an id. */
let last = 0;

function make({ commit = '', dirty = false, at } = {}) {
  let ms = Math.floor(Number(at));
  if (!Number.isFinite(ms) || ms <= 0) {
    ms = Math.max(Date.now(), last + 1);
    last = ms;
  }
  const full = /^[0-9a-f]{12,64}$/.test(String(commit)) ? String(commit) : '';
  const mark = full ? `${full.slice(0, 12)}${dirty ? '+' : ''}` : 'nocommit';
  return { id: `${mark}.${compact(ms)}`, commit: full, dirty: !!full && !!dirty, packed: new Date(ms).toISOString() };
}

/* git's output in `root`, or null when it fails. */
function git(root, args) {
  const r = cp.spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? String(r.stdout) : null;
}

/* The paths `git status` gives in `root` with changes not committed, tracked or not, both sides of a rename; null when
   git fails. */
function changed(root) {
  const out = git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (out === null) return null;
  const parts = out.split('\0');
  const paths = [];
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.length < 4) continue;
    paths.push(e.slice(3));
    if (e[0] === 'R' || e[0] === 'C') { if (parts[i + 1]) paths.push(parts[i + 1]); i++; }
  }
  return paths;
}

/* `opts.holds(rel)`: whether the package holds the repository's file `rel`, so that a change to it makes the package
   differ from the commit (build/pack-stage.js gives it; by default every change counts). */
function write(root, ext, { atCommit = false, holds = () => true } = {}) {
  const commit = (git(root, ['rev-parse', 'HEAD']) || '').trim();
  const paths = changed(root);
  const dirty = paths === null || paths.some((rel) => holds(rel));
  let at;
  if (atCommit) {
    const s = Number((git(root, ['log', '-1', '--format=%ct', 'HEAD']) || '').trim());
    if (s > 0) at = s * 1000;
  }
  const record = make({ commit, dirty, at });
  fs.writeFileSync(path.join(ext, FILE), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

function read(dir = OWN) {
  let r = null;
  try { r = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')); } catch (_) { return null; }
  if (!r || typeof r !== 'object' || !ID.test(String(r.id))) return null;
  return { id: r.id, commit: typeof r.commit === 'string' ? r.commit : '', dirty: r.dirty === true, packed: typeof r.packed === 'string' ? r.packed : '' };
}

const id = (dir = OWN) => { const r = read(dir); return r ? r.id : ''; };

function statusLine(dir = OWN) {
  const r = read(dir);
  if (!r) return 'Build: none, this copy is not from a package made by build/pack.sh or the release';
  const when = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(r.packed) ? r.packed.replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'a time not recorded';
  return `Build: ${r.id}, packed from commit ${r.commit ? r.commit.slice(0, 12) : 'not recorded'}${r.dirty ? ' with changes not committed' : ''} at ${when}`;
}

module.exports = { FILE, make, write, read, id, statusLine };
