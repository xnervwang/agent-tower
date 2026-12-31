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
 *   <home>/plugins/data/agent-work-plan-agent-tower/ the plans, one <conversation id>.json per conversation
 *   <home>/config/config.json                       the user's settings, read here, written only by uninstall()
 *
 * The copy is built beside the plugin's folder and put in its place by two renames, the old copy moved aside and the new
 * one moved in, so that Antigravity reading the folder finds the whole of one or the other. Where the old copy cannot be
 * moved aside because a process holds its folder, as on Windows agy's process of the plugin's MCP server runs in it,
 * the new copy is written over the old one file by file in that folder instead, each file by a rename of its own and
 * MARKER last, so that a copy left half written still counts as another build's and the next install puts it in place
 * (overwrite). A folder of the same name without MARKER is another plugin's: nothing here writes in it, replaces it or
 * removes it.
 *
 * Whether Antigravity loads a plugin is the user's entry in config.json's `plugins` table, { "<folder>": { enabled } },
 * where there is one, and otherwise the plugin's own plugin.json `disabled`. Agent Tower turns its plugin off and on
 * (the token mode) through plugin.json alone, so that the user's choice in config.json always stands; an install keeps
 * the `disabled` the copy it replaces had, unless told to load it or not.
 *
 * The plugin's scripts are Node's. Each hook and the MCP server start them with Agent Tower's Node launcher
 * (src/node-launcher.js), at a path that does not change with VS Code's updates: the plugin's hooks.json and
 * mcp_config.json name `node`, and the copy is fitted to the launcher (fitCopy): a hook runs `<launcher>
 * ./hooks/<script>.js`, on Windows `cmd.exe /d /c call "<launcher>" ./hooks/<script>.js`; the MCP server is the
 * launcher with the script as its argument, on Windows cmd.exe with /d /c call, the launcher and the script, since agy
 * starts a server as a program rather than through a shell and a .cmd runs only in cmd.exe. `call` keeps cmd.exe from
 * taking the quotes off the first and the last word of a line that holds two quoted paths. MARKER records the digest of
 * the plugin's files here, `runtime` "node" and the launcher the copy was fitted to (`fit`), and an install that finds
 * them as they would be, with the same `disabled`, changes nothing.
 *
 * A copy fitted to Python (a MARKER without `runtime`, as the builds before wrote it) is replaced at once, so the
 * conversations agy starts from then on run Node, and its launcher.json and run-python.sh go with it; but a
 * conversation agy started before may still run the copy's Python scripts, so each .py of the old copy that this build's
 * plugin no longer carries is kept in the new one, and MARKER's `legacy` records when and on which machine
 * ({ since, domain }) and the agy processes running then (agy-processes.js list()). Each later install asks whether any
 * of those still runs (settleLegacy): one that does keeps the .py files; the first install that finds none notes it
 * (`none`), and the install after that, finding none again, removes them, with the Python records an earlier build kept
 * in the plans folder (pythons/), and drops `legacy`. An install on another machine sharing the home folder cannot see
 * that machine's processes, and leaves them for one there.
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
 *   install({ home, source, launcher, platform, load, build, agy })
 *            `launcher` is the Node launcher's path (this home's, src/node-launcher.js, by default). `load` true or
 *            false sets whether the copy loads, 'keep' (the default) keeps what the copy had. `build` is the build
 *            installing ({ version, installed, id, root }, this one's by default); `agy` lists agy's processes
 *            (agy-processes.js, for tests). Resolves to { changed, version, path, loaded, launcher, fromPython?,
 *            legacy? } (`launcher` is what the copy was fitted to, `fromPython` true when it replaced a copy fitted to
 *            Python, `legacy` 'kept' or 'removed' for the Python files left for old conversations, `inPlace` true when the
 *            old copy's folder could not be moved aside and the copy was written over it there), or to
 *            { skipped: 'foreign', path, loaded } for another plugin's folder of the same name. When the copy in place
 *            is left as above, it resolves to { changed: false, newer, ... } or { changed: false, tied, ... }, `newer`
 *            or `tied` the build MARKER names; `load` true or false still sets whether that copy loads.
 *   status({ home, source, launcher })
 *            { installed, ours, current, why, loaded, configEntry, version }: `configEntry` is config.json's `enabled`
 *            for the plugin, null without one; `why` is 'current', 'not installed', 'not ours', 'files differ' (a copy
 *            fitted to Python too) or 'launcher differs' (that last only when `launcher` is given).
 *   held({ home })
 *            { ours, loaded }, as status() gives them, without reading this build's files of the plugin; `loaded`
 *            false too while REVIEW_MARKER is in the plans folder.
 *   awaitingReview(home), setAwaitingReview(home, info)
 *            REVIEW_MARKER, which a window leaves in the plans folder while agy reports Agent Tower's copy off though
 *            neither Agent Tower nor config.json turned it off: from agy 1.6.2 on, agy keeps a plugin with hooks off
 *            until the user reviews its hooks (Antigravity's CLI changelog, 1.6.2), and nothing here can see how agy
 *            records that review. awaitingReview() gives what it records ({ since, version }) or null;
 *            setAwaitingReview() writes `info`, or removes it for null, and returns whether that changed anything.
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
const nodeLauncher = require('../../node-launcher');
const agyProcesses = require('./agy-processes');
const { writeAtomic, renameOver } = require('../../files');
/* Which of two builds of Agent Tower is newer, as for the other agents' copies of the plugin. */
const { buildOrder, newerBuild } = require('../../build-order');
/* When a process started, to tell the one that put a copy in place from a later process given its pid. */
const procStart = require('../../supervisors/proc-start');

const PLUGIN = 'agent-work-plan';
const DATA_DIR = 'agent-work-plan-agent-tower';
const SOURCE = path.join(__dirname, '..', '..', '..', 'chat', 'antigravity-plugin', PLUGIN);
const MARKER = '.agent-tower-plugin.json';
const REVIEW_MARKER = 'awaiting-review-in-agy.json';
/* The program the plugin's own hooks.json and mcp_config.json name, which fitCopy() puts the launcher in place of. */
const SHIPPED = 'node';
const RUNTIME = 'node';
/* What a rename of a folder a process holds fails with on Windows: the folder is in use, or access to it is denied. */
const IN_USE = new Set(['EBUSY', 'EPERM', 'EACCES']);
const HOOK_COMMAND = /^node (\S.*)$/;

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
/* A word for sh: bare when it needs no quoting, else in single quotes (shlex.quote). */
const shQuote = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\"'\"'")}'`);
/* The start of a hook command that runs `launcher` on `platform`, before the script and its arguments. A Windows path
   cannot contain a double quote. */
const hookProgram = (launcher, platform) => (posix(platform) ? shQuote(launcher) : `cmd.exe /d /c call "${String(launcher).replace(/"/g, '')}"`);

const readJson = (file) => {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; }
};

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

/* What a copy fitted to `launcher` is fitted to, as MARKER records it: the launcher's path. */
const fitOf = (launcher) => String(launcher);

/* Gives each command of hooks.json `file` the program `program` in place of node. */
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
  /* Loudly, because the alternative is a plugin installed with some hooks still naming a program that is not there. */
  if (strange.length) throw new Error(`these hook commands are not in the form that can be fitted to the Node launcher: ${strange.join('; ')}`);
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

function rewriteMcp(file, fit) {
  const mcp = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const server of Object.values(mcp.mcpServers || {})) if (server && server.command === SHIPPED) fit(server);
  fs.writeFileSync(file, `${JSON.stringify(mcp, null, 2)}\n`);
}

/* Fits the copy of the plugin in `dir`, in place, to the Node launcher `launcher` on `platform`; returns what it was
   fitted to. */
function fitCopy(dir, launcher, { platform = process.platform } = {}) {
  rewriteHooks(path.join(dir, 'hooks.json'), hookProgram(launcher, platform));
  rewriteMcp(path.join(dir, 'mcp_config.json'), (server) => {
    const args = Array.isArray(server.args) ? server.args : [];
    if (posix(platform)) { server.command = String(launcher); server.args = args; } else { server.command = 'cmd.exe'; server.args = ['/d', '/c', 'call', String(launcher), ...args]; }
  });
  return fitOf(launcher);
}

/* The .py files of the copy in `dir` that the plugin in `source` does not carry. */
function legacyPy(dir, source) {
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'hooks')); } catch (_) { return []; }
  return names.filter((n) => n.endsWith('.py') && !fs.existsSync(path.join(source, 'hooks', n))).sort();
}

/* Writes MARKER `m` in `dir`. */
const writeMarker = (dir, m) => writeAtomic(path.join(dir, MARKER), `${JSON.stringify(m)}\n`);

/* Whether a conversation agy started before the copy moved to Node may still run, by MARKER's `legacy` `l`: one of the
   agy processes it names still runs; or it could not list them, and an agy runs now; or it was written on another
   machine, whose processes cannot be seen from here. */
function oldSessionsRun(l, agy) {
  if (!l.domain || l.domain !== pythons.ownDomain()) return true;
  if (!Array.isArray(l.agy)) { const now = agy.list(); return now === null || now.length > 0; }
  return agy.running(l.agy);
}

/*
 * For the copy in `dir` with MARKER `m`: while conversations agy started before the copy moved to Node may still run,
 * keeps the Python files left for them; once two installs in a row have found none (this one and the one before),
 * removes those files and the Python records in `plans`, and drops `legacy` from MARKER. Returns null when MARKER has no
 * `legacy`, 'kept' or 'removed'.
 */
function settleLegacy(dir, m, { source, plans, agy }) {
  const l = m && m.legacy && typeof m.legacy === 'object' ? m.legacy : null;
  if (!l) return null;
  if (oldSessionsRun(l, agy)) {
    if (l.none) writeMarker(dir, { ...m, legacy: { ...l, none: 0 } });
    return 'kept';
  }
  if (!l.none) {
    writeMarker(dir, { ...m, legacy: { ...l, none: 1 } });
    return 'kept';
  }
  for (const n of legacyPy(dir, source)) fs.rmSync(path.join(dir, 'hooks', n), { force: true });
  fs.rmSync(path.join(dir, 'hooks', '__pycache__'), { recursive: true, force: true });
  fs.rmSync(path.join(plans, pythons.DIR), { recursive: true, force: true });
  const { legacy, ...rest } = m;
  writeMarker(dir, rest);
  return 'removed';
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

/* The files under `dir`, relative to it, with '/' between their parts. */
function filesIn(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesIn(dir, r)); else out.push(r);
  }
  return out;
}

/* Writes the copy built in `next` over the one in `dir`, which cannot be moved aside: each file by a copy beside it
   and a rename onto it, the files and then the folders only the old copy had removed, and MARKER last. A folder of the
   old copy's that cannot be removed, being in use, is left as it is. */
function overwrite(next, dir, tag) {
  const want = filesIn(next);
  const put = (rel) => {
    const to = path.join(dir, ...rel.split('/'));
    const tmp = `${to}.${tag}.tmp`;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    try {
      fs.copyFileSync(path.join(next, ...rel.split('/')), tmp);
      renameOver(tmp, to);
    } finally { fs.rmSync(tmp, { force: true }); }
  };
  for (const rel of want) if (rel !== MARKER) put(rel);
  const keep = new Set(want);
  for (const rel of filesIn(dir)) if (!keep.has(rel)) fs.rmSync(path.join(dir, ...rel.split('/')), { force: true });
  const folders = (base, rel = '') => fs.readdirSync(path.join(base, rel), { withFileTypes: true }).filter((e) => e.isDirectory())
    .flatMap((e) => { const r = rel ? `${rel}/${e.name}` : e.name; return [...folders(base, r), r]; });
  const wanted = new Set(folders(next));
  for (const rel of folders(dir)) {
    if (wanted.has(rel)) continue;
    try { fs.rmdirSync(path.join(dir, ...rel.split('/'))); } catch (_) { /* not empty or in use: left */ }
  }
  put(MARKER);
}

/* Builds the copy beside `dir` and puts it in place of whatever was there with two renames, or over it in place when
   its folder cannot be moved aside (overwrite()); the .py files `keep` names come from the copy there. Returns whether
   it went in place. */
function stage(dir, { source, launcher, platform, disabled, marker, keep = [] }) {
  const tag = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${dir}.${tag}.new`, aside = `${dir}.${tag}.old`;
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try {
    fs.cpSync(source, next, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
    for (const n of keep) fs.copyFileSync(path.join(dir, 'hooks', n), path.join(next, 'hooks', n));
    fitCopy(next, launcher, { platform });
    setDisabled(next, disabled);
    fs.writeFileSync(path.join(next, MARKER), `${JSON.stringify(marker)}\n`);
    let moved = false;
    try { renameOver(dir, aside); moved = true; } catch (e) {
      if (e && IN_USE.has(e.code) && fs.existsSync(path.join(dir, MARKER))) { overwrite(next, dir, tag); return true; }
      if (!e || e.code !== 'ENOENT') throw e;
    }
    try { renameOver(next, dir); } catch (e) {
      if (moved) { try { renameOver(aside, dir); } catch (_) { /* left aside */ } }
      throw e;
    }
    return false;
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    fs.rmSync(aside, { recursive: true, force: true });
  }
}

async function install({ home, source = SOURCE, launcher, platform = process.platform, load = 'keep', build = ownBuild(), agy = agyProcesses } = {}) {
  const dir = pluginDir(home);
  const mine = markerOf(dir);
  if (!mine && fs.existsSync(dir)) return { skipped: 'foreign', path: dir, loaded: loadedIn(home) };
  const fit = fitOf(launcher || nodeLauncher.launcherPath({ platform }));
  const digest = sourceDigest(source);
  const was = mine ? disabledIn(dir) : false;
  const disabled = load === true ? false : load === false ? true : was;
  const version = pluginVersion(source);
  const python = !!mine && mine.runtime !== RUNTIME;
  if (mine && !python && mine.digest === digest && mine.fit === fit && was === disabled) {
    const legacy = settleLegacy(dir, mine, { source, plans: planDir(home), agy });
    return { changed: false, version, path: dir, loaded: loadedIn(home), launcher: fit, ...(legacy ? { legacy } : {}) };
  }
  const by = builtBy(mine);
  const leave = !by || !build ? ''
    : newerBuild(by, build) ? 'newer'
      : load !== true && tied(by, build) && mine.digest !== digest && !sameFolder(by, build.root) && putterRuns(by) ? 'tied' : '';
  if (leave) {
    if (typeof load === 'boolean' && was !== disabled) setDisabled(dir, disabled);
    return { changed: false, [leave]: by, version: mine.version || '', path: dir, loaded: loadedIn(home), launcher: mine.fit || '' };
  }
  /* Moving from Python records the agy processes running now; a copy already on Node keeps the record it has. */
  const legacy = python ? { since: Date.now(), domain: pythons.ownDomain(), agy: agy.list(), none: 0 }
    : mine && mine.legacy && typeof mine.legacy === 'object' ? mine.legacy : null;
  const inPlace = stage(dir, { source, launcher: fit, platform, disabled, keep: legacy ? legacyPy(dir, source) : [],
    marker: { by: 'agent-tower', version, digest, runtime: RUNTIME, fit, ...(legacy ? { legacy } : {}), ...(build ? { build: stampOf(build) } : {}) } });
  /* The install that moves from Python asks next time; one that replaces a copy already on Node asks now, as any other. */
  const settled = !python && legacy ? settleLegacy(dir, markerOf(dir), { source, plans: planDir(home), agy }) : null;
  return { changed: true, version, path: dir, loaded: loadedIn(home), launcher: fit, ...(python ? { fromPython: true, legacy: 'kept' } : {}),
    ...(settled ? { legacy: settled } : {}), ...(inPlace ? { inPlace: true } : {}) };
}

function status({ home, source = SOURCE, launcher } = {}) {
  const dir = pluginDir(home);
  const installed = fs.existsSync(dir);
  const mine = installed ? markerOf(dir) : null;
  let why = 'current';
  if (!installed) why = 'not installed';
  else if (!mine) why = 'not ours';
  else if (mine.runtime !== RUNTIME || mine.digest !== sourceDigest(source)) why = 'files differ';
  else if (launcher !== undefined && mine.fit !== fitOf(launcher)) why = 'launcher differs';
  return { installed, ours: !!mine, current: why === 'current', why, loaded: loadedIn(home), configEntry: configEntry(home), version: mine ? mine.version || '' : '' };
}

/* Whether the copy in `home` is Agent Tower's and Antigravity loads it, read from that copy alone: the conversation
   host's copy of the build (src/agent-host/install.js) has none of the plugin's own files, which status() reads. */
function held({ home } = {}) {
  const dir = pluginDir(home);
  const ours = fs.existsSync(dir) && !!markerOf(dir);
  return { ours, loaded: ours && loadedIn(home) && !awaitingReview(home) };
}

function awaitingReview(home) {
  const m = readJson(path.join(planDir(home), REVIEW_MARKER));
  return m ? { since: Number(m.since) || 0, version: typeof m.version === 'string' ? m.version : '' } : null;
}
function setAwaitingReview(home, info) {
  const file = path.join(planDir(home), REVIEW_MARKER);
  if (!info) {
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file, { force: true });
    return true;
  }
  if (awaitingReview(home)) return false;
  fs.mkdirSync(planDir(home), { recursive: true });
  writeAtomic(file, `${JSON.stringify({ since: Number(info.since) || Date.now(), version: String(info.version || '') })}\n`);
  return true;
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
  PLUGIN, DATA_DIR, SOURCE, MARKER, REVIEW_MARKER, RUNTIME, homeIn, programHome, pluginDir, planDir, configFile, pluginVersion, sourceDigest, fitOf, fitCopy,
  legacyPy, settleLegacy, configEntry, install, status, held, awaitingReview, setAwaitingReview, setLoaded, uninstall, writeSettings, writeClientZone,
  builtBy, ownBuild,
};
