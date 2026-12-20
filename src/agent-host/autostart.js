// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The system's entry that starts the conversation host while no VS Code window is open, so that the scheduled tasks
 * that run with VS Code closed do: two lines of the user's crontab on Linux (crontab.js), which run the launcher
 * (launcher.js).
 *
 * reconcile({ wanted, backend, d, env, extensionDirs, force, log }) makes the entry be there or not as `wanted` says, reads it
 * back, and resolves to { state: 'installed'|'absent'|'failed', reason, changed }; it does not throw. Whether any task
 * wants the entry is its caller's to say (the host and each window when they start): nothing here reads the tasks.
 *   - Wanted: the launcher is written (launcher.js install(), with the extensions folders `extensionDirs` the windows
 *     ran from), then the lines.
 *   - Not wanted: the lines go, then the launcher.
 *   - A launcher of a later format than this build's was written by a newer build, which makes the entry its way: it is
 *     left as it is, and the state read is given with the reason 'newer', unless `force` (the uninstall hook).
 * A failure's reason starts with a fixed word: those of crontab.js, 'unsupported' (no entry on this system yet),
 * 'launcher' (it could not be written or removed) or 'readback' (the table did not hold what was written).
 *
 * backendFor({ d, env, platform, run }) is where the entry goes: the table in the file TABLE_FILE names when it is set,
 * a stand-in for the crontab that tests and isolated runs of the extension use (the launcher edits the same file);
 * the user's crontab on Linux and other Unix systems (crontab.js real(), which refuses where it cannot be the user's own
 * setup); on macOS and Windows nothing yet: the entry is absent, and wanting it fails with 'unsupported'.
 * fake({ d, text, fail, lost }) is the crontab entry over a table in memory (crontab.js memory()).
 */
const path = require('path');
const crontab = require('./crontab');
const launcher = require('./launcher');
const dirsOf = require('./dirs');

const TABLE_FILE = 'AGENT_TOWER_AUTOSTART_TABLE';

/* The id that ends this folder's crontab lines. */
const idOf = (d) => dirsOf.hashOf(d.base);

/* The crontab entry for the folders `d` over `table`. */
function entryOf(d, table) {
  return crontab.entry({ table, launcher: launcher.pathOf(d), id: idOf(d) });
}

/* No entry on this system yet. */
function unsupported(platform) {
  const reason = `unsupported: Agent Tower does not start its host by itself on ${platform} yet`;
  return {
    kind: 'none',
    async state() { return { ok: true, state: 'absent' }; },
    async install() { return { ok: false, reason }; },
    async remove() { return { ok: true, changed: false }; },
  };
}

function backendFor({ d = dirsOf.dirs(), env = process.env, platform = process.platform, run } = {}) {
  if (env[TABLE_FILE]) return entryOf(d, crontab.file(path.resolve(env[TABLE_FILE])));
  if (platform === 'win32' || platform === 'darwin') return unsupported(platform);
  return entryOf(d, crontab.real({ base: d.base, env, run }));
}

function fake({ d = dirsOf.dirs(), text = null, fail = {}, lost = false } = {}) {
  return entryOf(d, crontab.memory({ text, fail, lost }));
}

async function reconcile({ wanted, backend, d = dirsOf.dirs(), env = process.env, extensionDirs = [], force = false, log = () => {} } = {}) {
  const want = wanted === true;
  const target = want ? 'installed' : 'absent';
  const failed = (reason) => { log(`the autostart entry: ${reason}`); return { state: 'failed', reason, changed: false }; };
  try {
    const b = backend || backendFor({ d, env });
    if (!force && launcher.newerThere(d)) {
      const s = await b.state();
      if (!s.ok) return failed(s.reason);
      return { state: s.state === 'absent' ? 'absent' : 'installed', reason: 'newer: a later build wrote the launcher and keeps the entry', changed: false };
    }
    let changed = false;
    /* No launcher is written where no entry would run it. */
    if (want && b.kind !== 'none') {
      try { changed = launcher.install(d, { extensionDirs }).changed; } catch (e) { return failed(`launcher: ${e.message}`); }
    }
    let s = await b.state();
    if (!s.ok) return failed(s.reason);
    if (s.state !== target) {
      const r = want ? await b.install() : await b.remove();
      if (!r.ok) return failed(r.reason);
      if (r.changed) changed = true;
      s = await b.state();
      if (!s.ok) return failed(s.reason);
      if (s.state !== target) return failed(`readback: the table holds ${s.state === 'partial' ? 'some of the lines' : (s.state === 'absent' ? 'none of the lines' : 'the lines')} after it was written`);
    }
    if (!want) {
      try { if (launcher.remove(d)) changed = true; } catch (e) { return failed(`launcher: ${e.message}`); }
    }
    if (changed) log(want ? `the autostart entry is in place (${b.kind})` : `the autostart entry was removed (${b.kind})`);
    return { state: target, reason: null, changed };
  } catch (e) {
    return failed(`crontab-failed: ${(e && e.message) || e}`);
  }
}

module.exports = { reconcile, backendFor, fake, idOf, TABLE_FILE };
