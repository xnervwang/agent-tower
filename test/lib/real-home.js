// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Keeps tests off the real home folder. The chat pages register plugins with the real claude program and write under
 * ~/.agent-tower, all under the home folder, so a test that starts them with the
 * real one changes the user's setup. isolate() points HOME and every folder derived from it into a temporary folder;
 * snapshot() and changed() record and compare what the real home folder holds of Agent Tower's, so a run can say whether
 * it touched it. assertIsolated() refuses the environment of a VS Code window that would leave Claude Code's or Codex's
 * folder in the real home folder. The real home folder is the account's (os.userInfo()), which no HOME a test sets moves.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const realHome = () => { try { return os.userInfo().homedir; } catch (_) { return ''; } };
/* Variables naming a folder a program keeps its state in; each is derived from HOME when unset. */
const FOLDERS = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENT_WORK_PLAN_HOME', 'AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_SUPERVISORS',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'OPENCODE_CONFIG_DIR'];

const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const under = (p, dir) => { const r = real(p), d = real(dir); return r === d || r.startsWith(d + path.sep); };

/* The agents' own programs, which the extension finds on PATH and a test never starts. */
const AGENT_PROGRAM = /^(?:claude|codex|opencode)(?:\.(?:exe|cmd|bat))?$/i;
/* `value`, a PATH, as on a machine without the agents' programs: each folder that holds one of them is replaced by a
   folder made under `into` of links to all else it holds, so that the other programs there are still found. A folder
   the links cannot be made for is left out. */
function withoutAgentPrograms(value, into, platform = process.platform) {
  const sep = platform === 'win32' ? ';' : ':';
  const names = (dir) => { try { return fs.readdirSync(dir); } catch (_) { return []; } };
  const view = (dir) => {
    try {
      fs.mkdirSync(into, { recursive: true });
      const made = fs.mkdtempSync(path.join(into, 'path-'));
      for (const n of names(dir)) if (!AGENT_PROGRAM.test(n)) fs.symlinkSync(path.join(dir, n), path.join(made, n));
      return made;
    } catch (_) { return null; }
  };
  return String(value || '').split(sep).map((d) => (d && names(d).some((n) => AGENT_PROGRAM.test(n)) ? view(d) : d)).filter((d) => d !== null).join(sep);
}

/** Points HOME (and USERPROFILE) into a new temporary folder unless it is already a temporary one, clears any of
    FOLDERS that names a place outside a temporary folder, so that it follows HOME, and takes the folders of the
    agents' programs off PATH: an extension activated in a test runs the claude it finds there (the work plan plugin
    registers itself through it), and a claude that is a wrapper sets itself up first in the test's empty home, in
    processes that go on after the test. Returns the home folder in use. */
function isolate(env = process.env) {
  const tmp = os.tmpdir();
  const home = realHome();
  if (!env.HOME || !under(env.HOME, tmp) || (home && under(env.HOME, home))) {
    const made = fs.mkdtempSync(path.join(tmp, 'agent-tower-test-home-'));
    env.HOME = env.USERPROFILE = made;
  }
  for (const k of FOLDERS) if (env[k] && (!under(env[k], tmp) || (home && under(env[k], home)))) delete env[k];
  for (const k of ['PATH', 'Path']) if (typeof env[k] === 'string') env[k] = withoutAgentPrograms(env[k], path.join(env.HOME, '.agent-tower-test-path'));
  return env.HOME;
}

/* The folder of ~/.agent-tower left out of snapshot(): the files of the conversation hosts and runners running on the
   machine (src/agent-host/dirs.js), which the user's own host goes on writing while a suite runs, as a runner adds to its
   output. The hosts a test starts keep theirs in its own home folder, which isolate() moves HOME to. */
const RUNNING = 'run';
/* Also left out: the folders of ~/.agent-tower/engines, where each engine keeps its state (src/engines/data-dir.js):
   the user's own host and windows go on writing them while a suite runs, as Claude's titles, background launches and
   reply figures. The engines the tests start keep theirs under the test's home folder. */
const ENGINES = 'engines';
/* Also left out: hooks/pythons, where an installed work plan plugin's hooks record the Python they found
   (shared/plugin/hooks/plan_common.py PYTHONS); the user's own conversations write there while a suite runs. */
const FOUND_PYTHONS = (rel, name) => name === 'pythons' && /(^|\/)hooks$/.test(rel);
/* Also left out: what Python compiles beside the hooks of an installed plugin when they run (__pycache__ folders and
   .pyc files); the user's own conversations run those hooks while a suite runs. */
const COMPILED_DIR = '__pycache__';
const COMPILED_FILE = /\.pyc$/;
/* Also left out: the records of the runs of the user's scheduled tasks (src/schedules/store.js): a task's state, its
   runs' records and logs, its history, and the claim folder of a run under way, where the keeper of a command task
   writes its beat every 30 s (src/agent-host/command-run.js BEAT_MS). The user's own host writes them whenever one of
   the tasks runs, while a suite runs as at any time. A task's definition, and the tasks' settings, are still compared. */
const TASK_RUNS_DIR = (rel, name) => rel === 'schedules/tasks' && /\.(running|runs|history)$/.test(name);
const TASK_STATE = (rel, name) => rel === 'schedules/tasks' && /\.state\.json$/.test(name);

/* What the real home folder (`home`, the account's unless given) holds that Agent Tower or its tests write: every file
   under ~/.agent-tower but for RUNNING, ENGINES, FOUND_PYTHONS, Python's compiled files and the records of the scheduled
   tasks' runs, with its size and time, and the work plan plugins' entries in Claude Code's settings and record of
   installed plugins. */
function snapshot(home = realHome()) {
  if (!home) return null;
  const files = {};
  const walk = (dir, rel) => {
    let names;
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory() && ((!rel && (d.name === RUNNING || d.name === ENGINES)) || FOUND_PYTHONS(rel, d.name) || d.name === COMPILED_DIR || TASK_RUNS_DIR(rel, d.name))) continue;
      if (d.isDirectory()) walk(path.join(dir, d.name), r);
      else if (COMPILED_FILE.test(d.name) || TASK_STATE(rel, d.name)) continue;
      else { try { const s = fs.statSync(path.join(dir, d.name)); files[r] = `${s.size}:${s.mtimeMs}`; } catch (_) { /* gone */ } }
    }
  };
  walk(path.join(home, '.agent-tower'), '');
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const ours = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => /agent-work-plan|agent-tower/.test(k)));
  const settings = json(path.join(home, '.claude', 'settings.json')) || {};
  const installed = json(path.join(home, '.claude', 'plugins', 'installed_plugins.json')) || {};
  return JSON.stringify({ files, enabled: ours(settings.enabledPlugins), markets: ours(settings.extraKnownMarketplaces),
    installed: Object.keys(ours(installed.plugins)) });
}

/* `p` with every link resolved. The part of it that does not exist yet is kept as given under its nearest folder that
   does, so a folder still to be made under a linked home compares equal to the same folder named through the link. The
   native resolver also expands Windows's short 8.3 names. */
function resolved(p) {
  let head = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(head), ...rest); } catch (_) { /* not there yet */ }
    const up = path.dirname(head);
    if (up === head) return path.join(head, ...rest);
    rest.unshift(path.basename(head));
    head = up;
  }
}

/** Throws unless `env`, the environment a test hands a VS Code window, keeps what Claude Code and Codex write off the
    account's own folders: HOME (and USERPROFILE on Windows) set and not the account's home folder, and
    CLAUDE_CONFIG_DIR and CODEX_HOME, or the folders under HOME they default to, outside the account's ~/.claude and
    ~/.codex. On Windows Codex finds the profile folder without reading USERPROFILE, so there CODEX_HOME has to be
    set. Paths are compared with links resolved, and without case on Windows. `home` and `platform` stand in for the
    account's home folder and the system. */
function assertIsolated(env, { home = realHome(), platform = process.platform } = {}) {
  const win = platform === 'win32';
  const fold = (p) => (win ? resolved(p).toLowerCase() : resolved(p));
  const inside = (p, dir) => { const r = fold(p), d = fold(dir); return r === d || r.startsWith(d.endsWith(path.sep) ? d : d + path.sep); };
  /* Of names that differ only in case, Windows hands a child the first in sorted order. */
  const get = (name) => {
    const k = win ? Object.keys(env).sort().find((n) => n.toUpperCase() === name) : name;
    return k === undefined ? '' : env[k] || '';
  };
  const account = home ? ` (${home})` : '';
  const wrong = [];
  for (const k of win ? ['HOME', 'USERPROFILE'] : ['HOME']) {
    const v = get(k);
    if (!v) wrong.push(`${k} is not set, so the programs in the window use the home folder of the account running this${account}`);
    else if (home && fold(v) === fold(home)) wrong.push(`${k} is ${v}, the home folder of the account running this`);
  }
  if (home) {
    const base = get(win ? 'USERPROFILE' : 'HOME') || home;
    for (const [k, dir, prog] of [['CLAUDE_CONFIG_DIR', '.claude', 'Claude Code'], ['CODEX_HOME', '.codex', 'Codex']]) {
      const own = path.join(home, dir);
      const v = get(k);
      const at = v || (win && k === 'CODEX_HOME' ? own : path.join(base, dir));
      if (!inside(at, own)) continue;
      const where = `inside the ${dir} folder of the account running this (${own})`;
      wrong.push(v ? `${k} is ${v}, ${where}`
        : `${k} is not set, so ${prog} uses ${at}, ${where}`
          + (win && k === 'CODEX_HOME' ? ', since on Windows Codex finds the profile folder without reading USERPROFILE' : ''));
    }
  }
  if (!wrong.length) return;
  throw new Error(`refusing to start VS Code on the real home folder: ${wrong.join('; ')}. Claude Code and Codex in the `
    + 'window would write their conversations there. Start windows through test/vscode/run.js or test/vscode/chat/run.js, '
    + `or give open() an env with HOME${win ? ', USERPROFILE' : ''}, CLAUDE_CONFIG_DIR and CODEX_HOME in a temporary folder.`);
}

/** The parts of `before` (a snapshot() of `home`) that differ now, as a short text; '' when nothing changed. */
function changed(before, home = realHome()) {
  if (before === null) return '';
  const now = snapshot(home);
  if (now === before) return '';
  const a = JSON.parse(before), b = JSON.parse(now);
  const out = [];
  for (const k of new Set([...Object.keys(a.files), ...Object.keys(b.files)])) if (a.files[k] !== b.files[k]) out.push(`~/.agent-tower/${k}`);
  for (const k of ['enabled', 'markets', 'installed']) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`Claude Code's ${k} plugins entries`);
  return out.slice(0, 12).join(', ') + (out.length > 12 ? `, and ${out.length - 12} more` : '');
}

module.exports = { isolate, withoutAgentPrograms, snapshot, changed, realHome, assertIsolated };
