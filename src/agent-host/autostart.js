// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The system's entry that starts the conversation host while no VS Code window is open, so that the scheduled tasks
 * that run with VS Code closed do. It runs the launcher (launcher.js; launcher-win.js on Windows):
 *
 *   Linux and other Unix systems  two lines of the user's crontab (crontab.js), at boot and every minute
 *   macOS                         a LaunchAgent (launchd.js), at login and every minute
 *   Windows                       a scheduled task of the user's (schtasks.js), at sign-in and every 5 minutes
 *
 * On macOS and Windows the host so starts only once the user has logged in: running before that takes a system
 * service, which needs an administrator, and Agent Tower installs none.
 *
 * reconcile({ wanted, backend, d, env, extensionDirs, force, log, platform, node, spareNode }) makes the entry be there
 * or not as `wanted` says, reads it back, and resolves to { state: 'installed'|'absent'|'failed', reason, changed }; it
 * does not throw. Whether any task wants the entry is its caller's to say (the host and each window when they start):
 * nothing here reads the tasks.
 *   - Wanted: the launcher of `platform` is written (launcher.js install(), with the extensions folders
 *     `extensionDirs` the windows ran from and the Node `node` to note for it, by default hostNode(), and `spareNode`,
 *     noted only while no Node that is there is: the host gives its own, ownNode()), then the entry.
 *   - Not wanted: the entry goes, then the launcher; what the windows noted for it stays for the entry made again
 *     (launcher.js remove()), unless `force`.
 *   - A launcher of a later format than this build's was written by a newer build, which makes the entry its way: it is
 *     left as it is, and the state read is given with the reason 'newer', unless `force` (the uninstall hook).
 * A failure's reason starts with a fixed word: those of the entry's module (crontab.js, launchd.js, schtasks.js, among
 * them 'disabled' for an entry the user turned off, which is left so), 'launcher' (it could not be written or removed)
 * or 'readback' (the system did not hold what was written).
 *
 * backendFor({ d, env, platform, run, home, uid, agentsDir, machine }) is where the entry goes: the table in the file
 * TABLE_FILE names when it is set, a stand-in for the crontab that tests and isolated runs of the extension use (the
 * launchers edit the same file); else the system's own, as above, each refusing where it cannot be the user's own setup
 * (crontab.js refusal()). fake({ d, text, fail, lost }) is the crontab entry over a table in memory (crontab.js memory()).
 *
 * hostNode() is the Node a host started now on this machine would run with where launch.js copies none under runtime/:
 * in a VS Code window, or a host run by VS Code's program, what node.js pickNode() picks there (a Node on the window's
 * PATH, else VS Code's program with ELECTRON_RUN_AS_NODE=1), which the launcher's PATH may not find; null in a plain
 * Node, whose copy is under runtime/ when a remote window started the host. ownNode() is the Node this process runs on,
 * process.execPath (as Node, when it is VS Code's program): the host's spare one, as a host a desktop window started
 * with a Node on its PATH runs on that Node, which no window may have noted when the host makes the entry itself.
 */
const path = require('path');
const crontab = require('./crontab');
const launchd = require('./launchd');
const schtasks = require('./schtasks');
const launcher = require('./launcher');
const dirsOf = require('./dirs');

const TABLE_FILE = 'AGENT_TOWER_AUTOSTART_TABLE';

/* The id that ends this folder's crontab lines and names its LaunchAgent and scheduled task. */
const idOf = (d) => dirsOf.hashOf(d.base);

/* The crontab entry for the folders `d` over `table`. */
function entryOf(d, table) {
  return crontab.entry({ table, launcher: launcher.pathOf(d, 'linux'), id: idOf(d) });
}

function backendFor({ d = dirsOf.dirs(), env = process.env, platform = process.platform, run, home, uid, agentsDir, machine } = {}) {
  if (env[TABLE_FILE]) return entryOf(d, crontab.file(path.resolve(env[TABLE_FILE])));
  const seams = Object.fromEntries(Object.entries({ run, home, uid, agentsDir, machine }).filter(([, v]) => v !== undefined));
  if (platform === 'darwin') return launchd.entry({ d, launcher: launcher.pathOf(d, platform), id: idOf(d), env, ...seams });
  if (platform === 'win32') return schtasks.entry({ d, launcher: launcher.pathOf(d, platform), id: idOf(d), env, ...seams });
  return entryOf(d, crontab.real({ base: d.base, env, run }));
}

function fake({ d = dirsOf.dirs(), text = null, fail = {}, lost = false } = {}) {
  return entryOf(d, crontab.memory({ text, fail, lost }));
}

let picked;
function hostNode({ versions = process.versions, pick = (o) => require('./node').pickNode(o) } = {}) {
  if (!versions || !versions.electron) return null;
  if (picked === undefined) { try { picked = pick({ versions }) || null; } catch (_) { picked = null; } }
  return picked;
}

function ownNode({ execPath = process.execPath, versions = process.versions } = {}) {
  if (typeof execPath !== 'string' || !path.isAbsolute(execPath)) return null;
  return { command: execPath, env: versions && versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {} };
}

/* The word a backend's failure that threw begins with. */
const threw = (b) => ({ launchd: 'launchctl-failed', schtasks: 'schtasks-failed' })[b && b.kind] || 'crontab-failed';

async function reconcile({ wanted, backend, d = dirsOf.dirs(), env = process.env, extensionDirs = [], force = false, log = () => {},
  platform = process.platform, node, spareNode = null } = {}) {
  const want = wanted === true;
  const target = want ? 'installed' : 'absent';
  const failed = (reason) => { log(`the autostart entry: ${reason}`); return { state: 'failed', reason, changed: false }; };
  /* The stand-in table runs the sh launcher, whatever the system. */
  const system = !backend && env[TABLE_FILE] ? 'linux' : platform;
  let b = null;
  try {
    b = backend || backendFor({ d, env, platform });
    if (!force && launcher.newerThere(d, system)) {
      const s = await b.state();
      if (!s.ok) return failed(s.reason);
      return { state: s.state === 'absent' ? 'absent' : 'installed', reason: 'newer: a later build wrote the launcher and keeps the entry', changed: false };
    }
    let changed = false;
    /* No launcher is written where no entry would run it. */
    if (want && b.kind !== 'none') {
      try { changed = launcher.install(d, { extensionDirs, platform: system, node: node === undefined ? hostNode() : node, spareNode }).changed; } catch (e) { return failed(`launcher: ${e.message}`); }
    }
    let s = await b.state();
    if (!s.ok) return failed(s.reason);
    if (s.state !== target) {
      const r = want ? await b.install() : await b.remove();
      if (!r.ok) return failed(r.reason);
      if (r.changed) changed = true;
      s = await b.state();
      if (!s.ok) return failed(s.reason);
      if (s.state !== target) return failed(`readback: the system holds ${s.state === 'partial' ? 'some of the entry' : (s.state === 'absent' ? 'none of the entry' : 'the entry')} after it was written`);
    }
    if (!want) {
      try { if (launcher.remove(d, system, { notes: force })) changed = true; } catch (e) { return failed(`launcher: ${e.message}`); }
    }
    if (changed) log(want ? `the autostart entry is in place (${b.kind})` : `the autostart entry was removed (${b.kind})`);
    return { state: target, reason: null, changed };
  } catch (e) {
    return failed(`${threw(b)}: ${(e && e.message) || e}`);
  }
}

module.exports = { reconcile, backendFor, fake, hostNode, ownNode, idOf, TABLE_FILE };
