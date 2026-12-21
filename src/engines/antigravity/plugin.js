// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin in Antigravity: chat/antigravity-plugin/agent-work-plan (its hooks, its skills and the work_plan
 * MCP server) put whole into <Antigravity's folder>/config/plugins/agent-work-plan, where Antigravity finds a plugin
 * folder by itself, with nothing to register. Antigravity's folder (`home` below) is ~/.gemini.
 *
 *   <home>/config/plugins/agent-work-plan/          the plugin, with MARKER, which says Agent Tower put it there
 *   <home>/plugins/data/agent-work-plan-agent-tower/ the plans, one <conversation id>.json per conversation, and
 *                                                   pythons/, the Python each machine found (pythons.js)
 *   <home>/config/config.json                       the user's settings, read here, written only by uninstall()
 *
 * The copy is built beside the plugin's folder and put in its place by two renames, the old copy moved aside and the new
 * one moved in, so that Antigravity reading the folder finds the whole of one or the other. A folder of the same name
 * without MARKER is another plugin's: nothing here writes in it, replaces it or removes it.
 *
 * Whether Antigravity loads a plugin is the user's entry in config.json's `plugins` table, { "<folder>": { enabled } },
 * where there is one, and otherwise the plugin's own plugin.json `disabled`. Agent Tower turns its plugin off and on
 * (the token mode) through plugin.json alone, so that the user's choice in config.json always stands; an install keeps
 * the `disabled` the copy it replaces had, unless told to load it or not.
 *
 * As for Codex (src/engines/codex/plugin.js fitHooks), on Linux and macOS each hook and the MCP server start
 * hooks/run-python.sh, which runs the Python the machine running it found, read from pythons/ in the plans folder; on
 * Windows the copy is fitted to the Python found here; with no Python the copy keeps no hooks, no MCP server and no
 * skills. MARKER records the digest of the plugin's files here and what the copy was fitted to, and an install that
 * finds both as they would be, with the same `disabled`, changes nothing.
 *
 * Every window of every build of Agent Tower on the machine installs into the one folder, so MARKER also records the
 * build that put the copy there (`build`: its version and install stamp, build-order.js buildOrder; its build id,
 * src/build-id.js; the process that wrote it and where that build runs from). As for the other agents' copies of the
 * plugin (src/engines/codex/plugin.js, chat/src/claude-workplan), an install by a build older than that one leaves the
 * copy in place, and so does one by a build that cannot be put in order against it (the same version with no install
 * time to compare) while the process that put it there runs, unless both run from one folder on one machine, which holds
 * one build at a time; so the windows of two builds do not put their own copies back in turn, and a window of an older
 * build reloaded after a newer one installed does not take the newer copy away. A copy whose MARKER names no build, as
 * the builds before this record wrote it, may be replaced.
 *
 *   install({ home, source, python, platform, machine, load, build })
 *            `load` true or false sets whether the copy loads, 'keep' (the default) keeps what the copy had. `build` is
 *            the build installing ({ version, installed, id, root }, this one's by default). Resolves to
 *            { changed, version, path, loaded, python } (`python` is what the copy was fitted to), or to
 *            { skipped: 'foreign', path, loaded } for another plugin's folder of the same name. When the copy in place
 *            is left as above, it resolves to { changed: false, newer, ... } or { changed: false, tied, ... }, `newer`
 *            or `tied` the build MARKER names; `load` true or false still sets whether that copy loads.
 *   status({ home, source, python, platform, machine })
 *            { installed, ours, current, why, loaded, configEntry, version }: `configEntry` is config.json's `enabled`
 *            for the plugin, null without one; `why` is 'current', 'not installed', 'not ours', 'files differ' or
 *            'python differs' (that last only when `python` is given).
 *   held({ home })
 *            { ours, loaded }, as status() gives them, without reading this build's files of the plugin.
 *   setLoaded({ home, enabled })
 *            { enabled }, or with `skipped` ('not installed', 'foreign') when there is no copy of ours to write in.
 *   uninstall({ home })
 *            removes this copy and config.json's entry for it: { removed, config, plans }, `config` 'removed', 'none',
 *            'unparsed' (config.json is not plain JSON, as with comments: it is left as it is) or 'left' (the folder is
 *            another plugin's). The plans are left where they are, in `plans`: nothing else removes that folder.
 *   planDir(home), pluginDir(home), homeIn(env, userHome), programHome(env, { platform, userHome })
 *   writeSettings(home, values, { marker }), writeClientZone(home, zone)
 *            the hooks' config.json and the reader's time zone in the plans folder (shared/host/hook-settings.js)
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const hookSettings = require('../../../chat/src/shared/hook-settings');
const pythons = require('../../../chat/src/claude-workplan/pythons');
/* Which of two builds of Agent Tower is newer, as for the other agents' copies of the plugin. */
const { buildOrder, newerBuild } = require('../../build-order');
/* When a process started, to tell the one that put a copy in place from a later process given its pid. */
const procStart = require('../../supervisors/proc-start');

const PLUGIN = 'agent-work-plan';
const DATA_DIR = 'agent-work-plan-agent-tower';
const SOURCE = path.join(__dirname, '..', '..', '..', 'chat', 'antigravity-plugin', PLUGIN);
const MARKER = '.agent-tower-plugin.json';
const SHIPPED = 'python3';
const SHIPPED_PYTHON = Object.freeze({ launcher: Object.freeze([SHIPPED]), executable: SHIPPED, version: '' });
const RUN_PYTHON = 'run-python.sh';
/* The plans folder seen from the plugin's folder, which is where Antigravity runs a hook command. */
const PYTHONS_FROM_PLUGIN = `../../../plugins/data/${DATA_DIR}/${pythons.DIR}`;
const RUN_PYTHON_HOOK = `/bin/sh ./hooks/${RUN_PYTHON} --pythons ${PYTHONS_FROM_PLUGIN}`;
const RUN_PYTHON_MCP = Object.freeze([`\${PLUGIN_ROOT}/hooks/${RUN_PYTHON}`, '--pythons', `\${PLUGIN_ROOT}/${PYTHONS_FROM_PLUGIN}`]);
const HOOK_COMMAND = /^python3 (\S.*)$/;

const homeIn = (env = process.env, userHome = os.homedir()) => path.join(userHome, '.gemini');
/* The Antigravity folder agy started with `env` uses: agy takes its home folder from USERPROFILE on Windows and HOME
   elsewhere, as Go's os.UserHomeDir does, and from `userHome` where that variable is unset or empty. */
function programHome(env = process.env, { platform = process.platform, userHome = os.homedir() } = {}) {
  const given = env && typeof env === 'object' ? env[platform === 'win32' ? 'USERPROFILE' : 'HOME'] : '';
  return path.join(typeof given === 'string' && given ? given : userHome, '.gemini');
}
const pluginDir = (home) => path.join(home, 'config', 'plugins', PLUGIN);
const planDir = (home) => path.join(home, 'plugins', 'data', DATA_DIR);
const configFile = (home) => path.join(home, 'config', 'config.json');
const posix = (platform) => platform !== 'win32';
/* A Windows path cannot contain a double quote. */
const quote = (w) => (/^[\w@%+=:,./\\-]+$/.test(w) ? w : `"${w.replace(/"/g, '')}"`);

const readJson = (file) => {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; }
};
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try { fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}

const pluginVersion = (source = SOURCE) => (readJson(path.join(source, 'plugin.json')) || {}).version || '';

const OWN_ROOT = path.join(__dirname, '..', '..', '..');
/* This build of Agent Tower: { version, installed } (build-order.js buildOrder), its build id and its folder. */
let ownOrder = null;
function ownBuild() {
  if (ownOrder) return ownOrder;
  let id = '';
  try { id = require('../../build-id').id(OWN_ROOT); } catch (_) { id = ''; }
  ownOrder = { ...buildOrder(OWN_ROOT), id, root: path.resolve(OWN_ROOT) };
  return ownOrder;
}

/* The build MARKER `m` names as the one that put its copy in place, or null for none (the builds before that record). */
function builtBy(m) {
  const b = m && m.build && typeof m.build === 'object' && !Array.isArray(m.build) ? m.build : null;
  if (!b || typeof b.version !== 'string') return null;
  const at = Number(b.installed);
  const str = (v) => (typeof v === 'string' ? v : '');
  return { version: b.version, installed: Number.isFinite(at) && at > 0 ? at : 0, id: str(b.id), pid: Number(b.pid) || 0, start: str(b.start),
    domain: str(b.domain), root: str(b.root), machine: str(b.machine) };
}
/* Whether neither of builds `a` and `b` is newer than the other (build-order.js newerBuild). */
const tied = (a, b) => !!a && !!b && !newerBuild(a, b) && !newerBuild(b, a);
/* Whether build `b` (builtBy) runs from the folder `root` on this machine, which holds one build at a time. */
const sameFolder = (b, root) => !!b && !!b.root && !!root && b.root === path.resolve(root) && b.machine === pythons.machineName();
/* Whether the process `b` (builtBy) names may still be running. One of another pid domain (another machine sharing the
   home folder) cannot be checked and counts as running. */
function putterRuns(b) {
  if (!b || !Number.isInteger(b.pid) || b.pid <= 0) return true;
  if (b.domain && b.domain !== pythons.ownDomain()) return true;
  return procStart.alive(b.pid, b.start || null);
}
/* MARKER's `build` for build `build` written by this process. */
const stampOf = (build) => ({ version: String(build.version || ''), installed: Number(build.installed) || 0, id: String(build.id || ''),
  pid: process.pid, start: procStart.startOf(process.pid) || '', domain: pythons.ownDomain(), root: build.root ? path.resolve(build.root) : '',
  machine: pythons.machineName() });

/* A digest of every file of the plugin tree in `source`, by path and content. */
function sourceDigest(source = SOURCE) {
  const hash = crypto.createHash('sha256');
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(source, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name === '__pycache__' || e.name.endsWith('.pyc')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) hash.update(`${r}\u0000`).update(fs.readFileSync(path.join(source, r))).update('\u0000');
    }
  };
  walk('');
  return hash.digest('hex');
}

/* What a copy fitted to `python` on `platform` is fitted to, as MARKER records it. */
function fitOf(python, { platform = process.platform, othersHavePython = false } = {}) {
  if (posix(platform)) return python || othersHavePython ? RUN_PYTHON : 'no python';
  if (!python) return 'no python';
  if (python.launcher.length === 1 && python.launcher[0] === SHIPPED) return SHIPPED;
  return `${python.launcher.join(' ')} -> ${python.executable}`;
}

/* Gives each command of hooks.json `file` the program `program` in place of python3. */
function rewriteHooks(file, program) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  const strange = [];
  for (const group of Object.values(config)) {
    for (const list of Object.values(group || {})) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        for (const hook of Array.isArray(entry.hooks) ? entry.hooks : [entry]) {
          const m = HOOK_COMMAND.exec((hook && hook.command) || '');
          if (m) hook.command = `${program} ${m[1]}`; else strange.push((hook && hook.command) || '(no command)');
        }
      }
    }
  }
  /* Loudly, because the alternative is a plugin installed with some hooks still naming a Python that is not there. */
  if (strange.length) throw new Error(`these hook commands are not in the form that can be fitted to another Python: ${strange.join('; ')}`);
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

function rewriteMcp(file, fit) {
  const mcp = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const server of Object.values(mcp.mcpServers || {})) if (server && server.command === SHIPPED) fit(server);
  fs.writeFileSync(file, `${JSON.stringify(mcp, null, 2)}\n`);
}

/* Fits the copy of the plugin in `dir`, in place, to `python` on `platform`; returns what it was fitted to. */
function fitCopy(dir, python, { platform = process.platform, othersHavePython = false } = {}) {
  const hooks = path.join(dir, 'hooks.json');
  const mcp = path.join(dir, 'mcp_config.json');
  const fit = fitOf(python, { platform, othersHavePython });
  if (fit === 'no python') {
    fs.writeFileSync(hooks, '{}\n');
    fs.writeFileSync(mcp, `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`);
    fs.rmSync(path.join(dir, 'skills'), { recursive: true, force: true });
    return fit;
  }
  if (posix(platform)) {
    if (!fs.existsSync(path.join(dir, 'hooks', RUN_PYTHON))) throw new Error(`the plugin has no hooks/${RUN_PYTHON} to start its hooks with`);
    rewriteHooks(hooks, RUN_PYTHON_HOOK);
    rewriteMcp(mcp, (server) => { server.command = '/bin/sh'; server.args = [...RUN_PYTHON_MCP, ...(Array.isArray(server.args) ? server.args : [])]; });
    return fit;
  }
  if (fit === SHIPPED) return fit;
  rewriteHooks(hooks, python.launcher.map(quote).join(' '));
  /* The interpreter itself, since Antigravity starts the server as a program rather than a shell line. */
  rewriteMcp(mcp, (server) => { server.command = python.executable; });
  fs.writeFileSync(path.join(dir, 'hooks', 'launcher.json'), `${JSON.stringify({ row: python.launcher })}\n`);
  return fit;
}

/* MARKER of the copy in `dir`, or null when the folder is not one Agent Tower put there. */
function markerOf(dir) {
  const m = readJson(path.join(dir, MARKER));
  return m && m.by === 'agent-tower' ? m : null;
}

/* config.json's `enabled` for the plugin: true, false, or null when it has no entry or cannot be read. */
function configEntry(home) {
  const c = readJson(configFile(home));
  const entry = c && c.plugins && typeof c.plugins === 'object' ? c.plugins[PLUGIN] : undefined;
  return entry && typeof entry === 'object' && typeof entry.enabled === 'boolean' ? entry.enabled : null;
}

const disabledIn = (dir) => (readJson(path.join(dir, 'plugin.json')) || {}).disabled === true;
const loadedIn = (home) => {
  const dir = pluginDir(home);
  if (!fs.existsSync(path.join(dir, 'plugin.json'))) return false;
  const entry = configEntry(home);
  return entry !== null ? entry : !disabledIn(dir);
};

/* Writes plugin.json in `dir` with `disabled` true, or without it. */
function setDisabled(dir, disabled) {
  const file = path.join(dir, 'plugin.json');
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (disabled) m.disabled = true; else delete m.disabled;
  writeAtomic(file, `${JSON.stringify(m, null, 2)}\n`);
}

/* Builds the copy beside `dir` and puts it in place of whatever was there with two renames. */
function stage(dir, { source, python, platform, others, disabled, marker }) {
  const tag = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${dir}.${tag}.new`, aside = `${dir}.${tag}.old`;
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try {
    fs.cpSync(source, next, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
    fitCopy(next, python, { platform, othersHavePython: others });
    setDisabled(next, disabled);
    fs.writeFileSync(path.join(next, MARKER), `${JSON.stringify(marker)}\n`);
    let moved = false;
    try { fs.renameSync(dir, aside); moved = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { fs.renameSync(next, dir); } catch (e) {
      if (moved) { try { fs.renameSync(aside, dir); } catch (_) { /* left aside */ } }
      throw e;
    }
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    fs.rmSync(aside, { recursive: true, force: true });
  }
}

async function install({ home, source = SOURCE, python = SHIPPED_PYTHON, platform = process.platform, machine = pythons.machineName(), load = 'keep',
  build = ownBuild() } = {}) {
  const dir = pluginDir(home);
  const mine = markerOf(dir);
  if (!mine && fs.existsSync(dir)) return { skipped: 'foreign', path: dir, loaded: loadedIn(home) };
  if (posix(platform) && python !== undefined) pythons.writeRecord(planDir(home), machine, python);
  const others = posix(platform) && pythons.othersHavePython(planDir(home), machine);
  const fit = fitOf(python, { platform, othersHavePython: others });
  const digest = sourceDigest(source);
  const was = mine ? disabledIn(dir) : false;
  const disabled = load === true ? false : load === false ? true : was;
  const version = pluginVersion(source);
  if (mine && mine.digest === digest && mine.fit === fit && was === disabled) {
    return { changed: false, version, path: dir, loaded: loadedIn(home), python: fit };
  }
  const by = builtBy(mine);
  const leave = !by || !build ? ''
    : newerBuild(by, build) ? 'newer'
      : load !== true && tied(by, build) && mine.digest !== digest && !sameFolder(by, build.root) && putterRuns(by) ? 'tied' : '';
  if (leave) {
    if (typeof load === 'boolean' && was !== disabled) setDisabled(dir, disabled);
    return { changed: false, [leave]: by, version: mine.version || '', path: dir, loaded: loadedIn(home), python: mine.fit || '' };
  }
  stage(dir, { source, python, platform, others, disabled, marker: { by: 'agent-tower', version, digest, fit, ...(build ? { build: stampOf(build) } : {}) } });
  return { changed: true, version, path: dir, loaded: loadedIn(home), python: fit };
}

function status({ home, source = SOURCE, python, platform = process.platform, machine = pythons.machineName() } = {}) {
  const dir = pluginDir(home);
  const installed = fs.existsSync(dir);
  const mine = installed ? markerOf(dir) : null;
  let why = 'current';
  if (!installed) why = 'not installed';
  else if (!mine) why = 'not ours';
  else if (mine.digest !== sourceDigest(source)) why = 'files differ';
  else if (python !== undefined && mine.fit !== fitOf(python, { platform, othersHavePython: posix(platform) && pythons.othersHavePython(planDir(home), machine) })) why = 'python differs';
  return { installed, ours: !!mine, current: why === 'current', why, loaded: loadedIn(home), configEntry: configEntry(home), version: mine ? mine.version || '' : '' };
}

/* Whether the copy in `home` is Agent Tower's and Antigravity loads it, read from that copy alone: the conversation
   host's copy of the build (src/agent-host/install.js) has none of the plugin's own files, which status() reads. */
function held({ home } = {}) {
  const dir = pluginDir(home);
  const ours = fs.existsSync(dir) && !!markerOf(dir);
  return { ours, loaded: ours && loadedIn(home) };
}

function setLoaded({ home, enabled } = {}) {
  const dir = pluginDir(home);
  if (!fs.existsSync(dir)) return { enabled: !!enabled, skipped: 'not installed' };
  if (!markerOf(dir)) return { enabled: !!enabled, skipped: 'foreign' };
  setDisabled(dir, !enabled);
  return { enabled: !!enabled };
}

function uninstall({ home } = {}) {
  const dir = pluginDir(home);
  const plans = planDir(home);
  if (fs.existsSync(dir) && !markerOf(dir)) return { removed: false, config: 'left', plans };
  const removed = fs.existsSync(dir);
  if (removed) fs.rmSync(dir, { recursive: true, force: true });
  let config = 'none';
  const file = configFile(home);
  if (fs.existsSync(file)) {
    const c = readJson(file);
    if (!c) config = 'unparsed';
    else if (c.plugins && typeof c.plugins === 'object' && Object.prototype.hasOwnProperty.call(c.plugins, PLUGIN)) {
      delete c.plugins[PLUGIN];
      writeAtomic(file, `${JSON.stringify(c, null, 2)}\n`);
      config = 'removed';
    }
  }
  return { removed, config, plans };
}

/* Writes `values` as the hooks' config.json, with `marker` (this editor's global storage folder) among its markers.
   Returns whether it wrote. */
const writeSettings = (home, values, { marker = '' } = {}) => hookSettings.writeHookSettings(planDir(home), values, { marker });
/* The reader's time zone, for the time-zone hook. Returns whether it wrote. */
const writeClientZone = (home, zone) => hookSettings.writeClientZone(planDir(home), zone);

module.exports = {
  PLUGIN, DATA_DIR, SOURCE, MARKER, SHIPPED_PYTHON, RUN_PYTHON_HOOK, RUN_PYTHON_MCP, homeIn, programHome, pluginDir, planDir, configFile,
  pluginVersion, sourceDigest, fitOf, fitCopy, configEntry, install, status, held, setLoaded, uninstall, writeSettings, writeClientZone, builtBy, ownBuild,
};
