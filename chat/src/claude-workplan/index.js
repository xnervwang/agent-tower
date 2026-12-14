// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's side of the work plan in Claude Code: the plugin agent-work-plan@agent-tower (claude-plugin/ in this
 * folder's parent) and its registration. No vscode API here, so that the conversation host can run it as the window
 * does now. The plugin keeps the plans in <config>/plugins/data/agent-work-plan-agent-tower/.
 *
 * The marketplace folder, ~/.agent-tower/marketplace/claude/, is the same for every editor on the machine, so the Stable,
 * Insiders and remote windows register the same one. Agent Tower updates the files in it in place and never unregisters
 * the plugin to update it: unregistering makes Claude Code delete the plugin's data folder, where the plans are.
 *
 * Beside each conversation's plan, <id>.json, the plugin's hooks and the extension keep files of their own named
 * <id><suffix> (SIDE_SUFFIXES), the rows closed a day ago in closed/<id>.json, the last note about its lead supervisor in
 * stewards-told/, and the lock folder <id>.json.lock while a hook writes the plan. sideFiles() lists them for a
 * conversation, removeSessionFiles() deletes them with it, and sweepOrphans() deletes those of conversations whose
 * transcript is gone and that nothing wrote for SETTLED_MS: Claude Code cannot resume such a conversation, so nothing
 * reads them again.
 *
 * stopLoading() disables the plugin in Claude Code, as the user asked, and load() enables and registers it again;
 * unregister() takes it out of Claude Code when no editor holds a copy of Agent Tower any more, the plans copied to
 * ~/.agent-tower/backup/plans-<time>/claude/ first, since unregistering deletes the folder they are in.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { windowsLaunch } = require('../../../src/engines/claude/shim');

const PLUGIN = 'agent-work-plan';
const MARKETPLACE = 'agent-tower';
const REF = `${PLUGIN}@${MARKETPLACE}`;
const DATA = 'agent-work-plan-agent-tower';
/* The token mode's mark that it, not the user, stopped Claude Code loading the plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* What the plugin's hooks (plan_common.py, record-background.py, steward.py) and the extension (reply, steward, title and
   model files) keep for one conversation beside its plan, <session id><suffix>. */
const SIDE_SUFFIXES = Object.freeze(['.json', '.turn', '.nudged', '.settled', '.offered', '.watermark', '.tz', '.images-told', '.compacted',
  '.briefed', '.injected', '.skills', '.skills-seen', '.skill-search-told', '.model.json', '.tasks', '.steward-seen', '.reply.json',
  '.steward.json', '.title.json', '.titling.json']);
const CLOSED_DIR = 'closed';
const TOLD_DIR = 'stewards-told';
const TOLD_SUFFIXES = Object.freeze(['.json', '.supervisor.json']);
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The session id of a file the plans folder keeps for a conversation: no suffix has a session id's shape before it. */
const SIDE_FILE = new RegExp(`^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(${SIDE_SUFFIXES.map((s) => s.replace(/\./g, '\\.')).join('|')})$`, 'i');
/* A conversation's files are left alone for this long after the last of them was written, whatever its transcript does:
   nothing still being written is touched. */
const SETTLED_MS = 7 * 24 * 60 * 60 * 1000;
/* A hook's lock folder (<plan>.lock) or temporary file (<plan>.<pid>.tmp) a day old belongs to a hook that was killed. */
const STALE_MS = 24 * 60 * 60 * 1000;
/* A cold start of the claude program on a machine that has just booted can take long. */
const TIMEOUT_MS = 60000;
const ALREADY = /not enabled|already disabled|is disabled|already enabled|is enabled/i;

/** Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const dataRoot = (config) => path.join(config, 'plugins', 'data');
/** This plugin's data folder, where its plans are. */
const planDir = (config = configDir()) => path.join(dataRoot(config), DATA);
/** The marketplace folder: marketplace/claude/ in <home>/.agent-tower, or in `home` when given. */
const marketDir = (home) => path.join(home || path.join(os.homedir(), '.agent-tower'), 'marketplace', 'claude');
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
 * place and not registered again.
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
 * The other copies of this plugin Claude Code loads: agent-work-plan registered under another marketplace, listed in
 * installed_plugins.json or named in settings.json, and not disabled there. While one is loaded, registering this one
 * would run both plugins' hooks in every conversation.
 */
function others({ config = configDir() } = {}) {
  const r = record(config, 'installed_plugins.json');
  const listedRefs = r && typeof r === 'object' && r.plugins && typeof r.plugins === 'object' ? Object.keys(r.plugins) : [];
  const d = readJson(path.join(config, 'settings.json'));
  const set = d && typeof d === 'object' && d.enabledPlugins && typeof d.enabledPlugins === 'object' ? Object.keys(d.enabledPlugins) : [];
  return [...new Set([...listedRefs, ...set])].filter((ref) => ref !== REF && ref.split('@')[0] === PLUGIN && enabledIn(config, ref)).sort();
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

/**
 * The files the plans folder `dir` keeps for conversation `id`: [{ path, bytes, plan }], `plan` true for the plan
 * itself and the rows closed from it. Only names built from a session id are looked at.
 */
function sideFiles(id, dir = planDir()) {
  if (typeof id !== 'string' || !SESSION_ID.test(id) || !dir) return [];
  const names = [...SIDE_SUFFIXES.map((s) => `${id}${s}`), path.join(CLOSED_DIR, `${id}.json`), ...TOLD_SUFFIXES.map((s) => path.join(TOLD_DIR, `${id}${s}`))];
  const out = [];
  for (const name of names) {
    try {
      const st = fs.lstatSync(path.join(dir, name));
      if (st.isFile()) out.push({ path: path.join(dir, name), bytes: st.size, plan: name === `${id}.json` || name === path.join(CLOSED_DIR, `${id}.json`) });
    } catch (_) { /* not there */ }
  }
  return out;
}

/** Deletes the files sideFiles() lists for conversation `id`, and its plan's lock folder when it is empty. Returns the
    paths removed. */
function removeSessionFiles(id, dir = planDir()) {
  const removed = [];
  for (const f of sideFiles(id, dir)) {
    try { fs.unlinkSync(f.path); removed.push(f.path); } catch (_) { /* gone meanwhile */ }
  }
  if (typeof id === 'string' && SESSION_ID.test(id) && dir) {
    try { fs.rmdirSync(path.join(dir, `${id}.json.lock`)); removed.push(path.join(dir, `${id}.json.lock`)); } catch (_) { /* not there, or held */ }
  }
  return removed;
}

/*
 * The session ids that still have a transcript under the projects folder `projects` (projects/<name>/<id>.jsonl), or
 * null when a project folder could not be read: then nothing is taken as gone.
 */
function liveSessions(projects) {
  let dirs;
  try { dirs = fs.readdirSync(projects, { withFileTypes: true }); } catch (e) { return e && e.code === 'ENOENT' ? new Set() : null; }
  const out = new Set();
  for (const d of dirs) {
    if (!d.isDirectory() && !d.isSymbolicLink()) continue;
    let names;
    try { names = fs.readdirSync(path.join(projects, d.name)); } catch (_) { return null; }
    for (const n of names) if (n.endsWith('.jsonl') && SESSION_ID.test(n.slice(0, -6))) out.add(n.slice(0, -6));
  }
  return out;
}

/**
 * Deletes the files of conversations whose transcript is gone from the Claude Code folder `config` and none of whose
 * files changed in SETTLED_MS, and the lock folders and temporary files hooks left a day ago. Returns { deleted, kept,
 * why }, `why` saying why nothing was looked at.
 */
function sweepOrphans({ config = configDir(), dir = planDir(config), now = Date.now() } = {}) {
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return { deleted: 0, kept: 0, why: 'there is no plans folder' }; }
  let deleted = 0, kept = 0;
  for (const name of names) {
    const lock = /\.lock$/i.test(name), temp = !lock && /\.\d+\.tmp$/i.test(name);
    if (!lock && !temp) continue;
    try {
      const st = fs.lstatSync(path.join(dir, name));
      if (now - st.mtimeMs <= STALE_MS) continue;
      if (lock && st.isDirectory()) { fs.rmdirSync(path.join(dir, name)); deleted++; } else if (temp && st.isFile()) { fs.unlinkSync(path.join(dir, name)); deleted++; }
    } catch (_) { /* released meanwhile, or not empty */ }
  }
  const live = liveSessions(path.join(config, 'projects'));
  if (!live) return { deleted, kept: 0, why: 'the transcripts could not all be read, so no conversation was taken as gone' };
  const ids = new Set();
  for (const name of names) { const m = SIDE_FILE.exec(name); if (m) ids.add(m[1]); }
  for (const sub of [CLOSED_DIR, TOLD_DIR]) {
    let more = [];
    try { more = fs.readdirSync(path.join(dir, sub)); } catch (_) { more = []; }
    for (const n of more) { const m = /^([0-9a-f-]{36})(?:\.supervisor)?\.json$/i.exec(n); if (m && SESSION_ID.test(m[1])) ids.add(m[1]); }
  }
  for (const id of ids) {
    if (live.has(id)) { kept++; continue; }
    const files = sideFiles(id, dir);
    let newest = 0;
    for (const f of files) { try { newest = Math.max(newest, fs.statSync(f.path).mtimeMs); } catch (_) { /* gone */ } }
    if (now - newest < SETTLED_MS) { kept++; continue; }
    deleted += removeSessionFiles(id, dir).length;
  }
  return { deleted, kept, why: '' };
}

/**
 * Has Claude Code stop loading the plugin, as the user asked: it is disabled in Claude Code's settings and the plans
 * stay. The token mode's mark goes, so that leaving Interface features does not load it again. Resolves to { ok, said }.
 */
async function stopLoading({ claude, env = process.env, config = configDir(env) } = {}) {
  if (!listed(config, REF)) return { ok: true, said: `${REF} is not registered in Claude Code` };
  if (!claude) return { ok: false, said: 'no claude program was found' };
  const r = await run(claude, ['plugin', 'disable', REF], env);
  if (!r.ok && !ALREADY.test(r.said)) return { ok: false, said: r.said };
  try { fs.unlinkSync(path.join(planDir(config), UNLOADED_MARKER)); } catch (_) { /* none */ }
  return { ok: true, said: r.ok ? `Claude Code stops loading ${REF} in the conversations it starts from now on` : `${REF} was not being loaded` };
}

/**
 * Has Claude Code load the plugin again: staged and registered as register() does, then enabled in Claude Code's
 * settings when it was disabled there. Resolves to register()'s answer, `enabled` saying whether it was enabled here.
 */
async function load(opts = {}) {
  const env = opts.env || process.env;
  const config = opts.config || configDir(env);
  const reg = await register({ ...opts, env, config });
  if (!reg.ok) return reg;
  if (enabledIn(config, REF)) return { ...reg, enabled: false };
  if (!opts.claude) return { ok: false, step: 'finding the claude program', said: 'no claude program was found', changed: reg.changed };
  const r = await run(opts.claude, ['plugin', 'enable', REF], env);
  if (!r.ok && !ALREADY.test(r.said)) return { ok: false, step: `claude plugin enable ${REF}`, said: r.said, changed: reg.changed };
  try { fs.unlinkSync(path.join(planDir(config), UNLOADED_MARKER)); } catch (_) { /* none */ }
  return { ...reg, said: `Claude Code loads ${REF} again`, enabled: true };
}

/* Copies every file of the plans folder to `to`, folder by folder; resolves to the number of files copied. */
function copyPlans(from, to) {
  let n = 0;
  for (const rel of filesUnder(from, () => true)) {
    fs.mkdirSync(path.dirname(path.join(to, rel)), { recursive: true });
    fs.copyFileSync(path.join(from, rel), path.join(to, rel));
    n++;
  }
  return n;
}

/**
 * Takes the plugin out of Claude Code, for the uninstall hook once no editor holds a copy of Agent Tower: the plans
 * folder is copied to <home>/backup/plans-<stamp>/claude/ first (home is ~/.agent-tower), and nothing is removed when
 * that fails. Then `claude plugin uninstall` and `claude plugin marketplace remove`. A plugin Claude Code does not list
 * is left alone. Resolves to { ok, said, kept }, `kept` the folder the plans were copied to, '' when there were none.
 */
async function unregister({ claude, env = process.env, config = configDir(env), home, stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '') } = {}) {
  if (!listed(config, REF)) return { ok: true, said: `${REF} is not registered in Claude Code`, kept: '' };
  if (!claude) return { ok: false, said: 'no claude program was found', kept: '' };
  const from = planDir(config);
  let kept = '';
  try {
    if (fs.existsSync(from) && filesUnder(from, () => true).length) {
      kept = path.join(home || path.join(os.homedir(), '.agent-tower'), 'backup', `plans-${stamp}`, 'claude');
      copyPlans(from, kept);
    }
  } catch (e) { return { ok: false, said: `the plans could not be copied, so the plugin was left registered: ${(e && e.message) || e}`, kept: '' }; }
  const un = await run(claude, ['plugin', 'uninstall', REF], env);
  if (!un.ok && listed(config, REF)) return { ok: false, said: un.said, kept };
  await run(claude, ['plugin', 'marketplace', 'remove', MARKETPLACE], env);
  return { ok: true, said: `${REF} was taken out of Claude Code`, kept };
}

module.exports = {
  PLUGIN, MARKETPLACE, REF, DATA, UNLOADED_MARKER, SIDE_SUFFIXES, SETTLED_MS, configDir, planDir, marketDir, sourceDir,
  listed, enabledIn, others, digest, fitHooks, stage, run, register, followTokenMode,
  sideFiles, removeSessionFiles, liveSessions, sweepOrphans, stopLoading, load, unregister,
};
