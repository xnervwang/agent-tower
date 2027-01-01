// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin in Codex: chat/codex-plugin/agent-work-plan (its hooks, its skills and the work_plan MCP server)
 * installed into a CODEX_HOME as agent-work-plan@agent-tower, checked against what this extension carries, its hooks
 * trusted once the user has said yes, made to follow the token mode, and removed again. Names and paths are in
 * plugin-names.js, the copying of plans in plugin-plans.js.
 *
 * Nothing here touches the editor's API. Every request goes to a `codex app-server` (`server`: anything with
 * request(method, params), and info.codexHome from initialize): the engine's own for a channel (create, below) or one
 * started for the purpose (withAppServer). Codex writes config.toml itself, under its own lock and keeping the rest of
 * the file, and config/read gives it back as Codex reads it, so nothing here edits or parses config.toml. The command
 * line (`codex plugin marketplace add`, `codex plugin add`) registers a plugin the same way, but has no way to write the
 * trust in a hook, whether a plugin loads, or to take out a key, and no list of the hooks; the app-server has all of it.
 *
 * The same plugin can be in Codex from another marketplace, agent-work-plan@<marketplace>, with the same hooks
 * (otherCopies). This copy is installed and loaded whatever else Codex loads; status() names the others, so that the
 * window can say a conversation runs both copies' hooks. A copy no installed extension keeps any more, which an
 * uninstalled extension left registered, has its registration taken out (plugin-strays.js, the engine's
 * dropStrayPlugins), as has one of an extension Agent Tower replaces (src/old-extensions.js), whether or not that
 * extension is still installed. The plans of such a copy move into this copy's data directory, then and, for one set
 * not to be loaded, at each install (plugin-strays.js takeOverPlans); the first install keeps this copy from loading
 * when the user had Codex stop loading another copy.
 *
 * Plans can also be left where no registration points to them: an uninstall copies them into
 * <CODEX_HOME>/agent-work-plan-plans-<time>/ before it removes its plugin, this extension's own as well as that of the
 * extension it replaces, and the copy that extension installed under an earlier name can leave its data directory with
 * nothing registering it. Once this copy is installed, or found installed, those plans come into its plan directory
 * (takeLeftPlans).
 *
 * The marketplace is staged in <home>/.agent-tower/marketplace/codex/, one folder for every editor on the machine, since
 * config.toml is one for all of them; machines that share the home folder share it too, as they share config.toml and
 * Codex's cache. Codex copies the plugin into its cache when it installs it, and keeps the marketplace's path in
 * config.toml.
 *
 * Whether Codex holds the plugin as it is here is a matter of its files, not of its version: the version goes up only at
 * a release. The staged copy carries a digest of the plugin's files and what it was fitted to, Codex copies it into its
 * cache with the rest, and installState() compares that with the digest of the files here and the launcher here.
 *
 * The build of Agent Tower that staged the marketplace is recorded next to it (STAGED_BY), with the digest of the
 * plugin it staged, the process that staged it and the build id of its package (src/build-id.js), which tells apart two
 * packages of one version in the log and Show Status and plays no part in which build is newer; a record without an id,
 * as builds before it wrote, is read as before. As on the Claude Code side, an install by an older build leaves a
 * newer build's copy in place, so that windows running two builds do not keep replacing each other's copy. Two builds
 * that cannot be put in order (build-order.js: the same version with no install time to compare) leave each other's
 * copy in place too, for as long as the process that staged it runs. Builds older than this record replace any copy
 * that is not theirs; the window's side (chat/src/host/codex-work-plan.js) backs off from such a build instead of
 * replacing its copy in turn.
 *
 * Every hook and the MCP server run the Node form of their script (<script>.js beside <script>.py) through Agent Tower's
 * Node launcher, <home>/.agent-tower/bin/run-node (run-node.cmd on Windows, src/node-launcher.js), which each window
 * writes at its start and which runs the script with the Node of the machine it runs on. Machines sharing the home folder
 * share the launcher as they share Codex's copy, so the copy is the same whichever machine stages it, and names no
 * machine's program. The Python each machine found is still kept in a file of that machine's in pythons/ of the plugin's
 * data directory (chat/src/claude-workplan/pythons.js): hooks/run-python.sh of an earlier copy reads it for the
 * conversations that started with that copy, and it tells which machines share this CODEX_HOME (plugin-strays.js
 * machinesOf). Nothing is written into Codex's copy: the hash Codex asks the user to trust covers every file of it.
 *
 * Codex runs a plugin's hooks only once the user has trusted them, by hash. hookStatus() says which need it, and
 * trustHooks() writes what Codex's own Trust button writes; it is for a caller holding the user's yes to a dialog that
 * named those hooks. Codex keeps one hash for each hook, so a trust given to another build's copy is lost each time a
 * window puts its own copy back, and the windows of two builds would trust in turn: a build trusts the hooks only
 * while Codex holds its own copy (hookStatus's `ours`).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { hostName } = require('../../agent-host/dirs');
const tokenMode = require('../../token-mode');
const hookSettings = require('../../../chat/src/shared/hook-settings');
const { skillsConfigOf } = require('./codex-config');
const runtime = require('../../../chat/src/shared/python-runtime');
/* Each machine's Python, in a file of its own (for Codex, in the plugin's data directory). */
const pythons = require('../../../chat/src/claude-workplan/pythons');
const { startAppServer } = require('./app-server');
/* The launcher every hook and the MCP server start their script with. */
const nodeLauncher = require('../../node-launcher');
const names = require('./plugin-names');
const plans = require('./plugin-plans');
/* The other copies of the plugin no installed extension keeps, and taking out their registration. */
const strayCopies = require('./plugin-strays');
/* The plugin's Python files, kept in what is staged until no codex program that may run them is left. */
const oldPython = require('./plugin-python');
/* Which of two builds of Agent Tower is newer, as for the Claude Code plugin's copy, and which package a build is. */
const { buildOrder, newerBuild } = require('../../build-order');
const buildId = require('../../build-id');
/* When a process started, to tell the one that staged a copy from a later process given its pid. */
const procStart = require('../../supervisors/proc-start');
/* The lock on a file every window writes (TOKEN_CHOICE). */
const { withLock, writeLocked, readWhole } = require('../../supervisors/lock');
const { renameOver } = require('../../files');

const { MARKETPLACE, PLUGIN, PLUGIN_ID, planDir, cacheDir } = names;
const SOURCE = path.join(__dirname, '..', '..', '..', 'chat', 'codex-plugin');
const MANIFEST = path.join('.agents', 'plugins', 'marketplace.json');
/* In the plugin's own folder, which is what Codex copies into its cache. */
const DIGEST_FILE = '.agent-tower-digest';
/* In the staged marketplace's folder: the build that staged it, { version, installed, id } (buildAt()), as the Claude
   Code side writes it (chat/src/claude-workplan/index.js STAGED_BY), with { digest, pid, start, domain }: the digest of the plugin staged
   (sourceDigest) and the process that staged it, its start (src/supervisors/proc-start.js) and its pid domain
   (pythons.js ownDomain). It stays out of the plugin's own folder, since Codex hashes that folder to trust the hooks. */
const STAGED_BY = '.staged-by.json';
/* Where the plugin's hooks keep Python's bytecode in the plan directory; the same name as CACHE_DIR in hook_runner.py. */
const PYCACHE = 'pycache';
/* Left beside the plans when the token mode, not the user, stopped Codex from loading the plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* Beside it: the token mode's choice of each editor sharing this CODEX_HOME, which decides whether Codex loads the
   plugin (followTokenMode). { format, clients: { [client]: { mode, unload, at } }, by: { version, installed } }: for each
   editor (vscode.env.machineId) its mode, whether that unloads the plugin and when it was chosen, and the build that
   wrote the file last. At most CHOICE_KEEP editors are kept, the latest choices. */
const TOKEN_CHOICE = 'token-mode-choice.json';
const CHOICE_FORMAT = 1;
const CHOICE_KEEP = 16;
/* The defaults of the plugin's own settings (its plan_common.py DEFAULTS). */
const SETTING_DEFAULTS = Object.freeze({ offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' });

const msgOf = (e) => String((e && e.message) || e || '');
/* The native realpath, as folders.js has it: on Windows it gives the long name of a folder written with an 8.3 short
   name, which the JavaScript one leaves as it is, so one folder written either way is the same. */
const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
const samePath = (a, b) => !!a && !!b && real(a) === real(b);

const pluginVersion = (source = SOURCE) => JSON.parse(fs.readFileSync(path.join(source, PLUGIN, '.codex-plugin', 'plugin.json'), 'utf8')).version;

/** The versions of the plugin in Codex's cache. */
function installedVersions(home) {
  try { return fs.readdirSync(cacheDir(home)).filter((v) => fs.existsSync(path.join(cacheDir(home), v, '.codex-plugin'))); } catch (_) { return []; }
}

/*
 * A digest of the plugin's files as this extension carries them: every file's path and content, in path order, before
 * any fitting to the launcher, so that the launcher's path does not count as a change of the plugin. What staging never
 * takes from here is left out: __pycache__, and the plugin's Python files (plugin-python.js isPython), which a staged
 * copy takes from the copy in Codex's cache it replaces. So whether this extension carries them, and what they hold,
 * makes no difference to whether Codex holds this copy.
 */
function sourceDigest(source = SOURCE) {
  const root = path.join(source, PLUGIN);
  const files = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '__pycache__' || e.name === DIGEST_FILE) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.isFile() && !oldPython.isPython(r)) files.push(r);
    }
  };
  walk(root, '');
  const hash = crypto.createHash('sha256');
  for (const f of files.sort()) hash.update(`${f}\0`).update(fs.readFileSync(path.join(root, ...f.split('/')))).update('\0');
  return hash.digest('hex');
}

/* What the plugin ships as: the program its own hooks and MCP server name, which staging replaces. A Python found here
   (findPython's answer) is still taken for the machine's file in pythons/ (keepRecord); SHIPPED_PYTHON stands for one
   on PATH under that name. */
const SHIPPED = 'python3';
const SHIPPED_PYTHON = Object.freeze({ launcher: Object.freeze([SHIPPED]), executable: SHIPPED, version: '' });
const posix = (platform) => platform !== 'win32';

/* The launcher in the Agent Tower folder `agentTowerHome` names (<home>/.agent-tower by default) for `platform`. */
const launcherFor = ({ agentTowerHome, platform = process.platform } = {}) =>
  path.join(names.agentTowerDir(agentTowerHome), 'bin', platform === 'win32' ? nodeLauncher.CMD_NAME : nodeLauncher.SH_NAME);

/* What a staged copy was fitted to, written under the digest in DIGEST_FILE: the launcher its hooks and MCP server
   name, for `platform` and the Agent Tower folder `agentTowerHome`. The Python found here plays no part. */
function fitOf(python, { platform = process.platform, agentTowerHome } = {}) {
  return `node ${launcherFor({ agentTowerHome, platform })}`;
}

function digestLines(home, version) {
  try { return fs.readFileSync(path.join(cacheDir(home), version, DIGEST_FILE), 'utf8').trim().split(/\r?\n/); } catch (_) { return []; }
}
const installedDigest = (home, version) => digestLines(home, version)[0] || '';
const installedFit = (home, version) => digestLines(home, version)[1] || '';
/* Whether Codex's cache in CODEX_HOME `home` holds the copy staged in `stage`: the digest and fit noted in the staged
   plugin are those of the cached copy of its version. True when the staged copy cannot be read, as then there is
   nothing to install from it. */
function holdsStaged(home, stage) {
  let version, noted;
  try {
    version = pluginVersion(stage);
    noted = fs.readFileSync(path.join(stage, PLUGIN, DIGEST_FILE), 'utf8').trim().split(/\r?\n/);
  } catch (_) { return true; }
  return digestLines(home, version).join('\n') === noted.join('\n');
}

/* Whether machine `machine`'s Python file in CODEX_HOME `home` says what it would for `python`: 'same', 'missing' or
   'other'. The files are in pythons/ of the plugin's data directory (pythons.js takes that directory as the folder
   that holds pythons/). */
function recordState(home, machine, python) {
  let have = null;
  try { have = fs.readFileSync(path.join(planDir(home), pythons.DIR, machine), 'utf8'); } catch (_) { have = null; }
  return have === null ? 'missing' : have === pythons.recordOf(python) ? 'same' : 'other';
}

/* Whether a machine other than `machine` has a Python on record in CODEX_HOME `home`. */
const othersHavePython = (home, machine) => pythons.othersHavePython(planDir(home), machine);

/*
 * Whether Codex's cache holds the plugin as it is in `source`. `current` is true only for the same version with the same
 * files, and, when `python` (what findPython found now, null for none) is given, fitted as fitOf() fits a copy on
 * `platform` for the Agent Tower folder `agentTowerHome`; otherwise `why` says what differs: 'not installed', 'other
 * version', 'no digest' (a copy staged by something other than this module), 'files differ' or 'launcher differs' (a
 * copy whose hooks start another program, as a copy of an earlier build starts Python). With `python` on Linux and
 * macOS, `record` says whether this machine's Python file (named `machine`, pythons.js machineName()) is there for it,
 * as recordState() says; it does not count for `current`.
 */
function installState(home, { source = SOURCE, python, platform = process.platform, machine = pythons.machineName(), agentTowerHome } = {}) {
  const versions = installedVersions(home);
  const want = pluginVersion(source);
  const digest = sourceDigest(source);
  let why = 'current';
  let record;
  if (!versions.length) why = 'not installed';
  else if (!versions.includes(want)) why = 'other version';
  else {
    const have = installedDigest(home, want);
    why = !have ? 'no digest' : have !== digest ? 'files differ'
      : python !== undefined && installedFit(home, want) !== fitOf(python, { platform, agentTowerHome }) ? 'launcher differs' : 'current';
    if (python !== undefined && posix(platform)) record = recordState(home, machine, python);
  }
  return { current: why === 'current', why, versions, want, digest, ...(record ? { record } : {}) };
}

/*
 * Writes this machine's Python file, named `machine`, for `python` (null: this machine has none) in CODEX_HOME `home`,
 * on Linux and macOS; other machines' files no machine rewrote in a month go (pythons.js writeRecord). Returns whether
 * the file changed. Nothing on Windows, or without a `python`.
 */
function keepRecord({ home, python, machine = pythons.machineName(), platform = process.platform } = {}) {
  if (!posix(platform) || python === undefined) return false;
  return pythons.writeRecord(planDir(home), machine, python);
}

/* The plugin tree in `source` is the marketplace this module installs: named agent-tower, and listing the plugin. */
function checkSource(source) {
  const file = path.join(source, MANIFEST);
  let m;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} cannot be read: ${msgOf(e)}`); }
  if (!m || m.name !== MARKETPLACE) throw new Error(`the marketplace in ${file} is named ${JSON.stringify(m && m.name)}, not ${MARKETPLACE}`);
  if (!Array.isArray(m.plugins) || !m.plugins.some((p) => p && p.name === PLUGIN)) throw new Error(`the marketplace in ${file} does not list ${PLUGIN}`);
}

/* A hook command as the plugin ships it: python3, then "${PLUGIN_ROOT}/hooks/<script>.py" and the script's own
   arguments, each in double quotes. Staging puts the launcher in place of python3 and <script>.js in place of
   <script>.py, and leaves the rest of the line exactly as it was. */
const HOOK_COMMAND = /^python3 "\$\{PLUGIN_ROOT\}\/hooks\/([A-Za-z0-9_.-]+)\.py"((?: "[^"]*")*)$/;
/* An MCP server's script as the plugin ships it, from the plugin's folder, where Codex starts the server. */
const MCP_SCRIPT = /^\.\/hooks\/([A-Za-z0-9_.-]+)\.py$/;

/*
 * The launcher `file` as the first word of a hook command on `platform`. Codex runs a hook command as a line for a
 * shell: on Linux and macOS the conversation's shell with -c (or $SHELL -lc), where a path in single quotes is one word.
 * On Windows it is PowerShell's -Command, or cmd.exe /C with the line in quotes where the conversation's shell is
 * cmd.exe or none is known (codex-rs/hooks/src/engine/command_runner.rs build_command). Both run a path of plain
 * characters as it is, and both run a path quoted from its second character on (C"..."), where PowerShell reads a line
 * that starts with a quote as a string and cmd.exe would take the first and last quotes of the line away.
 */
function programWord(file, platform) {
  if (posix(platform)) return /^[A-Za-z0-9_@%+=:,./-]+$/.test(file) ? file : `'${file.replace(/'/g, "'\"'\"'")}'`;
  if (/^[A-Za-z0-9_.:\\/+-]+$/.test(file)) return file;
  return `${file[0]}"${file.slice(1).replace(/"/g, '')}"`;
}

/* Whether the plugin folder `plugin` has the Node form of script `name` beside its Python form. */
const hasNode = (plugin, name) => fs.existsSync(path.join(plugin, 'hooks', `${name}.js`));

/* Gives every hook command of hooks file `file` (in plugin folder `plugin`) the program `program` and the Node form of
   its script. Returns how many there were. */
function rewriteHooks(file, plugin, program) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  let fitted = 0;
  const strange = [];
  const missing = [];
  for (const groups of Object.values(config.hooks || {})) {
    for (const group of groups || []) {
      for (const hook of group.hooks || []) {
        const m = HOOK_COMMAND.exec(hook.command || '');
        if (!m) strange.push(hook.command || '(no command)');
        else if (!hasNode(plugin, m[1])) missing.push(`hooks/${m[1]}.js`);
        else { hook.command = `${program} "\${PLUGIN_ROOT}/hooks/${m[1]}.js"${m[2]}`; fitted++; }
      }
    }
  }
  /* Loudly, because the alternative is a plugin installed with some hooks that cannot start. */
  if (strange.length) throw new Error(`these hook commands are not in the form that can be given the Node launcher: ${strange.join('; ')}`);
  if (missing.length) throw new Error(`the plugin has no Node form of the scripts its hooks start: ${[...new Set(missing)].join(', ')}`);
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  return fitted;
}

/* Gives each MCP server of `file` (.mcp.json, in plugin folder `plugin`) that starts python3 the launcher `launcher` as
   its program and the Node form of its script. */
function rewriteMcp(file, plugin, launcher) {
  if (!fs.existsSync(file)) return;
  const mcp = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [name, server] of Object.entries(mcp.mcpServers || {})) {
    if (!server || server.command !== SHIPPED) continue;
    const args = Array.isArray(server.args) ? server.args : [];
    const m = MCP_SCRIPT.exec(String(args[0] || ''));
    if (!m) throw new Error(`the MCP server ${name} does not start a script of the plugin's hooks folder: ${JSON.stringify(args)}`);
    if (!hasNode(plugin, m[1])) throw new Error(`the plugin has no Node form of the MCP server's script: hooks/${m[1]}.js`);
    server.command = launcher;
    server.args = [`./hooks/${m[1]}.js`, ...args.slice(1)];
  }
  fs.writeFileSync(file, JSON.stringify(mcp, null, 2) + '\n');
}

/*
 * Fits a staged copy of the plugin, in place, to start Node: each hook command and the MCP server start the Node form
 * of their script (<script>.js beside <script>.py) through the launcher in the Agent Tower folder `agentTowerHome`
 * (launcherFor). Returns { state, hooks, launcher }, for the log.
 *
 * The hook commands name the launcher's full path, as programWord() writes it for `platform`. The MCP server's program
 * is the launcher's full path too, with the script after it: Codex starts it as a program in the plugin's folder rather
 * than as a shell line (codex-rs/rmcp-client/src/stdio_server_launcher.rs), and on Windows Rust's process spawning runs
 * a .cmd through cmd.exe itself. `python` (findPython's answer) plays no part: the copy is the same with or without a
 * Python on any machine. A hook or MCP server whose script has no Node form in the plugin stops the fitting.
 */
function fitHooks(dir, python, { platform = process.platform, agentTowerHome } = {}) {
  const plugin = path.join(dir, PLUGIN);
  const launcher = launcherFor({ agentTowerHome, platform });
  const fitted = rewriteHooks(path.join(plugin, 'hooks', 'hooks.json'), plugin, programWord(launcher, platform));
  rewriteMcp(path.join(plugin, '.mcp.json'), plugin, launcher);
  return { state: 'node', hooks: fitted, launcher: [launcher] };
}

/*
 * Copies the marketplace in `source` to `stage`, fitted to start Node through the launcher of `agentTowerHome` on
 * `platform` (fitHooks), in place of whatever was there. The copy is built beside `stage` and put in its place by
 * two renames, the old copy moved aside and the new one moved in, so that Codex, reading it from another window's
 * install, finds the whole of one or the other, or in the moment between the renames no folder, which fails its copy
 * rather than giving it half of one. `build`, when given, is noted in the copy as the build that staged it (STAGED_BY).
 * The plugin's Python files (plugin-python.js isPython) are not taken from `source`: they come from the plugin folder
 * `pythonFrom`, the copy in Codex's cache this one is to replace, for a CODEX_HOME where a codex program that may run
 * them can be left (install, keepsPython), and the copy holds none without it. A file of them that cannot be copied
 * stops the staging, which leaves `stage` as it was.
 * Returns the path of the staged marketplace.json.
 */
function stageMarketplace(stage, { source = SOURCE, python = SHIPPED_PYTHON, platform = process.platform, build, pythonFrom, agentTowerHome } = {}) {
  checkSource(source);
  const tag = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${stage}.${tag}.new`, aside = `${stage}.${tag}.old`;
  const plugin = path.join(source, PLUGIN);
  /* A path outside the plugin's folder is relative to it from '..', which isPython() never takes. */
  const ownPython = (p) => oldPython.isPython(path.relative(plugin, p));
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  try {
    fs.cpSync(source, next, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) && !ownPython(p) });
    if (pythonFrom) oldPython.carry(pythonFrom, path.join(next, PLUGIN));
    fitHooks(next, python, { platform, agentTowerHome });
    fs.writeFileSync(path.join(next, PLUGIN, DIGEST_FILE), `${sourceDigest(source)}\n${fitOf(python, { platform, agentTowerHome })}\n`);
    if (build) fs.writeFileSync(path.join(next, STAGED_BY), `${JSON.stringify(build)}\n`);
    let moved = false;
    try { renameOver(stage, aside); moved = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { renameOver(next, stage); } catch (e) {
      if (moved) { try { renameOver(aside, stage); } catch (_) { /* left aside */ } }
      throw e;
    }
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    fs.rmSync(aside, { recursive: true, force: true });
  }
  return path.join(stage, MANIFEST);
}

/* The build of the extension at `root`: { version, installed } (build-order.js buildOrder) and `id`, its package's
   build id (src/build-id.js; '' for a copy run from its source folder). */
const buildAt = (root) => ({ ...buildOrder(root), id: buildId.id(root) });
/* This build of Agent Tower. */
let ownOrder = null;
const ownBuild = () => ownOrder || (ownOrder = buildAt(path.join(__dirname, '..', '..', '..')));
/* STAGED_BY of the marketplace in `stage` as written, or null when nothing is staged there or the copy was staged by a
   build older than that record. */
function stagedStamp(stage) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(stage, STAGED_BY), 'utf8')); } catch (_) { return null; }
  return v && typeof v === 'object' && typeof v.version === 'string' ? v : null;
}
/* The build recorded in STAGED_BY for the marketplace in `stage` ({ version, installed }, with `id` where the record
   names its package's build id), or null as stagedStamp(). */
function stagedBy(stage) {
  const v = stagedStamp(stage);
  if (!v) return null;
  const at = Number(v.installed);
  return { version: v.version, installed: Number.isFinite(at) && at > 0 ? at : 0, ...(typeof v.id === 'string' && v.id ? { id: v.id } : {}) };
}
/* Whether neither of builds `a` and `b` is newer than the other (build-order.js newerBuild). */
const tied = (a, b) => !!a && !!b && !newerBuild(a, b) && !newerBuild(b, a);
/* Whether the process STAGED_BY `stamp` names may still be running. One of another pid domain (another machine sharing
   the home folder), or a stamp that names no process (the first builds to write STAGED_BY), cannot be checked and
   counts as running. */
function stagerRuns(stamp) {
  const pid = stamp && Number(stamp.pid);
  if (!Number.isInteger(pid) || pid <= 0) return true;
  if (typeof stamp.domain === 'string' && stamp.domain && stamp.domain !== pythons.ownDomain()) return true;
  return procStart.alive(pid, typeof stamp.start === 'string' ? stamp.start : null);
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
 * config.toml as Codex reads it, through config/read: { marketplaces, plugins, hookState, compactLimit, pluginsOff,
 * skillEntries }, each table an object ({} when absent). compactLimit is model_auto_compact_token_limit, 0 when unset.
 * pluginsOff is whether features.plugins is false: Codex then loads no plugins and lists no plugin hooks. skillEntries is
 * the skills.config list ([] when absent).
 */
async function readConfig(server) {
  const r = await server.request('config/read', { includeLayers: false });
  const c = (r && r.config) || {};
  const table = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const limit = c.model_auto_compact_token_limit;
  return { marketplaces: table(c.marketplaces), plugins: table(c.plugins), hookState: table(c.hooks && c.hooks.state),
    compactLimit: Number.isInteger(limit) && limit > 0 ? limit : 0, pluginsOff: table(c.features).plugins === false,
    skillEntries: skillsConfigOf(r) };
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

/* The ids of the other copies of the plugin that config.toml (readConfig) has Codex load, in order: [] when there are
   none. */
function otherCopies(config) {
  return Object.keys(config.plugins).filter((id) => names.isOtherCopy(id) && loadStateOf(config, id) === 'loaded').sort();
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
 * Brings into this copy's plan directory in CODEX_HOME `home` the plans no registration points to, for a caller that
 * has found this copy installed while Codex loads no other: those of the earlier name's copy config.toml (`config`,
 * readConfig) no longer registers and no installed extension keeps (`installed(id)`), moved in as takeOverPlans moves
 * them (plugin-strays.js leftStrays), and the conversations of the copies uninstalls left in CODEX_HOME that this one
 * has not taken yet (plugin-plans.js takeCopies). Each is tried again at the next call when it fails. Returns
 * { moved?, took?, takeError? }: takeOverPlans's answer and takeCopies's, each only when it moved or took something,
 * and what failed.
 */
function takeLeftPlans(home, config, { installed = strayCopies.installedHere, platform = process.platform, now = Date.now() } = {}) {
  const out = {};
  const failed = [];
  try {
    const moved = strayCopies.takeOverPlans(home, strayCopies.leftStrays(home, config, installed), { platform, now });
    if (moved.length) out.moved = moved;
  } catch (e) { failed.push(`moving the plans another copy left: ${msgOf(e)}`); }
  try {
    const took = plans.takeCopies(planDir(home), home, { now });
    if (took.copies.length) out.took = took;
  } catch (e) { failed.push(`taking the plans an uninstall copied out: ${msgOf(e)}`); }
  if (failed.length) out.takeError = failed.join('; ');
  return out;
}

/*
 * Installs or upgrades the plugin. `load` decides whether Codex loads it: true (the install command, and the way back
 * after Stop Loading), false, or 'keep', which leaves a plugin set not to be loaded as it was (the install at start-up).
 * With 'keep', a first install (config.toml has no entry for it) while config.toml sets another copy of the plugin not
 * to be loaded keeps this one from loading too: the user turned the work plan off in that copy, and this one takes its
 * place. Before staging, the plans of the other copies config.toml sets not to be loaded and no installed extension
 * keeps (`installed(id)`, plugin-strays.js offStrays) move into this copy's data directory (takeOverPlans), the links
 * left by earlier moves go once they are old (dropOldLinks), and Codex's cache of the plugin copies that the extensions
 * Agent Tower replaces had installed goes once no codex program can run them (dropOldCaches, not waited for; the
 * window's work-plan pass looks too, chat/src/host/codex-work-plan.js, since it may not start Codex at all). Until no
 * codex program that may run the plugin's Python files is left in this CODEX_HOME (plugin-python.js keepsPython), the
 * copy is staged with those of the copy Codex's cache holds at its version, the one plugin/install replaces, and with
 * none of them after that; once it is installed the wait for that is looked at (lookAtOldPython).
 * It is written after plugin/install, so the outcome does not depend on what Codex's install does with the key, and then
 * those other copies' registration is taken out of config.toml (plugin-strays.js dropOffStrays). Then
 * config.toml is read back: the marketplace must be registered from `stage`, the plugin listed and loaded as asked, and
 * Codex's cache must hold this copy; otherwise it throws, naming what is wrong.
 * Once it is read back as asked, the plans no registration points to come into its plan directory (takeLeftPlans).
 * Resolves to { version, stage, python, loaded, home }, with takeLeftPlans's keys when it took any.
 * `cacheStarts` stands in for codex-starts.js codexStarts in the checks.
 * `python` in the answer is what the copy was fitted to (fitOf), the launcher it starts. On Linux and macOS this
 * machine's Python file, named `machine`, is written first (keepRecord).
 * The staged copy records `build` as the build that staged it (this build by default), with the digest of `source` and
 * this process. When a newer build than `build` staged the copy in place, nothing is staged, Codex's load setting is
 * changed only when `load` is a boolean, and the answer is { newer, version, stage, python, loaded, home }, where
 * `newer` is that newer build. The same goes, with `tied` in place of `newer`, for a copy of other files staged by a
 * build that is neither newer nor older than `build` while the process that staged it runs (stagerRuns); except for the
 * Install command (`load` true), which has the user's word for this build's copy. Either way the staged copy is left as
 * it is, not Codex without it: when Codex's cache does not hold it (holdsStaged), as in a Codex home that build's
 * windows never installed into or one the plugin was removed from since, it is installed as it was staged, and the
 * answer also has `placed` true. Codex's cache must then hold it; otherwise it throws.
 */
async function install({ server, home, stage, source = SOURCE, python = SHIPPED_PYTHON, load = true, agentTowerHome,
  platform = process.platform, machine = pythons.machineName(), installed = strayCopies.installedHere, cacheStarts, build = ownBuild() } = {}) {
  const where = homeOf(server, home);
  const before = await readConfig(server);
  const into = stage || names.stageDir(agentTowerHome);
  const release = await stageLock(into);
  try {
    const staged = stagedBy(into);
    const stamp = stagedStamp(into);
    const digest = sourceDigest(source);
    const leave = newerBuild(staged, build) ? 'newer'
      : load !== true && tied(staged, build) && stamp.digest !== digest && stagerRuns(stamp) ? 'tied' : '';
    const offElsewhere = loadStateOf(before) === 'no entry'
      && Object.keys(before.plugins).some((id) => names.isOtherCopy(id) && loadStateOf(before, id) === 'not loaded');
    if (leave) {
      const placed = !holdsStaged(where, into);
      if (placed) {
        keepRecord({ home: where, python, machine, platform });
        const keepOff = load === false || (load === 'keep' && (offElsewhere || loadStateOf(before) === 'not loaded'));
        await addMarketplace(server, into);
        await server.request('plugin/install', { marketplacePath: path.join(into, MANIFEST), pluginName: PLUGIN });
        if (load === true || keepOff) await writeConfig(server, enabledEdits(!keepOff));
        if (!holdsStaged(where, into)) throw new Error(`installing the work plan plugin into ${where}: Codex's cache does not hold the copy a ${leave === 'newer' ? 'newer' : 'tied'} build staged in ${into}`);
      } else if (typeof load === 'boolean' && (loadStateOf(before) === 'loaded') !== load) await writeConfig(server, enabledEdits(load));
      const version = installedVersions(where)[0] || '';
      return { [leave]: staged, version, stage: into, python: version ? installedFit(where, version) : '', loaded: loadStateOf(await readConfig(server)) === 'loaded', home: where,
        ...(placed ? { placed: true } : {}) };
    }
    try { strayCopies.takeOverPlans(where, strayCopies.offStrays(before, installed), { platform }); strayCopies.dropOldLinks(where, before); } catch (_) { /* tried again at the next install */ }
    strayCopies.dropOldCaches(where, before, { starts: cacheStarts, machine }).catch(() => { /* tried again at the next install */ });
    keepRecord({ home: where, python, machine, platform });
    const by = build ? { ...build, digest, pid: process.pid, start: procStart.startOf(process.pid), domain: pythons.ownDomain() } : build;
    /* Codex puts the copy of a version where the cached copy of that version is, so that one's Python files are those a
       conversation that started with it runs; they are taken before plugin/install replaces it. */
    const pythonFrom = oldPython.keepsPython(where) ? oldPython.cachedCopy(where, pluginVersion(source)) : null;
    const manifest = stageMarketplace(into, { source, python, platform, build: by, pythonFrom, agentTowerHome });
    const keepOff = load === false || (load === 'keep' && (offElsewhere || loadStateOf(await readConfig(server)) === 'not loaded'));
    await addMarketplace(server, into);
    await server.request('plugin/install', { marketplacePath: manifest, pluginName: PLUGIN });
    /* Each version is installed at a path of its own and Python names its bytecode folders by script path, so the
       bytecode of earlier versions would pile up; the hooks write it again when they next run. */
    try { fs.rmSync(path.join(planDir(where), PYCACHE), { recursive: true, force: true }); } catch (_) { /* tried again next time */ }
    if (load === true || keepOff) await writeConfig(server, enabledEdits(!keepOff));
    try { await strayCopies.dropOffStrays({ server, installed, readConfig }); } catch (_) { /* tried again at the next install */ }
    const after = await readConfig(server);
    const wrong = [];
    const m = after.marketplaces[MARKETPLACE];
    if (!m) wrong.push(`config.toml lists no ${MARKETPLACE} marketplace`);
    else if (m.source && !samePath(m.source, into)) wrong.push(`config.toml has the ${MARKETPLACE} marketplace at ${m.source}, not ${into}`);
    const state = loadStateOf(after);
    if (state === 'no entry') wrong.push(`config.toml has no [plugins."${PLUGIN_ID}"]`);
    else if ((state === 'loaded') === keepOff) wrong.push(`config.toml says the plugin is ${state}`);
    const held = installState(where, { source, python, platform, machine, agentTowerHome });
    if (!held.current) wrong.push(`Codex's cache does not hold this copy of the plugin (${held.why})`);
    if (wrong.length) throw new Error(`installing the work plan plugin into ${where}: ${wrong.join('; ')}`);
    oldPython.lookAtOldPython(where, { starts: cacheStarts, machine }).catch(() => { /* again at the next look */ });
    return { version: pluginVersion(source), stage: into, python: installedFit(where, pluginVersion(source)), loaded: !keepOff, home: where,
      ...takeLeftPlans(where, after, { installed, platform }) };
  } finally { release(); }
}

/*
 * Tells Codex to load the plugin or not, leaving it installed, its marketplace registered and its hooks' trust in place,
 * as "Stop Loading the Work Plan Plugin" does. Resolves to { enabled }. It is written for this copy alone, whatever
 * other copies Codex loads. Once the user has stopped it, UNLOADED_MARKER in CODEX_HOME `home` goes: the plugin is then
 * one the user stopped, which no later change of the token mode loads again (followTokenMode).
 */
async function setLoaded({ server, enabled, home } = {}) {
  await writeConfig(server, enabledEdits(enabled));
  if (!enabled && home) { try { fs.unlinkSync(path.join(planDir(home), UNLOADED_MARKER)); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; } }
  return { enabled: !!enabled };
}

/*
 * Which token mode choice decides whether Codex loads the plugin, from TOKEN_CHOICE in CODEX_HOME `home`, for an editor
 * `client` whose mode `mode` unloads it or not (`unload`) and a window of build `build`. With `picked` (the user picked a
 * mode in the window, or ran its Install command) the editor's choice is written as made at `now`; with `chosen` (the
 * window's first look) only when it is not the one on record, since the mode may have been picked before. The file
 * names `build` as its writer when it named an older one. Gives { follow, unload } when the window is to bring Codex
 * in line with the choice: one was made, and its editor's is the latest (one made at the same moment as another
 * editor's different choice is not); else { follow: false, why }. A file a newer build wrote, or one in a newer form,
 * is left to that build.
 */
function tokenChoice(home, { client, mode = '', unload, chosen, picked, build, now = Date.now() }) {
  const file = path.join(planDir(home), TOKEN_CHOICE);
  fs.mkdirSync(planDir(home), { recursive: true });
  return withLock(file, () => {
    const v = readWhole(file);
    const rec = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    if (rec && Number.isFinite(rec.format) && rec.format > CHOICE_FORMAT) return { follow: false, why: 'a later build keeps the choice in a newer form' };
    const by = rec && rec.by && typeof rec.by === 'object' ? rec.by : null;
    if (by && newerBuild(by, build)) return { follow: false, why: `a newer build of Agent Tower (${by.version || 'no version'}) keeps the choice` };
    const clients = {};
    for (const [k, c] of Object.entries((rec && rec.clients && typeof rec.clients === 'object') ? rec.clients : {})) {
      if (c && typeof c === 'object' && Number.isFinite(c.at)) clients[k] = { mode: typeof c.mode === 'string' ? c.mode : '', unload: c.unload === true, at: c.at };
    }
    if (!chosen && !picked) return { follow: false, why: 'no choice was made in this window' };
    const mine = !!unload;
    const fresh = !!picked || !clients[client] || clients[client].unload !== mine || clients[client].mode !== String(mode || '');
    if (fresh || !by || newerBuild(build, by)) {
      if (fresh) clients[client] = { mode: String(mode || ''), unload: mine, at: now };
      const kept = Object.fromEntries(Object.entries(clients).sort((a, b) => b[1].at - a[1].at).slice(0, CHOICE_KEEP));
      writeLocked(file, `${JSON.stringify({ format: CHOICE_FORMAT, clients: kept, by: { version: build.version, installed: build.installed } })}\n`);
    }
    const own = clients[client];
    const later = Object.entries(clients).find(([k, c]) => k !== client && c.unload !== own.unload && c.at >= own.at);
    return later ? { follow: false, why: 'another editor chose its token mode later' } : { follow: true, unload: own.unload };
  });
}

/*
 * The plugin follows the token mode. With `unload` (Interface features) Codex is told not to load it and
 * UNLOADED_MARKER is left beside the plans; any other mode that finds the marker calls `load` (by default: load it,
 * installing it from `source` when Codex does not hold this copy as it would be staged now, so that a copy an earlier
 * build put back while the mode had the plugin unloaded is replaced)
 * and removes the marker. The marker tells a plugin the mode stopped from one the user stopped, which is left as it
 * is. It is written first, so a failed write to Codex leaves a marker rather than a plugin nothing will load.
 *
 * Whether Codex loads the plugin is one setting for every editor sharing the CODEX_HOME, and the editors' modes can
 * differ (two computers on one remote machine, or a window still running with the settings it had when its computer
 * slept). Given the window's editor (`client`) and its mode (`mode`), the latest choice made decides (tokenChoice), and Codex is changed only
 * when a choice is made (`chosen`, `picked`): an editor whose choice was made earlier, or a window that made none,
 * changes nothing, so two windows do not turn the plugin off and on in turn. Without `client` the mode given decides.
 * Resolves to 'unloaded', 'loaded', 'failed' (`load` resolved to false; the marker stays), 'left', or 'held' when a
 * choice made elsewhere, or a newer build, decides.
 */
async function followTokenMode({ server, home, unload, load, agentTowerHome, source = SOURCE, python = SHIPPED_PYTHON, platform = process.platform,
  machine = pythons.machineName(), build, client, mode, chosen = false, picked = false, now } = {}) {
  const where = homeOf(server, home);
  if (client) {
    const d = tokenChoice(where, { client: String(client), mode, unload, chosen, picked, build: build || ownBuild(), now });
    if (!d.follow) return chosen || picked ? 'held' : 'left';
  }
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
    let held = false;
    /* Where this extension's plugin tree is not at hand, Codex's copy is loaded as it is. */
    try { held = installedVersions(where).length > 0 && installState(where, { source, python, platform, machine, agentTowerHome }).current; } catch (_) { held = installedVersions(where).length > 0; }
    if (held) { await writeConfig(server, enabledEdits(true)); return true; }
    const r = await install({ server, home: where, agentTowerHome, source, python, load: true, platform, machine, build });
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

/* Whether Codex's cache in CODEX_HOME `home` holds the plugin with the files of `source` (installState, whatever launcher
   it was fitted to); true when it cannot be told, as without `home`. */
function holdsOwn(home, source) {
  if (!home) return true;
  try { return installState(home, { source }).current; } catch (_) { return true; }
}

/**
 * { total, review: [{ key, eventName, command, trustStatus, currentHash, ... }], ours }: the hooks waiting for the user,
 * and, given CODEX_HOME `home`, whether the copy Codex holds is this build's (`source`), so that this build may trust
 * them.
 */
async function hookStatus({ server, cwds, home, source = SOURCE } = {}) {
  const hooks = await listOurHooks(server, cwds);
  return { total: hooks.length, review: hooks.filter((h) => NEEDS_REVIEW.has(h.trustStatus)), ours: holdsOwn(home, source) };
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
 * updated, another window trusted some) nothing is written and the new list comes back to be shown again. Nor is it
 * while Codex holds another build's copy (hookStatus's `ours`, given CODEX_HOME `home`): then it resolves to
 * { trusted: 0, changed: false, review, notOurs: true }. Resolves to { trusted, changed, review }.
 */
async function trustHooks({ server, cwds, shown, home, source = SOURCE } = {}) {
  const review = (await listOurHooks(server, cwds)).filter((h) => NEEDS_REVIEW.has(h.trustStatus));
  if (!holdsOwn(home, source)) return { trusted: 0, changed: false, review, notOurs: true };
  if (!sameHooks(review, shown)) return { trusted: 0, changed: true, review };
  if (!review.length) return { trusted: 0, changed: false, review };
  await writeConfig(server, review.map((h) => ({ keyPath: `hooks.state.${JSON.stringify(h.key)}.trusted_hash`, value: h.currentHash,
    mergeStrategy: 'upsert' })));
  return { trusted: review.length, changed: false, review };
}

/* Beside the copied plans, since nothing else says what the folder is. */
const savedNote = (home) => `These files are work plans from Agent Tower's work plan plugin for Codex, one group of files for
each conversation, named by its thread id.

Agent Tower copied them here before removing the plugin from Codex, which may delete the plugin's data directory with
it. When Agent Tower installs the plugin in Codex again, it copies each conversation's files from here back into
${planDir(home)}
unless that folder has a plan for the conversation already. Nothing else reads this folder; keep it or delete it.
`;

/* Where the plans are copied before the plugin is removed from CODEX_HOME `home`: a folder of their own in that
   CODEX_HOME, where someone looking for Codex's files finds them, and where an install takes them back from
   (takeLeftPlans). */
const savedPlansDir = (home, stamp) => path.join(home, `${plans.COPY_PREFIX}${stamp}`);

/*
 * Removes Agent Tower's plugin from Codex: the plugin, its marketplace and the trust given to its hooks. The plans are
 * copied first to <CODEX_HOME>/agent-work-plan-plans-<stamp>/ (savedPlansDir), each conversation's files named by its
 * thread id with WHAT-THIS-IS.txt beside them, and when they cannot be, it throws before anything is removed. Resolves
 * to { kept } (the folder, '' when there were no plans); throws, naming what is left, when Codex keeps any of it. The
 * [[skills.config]] entry that turned off the plugin's resources skill (skill-settings.js) names a skill of the plugin
 * removed here, and is taken out too, when Codex lets it; one Codex keeps is not counted as left.
 */
async function uninstall({ server, home, source = SOURCE, stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const where = homeOf(server, home);
  const kept = plans.backupPlans(planDir(where), savedPlansDir(where, stamp), savedNote(where));
  const said = [];
  const ask = async (method, params) => { try { await server.request(method, params); } catch (e) { said.push(`${method}: ${msgOf(e)}`); } };
  await ask('plugin/uninstall', { pluginId: PLUGIN_ID });
  const mid = await readConfig(server);
  if (mid.marketplaces[MARKETPLACE] !== undefined) await ask('marketplace/remove', { marketplaceName: MARKETPLACE });
  const keys = new Set([...Object.keys(mid.hookState).filter((k) => k.startsWith(`${PLUGIN_ID}:`))]);
  const edits = [...(mid.plugins[PLUGIN_ID] !== undefined ? [removeEdit(`plugins.${JSON.stringify(PLUGIN_ID)}`)] : []),
    ...[...keys].map((k) => removeEdit(`hooks.state.${JSON.stringify(k)}`))];
  try { await writeConfig(server, edits); } catch (e) { said.push(`config/batchWrite: ${msgOf(e)}`); }
  if (mid.skillEntries.some((e) => e && e.name === names.RESOURCES_SKILL)) await ask('skills/config/write', { name: names.RESOURCES_SKILL, enabled: true });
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
 * settings. Outside Custom the mode's table decides the four features; in Custom `workPlan`, `conversationBrief`,
 * `timeZone` and `resources` (each on unless false) do. Interface features turns everything off and sets `unloaded`, and the plugin is
 * then not loaded either (followTokenMode). scheduleTools, which the MCP server's schedule_* tools follow, is on only while
 * `scheduledTasks` (agentTower.chat.scheduledTasks) is on and the mode, or in Custom `scheduleTools`, runs them. replyImages follows agentTower.chat.replyImages outside Interface features,
 * which adds nothing to a conversation, the note on reply images included, as on the other agents' conversations; one
 * that loaded the plugin before the switch is told again once the mode is left. compactTokenLimit is config.toml's
 * model_auto_compact_token_limit, which the hooks need to know where a compaction comes. wakeUps is whether the window
 * sends the wake-ups conversations set (src/engines/codex/wakeup.js): the mode's table, and in Custom `wakeUps`
 * (agentTower.chat.codex.wakeUps); the MCP server's set_wakeup refuses one while it is off, since none would come.
 */
function settingsValues({ mode, workPlan, conversationBrief, timeZone, resources, scheduleTools, scheduledTasks, skillSearch, replyImages, wakeUps, offerMinTurns,
  offerMinToolCalls, quietWhenReplyMatches, compactTokenLimit } = {}) {
  const unloaded = tokenMode.unloadsPlugin(mode);
  const runs = (id, own) => { const by = tokenMode.onIn(mode, id); return by !== null ? by : own !== false; };
  const count = (v, d) => (Number.isInteger(v) && v >= 0 ? v : d);
  return {
    enabled: runs('workPlan', workPlan),
    brief: runs('conversationBrief', conversationBrief),
    tellTimeZone: runs('timeZone', timeZone),
    resources: runs('resources', resources),
    scheduleTools: !unloaded && scheduledTasks === true && runs('scheduleTools', scheduleTools),
    wakeUps: !unloaded && runs('wakeUps', wakeUps),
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
/* The reader's time zone, for the time-zone hook, in this machine's file (shared/host/hook-settings.js zoneFile).
   Returns whether it wrote. */
const writeClientZone = (home, zone) => hookSettings.writeClientZone(planDir(home), zone, { machine: pythons.machineName() });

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
 * What the plugin is in `home` now, without changing anything: whether Codex holds this copy (installState, against
 * `python` found on `platform` when given, with this machine named `machine`), whether it loads it, whether the token
 * mode unloaded it, the other copies of the plugin Codex loads beside it (otherCopies), and the build recorded as
 * having staged the marketplace in `stage` (stagedBy; null when none is recorded).
 */
async function status(opts = {}) {
  return (await statusWithConfig(opts)).status;
}
/* status(), with the configuration it read (readConfig). */
async function statusWithConfig({ server, home, source = SOURCE, python, platform = process.platform, machine = pythons.machineName(), stage = '', agentTowerHome } = {}) {
  const where = homeOf(server, home);
  const config = await readConfig(server);
  let installed;
  try { installed = installState(where, { source, python, platform, machine, agentTowerHome }); } catch (e) { installed = { current: false, why: `no plugin to install (${msgOf(e)})`, versions: installedVersions(where) }; }
  return {
    config,
    status: {
      home: where,
      installed,
      load: loadStateOf(config),
      unloadedByTokenMode: fs.existsSync(path.join(planDir(where), UNLOADED_MARKER)),
      pluginsOff: config.pluginsOff,
      others: otherCopies(config),
      stagedBy: stage ? stagedBy(stage) : null,
    },
  };
}

/*
 * The part of the Codex engine (features.js): the steps above as engine methods, each against the app-server of channel
 * `channel` (the default one when not given) and the CODEX_HOME it runs with. `python` left out is found with
 * findPython; `source` and `stage` left out are this extension's plugin and the Agent Tower folder. ctx.agentTowerHome, for
 * tests, stands for <home>/.agent-tower; ctx.storageDir is where an earlier build may have downloaded a Python;
 * ctx.platform, for tests, stands for this system. In tests, o.build replaces this build in install(), and o.cacheStarts
 * codex-starts.js codexStarts in install()'s look at Codex's cache.
 *
 * pluginStatus with `python` on Linux and macOS also keeps this machine's Python file while Codex's copy is current
 * (keepRecord): it is marked as rewritten once it is an hour old (pythons.js MARK_EVERY_MS), or written when it is
 * missing or names another Python, and `installed.record` then says 'written'. While Codex's copy is current and Codex loads no other copy, it also brings in the plans no
 * registration points to (takeLeftPlans, with o.installed(id) for whether extension `id` is installed), and the status
 * then carries takeLeftPlans's keys when it took any.
 */
function create(api) {
  const ctx = api.ctx || {};
  const aph = () => ctx.agentTowerHome || undefined;
  const envOf = (o) => {
    const ch = api.pick(o && o.channel);
    return { ...(ctx.env || process.env), ...((ch && ch.env) || {}) };
  };
  const homeOfChannel = (o) => names.codexHomeIn(envOf(o), ctx.home || undefined);
  /* This system, and this machine as the hooks a channel's Codex starts name it: they run with the channel's
     environment, which can name the machine (pythons.js DOMAIN_ENV). */
  const here = (o) => ({ platform: ctx.platform || process.platform, machine: pythons.machineName(envOf(o)) });
  const on = async (o, fn) => { const s = await api.server(o && o.channel); return fn(s, api.codexHomeOf(s) || homeOfChannel(o)); };
  const pythonOf = async (o) => (o && o.python !== undefined ? o.python : findPython({ storage: ctx.storageDir }));
  const src = (o) => (o && o.source) || SOURCE;
  return {
    engine: {
      pluginStatus: (o = {}) => on(o, async (server, home) => {
        const { status: st, config } = await statusWithConfig({ server, home, source: src(o), python: o.python, stage: o.stage || names.stageDir(aph()), agentTowerHome: aph(), ...here(o) });
        const held = st.installed;
        /* Every time, so that a machine still in use marks its file as rewritten and no other machine takes it for
           one gone a month ago. */
        if (held && held.current && held.record && keepRecord({ home, python: o.python, ...here(o) })) st.installed = { ...held, record: 'written' };
        if (held && held.current) Object.assign(st, takeLeftPlans(st.home, config, { installed: o.installed || undefined, platform: here(o).platform }));
        return st;
      }),
      installPlugin: (o = {}) => on(o, async (server, home) => install({ server, home, agentTowerHome: aph(), source: src(o), python: await pythonOf(o),
        load: o.load === undefined ? true : o.load, stage: o.stage, installed: o.installed || undefined, build: o.build || undefined,
        cacheStarts: o.cacheStarts || undefined, ...here(o) })),
      pluginHooks: (o = {}) => on(o, (server, home) => hookStatus({ server, cwds: o.cwds, home, source: src(o) })),
      trustPluginHooks: (o = {}) => on(o, (server, home) => trustHooks({ server, cwds: o.cwds, shown: o.shown, home, source: src(o) })),
      setPluginLoaded: (o = {}) => on(o, (server, home) => setLoaded({ server, enabled: o.enabled, home })),
      pluginTokenMode: (o = {}) => on(o, async (server, home) => followTokenMode({ server, home, unload: !!o.unload, agentTowerHome: aph(),
        source: src(o), python: o.unload ? SHIPPED_PYTHON : await pythonOf(o), build: o.build || undefined, client: o.client || '', mode: o.mode || '',
        chosen: o.chosen === true, picked: o.picked === true, now: o.now, ...here(o) })),
      writePluginSettings: (o = {}) => on(o, async (server, home) => {
        const limit = (await readConfig(server)).compactLimit;
        return writeSettings(home, settingsValues({ ...(o.settings || {}), compactTokenLimit: limit }), { marker: o.marker });
      }),
      writePluginTimeZone: (o = {}) => writeClientZone(homeOfChannel(o), o.zone),
      uninstallPlugin: (o = {}) => on(o, (server, home) => uninstall({ server, home, source: src(o) })),
      /* o.installed(id): whether extension `id` is installed; plugin-strays.js installedHere when not given. */
      dropStrayPlugins: (o = {}) => on(o, (server, home) => strayCopies.dropStrays({ server, home, installed: o.installed || undefined, readConfig, otherCopies })),
      findPluginPython: () => findPython({ storage: ctx.storageDir }),
    },
  };
}

module.exports = {
  create, SOURCE, MANIFEST, DIGEST_FILE, STAGED_BY, buildAt, stagedBy, stagedStamp, stagerRuns, PYCACHE, UNLOADED_MARKER, TOKEN_CHOICE, tokenChoice, SHIPPED, SHIPPED_PYTHON, SETTING_DEFAULTS,
  launcherFor, programWord, recordState, othersHavePython, keepRecord,
  pluginVersion, installedVersions, sourceDigest, fitOf, installedDigest, installedFit, installState, checkSource, fitHooks,
  stageMarketplace, stageLock, hookKeys, readConfig, loadStateOf, otherCopies, install, setLoaded, followTokenMode, hookStatus,
  trustHooks, sameHooks, uninstall, savedPlansDir, takeLeftPlans, settingsValues, writeSettings, writeClientZone, findPython, withAppServer, status,
  samePath,
};
