// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin in Codex: chat/codex-plugin/agent-work-plan (its hooks, its skills and the work_plan MCP server)
 * installed into a CODEX_HOME as agent-work-plan@agent-tower, checked against what this extension carries, its hooks
 * trusted once the user has said yes, made to follow the token mode, and removed again; and Codex Plus's plugin taken
 * over. Names and paths are in plugin-names.js, the copying of plans in plugin-plans.js.
 *
 * Nothing here touches the editor's API. Every request goes to a `codex app-server` (`server`: anything with
 * request(method, params), and info.codexHome from initialize): the engine's own for a channel (create, below) or one
 * started for the purpose (withAppServer). Codex writes config.toml itself, under its own lock and keeping the rest of
 * the file, and config/read gives it back as Codex reads it, so nothing here edits or parses config.toml. The command
 * line (`codex plugin marketplace add`, `codex plugin add`) registers a plugin the same way, but has no way to write the
 * trust in a hook, whether a plugin loads, or to take out a key, and no list of the hooks; the app-server has all of it.
 *
 * The switch record (src/switch-record.js) decides whose plugin it is. While its codex part is legacy, Codex Plus keeps
 * its own plugin, and install, setLoaded, followTokenMode, copyLegacyPlans, removeLegacy and migrate each return
 * { skipped } without sending a request or writing a file.
 *
 * The marketplace is staged in <home>/.agent-tower/marketplace/codex/, one folder for every editor on the machine, since
 * config.toml is one for all of them; machines that share the home folder share it too, as they share config.toml and
 * Codex's cache. Codex copies the plugin into its cache when it installs it, and keeps the marketplace's path in
 * config.toml.
 *
 * Whether Codex holds the plugin as it is here is a matter of its files, not of its version: the version goes up only at
 * a release. The staged copy carries a digest of the plugin's files and the Python it was fitted to, Codex copies it into
 * its cache with the rest, and installState() compares that with the digest of the files here and the Python found now.
 *
 * Codex runs a plugin's hooks only once the user has trusted them, by hash. hookStatus() says which need it, and
 * trustHooks() writes what Codex's own Trust button writes; it is for a caller holding the user's yes to a dialog that
 * named those hooks.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { hostName } = require('../../agent-host/dirs');
const switchRecord = require('../../switch-record');
const tokenMode = require('../../token-mode');
const hookSettings = require('../../../chat/src/shared/hook-settings');
const runtime = require('../../../chat/src/shared/python-runtime');
const { startAppServer } = require('./app-server');
const names = require('./plugin-names');
const plans = require('./plugin-plans');

const { MARKETPLACE, PLUGIN, PLUGIN_ID, PART, LEGACY, planDir, cacheDir } = names;
const SOURCE = path.join(__dirname, '..', '..', '..', 'chat', 'codex-plugin');
const MANIFEST = path.join('.agents', 'plugins', 'marketplace.json');
/* In the plugin's own folder, which is what Codex copies into its cache. */
const DIGEST_FILE = '.agent-tower-digest';
/* Where the plugin's hooks keep Python's bytecode in the plan directory; the same name as CACHE_DIR in hook_runner.py. */
const PYCACHE = 'pycache';
/* Left beside the plans when the token mode, not the user, stopped Codex from loading the plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* The defaults of the plugin's own settings (its plan_common.py DEFAULTS). */
const SETTING_DEFAULTS = Object.freeze({ offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' });

const msgOf = (e) => String((e && e.message) || e || '');
/* The native realpath, as folders.js has it: on Windows it gives the long name of a folder written with an 8.3 short
   name, which the JavaScript one leaves as it is, so one folder written either way is the same. */
const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
const samePath = (a, b) => !!a && !!b && real(a) === real(b);

/* Why nothing is done for the plugin now: '' unless the switch record still gives Codex's plugin to Codex Plus. */
function gate(agentTowerHome) {
  return switchRecord.isLegacy(PART, { home: agentTowerHome })
    ? 'the switch record still gives the work plan plugin in Codex to Codex Plus (its codex part is legacy)' : '';
}

const pluginVersion = (source = SOURCE) => JSON.parse(fs.readFileSync(path.join(source, PLUGIN, '.codex-plugin', 'plugin.json'), 'utf8')).version;

/** The versions of the plugin in Codex's cache. */
function installedVersions(home) {
  try { return fs.readdirSync(cacheDir(home)).filter((v) => fs.existsSync(path.join(cacheDir(home), v, '.codex-plugin'))); } catch (_) { return []; }
}

/*
 * A digest of the plugin's files as this extension carries them: every file's path and content, in path order, before
 * any fitting to a Python, so that the Python on a machine does not count as a change of the plugin. __pycache__ is left
 * out, as staging leaves it out.
 */
function sourceDigest(source = SOURCE) {
  const root = path.join(source, PLUGIN);
  const files = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '__pycache__' || e.name === DIGEST_FILE) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.isFile()) files.push(r);
    }
  };
  walk(root, '');
  const hash = crypto.createHash('sha256');
  for (const f of files.sort()) hash.update(`${f}\0`).update(fs.readFileSync(path.join(root, ...f.split('/')))).update('\0');
  return hash.digest('hex');
}

/* What the plugin ships as: the name in its own hooks and MCP server, which needs no fitting. */
const SHIPPED = 'python3';
const SHIPPED_PYTHON = Object.freeze({ launcher: Object.freeze([SHIPPED]), executable: SHIPPED, version: '' });

/*
 * What a staged copy was fitted to, written under the digest in DIGEST_FILE. A copy fitted to no Python has no hooks,
 * MCP server or skills, and one fitted to another Python names it, so Codex's copy is current only for the Python found
 * now as well as for the plugin's files.
 */
function fitOf(python) {
  if (!python) return 'no python';
  if (python.launcher.length === 1 && python.launcher[0] === SHIPPED) return SHIPPED;
  return `${python.launcher.join(' ')} -> ${python.executable}`;
}

function digestLines(home, version) {
  try { return fs.readFileSync(path.join(cacheDir(home), version, DIGEST_FILE), 'utf8').trim().split(/\r?\n/); } catch (_) { return []; }
}
const installedDigest = (home, version) => digestLines(home, version)[0] || '';
const installedFit = (home, version) => digestLines(home, version)[1] || '';

/*
 * Whether Codex's cache holds the plugin as it is in `source`. `current` is true only for the same version with the same
 * files, fitted to `python` (what findPython found now, null for none) when one is given; otherwise `why` says what
 * differs: 'not installed', 'other version', 'no digest' (a copy staged by something other than this module), 'files
 * differ' or 'python differs'.
 */
function installState(home, { source = SOURCE, python } = {}) {
  const versions = installedVersions(home);
  const want = pluginVersion(source);
  const digest = sourceDigest(source);
  let why = 'current';
  if (!versions.length) why = 'not installed';
  else if (!versions.includes(want)) why = 'other version';
  else {
    const have = installedDigest(home, want);
    why = !have ? 'no digest' : have !== digest ? 'files differ'
      : python !== undefined && installedFit(home, want) !== fitOf(python) ? 'python differs' : 'current';
  }
  return { current: why === 'current', why, versions, want, digest };
}

/* The plugin tree in `source` is the marketplace this module installs: named agent-tower, and listing the plugin. */
function checkSource(source) {
  const file = path.join(source, MANIFEST);
  let m;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} cannot be read: ${msgOf(e)}`); }
  if (!m || m.name !== MARKETPLACE) throw new Error(`the marketplace in ${file} is named ${JSON.stringify(m && m.name)}, not ${MARKETPLACE}`);
  if (!Array.isArray(m.plugins) || !m.plugins.some((p) => p && p.name === PLUGIN)) throw new Error(`the marketplace in ${file} does not list ${PLUGIN}`);
}

/* A hook command as the plugin ships it; the program is replaced and the rest of the line is left exactly as it was. */
const HOOK_COMMAND = /^python3 (".+")$/;
/* A Windows path cannot contain a double quote. */
const quote = (w) => (/^[\w@%+=:,./\\-]+$/.test(w) ? w : `"${w.replace(/"/g, '')}"`);

/*
 * Rewrites a staged copy of the plugin to use one Python. Returns { state, hooks, launcher }, for the log.
 *
 * With `python3` nothing is written, because that is what the plugin already says, and a rewrite to the same words would
 * change the hashes Codex asks the user to trust.
 *
 * With another Python, the hook commands get the words a person would type for it (`py -3`, `python`): Codex runs a hook
 * command as a line for the conversation's shell, which is sh, bash, zsh or PowerShell, and a bare name runs in all of
 * them where a quoted path does not (PowerShell needs `&` in front of one). The only launcher with no name is a Python
 * this extension downloaded, which is a path and is quoted. The MCP server gets the interpreter's full path, since Codex
 * starts it as a program rather than a shell line, and hooks/launcher.json gets the launcher's words, which the plugin
 * tells the model to type.
 *
 * With no Python the copy keeps no hooks, no MCP server and no skills: hooks that cannot start would put an error in the
 * conversation every turn, and the skills would have the model run a command that cannot start.
 */
function fitHooks(dir, python) {
  const plugin = path.join(dir, PLUGIN);
  const hooksFile = path.join(plugin, 'hooks', 'hooks.json');
  const mcpFile = path.join(plugin, '.mcp.json');
  if (!python) {
    fs.mkdirSync(path.dirname(hooksFile), { recursive: true });
    fs.writeFileSync(hooksFile, JSON.stringify({ hooks: {} }, null, 2) + '\n');
    fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: {} }, null, 2) + '\n');
    fs.rmSync(path.join(plugin, 'skills'), { recursive: true, force: true });
    return { state: 'stripped', hooks: 0, launcher: [] };
  }
  if (python.launcher.length === 1 && python.launcher[0] === SHIPPED) return { state: 'shipped', hooks: hookKeys(dir).length, launcher: [SHIPPED] };
  const program = python.launcher.map(quote).join(' ');
  const config = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
  let fitted = 0;
  const strange = [];
  for (const groups of Object.values(config.hooks || {})) {
    for (const group of groups || []) {
      for (const hook of group.hooks || []) {
        const m = HOOK_COMMAND.exec(hook.command || '');
        if (m) { hook.command = `${program} ${m[1]}`; fitted++; } else strange.push(hook.command || '(no command)');
      }
    }
  }
  /* Loudly, because the alternative is a plugin installed with some hooks still naming a Python that is not there. */
  if (strange.length) throw new Error(`these hook commands are not in the form that can be fitted to another Python: ${strange.join('; ')}`);
  fs.writeFileSync(hooksFile, JSON.stringify(config, null, 2) + '\n');
  if (fs.existsSync(mcpFile)) {
    const mcp = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));
    /* The interpreter itself, so a launcher's own arguments (the -3 of `py -3`) are not for it. */
    for (const server of Object.values(mcp.mcpServers || {})) if (server && server.command === SHIPPED) server.command = python.executable;
    fs.writeFileSync(mcpFile, JSON.stringify(mcp, null, 2) + '\n');
  }
  fs.writeFileSync(path.join(plugin, 'hooks', 'launcher.json'), JSON.stringify({ row: python.launcher }) + '\n');
  return { state: 'fitted', hooks: fitted, launcher: python.launcher };
}

/*
 * Copies the marketplace in `source` to `stage`, fitted to `python` (findPython's answer; null for none), in place of
 * whatever was there. The copy is built beside `stage` and put in its place by two renames, the old copy moved aside and
 * the new one moved in, so that Codex, reading it from another window's install, finds the whole of one or the other,
 * or in the moment between the renames no folder, which fails its copy rather than giving it half of one. Returns the
 * path of the staged marketplace.json.
 */
function stageMarketplace(stage, { source = SOURCE, python = SHIPPED_PYTHON } = {}) {
  checkSource(source);
  const tag = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${stage}.${tag}.new`, aside = `${stage}.${tag}.old`;
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  try {
    fs.cpSync(source, next, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
    fitHooks(next, python);
    fs.writeFileSync(path.join(next, PLUGIN, DIGEST_FILE), `${sourceDigest(source)}\n${fitOf(python)}\n`);
    let moved = false;
    try { fs.renameSync(stage, aside); moved = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { fs.renameSync(next, stage); } catch (e) {
      if (moved) { try { fs.renameSync(aside, stage); } catch (_) { /* left aside */ } }
      throw e;
    }
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    fs.rmSync(aside, { recursive: true, force: true });
  }
  return path.join(stage, MANIFEST);
}

/*
 * One install at a time per staging folder, across the editor's windows and the machines sharing the folder: another
 * window's staging would replace the folder Codex is copying from. The lock is a folder beside it, made with mkdir,
 * holding OWNER, { pid, host, at }: its taker's process id and machine (src/agent-host/dirs.js hostName()). One taken
 * on this machine by a process that has exited is taken over at once; one taken on another machine, or by an earlier
 * build that wrote no machine, is judged by its age alone, since a process id says nothing off the machine that gave it.
 * Any lock older than STAGE_LOCK_STALE_MS is taken over whatever it holds, since an install is bounded by the
 * app-server's timeout and the id may belong to another process by then.
 */
const STAGE_LOCK_STALE_MS = 120000;
const STAGE_LOCK_WAIT_MS = 130000;
const STAGE_LOCK_POLL_MS = 200;
const OWNER = 'owner.json';
function holderGone(lock) {
  let owner = null;
  try { owner = JSON.parse(fs.readFileSync(path.join(lock, OWNER), 'utf8')); } catch (_) { return false; }
  const pid = owner && Number(owner.pid);
  if (!owner || owner.host !== hostName() || !Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try { process.kill(pid, 0); return false; } catch (e) { return !!e && e.code === 'ESRCH'; }
}
/* opts.waitMs, for the checks: how long to wait for another holder, in place of STAGE_LOCK_WAIT_MS. */
async function stageLock(stage, { waitMs = STAGE_LOCK_WAIT_MS } = {}) {
  const lock = `${stage}.lock`;
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  const until = Date.now() + waitMs;
  const drop = () => { try { fs.rmSync(lock, { recursive: true, force: true }); } catch (_) { /* taken by another */ } };
  for (;;) {
    try {
      fs.mkdirSync(lock);
      try { fs.writeFileSync(path.join(lock, OWNER), JSON.stringify({ pid: process.pid, host: hostName(), at: Date.now() })); } catch (_) { /* held by age alone */ }
      return drop;
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
    }
    let stale = false;
    try { stale = Date.now() - fs.statSync(lock).mtimeMs > STAGE_LOCK_STALE_MS || holderGone(lock); } catch (_) { continue; }
    if (stale) { drop(); continue; }
    if (Date.now() > until) throw new Error(`another window has been installing the work plan plugin from ${stage} for too long; try again`);
    await new Promise((r) => setTimeout(r, STAGE_LOCK_POLL_MS));
  }
}

/* The keys Codex files a plugin's hooks under: <plugin id>:hooks/hooks.json:<event in snake case>:<group>:<handler>. */
function hookKeys(source = SOURCE, id = PLUGIN_ID) {
  const file = path.join(source, PLUGIN, 'hooks', 'hooks.json');
  let hooks;
  try { hooks = JSON.parse(fs.readFileSync(file, 'utf8')).hooks || {}; } catch (_) { return []; }
  const snake = (e) => e.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  const out = [];
  for (const [event, groups] of Object.entries(hooks)) {
    (groups || []).forEach((g, gi) => ((g && g.hooks) || []).forEach((_, hi) => out.push(`${id}:hooks/hooks.json:${snake(event)}:${gi}:${hi}`)));
  }
  return out;
}

/*
 * config.toml as Codex reads it, through config/read: { marketplaces, plugins, hookState, compactLimit }, each table an
 * object ({} when absent). compactLimit is model_auto_compact_token_limit, 0 when unset.
 */
async function readConfig(server) {
  const r = await server.request('config/read', { includeLayers: false });
  const c = (r && r.config) || {};
  const table = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const limit = c.model_auto_compact_token_limit;
  return { marketplaces: table(c.marketplaces), plugins: table(c.plugins), hookState: table(c.hooks && c.hooks.state),
    compactLimit: Number.isInteger(limit) && limit > 0 ? limit : 0 };
}

/*
 * Whether Codex is set to load plugin `id`: 'loaded', 'not loaded', or 'no entry' for one it has never been told about.
 * Codex writes `enabled` when it installs a plugin, and a plugin it knows of and has not been told to skip is one it
 * loads.
 */
function loadStateOf(config, id = PLUGIN_ID) {
  const entry = config.plugins[id];
  if (entry === undefined || entry === null) return 'no entry';
  return entry && entry.enabled === false ? 'not loaded' : 'loaded';
}

async function writeConfig(server, edits) {
  if (!edits.length) return null;
  const r = await server.request('config/batchWrite', { edits, filePath: null, expectedVersion: null, reloadUserConfig: true });
  if (r && r.status === 'okOverridden') throw new Error('another layer of Codex\'s configuration overrides these settings, so writing them to config.toml changes nothing');
  return r;
}

const enabledEdits = (enabled) => [{ keyPath: `plugins.${JSON.stringify(PLUGIN_ID)}.enabled`, value: !!enabled, mergeStrategy: 'upsert' }];
const removeEdit = (keyPath) => ({ keyPath, value: null, mergeStrategy: 'replace' });

/* Registers the staged marketplace. Codex refuses a second source under a name it already has, such as a staging folder
   of another build, and the name is then registered again from here. */
async function addMarketplace(server, stage) {
  const add = () => server.request('marketplace/add', { source: stage });
  let added;
  try {
    added = await add();
  } catch (e) {
    if (!/already added from a different source/i.test(msgOf(e))) throw e;
    await server.request('marketplace/remove', { marketplaceName: MARKETPLACE });
    added = await add();
  }
  if (added && added.installedRoot && !samePath(added.installedRoot, stage)) {
    await server.request('marketplace/remove', { marketplaceName: MARKETPLACE });
    added = await add();
  }
  return added;
}

const homeOf = (server, home) => {
  const h = home || (server && server.info && server.info.codexHome) || '';
  if (!h) throw new Error('the app-server did not say which CODEX_HOME it uses');
  return h;
};

/*
 * Installs or upgrades the plugin. `load` decides whether Codex loads it: true (the install command, and the way back
 * after Stop Loading), false, or 'keep', which leaves a plugin set not to be loaded as it was (the install at start-up).
 * It is written after plugin/install, so the outcome does not depend on what Codex's install does with the key. Then
 * config.toml is read back: the marketplace must be registered from `stage`, the plugin listed and loaded as asked, and
 * Codex's cache must hold this copy; otherwise it throws, naming what is wrong.
 * Resolves to { version, stage, python, loaded, home }, or { skipped }.
 */
async function install({ server, home, stage, source = SOURCE, python = SHIPPED_PYTHON, load = true, agentTowerHome } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  const where = homeOf(server, home);
  const into = stage || names.stageDir(agentTowerHome);
  const release = await stageLock(into);
  try {
    const manifest = stageMarketplace(into, { source, python });
    const keepOff = load === false || (load === 'keep' && loadStateOf(await readConfig(server)) === 'not loaded');
    await addMarketplace(server, into);
    await server.request('plugin/install', { marketplacePath: manifest, pluginName: PLUGIN });
    /* Each version is installed at a path of its own and Python names its bytecode folders by script path, so the
       bytecode of earlier versions would pile up; the hooks write it again when they next run. */
    try { fs.rmSync(path.join(planDir(where), PYCACHE), { recursive: true, force: true }); } catch (_) { /* tried again next time */ }
    if (load === true || keepOff) await writeConfig(server, enabledEdits(!keepOff));
    const after = await readConfig(server);
    const wrong = [];
    const m = after.marketplaces[MARKETPLACE];
    if (!m) wrong.push(`config.toml lists no ${MARKETPLACE} marketplace`);
    else if (m.source && !samePath(m.source, into)) wrong.push(`config.toml has the ${MARKETPLACE} marketplace at ${m.source}, not ${into}`);
    const state = loadStateOf(after);
    if (state === 'no entry') wrong.push(`config.toml has no [plugins."${PLUGIN_ID}"]`);
    else if ((state === 'loaded') === keepOff) wrong.push(`config.toml says the plugin is ${state}`);
    const held = installState(where, { source, python });
    if (!held.current) wrong.push(`Codex's cache does not hold this copy of the plugin (${held.why})`);
    if (wrong.length) throw new Error(`installing the work plan plugin into ${where}: ${wrong.join('; ')}`);
    return { version: pluginVersion(source), stage: into, python: fitOf(python), loaded: !keepOff, home: where };
  } finally { release(); }
}

/*
 * Tells Codex to load the plugin or not, leaving it installed, its marketplace registered and its hooks' trust in place,
 * as "Stop Loading the Work Plan Plugin" does. Resolves to { enabled } or { skipped }.
 */
async function setLoaded({ server, enabled, agentTowerHome } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  await writeConfig(server, enabledEdits(enabled));
  return { enabled: !!enabled };
}

/*
 * The plugin follows the token mode. With `unload` (Interface features) Codex is told not to load it and UNLOADED_MARKER
 * is left beside the plans; any other mode that finds the marker calls `load` (by default: load it, installing it from
 * `source` fitted to `python` when it is not there) and removes the marker. The marker tells a plugin the mode stopped
 * from one the user stopped, which is left as it is. It is written first, so a failed write to Codex leaves a marker
 * rather than a plugin nothing will load.
 * Resolves to 'unloaded', 'loaded', 'failed' (`load` resolved to false; the marker stays), 'left', or { skipped }.
 */
async function followTokenMode({ server, home, unload, load, agentTowerHome, source = SOURCE, python = SHIPPED_PYTHON } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  const where = homeOf(server, home);
  const marker = path.join(planDir(where), UNLOADED_MARKER);
  if (unload) {
    if (!installedVersions(where).length || loadStateOf(await readConfig(server)) === 'not loaded') return fs.existsSync(marker) ? 'unloaded' : 'left';
    fs.mkdirSync(planDir(where), { recursive: true });
    fs.writeFileSync(marker, `${new Date().toISOString()}\n`);
    await writeConfig(server, enabledEdits(false));
    return 'unloaded';
  }
  if (!fs.existsSync(marker)) return 'left';
  const loadIt = load || (async () => {
    if (installedVersions(where).length) { await writeConfig(server, enabledEdits(true)); return true; }
    const r = await install({ server, home: where, agentTowerHome, source, python, load: true });
    return !r.skipped;
  });
  if (await loadIt() === false) return 'failed';
  try { fs.unlinkSync(marker); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
  return 'loaded';
}

/* The plugin's hooks as Codex lists them for `cwds` (none: the app-server's own folder), each key once. */
async function listOurHooks(server, cwds) {
  const r = await server.request('hooks/list', { cwds: Array.isArray(cwds) ? cwds : [] });
  const seen = new Set();
  const out = [];
  for (const entry of (r && r.data) || []) {
    for (const h of entry.hooks || []) if (h && h.pluginId === PLUGIN_ID && !seen.has(h.key)) { seen.add(h.key); out.push(h); }
  }
  return out;
}

const NEEDS_REVIEW = new Set(['untrusted', 'modified']);

/** { total, review: [{ key, eventName, command, trustStatus, currentHash, ... }] }: the hooks waiting for the user. */
async function hookStatus({ server, cwds } = {}) {
  const hooks = await listOurHooks(server, cwds);
  return { total: hooks.length, review: hooks.filter((h) => NEEDS_REVIEW.has(h.trustStatus)) };
}

/* Whether two lists of hooks name the same keys with the same hashes, in any order. */
function sameHooks(a, b) {
  const sig = (list) => (Array.isArray(list) ? list : []).map((h) => `${h && h.key}\u0000${h && h.currentHash}`).sort().join('\n');
  return Array.isArray(b) && sig(a) === sig(b);
}

/*
 * Trusts the hooks that need review as Codex's Settings > Hooks page does on Trust: each one's current hash written to
 * hooks.state."<key>".trusted_hash. Only for a caller with the user's yes, and only for what the user was shown: `shown`
 * is that list of { key, currentHash }. When the hooks needing review are no longer exactly those (the plugin was
 * updated, another window trusted some) nothing is written and the new list comes back to be shown again. Resolves to
 * { trusted, changed, review }.
 */
async function trustHooks({ server, cwds, shown } = {}) {
  const review = (await listOurHooks(server, cwds)).filter((h) => NEEDS_REVIEW.has(h.trustStatus));
  if (!sameHooks(review, shown)) return { trusted: 0, changed: true, review };
  if (!review.length) return { trusted: 0, changed: false, review };
  await writeConfig(server, review.map((h) => ({ keyPath: `hooks.state.${JSON.stringify(h.key)}.trusted_hash`, value: h.currentHash,
    mergeStrategy: 'upsert' })));
  return { trusted: review.length, changed: false, review };
}

/*
 * What Codex still holds of Codex Plus's plugin in `home`, read from `config` (readConfig) and the cache: one sentence for
 * each thing, none when it is all gone. The plan directories are not counted: they are left as they are.
 */
function legacyLeft(home, config) {
  const left = [];
  for (const l of LEGACY) {
    const cache = path.dirname(cacheDir(home, l.marketplace));
    if (fs.existsSync(cache)) left.push(`Codex's cache still has ${cache}`);
    if (config.marketplaces[l.marketplace] !== undefined) left.push(`config.toml still lists the ${l.marketplace} marketplace`);
    if (config.plugins[l.id] !== undefined) left.push(`config.toml still has [plugins."${l.id}"]`);
    const keys = Object.keys(config.hookState).filter((k) => k.startsWith(`${l.id}:`));
    if (keys.length) left.push(`config.toml still holds the trust given to ${keys.length} of ${l.id}'s hooks`);
  }
  return left;
}

/*
 * Copies Codex Plus's plans into the plan directory: from its plan directories, from the precopy and from the backups its
 * uninstall made, each conversation's newest (plugin-plans.js mergePlans). The sources are left as they are. Returns
 * mergePlans' result, or { skipped }.
 */
function copyLegacyPlans({ home, agentTowerHome } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  return plans.mergePlans(planDir(home), plans.legacySources(home, agentTowerHome));
}

/*
 * Copies Codex Plus's plans as they are now into the precopy. Its uninstall may delete its plan directory, and the backup
 * it makes first holds the plans without their side files, so the precopy is the only whole copy once it is gone. For
 * the conversation host to run while Codex Plus still keeps its plugin, at start and every ten minutes; it only reads
 * Codex's files. Returns mergePlans' result.
 */
function precopyLegacyPlans({ home, agentTowerHome } = {}) {
  return plans.mergePlans(names.precopyDir(agentTowerHome), plans.liveLegacyDirs(home));
}

/*
 * Takes Codex Plus's plugin out of Codex: the plugin and its marketplace, under both of its names, the trust given to its
 * hooks, any load setting left behind, and its folder in Codex's cache. Its plan directory is not touched here, but Codex
 * may delete a plugin's data directory along with the plugin, so this is not done while a plan there is newer than its
 * copy in Agent Tower's plan directory: it throws, with the conversations as `pending`, and changes nothing.
 * copyLegacyPlans comes first. What Codex refuses because there is nothing of it to remove is no failure; what counts is
 * what is left, which is read back, and anything left makes it throw. Resolves to { removed, said } or { skipped }:
 * `removed` describes what there was, `said` what Codex refused on the way.
 */
async function removeLegacy({ server, home, agentTowerHome } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  const where = homeOf(server, home);
  const pending = plans.pendingIn(planDir(where), plans.liveLegacyDirs(where));
  if (pending.length) {
    throw Object.assign(new Error(`the plans of ${pending.length} conversations in Codex Plus's plan directory are newer than their copies in `
      + `${planDir(where)}, so Codex Plus's plugin was left in Codex; copy the plans first`), { pending });
  }
  const said = [];
  const ask = async (method, params) => { try { await server.request(method, params); } catch (e) { said.push(`${method}: ${msgOf(e)}`); } };
  const before = await readConfig(server);
  const removed = legacyLeft(where, before);
  for (const l of LEGACY) {
    await ask('plugin/uninstall', { pluginId: l.id });
    if (before.marketplaces[l.marketplace] !== undefined) await ask('marketplace/remove', { marketplaceName: l.marketplace });
  }
  const mid = await readConfig(server);
  const edits = [];
  for (const l of LEGACY) {
    if (mid.plugins[l.id] !== undefined) edits.push(removeEdit(`plugins.${JSON.stringify(l.id)}`));
    for (const k of Object.keys(mid.hookState)) if (k.startsWith(`${l.id}:`)) edits.push(removeEdit(`hooks.state.${JSON.stringify(k)}`));
  }
  try { await writeConfig(server, edits); } catch (e) { said.push(`config/batchWrite: ${msgOf(e)}`); }
  for (const l of LEGACY) fs.rmSync(path.dirname(cacheDir(where, l.marketplace)), { recursive: true, force: true });
  const left = legacyLeft(where, await readConfig(server));
  if (left.length) throw new Error(`${left.join('; ')}${said.length ? ` (Codex said: ${said.join('; ')})` : ''}`);
  return { removed, said };
}

/*
 * Whether Codex Plus's plugin was set not to be loaded by the user, rather than by Codex Plus following the Interface
 * token mode (its marker beside its plans). Agent Tower's plugin is installed the same way when it takes over. The
 * plugin under Codex Plus's name decides; the one under its earlier name only when Codex has no entry for the first.
 */
function legacyStoppedByUser(home, config) {
  const l = LEGACY.find((x) => loadStateOf(config, x.id) !== 'no entry');
  return !!l && loadStateOf(config, l.id) === 'not loaded' && !fs.existsSync(path.join(names.dataRoot(home), l.dataDir, UNLOADED_MARKER));
}

/*
 * The take-over in one call, for the conversation host to run inside its transaction, with the switch record's codex
 * part at migrating and its lock held: the plans are copied, Codex Plus's plugin removed, the plans copied again for
 * anything its hooks wrote in between, and Agent Tower's plugin installed, loaded unless Codex Plus's had been stopped by
 * the user (or as `load` says). Running it again finds everything in place and changes nothing. Resolves to
 * { copied: [id], removed, installed } or { skipped }; throws at the first step that fails, which a later run repeats.
 */
async function migrate({ server, home, agentTowerHome, source = SOURCE, python = SHIPPED_PYTHON, load } = {}) {
  const why = gate(agentTowerHome);
  if (why) return { skipped: why };
  const where = homeOf(server, home);
  const off = legacyStoppedByUser(where, await readConfig(server));
  const copied = new Set(copyLegacyPlans({ home: where, agentTowerHome }).copied);
  let removed;
  try {
    removed = await removeLegacy({ server, home: where, agentTowerHome });
  } catch (e) {
    if (!e || !e.pending) throw e;
    for (const id of copyLegacyPlans({ home: where, agentTowerHome }).copied) copied.add(id);
    removed = await removeLegacy({ server, home: where, agentTowerHome });
  }
  for (const id of copyLegacyPlans({ home: where, agentTowerHome }).copied) copied.add(id);
  const installed = await install({ server, home: where, agentTowerHome, source, python, load: load !== undefined ? load : off ? false : 'keep' });
  return { copied: [...copied], removed, installed };
}

/* Beside the copied plans, since nothing else says what the folder is. */
const savedNote = (home) => `These files are work plans from Agent Tower's work plan plugin for Codex, one group of files for
each conversation, named by its thread id.

Agent Tower copied them here before removing the plugin from Codex, which may delete the plugin's data directory with
it. Nothing reads this folder; keep it or delete it.

To use them again, install Agent Tower, then copy these files back into
${planDir(home)}
`;

/*
 * Removes Agent Tower's plugin from Codex: the plugin, its marketplace and the trust given to its hooks. The plans are
 * copied first to <home>/.agent-tower/backup/plans-<stamp>/codex/, and when they cannot be, it throws before anything is
 * removed. Resolves to { kept } (the folder, '' when there were no plans); throws, naming what is left, when Codex keeps
 * any of it.
 */
async function uninstall({ server, home, agentTowerHome, source = SOURCE, stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const where = homeOf(server, home);
  const kept = plans.backupPlans(planDir(where), path.join(names.backupRoot(agentTowerHome), `plans-${stamp}`, 'codex'), savedNote(where));
  const said = [];
  const ask = async (method, params) => { try { await server.request(method, params); } catch (e) { said.push(`${method}: ${msgOf(e)}`); } };
  await ask('plugin/uninstall', { pluginId: PLUGIN_ID });
  const mid = await readConfig(server);
  if (mid.marketplaces[MARKETPLACE] !== undefined) await ask('marketplace/remove', { marketplaceName: MARKETPLACE });
  const keys = new Set([...Object.keys(mid.hookState).filter((k) => k.startsWith(`${PLUGIN_ID}:`))]);
  const edits = [...(mid.plugins[PLUGIN_ID] !== undefined ? [removeEdit(`plugins.${JSON.stringify(PLUGIN_ID)}`)] : []),
    ...[...keys].map((k) => removeEdit(`hooks.state.${JSON.stringify(k)}`))];
  try { await writeConfig(server, edits); } catch (e) { said.push(`config/batchWrite: ${msgOf(e)}`); }
  /* Codex removes the plugin's folder in its cache and leaves the marketplace's, empty. */
  try { fs.rmdirSync(path.dirname(cacheDir(where))); } catch (_) { /* not empty, or not there */ }
  const after = await readConfig(server);
  const left = [];
  if (installedVersions(where).length) left.push(`the plugin is still in Codex's cache (${cacheDir(where)})`);
  if (after.marketplaces[MARKETPLACE] !== undefined) left.push(`config.toml still lists the ${MARKETPLACE} marketplace`);
  if (after.plugins[PLUGIN_ID] !== undefined) left.push(`config.toml still has [plugins."${PLUGIN_ID}"]`);
  if (Object.keys(after.hookState).some((k) => k.startsWith(`${PLUGIN_ID}:`))) left.push('config.toml still holds the trust given to its hooks');
  if (left.length) {
    throw new Error(`${left.join('; ')}${said.length ? ` (Codex said: ${said.join('; ')})` : ''}${kept ? `. The plans were copied to ${kept} first.` : ''}`);
  }
  return { kept };
}

/*
 * The plugin's config.json, read by its hooks at each turn (plan_common.py), from the token mode and Agent Tower's
 * settings. Outside Custom the mode's table decides the three features; in Custom `workPlan`, `conversationBrief` and
 * `timeZone` (each on unless false) do. Interface features turns everything off and sets `unloaded`, and the plugin is
 * then not loaded either (followTokenMode). replyImages is on outside Interface, since the chat page draws the local
 * images a reply links. compactTokenLimit is config.toml's model_auto_compact_token_limit, which the hooks need to know
 * where a compaction comes.
 */
function settingsValues({ mode, workPlan, conversationBrief, timeZone, skillSearch, replyImages, offerMinTurns, offerMinToolCalls,
  quietWhenReplyMatches, compactTokenLimit } = {}) {
  const unloaded = tokenMode.unloadsPlugin(mode);
  const runs = (id, own) => { const by = tokenMode.onIn(mode, id); return by !== null ? by : own !== false; };
  const count = (v, d) => (Number.isInteger(v) && v >= 0 ? v : d);
  return {
    enabled: runs('workPlan', workPlan),
    brief: runs('conversationBrief', conversationBrief),
    tellTimeZone: runs('timeZone', timeZone),
    replyImages: !unloaded && replyImages !== false,
    skillSearch: unloaded ? 'off' : tokenMode.SKILL_SEARCH_VALUES.includes(skillSearch) ? skillSearch : tokenMode.SKILL_SEARCH_DEFAULT,
    unloaded,
    offerMinTurns: count(offerMinTurns, SETTING_DEFAULTS.offerMinTurns),
    offerMinToolCalls: count(offerMinToolCalls, SETTING_DEFAULTS.offerMinToolCalls),
    quietWhenReplyMatches: typeof quietWhenReplyMatches === 'string' ? quietWhenReplyMatches : SETTING_DEFAULTS.quietWhenReplyMatches,
    compactTokenLimit: Number.isInteger(compactTokenLimit) && compactTokenLimit > 0 ? compactTokenLimit : 0,
  };
}

/* Writes `values` as the plugin's config.json, with `marker` (this editor's global storage folder) among its markers
   (shared/host/hook-settings.js). Returns whether it wrote. */
const writeSettings = (home, values, { marker = '' } = {}) => hookSettings.writeHookSettings(planDir(home), values, { marker });
/* The reader's time zone, for the time-zone hook. Returns whether it wrote. */
const writeClientZone = (home, zone) => hookSettings.writeClientZone(planDir(home), zone);

/* The Python the hooks would run with (shared/host/python-runtime.js): one on PATH, else one downloaded. */
function findPython({ storage, find = runtime.findPython } = {}) {
  return find(undefined, runtime.pythons(storage));
}

/* Runs `fn(server)` against an app-server started for it with CODEX_HOME `home`, and stops it afterwards. */
async function withAppServer({ program, args = ['app-server'], env = process.env, home = '' }, fn, opts = {}) {
  const handle = await startAppServer({ program, args, env: home ? { ...env, CODEX_HOME: home } : env },
    { clientInfo: { name: 'agent_tower', title: 'Agent Tower', version: '0' }, ...opts });
  try { return await fn(handle); } finally { await handle.stop(); }
}

/*
 * What the plugin is in `home` now, without changing anything: the switch record's codex part, whether Codex holds this
 * copy (installState, against `python` when given), whether it loads it, whether the token mode unloaded it, what is
 * left of Codex Plus's plugin (and which of its ids config.toml still registers), and how many conversations' plans
 * copyLegacyPlans would copy.
 */
async function status({ server, home, agentTowerHome, source = SOURCE, python } = {}) {
  const where = homeOf(server, home);
  const config = await readConfig(server);
  let installed;
  try { installed = installState(where, { source, python }); } catch (e) { installed = { current: false, why: `no plugin to install (${msgOf(e)})`, versions: installedVersions(where) }; }
  return {
    part: switchRecord.read(PART, { home: agentTowerHome }),
    home: where,
    installed,
    load: loadStateOf(config),
    unloadedByTokenMode: fs.existsSync(path.join(planDir(where), UNLOADED_MARKER)),
    legacy: legacyLeft(where, config),
    /* Codex Plus's plugins config.toml still registers, by id: [] once neither is left there. */
    legacyRegistered: LEGACY.filter((l) => config.plugins[l.id] !== undefined).map((l) => l.id),
    pendingPlans: plans.pendingIn(planDir(where), plans.legacySources(where, agentTowerHome)).length,
  };
}

/*
 * The part of the Codex engine (features.js): the steps above as engine methods, each against the app-server of channel
 * `channel` (the default one when not given) and the CODEX_HOME it runs with. `python` left out is found with
 * findPython; `source` and `stage` left out are this extension's plugin and the Agent Tower folder. ctx.agentTowerHome, for
 * tests, stands for <home>/.agent-tower; ctx.storageDir is where an earlier build may have downloaded a Python.
 */
function create(api) {
  const ctx = api.ctx || {};
  const aph = () => ctx.agentTowerHome || undefined;
  const homeOfChannel = (o) => {
    const ch = api.pick(o && o.channel);
    return names.codexHomeIn({ ...(ctx.env || process.env), ...((ch && ch.env) || {}) }, ctx.home || undefined);
  };
  const on = async (o, fn) => { const s = await api.server(o && o.channel); return fn(s, api.codexHomeOf(s) || homeOfChannel(o)); };
  const pythonOf = async (o) => (o && o.python !== undefined ? o.python : findPython({ storage: ctx.storageDir }));
  const src = (o) => (o && o.source) || SOURCE;
  return {
    engine: {
      pluginStatus: (o = {}) => on(o, (server, home) => status({ server, home, agentTowerHome: aph(), source: src(o), python: o.python })),
      installPlugin: (o = {}) => on(o, async (server, home) => install({ server, home, agentTowerHome: aph(), source: src(o), python: await pythonOf(o),
        load: o.load === undefined ? true : o.load, stage: o.stage })),
      pluginHooks: (o = {}) => on(o, (server) => hookStatus({ server, cwds: o.cwds })),
      trustPluginHooks: (o = {}) => on(o, (server) => trustHooks({ server, cwds: o.cwds, shown: o.shown })),
      setPluginLoaded: (o = {}) => on(o, (server) => setLoaded({ server, enabled: o.enabled, agentTowerHome: aph() })),
      pluginTokenMode: (o = {}) => on(o, async (server, home) => followTokenMode({ server, home, unload: !!o.unload, agentTowerHome: aph(),
        source: src(o), python: o.unload ? SHIPPED_PYTHON : await pythonOf(o) })),
      writePluginSettings: (o = {}) => on(o, async (server, home) => {
        const limit = (await readConfig(server)).compactLimit;
        return writeSettings(home, settingsValues({ ...(o.settings || {}), compactTokenLimit: limit }), { marker: o.marker });
      }),
      writePluginTimeZone: (o = {}) => writeClientZone(homeOfChannel(o), o.zone),
      precopyLegacyPlans: (o = {}) => precopyLegacyPlans({ home: homeOfChannel(o), agentTowerHome: aph() }),
      copyLegacyPlans: (o = {}) => copyLegacyPlans({ home: homeOfChannel(o), agentTowerHome: aph() }),
      removeLegacyPlugin: (o = {}) => on(o, (server, home) => removeLegacy({ server, home, agentTowerHome: aph() })),
      migratePlugin: (o = {}) => on(o, async (server, home) => migrate({ server, home, agentTowerHome: aph(), source: src(o), python: await pythonOf(o),
        load: o.load })),
      uninstallPlugin: (o = {}) => on(o, (server, home) => uninstall({ server, home, agentTowerHome: aph(), source: src(o) })),
      findPluginPython: () => findPython({ storage: ctx.storageDir }),
    },
  };
}

module.exports = {
  create, SOURCE, MANIFEST, DIGEST_FILE, PYCACHE, UNLOADED_MARKER, SHIPPED, SHIPPED_PYTHON, SETTING_DEFAULTS,
  pluginVersion, installedVersions, sourceDigest, fitOf, installedDigest, installedFit, installState, checkSource, fitHooks,
  stageMarketplace, stageLock, hookKeys, readConfig, loadStateOf, install, setLoaded, followTokenMode, hookStatus, trustHooks,
  sameHooks, legacyLeft, copyLegacyPlans, precopyLegacyPlans, removeLegacy, migrate, uninstall, settingsValues, writeSettings,
  writeClientZone, findPython, withAppServer, status, samePath,
};
