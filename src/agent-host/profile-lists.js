// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether VS Code still counts as installed a copy of an extension whose folder is on disk, read from the lists it keeps
 * of what each profile has installed. `code --uninstall-extension`, run while no window is open, only takes the
 * extension out of the default profile's list, <extensions folder>/extensions.json: it leaves the folder in place, marks
 * nothing in .obsolete and runs no uninstall script. VS Code deletes the folder at its next start, once no profile's
 * list names it (its extensions watcher, deleteExtensionsNotInProfiles); until then only the lists say it is gone.
 *
 * Every profile of an editor uses the editor's one extensions folder; the profiles other than the default one keep
 * their lists under the editor's user data folder, <user data>/User/profiles/<profile>/extensions.json. So a copy that
 * the default profile's list leaves out may still be installed in another profile, and only a copy that no list names
 * is one VS Code takes away. A list names a copy when one of its entries points at the copy's folder (relativeLocation,
 * or the last part of location's path) or names its extension and version (identifier.id, version), which are what the
 * watcher keys an installed extension by.
 *
 * The user data folder is known for the extensions folders under the user's home of the editors in USER_DATA: Code,
 * Code - Insiders and Cursor keep it in the folder for applications' data, found as VS Code finds it (VSCODE_APPDATA,
 * else %APPDATA% on Windows, ~/Library/Application Support on macOS, an absolute $XDG_CONFIG_HOME or ~/.config
 * elsewhere); the VS Code servers keep it beside their extensions (~/.vscode-server/data). For any other extensions
 * folder, as a portable install or --extensions-dir names, it is not known, and the lists are not read: what decides
 * there is the folder and .obsolete alone.
 *
 * listing(copyDir, { id, home, env, platform }) resolves { state, why }: 'listed', 'unlisted', or 'unknown', with
 * `why` set when a list was the cause: one that is not there or cannot be read, or that is not the JSON array of
 * entries VS Code writes. Only 'unlisted' says the copy was uninstalled. The callers (launcher.js kept(),
 * uninstalled.js gone(), and the two launchers' scripts, which read the lists in the same way) count every other state
 * as installed, so that a list they cannot read, as one VS Code is halfway through writing, never takes the user's
 * entry away.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

/* The user data folder of the editor whose extensions are in <home>/<folder>/extensions: its name in the folder for
   applications' data (app), or its path under the home folder (home). */
const USER_DATA = Object.freeze({
  '.vscode': Object.freeze({ app: 'Code' }),
  '.vscode-insiders': Object.freeze({ app: 'Code - Insiders' }),
  '.cursor': Object.freeze({ app: 'Cursor' }),
  '.vscode-server': Object.freeze({ home: '.vscode-server/data' }),
  '.vscode-server-insiders': Object.freeze({ home: '.vscode-server-insiders/data' }),
});

const pathsOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);

/* The folder for applications' data, as VS Code works it out for its user data folder. */
function appDataOf({ home, env, platform }) {
  const P = pathsOf(platform);
  if (env.VSCODE_APPDATA) return env.VSCODE_APPDATA;
  if (platform === 'win32') return env.APPDATA || P.join(env.USERPROFILE || home, 'AppData', 'Roaming');
  if (platform === 'darwin') return P.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME && P.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : P.join(home, '.config');
}

/* `dir` resolved, through its links when it is there; lower case on Windows, whose paths are. */
function keyOf(dir, platform) {
  const P = pathsOf(platform);
  let p = P.resolve(dir);
  if (platform === process.platform) { try { p = fs.realpathSync(p); } catch (_) { /* not there: as named */ } }
  return platform === 'win32' ? p.toLowerCase() : p;
}

/* The user data folder of the editor whose extensions folder is `extensionsDir`, '' when it is not one USER_DATA knows. */
function userDataOf(extensionsDir, { home = os.homedir(), env = process.env, platform = process.platform, editors = Object.keys(USER_DATA) } = {}) {
  if (typeof extensionsDir !== 'string' || !extensionsDir) return '';
  const P = pathsOf(platform);
  const key = keyOf(extensionsDir, platform);
  for (const folder of editors) {
    const at = USER_DATA[folder];
    if (!at || keyOf(P.join(home, folder, 'extensions'), platform) !== key) continue;
    return at.app ? P.join(appDataOf({ home, env, platform }), at.app) : P.join(home, ...at.home.split('/'));
  }
  return '';
}

/* The version in a copy's folder name, <id>-<version>[-<platform>]. */
const versionOf = (folder, id) => (folder.toLowerCase().startsWith(`${id}-`) ? folder.slice(id.length + 1).split('-')[0] : '');

/* Whether the list `text` (an extensions.json) names the copy `want` ({ folder, id, version }, lower case but the
   version): true or false, null when it is not the JSON array of entries VS Code writes. */
function names(text, want) {
  let list;
  try { list = JSON.parse(text); } catch (_) { return null; }
  if (!Array.isArray(list)) return null;
  for (const e of list) {
    if (!e || typeof e !== 'object' || !e.identifier || typeof e.identifier.id !== 'string') return null;
    if (typeof e.relativeLocation === 'string' && e.relativeLocation.toLowerCase() === want.folder) return true;
    const loc = e.location;
    const p = typeof loc === 'string' ? loc : (loc && typeof loc === 'object' ? String(loc.path || loc.fsPath || '') : '');
    if (p && p.replace(/[\\/]+$/, '').split(/[\\/]/).pop().toLowerCase() === want.folder) return true;
    if (e.identifier.id.toLowerCase() === want.id && want.version && e.version === want.version) return true;
  }
  return false;
}

function listing(copyDir, { id, home = os.homedir(), env = process.env, platform = process.platform } = {}) {
  const P = pathsOf(platform);
  const dir = P.dirname(P.resolve(copyDir));
  const userData = userDataOf(dir, { home, env, platform });
  if (!userData) return { state: 'unknown', why: '' };
  try { if (!fs.statSync(userData).isDirectory()) return { state: 'unknown', why: '' }; } catch (_) { return { state: 'unknown', why: '' }; }
  const folder = P.basename(copyDir).toLowerCase();
  const own = String(id || '').toLowerCase();
  const want = { folder, id: own, version: versionOf(folder, own) };
  /* One list: 'listed', 'unlisted', or { why } for one that cannot be read as VS Code writes it. */
  const read = (file) => {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { why: `${file} cannot be read (${(e && e.code) || (e && e.message) || e})` }; }
    const n = names(text, want);
    if (n === null) return { why: `${file} is not a list of extensions as VS Code writes one` };
    return n ? 'listed' : 'unlisted';
  };
  const first = read(P.join(dir, 'extensions.json'));
  if (first === 'listed') return { state: 'listed', why: '' };
  if (first !== 'unlisted') return { state: 'unknown', why: first.why };
  const profiles = P.join(userData, 'User', 'profiles');
  let each = [];
  try { each = fs.readdirSync(profiles); } catch (e) {
    if (!e || (e.code !== 'ENOENT' && e.code !== 'ENOTDIR')) return { state: 'unknown', why: `${profiles} cannot be read (${(e && e.code) || e})` };
  }
  for (const p of each) {
    const file = P.join(profiles, p, 'extensions.json');
    if (!fs.existsSync(file)) continue;
    const r = read(file);
    if (r === 'listed') return { state: 'listed', why: '' };
    if (r !== 'unlisted') return { state: 'unknown', why: r.why };
  }
  return { state: 'unlisted', why: '' };
}

module.exports = { listing, userDataOf, appDataOf, names, versionOf, USER_DATA };
