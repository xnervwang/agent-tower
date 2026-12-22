// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Finds agy, the command line of Google Antigravity, whose `agy acp` the Antigravity engine runs: the program a channel
 * names, else the first agy on PATH, then on Windows %LOCALAPPDATA%\agy\bin\agy.exe (where Google's PowerShell installer
 * puts it), then ~/.local/bin/agy (where the install script puts it) and ~/.gemini/bin/agy (where Antigravity's VS Code
 * extension puts it). Each use looks again, so one installed meanwhile needs no reload.
 * When there is none it says so as the Codex engine does of codex (src/engines/codex/program-check.js): an EngineError
 * 'notFound' that says how to install agy or which setting names it, marked notInstalled with engine 'antigravity'
 * where none was found where it is looked for; and of a channel's program that does not exist, which is not marked, and
 * which looks like another machine's, that it may have come with Settings Sync (src/engines/foreign-path.js).
 *
 * Its version is what `--version` prints after the channel's own arguments, kept for the program's path, modification
 * time and size and those arguments, so an update in place is read anew.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { EngineError } = require('../../../src/engines/contract');
const { foreignNote } = require('../../../src/engines/foreign-path');

const SETTING = 'agentTower.chat.antigravity.channels';
const INSTALL = `Install the Antigravity CLI (agy) with Agent Tower: Install an Agent, or set "program" in a channel of the ${SETTING} setting to the path of the agy program.`;

function expandHome(p, home) {
  if (p === '~') return home;
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(home, p.slice(2));
  return p;
}

/* Why `p` cannot be started: 'does not exist', 'is a folder', 'is not executable', or '' when it can. Windows does not
   say whether a file is executable. */
function unusable(p, platform) {
  let st;
  try { st = fs.statSync(p); } catch (_) { return 'does not exist'; }
  if (st.isDirectory()) return 'is a folder';
  if (!st.isFile()) return 'is not a file';
  if (platform === 'win32') return '';
  try { fs.accessSync(p, fs.constants.X_OK); return ''; } catch (_) { return 'is not executable'; }
}

/* Where agy is looked for, in order. */
function candidates({ env, platform, home }) {
  const name = platform === 'win32' ? 'agy.exe' : 'agy';
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  if (platform === 'win32') dirs.push(path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'agy', 'bin'));
  dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.gemini', 'bin'));
  const out = [];
  for (const d of dirs) { const p = path.join(d, name); if (!out.includes(p)) out.push(p); }
  return out;
}

function parseVersion(text) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(text || ''));
  return m ? { major: +m[1], minor: +m[2], patch: +m[3], text: m[0] } : null;
}

/* readVersion(bin, args) as described at the top. `run(bin, args)` gives { stdout, stderr } in place of spawnSync. */
function createVersionReader({ run } = {}) {
  const runner = run || ((bin, args) => childProcess.spawnSync(bin, args, { encoding: 'utf8', timeout: 15000, windowsHide: true }));
  const cache = new Map();
  return (bin, args = []) => {
    let key = `${bin}\0${args.join('\0')}`;
    let stable = false;
    try { const st = fs.statSync(bin); key += `\0${st.mtimeMs}\0${st.size}`; stable = true; } catch (_) { /* not kept */ }
    if (stable && cache.has(key)) return cache.get(key);
    let r = null;
    try { r = runner(bin, [...args, '--version']); } catch (_) { r = null; }
    const v = parseVersion(`${(r && r.stdout) || ''} ${(r && r.stderr) || ''}`);
    if (stable) cache.set(key, v);
    return v;
  };
}

const readVersion = createVersionReader();

/*
 * { path, version } of the agy to run (version null when `--version` printed none), or an EngineError 'notFound'.
 *   configured, channel   the program a channel names, and that channel's name for the error
 *   args                  the channel's arguments, which go before --version too
 *   env, platform, home, isExecutable(p), readVersion(bin, args)   for the checks
 */
function findAgy(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const home = opts.home || os.homedir();
  const args = Array.isArray(opts.args) ? opts.args : [];
  const version = opts.readVersion || readVersion;
  const usable = opts.isExecutable || ((p) => !unusable(p, platform));
  const configured = typeof opts.configured === 'string' ? opts.configured.trim() : '';
  if (configured) {
    const p = expandHome(configured, home);
    const why = opts.isExecutable ? (opts.isExecutable(p) ? '' : 'is not executable') : unusable(p, platform);
    if (why) {
      const channel = opts.channel ? `the ${opts.channel} channel` : 'its channel';
      /* A path that does not exist may be another machine's, brought here with the user settings (foreign-path.js). */
      const note = why === 'does not exist' ? foreignNote(p, { platform, home }) : '';
      throw new EngineError('notFound', `Antigravity could not be started: ${p} ${why}. Set "program" in ${channel} of the ${SETTING} setting to the path of the agy program, or remove it to use the one Agent Tower finds.${note ? ` ${note}` : ''}`);
    }
    return { path: p, version: version(p, args) };
  }
  for (const p of candidates({ env, platform, home })) {
    if (usable(p)) return { path: p, version: version(p, args) };
  }
  const where = platform === 'win32' ? 'on PATH, in %LOCALAPPDATA%\\agy\\bin, in ~/.local/bin or in ~/.gemini/bin' : 'on PATH, in ~/.local/bin or in ~/.gemini/bin';
  /* The search found none: agy is not installed, which Agent Tower offers to install (chat/src/host/agent-install.js). */
  const e = new EngineError('notFound', `Antigravity is not installed: no agy program ${where}. ${INSTALL}`);
  e.notInstalled = true;
  e.engine = 'antigravity';
  throw e;
}

module.exports = { findAgy, candidates, createVersionReader, readVersion, parseVersion, INSTALL, SETTING };
