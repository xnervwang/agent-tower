// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's side of the work plan in Claude Code: the plugin agent-work-plan@agent-tower (claude-plugin/ in this
 * folder's parent), its registration, and taking Claude Code Plus's plans over. No vscode API here, so that the
 * conversation host can run it as the window does now.
 *
 * Who keeps the plans is the machine's switch record (src/switch-record.js, shared/switch-record.js here), part claude:
 *
 *   legacy      Claude Code Plus's plugin keeps them. precopy() copies its data folder, read only, into
 *               ~/.agent-tower/migrate/claude/precopy/, since Claude Code deletes that folder when the plugin is
 *               unregistered, as uninstalling Claude Code Plus does. legacyGone() tells when its registration is gone.
 *   migrating   migrate() has begun: it moves the part to migrating, merges the plans into this plugin's data folder,
 *               registers this plugin, has Claude Code stop loading Claude Code Plus's, and then moves the part to
 *               agent-tower. Run again after a stop, it does the same and ends the same.
 *   agent-tower  This plugin keeps them, in <config>/plugins/data/agent-work-plan-agent-tower/.
 *
 * Its hooks run only while the part is agent-tower (hooks/gated.py), so a conversation that loaded both plugins hears
 * from one only.
 *
 * The plans are merged by session id: every file whose name begins with a conversation's session id, at the top of a
 * source and in its closed/ folder, is taken from the source where it was written last. The sources are Claude Code
 * Plus's data folder, the precopy, and the newest copy Claude Code Plus's uninstall left in
 * <config>/agent-work-plan-plans-<time>/. The merge is built in a folder beside the target, every JSON file in it is
 * checked to parse, and it is renamed into place; a target that is there already gets each newer file renamed into it.
 * The supervisors' files are the supervisors part's, which Agent Tower moves on its own.
 *
 * The marketplace folder, ~/.agent-tower/marketplace/claude/, is the same for every editor on the machine, so the Stable,
 * Insiders and remote windows register the same one. Agent Tower updates the files in it in place and never unregisters
 * the plugin to update it: unregistering makes Claude Code delete the plugin's data folder, where the plans are.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const switchRecord = require('../shared/switch-record');
const { windowsLaunch } = require('../../../src/engines/claude/shim');

const PLUGIN = 'agent-work-plan';
const MARKETPLACE = 'agent-tower';
const REF = `${PLUGIN}@${MARKETPLACE}`;
const DATA = 'agent-work-plan-agent-tower';
/* Claude Code Plus's plugin under its two marketplace names, newest first, with the data folder each gives it. Its data
   folder in use is the one named first when it holds MARK (shared/plugin/hooks/claude_data.py). */
const OLD = Object.freeze([
  Object.freeze({ ref: 'agent-work-plan@claude-code-plus', data: 'agent-work-plan-claude-code-plus' }),
  Object.freeze({ ref: 'agent-work-plan@claude-code-extras', data: 'agent-work-plan-claude-code-extras' }),
]);
const MARK = 'data-folder.json';
const RESCUE_PREFIX = 'agent-work-plan-plans-';
/* A file of a conversation: its name begins with the session id. */
const SESSION_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.|$)/i;
const CLOSED = 'closed';
/* The token mode's mark that it, not the user, stopped Claude Code loading the plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* A cold start of the claude program on a machine that has just booted can take long. */
const TIMEOUT_MS = 60000;
const ALREADY = /not enabled|already disabled|is disabled|already enabled|is enabled/i;

/** Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const dataRoot = (config) => path.join(config, 'plugins', 'data');
/** This plugin's data folder, where its plans are. */
const planDir = (config = configDir()) => path.join(dataRoot(config), DATA);
/** Claude Code Plus's data folder in use. */
function oldDir(config = configDir()) {
  const now = path.join(dataRoot(config), OLD[0].data);
  return fs.existsSync(path.join(now, MARK)) ? now : path.join(dataRoot(config), OLD[1].data);
}
const marketDir = (home) => path.join(switchRecord.homeDir(home), 'marketplace', 'claude');
const precopyDir = (home) => path.join(switchRecord.homeDir(home), 'migrate', 'claude', 'precopy');
/** The plugin as this extension ships it. */
const sourceDir = () => path.join(__dirname, '..', '..', 'claude-plugin');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return undefined; }
}
const record = (config, name) => readJson(path.join(config, 'plugins', name));

/** Whether Claude Code's record of installed plugins lists `ref`. */
function listed(config, ref) {
  const r = record(config, 'installed_plugins.json');
  const all = r && typeof r === 'object' && r.plugins && typeof r.plugins === 'object' ? r.plugins : {};
  return Object.prototype.hasOwnProperty.call(all, ref);
}

/** Whether settings.json has `ref` enabled; a plugin not named there is enabled once installed. */
function enabledIn(config, ref) {
  const d = readJson(path.join(config, 'settings.json'));
  const on = d && typeof d === 'object' && d.enabledPlugins && typeof d.enabledPlugins === 'object' ? d.enabledPlugins[ref] : undefined;
  return on !== false;
}

/**
 * Whether Claude Code Plus's plugin is no longer registered: its record of installed plugins lists it under neither
 * name. A record that is missing lists nothing; one that does not parse says nothing, and gives false.
 */
function legacyGone(config = configDir()) {
  const file = path.join(config, 'plugins', 'installed_plugins.json');
  if (!fs.existsSync(file)) return true;
  const r = readJson(file);
  if (!r || typeof r !== 'object') return false;
  return OLD.every((o) => !listed(config, o.ref));
}

/* Every file under `dir`, as paths relative to it, that `keep(rel)` keeps. */
function filesUnder(dir, keep) {
  const out = [];
  const walk = (rel) => {
    let names;
    try { names = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const r = rel ? path.join(rel, e.name) : e.name;
      if (e.isDirectory()) { if (keep(r, true)) walk(r); } else if (e.isFile() && keep(r, false)) out.push(r);
    }
  };
  walk('');
  return out;
}

/* Copies `from` to `to` through a temporary name beside it, keeping its modification time. */
function copyOver(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.copyFileSync(from, tmp);
    const st = fs.statSync(from);
    fs.utimesSync(tmp, st.atime, st.mtime);
    fs.renameSync(tmp, to);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
}
const mtime = (file) => { try { return fs.statSync(file).mtimeMs; } catch (_) { return -1; } };
/* Whether `a` was written later than `b`. A copy keeps its source's time to the millisecond only, so times closer than
   that are the same. */
const later = (a, b) => mtime(a) - mtime(b) >= 1;

/* What precopy() leaves out: Python's bytecode, the windows' entries, which describe windows of the moment, and the
   settings Claude Code Plus wrote for its hooks. */
const NOT_COPIED = new Set(['pycache', '__pycache__', 'windows', 'config.json']);

/**
 * While the claude part is legacy, copies Claude Code Plus's data folder into the precopy folder: each file that is
 * missing there or older. Reads the source only, and does the same however often it runs. Returns the number of files
 * copied, or 0 when the part is not legacy or there is no folder to copy.
 */
function precopy({ config = configDir(), home } = {}) {
  if (!switchRecord.isLegacy('claude', { home })) return 0;
  const from = oldDir(config);
  if (!fs.existsSync(from)) return 0;
  const to = precopyDir(home);
  let n = 0;
  for (const rel of filesUnder(from, (r) => !NOT_COPIED.has(r.split(path.sep)[0]))) {
    const src = path.join(from, rel), dst = path.join(to, rel);
    if (!later(src, dst)) continue;
    try { copyOver(src, dst); n++; } catch (_) { /* tried again next time */ }
  }
  return n;
}

/* The newest folder Claude Code Plus's uninstall copied the plans into, or ''. Its names end in a time stamp that sorts. */
function newestRescue(config) {
  let names = [];
  try { names = fs.readdirSync(config).filter((n) => n.startsWith(RESCUE_PREFIX)).sort(); } catch (_) { /* none */ }
  return names.length ? path.join(config, names[names.length - 1]) : '';
}

/* A conversation's file in a source: at its top, or in its closed/ folder. */
const sessionFile = (rel, isDir) => {
  const parts = rel.split(path.sep);
  if (isDir) return parts.length === 1 && parts[0] === CLOSED;
  return (parts.length === 1 && SESSION_FILE.test(parts[0])) || (parts.length === 2 && parts[0] === CLOSED && SESSION_FILE.test(parts[1]));
};

/**
 * Merges the plans of `sources` into `target`, each file from the source that wrote it last. Returns { ok, copied,
 * skipped, error? }: `skipped` lists the JSON files that do not parse in any source, which are left out.
 */
function mergePlans(target, sources) {
  const chosen = new Map();
  for (const dir of sources) {
    if (!dir || !fs.existsSync(dir)) continue;
    for (const rel of filesUnder(dir, sessionFile)) {
      const file = path.join(dir, rel), at = mtime(file);
      const had = chosen.get(rel);
      if (!had || at > had.at) chosen.set(rel, { file, at });
    }
  }
  const skipped = [];
  for (const [rel, c] of chosen) {
    if (rel.endsWith('.json') && readJson(c.file) === undefined) { skipped.push(rel); chosen.delete(rel); }
  }
  const temp = `${target}.migrate-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.mkdirSync(temp, { recursive: true, mode: 0o700 });
    for (const [rel, c] of chosen) copyOver(c.file, path.join(temp, rel));
    const made = filesUnder(temp, () => true);
    if (made.length !== chosen.size) throw new Error(`the merge has ${made.length} files of ${chosen.size}`);
    for (const rel of made) if (rel.endsWith('.json') && readJson(path.join(temp, rel)) === undefined) throw new Error(`${rel} does not parse after the copy`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    let moved = false;
    if (!fs.existsSync(target)) {
      try { fs.renameSync(temp, target); moved = true; } catch (e) { if (!e || !['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(e.code)) throw e; }
    }
    if (!moved) {
      for (const rel of made) {
        const dst = path.join(target, rel);
        if (later(path.join(temp, rel), dst)) copyOver(path.join(temp, rel), dst);
      }
    }
    return { ok: true, copied: chosen.size, skipped };
  } catch (e) {
    return { ok: false, copied: 0, skipped, error: (e && e.message) || String(e) };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

/* A digest of every file under `dir` and its bytes, leaving out Python's bytecode; '' when it cannot be read. */
function digest(dir) {
  const h = crypto.createHash('sha256');
  try {
    for (const rel of filesUnder(dir, (r, isDir) => (isDir ? path.basename(r) !== '__pycache__' : !r.endsWith('.pyc'))).sort()) {
      h.update(rel).update('\0').update(fs.readFileSync(path.join(dir, rel)));
    }
  } catch (_) { return ''; }
  return h.digest('hex').slice(0, 16);
}

/* A hook as the plugin ships it: python3 and its arguments, each quoted. */
const HOOK_COMMAND = /^python3((?: "[^"]+")+)$/;
const SKILL_RUN = 'run with `python3`.';

/**
 * Fits a staged copy of the plugin to the Python found here, in place. With python3 nothing changes; with another,
 * each hook is the executable and its arguments, launcher.json tells the hooks how to start Python in the row command,
 * and the maintain skill says the same. With no Python the copy keeps neither hooks nor skills: hooks that cannot start
 * would put an error in every turn.
 */
function fitHooks(dir, python) {
  const plugin = path.join(dir, PLUGIN);
  const hooksFile = path.join(plugin, 'hooks', 'hooks.json');
  if (!python) {
    fs.writeFileSync(hooksFile, JSON.stringify({ hooks: {} }, null, 2) + '\n');
    fs.rmSync(path.join(plugin, 'skills'), { recursive: true, force: true });
    return;
  }
  if (python.launcher.length === 1 && python.launcher[0] === 'python3') return;
  const config = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
  for (const groups of Object.values(config.hooks || {})) {
    for (const group of groups || []) {
      for (const hook of group.hooks || []) {
        const m = HOOK_COMMAND.exec(hook.command || '');
        if (m) { hook.command = python.executable; hook.args = [...m[1].matchAll(/ "([^"]+)"/g)].map((x) => x[1]); }
      }
    }
  }
  fs.writeFileSync(hooksFile, JSON.stringify(config, null, 2) + '\n');
  fs.writeFileSync(path.join(plugin, 'hooks', 'launcher.json'), JSON.stringify({ row: python.launcher }) + '\n');
  const skillFile = path.join(plugin, 'skills', 'maintain', 'SKILL.md');
  const quote = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : "'" + w.replace(/'/g, "'\"'\"'") + "'");
  const shown = python.launcher.map(quote).join(' ');
  const amp = quote(python.launcher[0]) !== python.launcher[0] ? ' (in PowerShell, put `&` and a space in front)' : '';
  try { fs.writeFileSync(skillFile, fs.readFileSync(skillFile, 'utf8').replace(SKILL_RUN, () => 'run with `' + shown + '`' + amp + '.')); } catch (_) { /* no skill */ }
}

/**
 * Puts the plugin, fitted to `python`, in the marketplace folder, replacing the copy there whole when it differs.
 * Several windows stage at once, so the copy is built in a folder of its own and renamed into place; a rename another
 * window won with the same copy is not a failure. Returns { changed }.
 */
function stage({ from = sourceDir(), home, python }) {
  const to = marketDir(home);
  const tag = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${tag}.new`, old = `${tag}.old`;
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  let aside = false;
  try {
    fs.cpSync(from, next, { recursive: true });
    fitHooks(next, python);
    const want = digest(next);
    if (want && digest(to) === want) return { changed: false };
    try { fs.renameSync(to, old); aside = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { fs.renameSync(next, to); } catch (e) {
      if (aside && !fs.existsSync(to)) { try { fs.renameSync(old, to); aside = false; } catch (_) { /* left beside it */ } }
      if (digest(to) !== want) throw e;
    }
    return { changed: true };
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    if (aside && fs.existsSync(to)) fs.rmSync(old, { recursive: true, force: true });
  }
}

/**
 * Runs the claude program; { ok, said }, `said` being the last line it printed. On Windows a .cmd or .bat, such as the
 * claude.cmd npm writes, is started as the program it runs, or through cmd.exe, as a conversation's is (shim.js).
 */
function run(claude, args, env = process.env, platform = process.platform) {
  let command = claude, all = args;
  if (platform === 'win32') {
    try { ({ command, args: all } = windowsLaunch({ command: claude, args, env })); } catch (e) { return Promise.resolve({ ok: false, said: (e && e.message) || String(e) }); }
  }
  return new Promise((resolve) => {
    cp.execFile(command, all, { timeout: TIMEOUT_MS, windowsHide: true, env }, (err, stdout, stderr) => {
      const text = (String(stdout || '') + String(stderr || '')).trim();
      resolve({ ok: !err, said: text ? text.split('\n').pop().trim() : (err ? err.message : '') });
    });
  });
}

/**
 * Stages the plugin and registers it, unless Claude Code lists it already: a plugin registered once is updated in
 * place and not registered again, so one the user removed on purpose stays removed until migrate() runs again.
 * `claude` is the program's path. Resolves to { ok, step?, said, changed }.
 */
async function register({ claude, env = process.env, config = configDir(env), home, python, from }) {
  let staged;
  try { staged = stage({ from, home, python }); } catch (e) { return { ok: false, step: 'copying the plugin', said: (e && e.message) || String(e), changed: false }; }
  if (listed(config, REF)) return { ok: true, said: 'registered already', changed: staged.changed };
  if (!claude) return { ok: false, step: 'finding the claude program', said: 'no claude program was found', changed: staged.changed };
  const added = await run(claude, ['plugin', 'marketplace', 'add', marketDir(home)], env);
  if (!added.ok) return { ok: false, step: 'claude plugin marketplace add', said: added.said, changed: staged.changed };
  const installed = await run(claude, ['plugin', 'install', REF], env);
  if (!installed.ok) return { ok: false, step: `claude plugin install ${REF}`, said: installed.said, changed: staged.changed };
  if (!listed(config, REF)) return { ok: false, step: `claude plugin install ${REF}`, said: 'Claude Code does not list it afterwards', changed: staged.changed };
  return { ok: true, said: installed.said, changed: staged.changed };
}

/**
 * Has Claude Code stop loading Claude Code Plus's plugin: `claude plugin disable` for each of its names Claude Code
 * lists or has on in settings.json, then reads settings.json back. Disabling keeps its data folder, where Claude Code
 * Plus's plans stay as a source. Resolves to { ok, left }: `left` names the ones still loaded.
 */
async function dropOld({ claude, env = process.env, config = configDir(env) } = {}) {
  const loaded = () => OLD.filter((o) => (listed(config, o.ref) || hasSetting(config, o.ref)) && enabledIn(config, o.ref)).map((o) => o.ref);
  const before = loaded();
  if (!before.length) return { ok: true, left: [] };
  if (!claude) return { ok: false, left: before, said: 'no claude program was found' };
  for (const ref of before) {
    const r = await run(claude, ['plugin', 'disable', ref], env);
    if (!r.ok && !ALREADY.test(r.said)) return { ok: false, left: loaded(), said: r.said };
  }
  const left = loaded();
  return { ok: !left.length, left };
}
/*
 * What of Claude Code Plus's work plan is on this machine: its plugin in installed_plugins.json or in settings.json
 * (under either name), its plans' folder under plugins/data, or a copy of its plans an uninstall left. Either file
 * there but not readable says nothing about the plugin, so it is listed too. An empty list means there is nothing to
 * take over, so registering this plugin is no take-over.
 */
function oldTraces({ config = configDir() } = {}) {
  const out = [];
  for (const file of [path.join(config, 'plugins', 'installed_plugins.json'), path.join(config, 'settings.json')]) {
    if (fs.existsSync(file) && readJson(file) === undefined) out.push(`${path.basename(file)} does not parse`);
  }
  for (const o of OLD) {
    if (listed(config, o.ref)) out.push(`${o.ref} in installed_plugins.json`);
    if (hasSetting(config, o.ref)) out.push(`${o.ref} in settings.json`);
    if (fs.existsSync(path.join(dataRoot(config), o.data))) out.push(`plugins/data/${o.data}`);
  }
  let names = [];
  try { names = fs.readdirSync(config).filter((n) => n.startsWith(RESCUE_PREFIX)); } catch (_) { /* none */ }
  for (const n of names) out.push(n);
  return out;
}

function hasSetting(config, ref) {
  const d = readJson(path.join(config, 'settings.json'));
  return !!(d && d.enabledPlugins && typeof d.enabledPlugins === 'object' && Object.prototype.hasOwnProperty.call(d.enabledPlugins, ref));
}

/**
 * Takes the plans over: moves the claude part to migrating, merges the plans into this plugin's data folder, registers
 * this plugin, has Claude Code stop loading Claude Code Plus's, and moves the part to agent-tower. A step that fails
 * leaves the part at migrating and says which step, and running again picks up from there. `by` is written in the
 * record (host, take-over). Resolves to { ok, state, step?, said?, copied?, skipped? }.
 */
async function migrate({ claude, env = process.env, config = configDir(env), home, python, from, by = 'host' } = {}) {
  const merged = await switchRecord.withLock(async (r) => {
    const was = r.read('claude');
    if (was === 'agent-tower') return { ok: true, state: was, done: true };
    if (was !== 'legacy' && was !== 'migrating') return { ok: false, state: was, step: 'reading the switch record', said: `the claude part is ${was}, which this build does not know` };
    const step = r.advance('claude', 'migrating', by);
    if (!step.ok) return { ok: false, state: step.state, step: 'moving the claude part to migrating', said: step.error };
    const m = mergePlans(planDir(config), [oldDir(config), precopyDir(home), newestRescue(config)]);
    return m.ok ? { ok: true, state: 'migrating', copied: m.copied, skipped: m.skipped }
      : { ok: false, state: 'migrating', step: 'merging the plans', said: m.error, skipped: m.skipped };
  }, { home });
  if (!merged.ok || merged.done) return merged;
  const reg = await register({ claude, env, config, home, python, from });
  if (!reg.ok) return { ...merged, ok: false, step: reg.step, said: reg.said };
  const dropped = await dropOld({ claude, env, config });
  if (!dropped.ok) return { ...merged, ok: false, step: 'claude plugin disable', said: dropped.said || `still loaded: ${dropped.left.join(', ')}` };
  const done = await switchRecord.advance('claude', 'agent-tower', { home, by });
  if (!done.ok) return { ...merged, ok: false, state: done.state, step: 'moving the claude part to agent-tower', said: done.error };
  return { ...merged, ok: true, state: 'agent-tower' };
}

/**
 * In Interface features the plugin is disabled in Claude Code and the next mode enables it again; the mark in the plan
 * folder says the mode disabled it, so a plugin the user disabled is left alone. Resolves to 'unloaded', 'loaded',
 * 'left' or 'failed'.
 */
async function followTokenMode({ unload, claude, env = process.env, config = configDir(env) }) {
  const marker = path.join(planDir(config), UNLOADED_MARKER);
  if (unload) {
    if (!listed(config, REF) || !enabledIn(config, REF)) return fs.existsSync(marker) ? 'unloaded' : 'left';
    if (!claude) return 'failed';
    fs.mkdirSync(planDir(config), { recursive: true });
    fs.writeFileSync(marker, new Date().toISOString() + '\n');
    const r = await run(claude, ['plugin', 'disable', REF], env);
    return r.ok || ALREADY.test(r.said) ? 'unloaded' : 'failed';
  }
  if (!fs.existsSync(marker)) return 'left';
  if (!claude) return 'failed';
  const r = await run(claude, ['plugin', 'enable', REF], env);
  if (!r.ok && !ALREADY.test(r.said)) return 'failed';
  try { fs.unlinkSync(marker); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
  return 'loaded';
}

module.exports = {
  PLUGIN, MARKETPLACE, REF, DATA, OLD, UNLOADED_MARKER, configDir, planDir, oldDir, marketDir, precopyDir, sourceDir,
  listed, enabledIn, legacyGone, oldTraces, precopy, mergePlans, digest, fitHooks, stage, run, register, dropOld, migrate, followTokenMode,
};
