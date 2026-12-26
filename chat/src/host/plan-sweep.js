// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A minute after the window starts, the plans of Codex conversations that no longer exist are deleted from Agent
 * Tower's plan folder in Codex's home, with the files beside them. A conversation whose rollout is gone can never be
 * resumed, so its plan is a file nothing reaches; left alone they only accumulate. Deleting a conversation here removes
 * its files at once (src/workplan removeThreadPlan); this catches the ones deleted elsewhere, as by Codex itself or a
 * terminal.
 *
 *   live      the thread ids that have a rollout under sessions/ or archived_sessions/, read by file name. A folder
 *             there that cannot be read leaves the set unknown, and then nothing is deleted.
 *   kept      a file of a live conversation; one changed within SETTLED_MS, whatever the rollouts say, so that nothing
 *             still being written is touched; and one whose id a last look in those folders still finds
 *   deleted   the plan (<id>.json), the files beside it (src/workplan's suffixes) and closed/<id>.json of any other
 *   cleared   lock folders (<name>.lock) and temporary files (<name>.<pid>.tmp, or with a random number or hex part
 *             after the pid) older than STALE_MS, which their writer left when it was killed; a lock folder is removed
 *             only when empty
 *
 * Only Agent Tower's own folder is swept (agent-work-plan-agent-tower): while Codex Plus keeps the work plan, its
 * folder is its to sweep.
 */
const fs = require('fs');
const path = require('path');
const workplan = require('../workplan');

const DELAY_MS = 60 * 1000;
const SETTLED_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_MS = 24 * 60 * 60 * 1000;
const OWN_FOLDER = 'agent-work-plan-agent-tower';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ID_IN_NAME = new RegExp(UUID, 'gi');
const SUFFIXES = [...new Set([...workplan.SIDE_SUFFIXES, ...workplan.OWN_SUFFIXES, ...workplan.THREAD_SUFFIXES])];
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SIDE_FILE = new RegExp(`^(${UUID})(?:${SUFFIXES.map(escape).join('|')})$`, 'i');
const LOCK = /\.lock$/i;
const TEMP = /\.\d+(?:\.[0-9a-f]+)?\.tmp$/i;
const MAX_DEPTH = 5;

/* The thread ids named by the rollouts under `home`'s sessions/ and archived_sessions/, or null when a folder there
   cannot be read. A folder that is not there holds none. */
function liveThreads(home) {
  const live = new Set();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR'); }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (depth >= MAX_DEPTH || !walk(path.join(dir, e.name), depth + 1)) return false;
      } else for (const m of e.name.matchAll(ID_IN_NAME)) live.add(m[0].toLowerCase());
    }
    return true;
  };
  for (const top of ['sessions', 'archived_sessions']) if (!walk(path.join(home, top), 0)) return null;
  return live;
}

/* Whether any file in those folders still carries `id` in its name; true too where a folder cannot be read. */
function rolloutExists(id, home) {
  const want = String(id).toLowerCase();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return !!e && e.code !== 'ENOENT' && e.code !== 'ENOTDIR'; }
    for (const e of entries) {
      if (e.name.toLowerCase().includes(want)) return true;
      if (e.isDirectory() && depth < MAX_DEPTH && walk(path.join(dir, e.name), depth + 1)) return true;
    }
    return false;
  };
  return walk(path.join(home, 'sessions'), 0) || walk(path.join(home, 'archived_sessions'), 0);
}

/* One sweep of the plan folder `dir` against Codex's home `home`: { deleted, kept, cleared, why }. */
function sweep({ dir, home, now = Date.now() }) {
  const out = { deleted: 0, kept: 0, cleared: 0, why: '' };
  if (!dir || path.basename(dir) !== OWN_FOLDER) { out.why = 'the plan folder is not Agent Tower\'s'; return out; }
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { out.why = 'there is no plan folder'; return out; }
  for (const name of names) {
    const lock = LOCK.test(name), temp = !lock && TEMP.test(name);
    if (!lock && !temp) continue;
    const file = path.join(dir, name);
    try {
      const st = fs.lstatSync(file);
      if (now - st.mtimeMs <= STALE_MS) continue;
      if (lock && st.isDirectory()) fs.rmdirSync(file);
      else if (temp && st.isFile()) fs.unlinkSync(file);
      else continue;
      out.cleared++;
    } catch (_) { /* released meanwhile, or not empty */ }
  }
  const live = liveThreads(home);
  if (!live) { out.why = 'Codex\'s rollouts could not all be read, so nothing was taken as gone'; return out; }
  let closed = [];
  try { closed = fs.readdirSync(path.join(dir, 'closed')).map((n) => path.join('closed', n)); } catch (_) { /* none */ }
  for (const name of names.concat(closed)) {
    const base = path.basename(name);
    const m = SIDE_FILE.exec(base);
    if (!m || (name !== base && !/^[^.]+\.json$/.test(base))) continue;
    const id = m[1].toLowerCase();
    if (live.has(id)) { out.kept++; continue; }
    const file = path.join(dir, name);
    let st;
    try { st = fs.statSync(file); } catch (_) { continue; }
    if (!st.isFile() || now - st.mtimeMs < SETTLED_MS) { out.kept++; continue; }
    if (rolloutExists(id, home)) { out.kept++; continue; }
    try { fs.unlinkSync(file); out.deleted++; } catch (e) { if (!e || e.code !== 'ENOENT') out.kept++; }
  }
  return out;
}

/*
 * deps: planDir() and codexHome(), the folders as they are now; trusted(); log(line); delayMs for tests. start()
 * sweeps once, DELAY_MS after it is called; dispose() cancels a sweep not yet run.
 */
function createPlanSweep({ planDir, codexHome, trusted = () => true, log = () => {}, delayMs = DELAY_MS, now = Date.now }) {
  let timer = null;
  const run = () => {
    timer = null;
    if (!trusted()) return null;
    let r;
    try { r = sweep({ dir: planDir(), home: codexHome(), now: now() }); } catch (e) { log(`Codex plan cleanup failed: ${(e && e.message) || e}`); return null; }
    if (r.deleted || r.cleared) log(`Codex plan cleanup: removed ${r.deleted} file(s) of conversations that no longer exist${r.cleared ? `, and ${r.cleared} abandoned lock or temporary file(s)` : ''}`);
    else if (r.why) log(`Codex plan cleanup: ${r.why}`);
    return r;
  };
  return {
    start() { if (!timer) { timer = setTimeout(run, delayMs); if (typeof timer.unref === 'function') timer.unref(); } },
    run,
    dispose() { if (timer) clearTimeout(timer); timer = null; },
  };
}

module.exports = { createPlanSweep, sweep, liveThreads, rolloutExists, DELAY_MS, SETTLED_MS, STALE_MS, OWN_FOLDER };
