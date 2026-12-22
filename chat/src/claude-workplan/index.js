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
 * the plugin to update it: unregistering makes Claude Code delete the plugin's data folder, where the plans are. The
 * build that staged the copy is noted beside it (STAGED_BY: its version, VS Code's install stamp, the build id of its
 * package, the hash the conversation host names the build by, the digest of the plugin it ships, and its folder and
 * machine). The build id (src/build-id.js) tells apart two packages of one version in the log and Show Status; it does
 * not order two builds, and a note without one, as builds before it wrote, is read as before. A window
 * replaces the copy only when its own build is newer than the one noted (newerBuild()), when the note names its own
 * build, whose copy is then mended, or its own folder on this machine, whose files have changed since, as those of a
 * build run from its folder do while it is worked on, or when there is no note: a window of an older build leaves a
 * newer build's copy as it is, and of two builds neither of which is newer, as two of one version that VS Code did not
 * both stamp, neither replaces the other's. So windows of two builds do not take turns replacing it.
 *
 * Every hook runs the Node form of its script (hooks/<script>.js) through Agent Tower's Node launcher,
 * <home>/.agent-tower/bin/run-node (run-node.cmd on Windows, src/node-launcher.js), which each window writes as it
 * starts and which runs the script with the Node of the machine it runs on. Machines that share a home folder share the
 * marketplace folder too, and so does Claude Code's record of it, while each has its own Node: the copy names only the
 * launcher, so it is the same whichever machine stages it, and no machine needs Python. The copy holds no Python file
 * of its own; while Claude Code conversations that started with a copy whose hooks ran Python may still run, it keeps
 * that copy's Python files, which are not part of its digest (old-python.js).
 *
 * The resources skill (RESOURCES_SKILL) is in the copy only while resource registration runs: Claude Code lists the
 * skills of this copy in each conversation it starts. Windows of editors whose settings differ would stage it in turn,
 * so STAGED_BY notes the choice the copy was staged for, with when the window took it up, and a window whose choice is
 * older and the other way leaves the copy as that choice has it (resourcesChoice()). The schedules skill
 * (SCHEDULES_SKILL), which tells the model how to ask for a scheduled task, is in the copy the same way only while the
 * scheduled-task tools are offered, its choice noted beside the other (schedulesChoice(), off when not given).
 *
 * Beside each conversation's plan, <id>.json, the plugin's hooks and the extension keep files of their own named
 * <id><suffix> (SIDE_SUFFIXES), the rows closed a day ago in closed/<id>.json, the last note about its lead supervisor in
 * stewards-told/, and the lock folder <id>.json.lock while a hook writes the plan. sideFiles() lists them for a
 * conversation, removeSessionFiles() deletes them with it, and sweepOrphans() deletes those of conversations whose
 * transcript is gone and that nothing wrote for SETTLED_MS: Claude Code cannot resume such a conversation, so nothing
 * reads them again.
 *
 * stopLoading() disables the plugin in Claude Code, as the user asked, and load() enables and registers it again;
 * removeSync() takes it out of Claude Code for the uninstall hook once no editor holds a copy of Agent Tower any more,
 * the plans copied to ~/.agent-tower/backup/plans-<time>/claude/ first, since unregistering deletes the folder they are
 * in, and deletes the marketplace folder after it.
 *
 * Claude Code loads a plugin of a folder marketplace from that folder each time, not from its own plugin cache: with
 * the marketplace folder gone a registered plugin is not loaded, and its plans are left where they are.
 *
 * Claude Code Plus's uninstall copies its plans to <config>/agent-work-plan-plans-<time>/ before it unregisters its
 * plugin, which deletes them; its uninstall step can run more than once, and a copy made after the first may hold only
 * a few title files. register() takes the conversations' files of every such copy into this plugin's plans folder
 * (takeCopies()), each copy once: from the newest copy that has the file, oldest copy first, and only where the plans
 * folder has no such file, so a plan written here is never replaced. Which copies were taken, when and how many files
 * each gave is kept in TAKEN_FILE there, and a copy it names is not read again.
 *
 * Claude Code may load agent-work-plan from another marketplace as well. This copy is registered and loaded whatever
 * others there are. A copy no installed extension keeps (strays()) is what an extension's uninstall can leave
 * registered: Claude Code goes on loading it from its cache, and nothing updates it or shows its plans, so it is
 * disabled (dropStrays()). Which extension keeps a copy is read from the folder Claude Code has its marketplace at: VS
 * Code keeps an extension's files in globalStorage/<extension id>/, and an extension stages its copy there. The
 * extensions Agent Tower replaces (src/old-extensions.js IDS) keep none, installed or not: their last releases do
 * nothing but undo what the earlier ones changed, so the copy an earlier release registered is disabled at once rather
 * than run beside this one. While this copy is not loaded (the token mode's Interface features) and another is, the
 * plans are those that copy keeps, in the data folder Claude Code gives it (dataDirOf()); they are read from there and
 * nothing here writes in it.
 *
 * An earlier build disabled this copy while Claude Code loaded another copy that an installed extension kept up to
 * date, and left YIELDED_MARKER in the plans folder to say so; follow() loads this copy again and takes the mark away.
 *
 * Whether the token mode has Claude Code load the plugin is one choice for the machine, while each window follows the
 * mode it holds, and a window can hold an older one: an editor that lost its connection keeps the settings it had, and
 * two editors keep settings of their own. So the choice a window last followed is kept in LOADING_FILE, in Agent
 * Tower's folder for the Claude Code engine, for each of Claude Code's folders: whether it unloads the plugin, the mode,
 * when the window took that mode up (as it started, or when the user changed the mode there), which window it was, its
 * process and machine, and its build. A window whose choice is the other way and older than the one kept leaves
 * Claude Code's settings and the token mode's mark as they are (follow() 'deferred'), so that two windows do not take
 * turns disabling and enabling the plugin; the user's next change in any window is the latest choice again. A record
 * of a later format than LOADING_FORMAT is only read: the window then changes nothing. A later format may keep this
 * file's name, since a build of this one only reads it.
 *
 * Each window that follows the record notes itself in it once (`windows`: its process and the process's start, its
 * machine, workspace and build). A build from before the record notes nothing and follows its own mode whatever the
 * record says, so it can change Claude Code's settings back right after a window of this build followed its choice.
 * follow() with the window's `turns` counts the passes that find its own change undone, the plugin the other way again
 * and settings.json written since, and after UNDONE_TIMES of them in a row leaves the settings as they are ('held'),
 * rather than change them back and forth with that build. It names the windows that may have done it: those of this
 * machine with a live entry for the supervisors (src/supervisors/window.js; every build writes one, with its process
 * and workspace but no build) and no note in the record (unnoted()). It holds until those have gone, by their entries
 * and their processes' starts, and then follows its choice once more; until its choice changes, which is the only way
 * out when it named none; or until the settings are as its choice has them.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { windowsLaunch } = require('../../../src/engines/claude/shim');
const copies = require('../shared/installed-copies');
/* Which of two builds is newer (newerBuild), the same as for the conversation host's handover. */
const { compareVersions, newerBuild } = require('../../../src/build-order');
/* The file in the marketplace folder that says which build staged the copy: { version, installed, id, ... } (buildOf()).
   Not part of the copy's digest. */
const STAGED_BY = '.staged-by.json';
const { PLAN_DATA, PLAN_SUFFIXES, planFilesOf, removePlanFiles } = require('../../../src/engines/claude/sessions');
const pythons = require('./pythons');
const oldPython = require('./old-python');
/* The launcher every hook starts its script with. */
const nodeLauncher = require('../../../src/node-launcher');
/* When a process started, which tells it from a later one of the same pid; and every Agent Tower window's entry for the
   supervisors, in the shared folder (~/.agent-work-plan). */
const procStart = require('../../../src/supervisors/proc-start');
const windowEntries = require('../shared/window-entries');
const { sharedHome } = require('../../../src/files');

const PLUGIN = 'agent-work-plan';
const MARKETPLACE = 'agent-tower';
const REF = `${PLUGIN}@${MARKETPLACE}`;
const DATA = PLAN_DATA;
/* The token mode's mark that it, not the user, stopped Claude Code loading the plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
const YIELDED_MARKER = 'yielded-to-another-copy';
/* The record of the token mode's choice a window last followed, for each of Claude Code's folders, with a note of each
   window that follows the record, and its format:
   { v, configs: { <folder>: { unload, mode, at, how, window, app, writer, pid, machine, build } },
     windows: { <writer>: { pid, start, domain, window, app, build, at } } }. */
const LOADING_FILE = 'claude-plugin-loading.json';
const LOADING_FORMAT = 1;
/* How many passes in a row a window finds its change of Claude Code's settings undone before it leaves them as they
   are, and how long a note of a window of another machine is kept. */
const UNDONE_TIMES = 2;
const NOTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REPLACED = require('../../../src/old-extensions').IDS;
/* What the plugin's hooks (plan_common.py, record-background.py, steward.py) and the extension (reply, steward, title and
   model files) keep for one conversation beside its plan, <session id><suffix>: the engine's list (sessions.js), which
   deletes them with the conversation. */
const SIDE_SUFFIXES = PLAN_SUFFIXES;
const CLOSED_DIR = 'closed';
const TOLD_DIR = 'stewards-told';
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The session id of a file the plans folder keeps for a conversation: no suffix has a session id's shape before it. */
const SIDE_FILE = new RegExp(`^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(${SIDE_SUFFIXES.map((s) => s.replace(/\./g, '\\.')).join('|')})$`, 'i');
/* A conversation's files are left alone for this long after the last of them was written, whatever its transcript does:
   nothing still being written is touched. */
const SETTLED_MS = 7 * 24 * 60 * 60 * 1000;
/* A hook's lock folder (<plan>.lock) or temporary file (<plan>.<pid>.tmp, or <plan>.<pid>.<random number>.tmp as
   plan_common.py names one) a day old belongs to a hook that was killed. */
const STALE_MS = 24 * 60 * 60 * 1000;
const TEMP_FILE = /\.\d+(?:\.\d+)?\.tmp$/i;
/* A cold start of the claude program on a machine that has just booted can take long. */
const TIMEOUT_MS = 60000;
const ALREADY = /not enabled|already disabled|is disabled|already enabled|is enabled/i;

/** Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const dataRoot = (config) => path.join(config, 'plugins', 'data');
/** This plugin's data folder, where its plans are. */
const planDir = (config = configDir()) => path.join(dataRoot(config), DATA);
/** The data folder Claude Code gives the copy `ref` of this plugin (<plugin>@<marketplace>) in Claude Code's folder
    `config`: the ref with each character other than a letter, a digit, _ and - turned into -, as Claude Code names it.
    '' for a ref of another plugin. */
function dataDirOf(ref, config = configDir()) {
  const s = typeof ref === 'string' ? ref : '';
  const at = s.indexOf('@');
  if (at < 0 || s.slice(0, at) !== PLUGIN || at === s.length - 1) return '';
  return path.join(dataRoot(config), s.replace(/[^A-Za-z0-9_-]/g, '-'));
}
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

/* The folder of the machines' Python files (pythons.js), from the marketplace folder: an earlier copy's, kept while
   old-python.js keeps that copy's Python files. */
const PYTHONS_REL = path.join(PLUGIN, 'hooks', pythons.DIR);

/* A digest of every file under `dir` and its bytes, leaving out Python's bytecode, STAGED_BY and the machines' Python
   files; '' when it cannot be read. With `leftovers`, as for this plugin's own copy, it leaves out as well the Python
   files an earlier copy left and the notes about them (old-python.js). The OpenCode plugin's copy (chat/src/workplan)
   counts its .py files: they are its own until its registrations move to Node. */
function digest(dir, { leftovers = false } = {}) {
  const h = crypto.createHash('sha256');
  const kept = (r) => (leftovers ? !oldPython.isLeftover(r) && !oldPython.isNote(r) : !r.endsWith('.pyc'));
  try {
    for (const rel of filesUnder(dir, (r, isDir) => (isDir ? path.basename(r) !== '__pycache__' && r !== PYTHONS_REL
      : r !== STAGED_BY && kept(r))).sort()) {
      h.update(rel).update('\0').update(fs.readFileSync(path.join(dir, rel)));
    }
  } catch (_) { return ''; }
  return h.digest('hex').slice(0, 16);
}

/* The skill that tells the model to register what the conversation makes (shared/plugin/hooks/resources.py), staged only
   while resource registration runs (src/token-mode.js FEATURES). */
const RESOURCES_SKILL = 'resources';
/* The skill of the scheduled-task tools (shared/plugin/claude/schedule-task.py), staged only while they are offered:
   scheduled tasks on and src/token-mode.js FEATURES scheduleTools running. */
const SCHEDULES_SKILL = 'schedules';

/* A hook as the plugin ships it: node, then "${CLAUDE_PLUGIN_ROOT}/hooks/<script>.js" and the script's own arguments,
   each in double quotes. Staging puts the launcher in place of node and leaves the rest of the line as it was. */
const HOOK_COMMAND = /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([A-Za-z0-9_.-]+)\.js"((?: "[^"]*")*)$/;
/* The words of the maintain skill that staging replaces with how this platform starts the row command when no plan
   exists yet (skillRun()). */
const SKILL_RUN = 'run with `node`.';

/* The launcher in the Agent Tower folder `home` (<home>/.agent-tower by default) for `platform`, as src/node-launcher.js
   writes it there. */
function launcherFor({ home, platform = process.platform } = {}) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  return p.join(home || path.join(os.homedir(), '.agent-tower'), 'bin', platform === 'win32' ? nodeLauncher.CMD_NAME : nodeLauncher.SH_NAME);
}

/*
 * The launcher `file` as the first word of a hook command on `platform`. Claude Code runs a hook command that has no
 * `args` as a line for a shell: sh -c on Linux and macOS, where a path in single quotes is one word; on Windows Git
 * Bash, or PowerShell where Git Bash is not installed (its hooks documentation, "Exec form and shell form"). The `args`
 * form starts the program with no shell, which on Windows cannot start a .cmd, and a hook entry cannot set an
 * environment variable, which VS Code's own program needs to run as Node; so on Windows the launcher is started by the
 * shell. The word has to read as the one path in both shells: a bare path with backslashes is not one word in Bash,
 * and PowerShell reads a line that starts with a quote as a string. Both read the path quoted from its second
 * character on (C"..."), in which Bash keeps a backslash before any other character than $, `, " and \, which a
 * Windows path does not hold; a path that holds $ or ` reads differently in the two, and is refused.
 */
function programWord(file, platform = process.platform) {
  if (platform !== 'win32') return /^[A-Za-z0-9_@%+=:,./-]+$/.test(file) ? file : `'${file.replace(/'/g, "'\"'\"'")}'`;
  if (/[$`"]/.test(file)) throw new Error(`the Node launcher's path ${file} holds a character that Git Bash and PowerShell read differently`);
  return `${file[0]}"${file.slice(1)}"`;
}

/* Whether the plugin folder `plugin` has the Node form of script `name`. */
const hasNode = (plugin, name) => fs.existsSync(path.join(plugin, 'hooks', `${name}.js`));

/* Gives every hook of hooks file `file` (in plugin folder `plugin`) the program `program` in place of node. A hook in
   another form, or one whose script has no .js in the plugin, stops the fitting: a copy with some hooks that cannot
   start would put an error in every turn. Returns how many hooks there were. */
function rewriteHooks(file, plugin, program) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  let fitted = 0;
  const strange = [], missing = [];
  for (const groups of Object.values(config.hooks || {})) {
    for (const group of groups || []) {
      for (const hook of group.hooks || []) {
        const m = HOOK_COMMAND.exec(hook.command || '');
        if (!m || hook.args !== undefined) strange.push(hook.command || '(no command)');
        else if (!hasNode(plugin, m[1])) missing.push(`hooks/${m[1]}.js`);
        else { hook.command = `${program} "\${CLAUDE_PLUGIN_ROOT}/hooks/${m[1]}.js"${m[2]}`; fitted++; }
      }
    }
  }
  if (strange.length) throw new Error(`these hook commands are not in the form that can be given the Node launcher: ${strange.join('; ')}`);
  if (missing.length) throw new Error(`the plugin has no Node form of the scripts its hooks start: ${[...new Set(missing)].join(', ')}`);
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  return fitted;
}

/*
 * How the maintain skill says to start the row command before a plan exists, when the injected block gives no command
 * line, on `platform` with launcher `launcher`. On Linux and macOS: the launcher. On Windows the launcher is a .cmd,
 * and cmd.exe would read %NAME%, " and the like in the text the model adds to the command, so the skill names the Node
 * the launcher would start, which src/node-launcher.js records for each machine in bin/nodes/win32-<machine>, the way
 * the injected block's command does (shared/plugin/claude/plan_agent.js): VS Code's own program needs
 * ELECTRON_RUN_AS_NODE=1 to run as Node, which Bash and PowerShell set differently.
 */
function skillRun(launcher, platform) {
  if (platform !== 'win32') return `run with Agent Tower's Node launcher, \`${launcher}\`.`;
  const nodes = path.win32.join(path.win32.dirname(launcher), nodeLauncher.NODES);
  return `run with the Node that Agent Tower recorded for this machine: the program on the first line of \`${nodes}\\win32-<this computer's name in lower case>\`. `
    + 'When the second line of that file is `electron`, the program is VS Code\'s own and runs as Node only with `ELECTRON_RUN_AS_NODE=1` set for that '
    + 'one command: in Bash, `ELECTRON_RUN_AS_NODE=1 \'<program>\' ...`, and in PowerShell, `$env:ELECTRON_RUN_AS_NODE=\'1\'; & \'<program>\' ...`. '
    + `Without that file, run it with \`${launcher}\` (in PowerShell, put \`&\` and a space in front), with no %, " or ^ in the text you give it.`;
}

/**
 * Fits a staged copy of the plugin, in place, for `platform`: every hook starts the Node form of its script through
 * the launcher in the Agent Tower folder `home` (launcherFor(), as programWord() writes it), and the maintain skill
 * says how to start the row command before a plan exists (skillRun()). The copy is the same with or without a Python
 * on any machine. A hook whose script has no Node form in the plugin stops the fitting (rewriteHooks()).
 *
 * With `resources` false the copy leaves out skills/resources: Claude Code lists a plugin's skills from this copy in
 * each conversation it starts, and registering is refused while the feature is off. With `schedules` anything but
 * true it leaves out skills/schedules, as the scheduled-task tools refuse then. Returns { hooks, launcher }.
 */
function fitHooks(dir, { platform = process.platform, home, resources = true, schedules = false } = {}) {
  const plugin = path.join(dir, PLUGIN);
  if (resources === false) fs.rmSync(path.join(plugin, 'skills', RESOURCES_SKILL), { recursive: true, force: true });
  if (schedules !== true) fs.rmSync(path.join(plugin, 'skills', SCHEDULES_SKILL), { recursive: true, force: true });
  const launcher = launcherFor({ home, platform });
  const hooks = rewriteHooks(path.join(plugin, 'hooks', 'hooks.json'), plugin, programWord(launcher, platform));
  const skillFile = path.join(plugin, 'skills', 'maintain', 'SKILL.md');
  let text = null;
  try { text = fs.readFileSync(skillFile, 'utf8'); } catch (_) { /* no skill */ }
  if (text !== null) fs.writeFileSync(skillFile, text.replace(SKILL_RUN, () => skillRun(launcher, platform)));
  return { hooks, launcher };
}

/* The plugin's Python files in the plugin tree `from` (chat/claude-plugin) that have no Node form beside them, as paths
   relative to it: a copy holds no Python file (old-python.js), so each would be lost from it. */
function withoutNode(from) {
  return filesUnder(from, (r, isDir) => (isDir ? path.basename(r) !== '__pycache__' : r.endsWith('.py') && oldPython.isLeftover(r)))
    .filter((r) => !fs.existsSync(path.join(from, `${r.slice(0, -3)}.js`))).map((r) => r.split(path.sep).join('/')).sort();
}

/**
 * This build of Agent Tower: its version, when VS Code installed it (0 when it was not installed by VS Code), `id`, the
 * build id of its package (src/build-id.js; '' for a copy run from its source folder), `build`, the hash the
 * conversation host names its copy of the build by (src/agent-host/install.js buildOf), `plugin`, the digest of the
 * plugin it ships, whose Python scripts that hash does not cover, and the folder it runs from on this machine (`root`,
 * `machine`).
 */
function buildOf(root = path.join(__dirname, '..', '..', '..')) {
  const pkg = readJson(path.join(root, 'package.json'));
  let build = '';
  try { build = require('../../../src/agent-host/install').buildOf(root); } catch (_) { build = ''; }
  let id = '';
  try { id = require('../../../src/build-id').id(root); } catch (_) { id = ''; }
  return { version: pkg && typeof pkg.version === 'string' ? pkg.version : '', installed: copies.installStamp(root), id, build,
    plugin: digest(path.join(root, 'chat', 'claude-plugin'), { leftovers: true }), root: path.resolve(root), machine: pythons.machineName() };
}

/*
 * A build as STAGED_BY notes it (buildOf()), as the windows' log lines name it: its version, when VS Code installed it,
 * and its build id, with the conversation host's hash for its copy after it as "host copy". A note with no build id, as
 * the builds before it wrote, reads as their lines did, the hash then named "build".
 */
function stampText(b) {
  const id = b && typeof b.id === 'string' ? b.id : '';
  return [b && b.version ? b.version : 'no version', b && b.installed ? `installed ${new Date(b.installed).toISOString()}` : 'not installed by VS Code',
    ...(id ? [`build ${id}`] : []), ...(b && b.build ? [`${id ? 'host copy' : 'build'} ${b.build}`] : [])].join(', ');
}

/*
 * Whether builds `a` and `b` (buildOf()) are the same build: of the same hash and plugin when both name a hash, which a
 * release before them does not; else installed by VS Code at the same moment, as one install is.
 */
function sameBuild(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const hashed = (x) => typeof x.build === 'string' && x.build !== '';
  if (hashed(a) || hashed(b)) return hashed(a) && hashed(b) && a.build === b.build && String(a.plugin || '') === String(b.plugin || '');
  const at = (x) => (Number.isFinite(x.installed) && x.installed > 0 ? x.installed : 0);
  return at(a) > 0 && at(a) === at(b) && String(a.version || '') === String(b.version || '');
}

/* Whether builds `a` and `b` run from one folder on one machine, which holds one build at a time: the files there now
   are the later. */
const sameFolder = (a, b) => !!a && !!b && typeof a === 'object' && typeof b === 'object' && typeof a.root === 'string' && a.root !== ''
  && a.root === b.root && typeof a.machine === 'string' && a.machine !== '' && a.machine === b.machine;

/*
 * Which choice of resource registration a copy is staged for, from the window's own, `mine`: a boolean, which decides
 * as given, or { on, at, writer }, `at` when the window took up `on` (as it started, or when the user changed the
 * setting there) and `writer` naming the window. `had` is the choice STAGED_BY notes for the copy in place. The copy is
 * one for every editor on the machine while each window follows its own settings, so a window whose choice is the other
 * way and older than the one noted, and not its own, stages for the noted one rather than take turns with that window;
 * the user's next change in any window is the latest choice again. Returns { on, at, writer }.
 */
function resourcesChoice(mine, had) { return choiceOf(mine, had, true); }

/* The same for the scheduled-task tools, which are off when the window gives no choice. */
function schedulesChoice(mine, had) { return choiceOf(mine, had, false); }

/* A window's choice `mine` against the one noted, `had`, as resourcesChoice() says; `fallback` when `mine` names none. */
function choiceOf(mine, had, fallback) {
  if (mine === undefined || mine === null) return { on: fallback, at: 0, writer: '' };
  if (typeof mine !== 'object') return { on: fallback ? mine !== false : mine === true, at: 0, writer: '' };
  const m = { on: fallback ? mine.on !== false : mine.on === true, at: Number(mine.at) || 0, writer: String(mine.writer || '') };
  const h = had && typeof had === 'object' && typeof had.on === 'boolean' && Number.isFinite(had.at) ? had : null;
  if (h && h.on !== m.on && h.at > m.at && !(m.writer && h.writer === m.writer)) return { on: h.on, at: h.at, writer: String(h.writer || '') };
  return m;
}

/* The Claude Code folders whose conversations may run the staged copy: `given`, or this process's (configDir()) and
   those the record of the token mode's choices names (LOADING_FILE in `home`), each window's own. */
function configsOf(given, home) {
  if (Array.isArray(given)) return given;
  let named = [];
  try { named = Object.keys(loadingRecord({ home }).configs); } catch (_) { named = []; }
  return [...new Set([configDir(), ...named].map((c) => path.resolve(c)))];
}

/**
 * Puts the plugin, fitted for `platform` and the launcher in `home` (fitHooks()), in the marketplace folder, replacing
 * the copy there whole when it differs, unless another build staged that copy and `build` is not newer than it: newer
 * than `build` (newerBuild()), or neither of the two newer than the other. The copy is replaced when STAGED_BY names
 * `build` itself (sameBuild()) or its folder on this machine (sameFolder()), or names no build, or does not read.
 * Several windows stage at once, so the copy is built in a folder of its own and renamed into place; a rename another
 * window won with the same copy is not a failure. `resources` is the window's choice of resource registration
 * (resourcesChoice(); on when not given): the copy keeps skills/resources only for a choice that has it on, and
 * STAGED_BY notes a window's choice the copy was staged for. `schedules` is the same for the scheduled-task tools
 * (schedulesChoice(); off when not given), noted beside it.
 *
 * The copy is made without the plugin's Python files, and a Python file of `from` with no Node form beside it stops
 * the staging (withoutNode()), as a hook whose script has none does (fitHooks()). A new copy takes the Python files of
 * the one it replaces and the notes about them, and when that one registered Python, notes the moment it took its
 * place; whichever copy is in place then has its Python files settled (old-python.js settle()), with the conversations
 * of Claude Code's folders `configs` (configsOf()).
 *
 * Returns { changed, python }, `python` what settle() found ({ state, removed }), with `resources`, given a choice,
 * whether the copy suits registration on (not said for a copy left to another build), `schedules` the same for the
 * tools, `newer`, the build whose copy was left in place because it is newer, or `tie`, the build whose copy was left
 * because neither is newer.
 */
function stage({ from = sourceDir(), home, build = buildOf(), platform = process.platform, resources, schedules, configs, now = Date.now }) {
  const to = marketDir(home);
  const tag = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const next = `${tag}.new`, old = `${tag}.old`;
  const without = withoutNode(from);
  if (without.length) throw new Error(`the plugin has no Node form of these Python files: ${without.join(', ')}`);
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  let aside = false;
  const own = (result) => {
    let python;
    try { python = oldPython.settle(to, { configs: configsOf(configs, home), now: now() }); } catch (e) { python = { state: 'failed', removed: 0, error: (e && e.message) || String(e) }; }
    return { ...result, python };
  };
  try {
    const staged = readJson(path.join(to, STAGED_BY));
    const choice = resourcesChoice(resources, staged && typeof staged === 'object' ? staged.resources : null);
    const sChoice = schedulesChoice(schedules, staged && typeof staged === 'object' ? staged.schedules : null);
    /* What the answer says of the choices, for a caller that gave them; a window's choice (one with a writer) is noted. */
    const said = Object.assign(resources === undefined ? {} : { resources: choice.on }, schedules === undefined ? {} : { schedules: sChoice.on });
    const notes = Object.assign(choice.writer ? { resources: choice } : {}, sChoice.writer ? { schedules: sChoice } : {});
    fs.cpSync(from, next, { recursive: true, filter: (src) => !oldPython.isLeftover(path.relative(from, src)) });
    fitHooks(next, { platform, home, resources: choice.on, schedules: sChoice.on });
    const want = digest(next, { leftovers: true });
    if (want && digest(to, { leftovers: true }) === want) {
      noteChoice(to, staged, notes, build);
      return own({ changed: false, ...said });
    }
    if (newerBuild(staged, build)) return own({ changed: false, newer: staged });
    if (staged && typeof staged === 'object' && !Array.isArray(staged) && !newerBuild(build, staged) && !sameBuild(staged, build) && !sameFolder(staged, build)) {
      return own({ changed: false, tie: staged });
    }
    fs.writeFileSync(path.join(next, STAGED_BY), JSON.stringify({ ...build, ...notes }) + '\n');
    const hadPython = fs.existsSync(path.join(to, PLUGIN)) && oldPython.registersPython(to);
    const carried = oldPython.carry(to, next);
    try { fs.renameSync(to, old); aside = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { fs.renameSync(next, to); } catch (e) {
      if (aside && !fs.existsSync(to)) { try { fs.renameSync(old, to); aside = false; } catch (_) { /* left beside it */ } }
      if (digest(to, { leftovers: true }) !== want) throw e;
    }
    /* After the rename: a conversation that started before this moment may have read the copy that registered Python. */
    if (hadPython && carried) { try { oldPython.noteSince(to, now()); } catch (_) { /* settle() notes it from its first pass */ } }
    return own({ changed: true, ...said });
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
    if (aside && fs.existsSync(to)) fs.rmSync(old, { recursive: true, force: true });
  }
}

/* Notes in STAGED_BY of the copy in place, `staged`, the later choices `notes` ({ resources?, schedules? }, each a
   window's) the copy already suits, when `build` staged that copy itself (or one from its folder): otherwise a window
   whose choice is older than this one and the other way would go by the earlier choice noted there and stage its own.
   The note is replaced whole, as a hook may read it. */
function noteChoice(to, staged, notes, build) {
  if (!Object.keys(notes).length || !staged || typeof staged !== 'object' || Array.isArray(staged) || !(sameBuild(staged, build) || sameFolder(staged, build))) return;
  const later = Object.entries(notes).filter(([k, c]) => {
    const had = staged[k] && typeof staged[k] === 'object' ? staged[k] : null;
    return !(had && had.on === c.on && (Number(had.at) || 0) >= c.at);
  });
  if (!later.length) return;
  const file = path.join(to, STAGED_BY);
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ ...staged, ...Object.fromEntries(later) }) + '\n');
    fs.renameSync(tmp, file);
  } catch (_) { try { fs.unlinkSync(tmp); } catch (_e) { /* not made */ } }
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

/* The folders Claude Code Plus's uninstall copies its plans into, in Claude Code's folder, and the file in this plugin's
   plans folder that names the ones taken from (takeCopies()). */
const COPY_PREFIX = 'agent-work-plan-plans-';
const TAKEN_FILE = 'taken-from-claude-code-plus.json';
const CLOSED_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/i;

/* When the copy named `name` was made, from the UTC time its name ends in (20261214-124817); -Infinity for a name
   without one, which so counts as the oldest. */
function copyTime(name) {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(String(name).slice(COPY_PREFIX.length));
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : -Infinity;
}

/** The folders Claude Code Plus's uninstall copied its plans into in Claude Code's folder `config`, oldest first:
    [{ name, dir }]. */
function uninstallCopies(config = configDir()) {
  let names = [];
  try { names = fs.readdirSync(config, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith(COPY_PREFIX)).map((e) => e.name); } catch (_) { return []; }
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return names.sort((a, b) => (copyTime(a) - copyTime(b)) || byName(a, b)).map((name) => ({ name, dir: path.join(config, name) }));
}

/* The conversations' files in plans folder `dir`, as paths relative to it: <id><suffix> at its top, for the suffixes this
   plugin keeps (SIDE_SUFFIXES), and closed/<id>.json. */
function conversationFiles(dir) {
  const out = [];
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return []; } };
  for (const e of list(dir)) if (e.isFile() && SIDE_FILE.test(e.name)) out.push(e.name);
  for (const e of list(path.join(dir, CLOSED_DIR))) if (e.isFile() && CLOSED_FILE.test(e.name)) out.push(path.join(CLOSED_DIR, e.name));
  return out;
}

/* Copies `src` to `dst` with its modification time, unless `dst` is there: false then. The copy is made beside `dst`
   and linked into place, so that a file a hook writes meanwhile is not replaced and a hook never reads half of one. */
function copyNew(src, dst) {
  const st = fs.statSync(src);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const tmp = `${dst}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.copyFileSync(src, tmp);
    fs.utimesSync(tmp, st.atime, st.mtime);
    try { fs.linkSync(tmp, dst); } catch (e) {
      if (e && e.code === 'EEXIST') return false;
      /* A file system without hard links: a copy that refuses an existing file. */
      try { fs.copyFileSync(tmp, dst, fs.constants.COPYFILE_EXCL); } catch (e2) { if (e2 && e2.code === 'EEXIST') return false; throw e2; }
      fs.utimesSync(dst, st.atime, st.mtime);
    }
    return true;
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) { /* gone */ }
  }
}

/**
 * Takes the conversations' files of the copies Claude Code Plus's uninstall left in Claude Code's folder `config`
 * (uninstallCopies()) into this plugin's plans folder, those TAKEN_FILE does not name: each file from the newest of them
 * that has it, a JSON file that does not parse passed over for an older copy's, and only where the plans folder has no
 * such file. The copies are then named in TAKEN_FILE, with when and how many files each gave. Returns { copies, files }:
 * the copies taken from now, and the files copied.
 */
function takeCopies({ config = configDir(), now = Date.now } = {}) {
  const dir = planDir(config);
  const recordFile = path.join(dir, TAKEN_FILE);
  const rec = readJson(recordFile);
  const taken = rec && typeof rec === 'object' && Array.isArray(rec.taken) ? rec.taken.filter((t) => t && typeof t.name === 'string') : [];
  const fresh = uninstallCopies(config).filter((c) => !taken.some((t) => t.name === c.name));
  if (!fresh.length) return { copies: [], files: 0 };
  const chosen = new Map();
  for (const c of fresh) {
    for (const rel of conversationFiles(c.dir)) {
      const file = path.join(c.dir, rel);
      if (rel.endsWith('.json') && readJson(file) === undefined) continue;
      chosen.set(rel, { file, from: c.name });
    }
  }
  const gave = new Map(fresh.map((c) => [c.name, 0]));
  let files = 0;
  for (const [rel, ch] of chosen) {
    const dst = path.join(dir, rel);
    try { fs.lstatSync(dst); continue; } catch (e) { if (!e || e.code !== 'ENOENT') continue; }
    if (copyNew(ch.file, dst)) { files++; gave.set(ch.from, gave.get(ch.from) + 1); }
  }
  const at = new Date(now()).toISOString();
  const next = { taken: [...taken, ...fresh.map((c) => ({ name: c.name, at, files: gave.get(c.name) }))] };
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${recordFile}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 1) + '\n');
  fs.renameSync(tmp, recordFile);
  return { copies: fresh.map((c) => c.name), files };
}

/**
 * Stages the plugin and registers it, unless Claude Code lists it already: a plugin registered once is updated in
 * place and not registered again. Once it is registered, the plans Claude Code Plus's uninstall copied out are taken
 * in (takeCopies()).
 * `claude` is the program's path; `resources` and `schedules` are the window's choices, as stage() takes them.
 * Resolves to { ok, step?, said, changed, newer?, tie?, took?, python? }, `newer` or `tie` the
 * build whose copy was left staged (stage()), `took` takeCopies()'s answer when it took from a copy, with `error` when
 * that failed, and `python` what stage() found of an earlier copy's Python files. The conversations of `config` count
 * for those, with the other Claude Code folders stage() looks at (configsOf()).
 */
async function register({ claude, env = process.env, config = configDir(env), home, from, build, resources, schedules, configs }) {
  let staged;
  const looked = [...new Set([path.resolve(config), ...configsOf(configs, home)])];
  try { staged = stage({ from, home, resources, schedules, configs: looked, ...(build ? { build } : {}) }); } catch (e) { return { ok: false, step: 'copying the plugin', said: (e && e.message) || String(e), changed: false }; }
  const more = staged.newer ? { newer: staged.newer } : staged.tie ? { tie: staged.tie } : {};
  /* What staging found of an earlier copy's Python files goes with every answer from here on, registered or not. */
  const told = (r) => (staged.python ? { ...r, python: staged.python } : r);
  const withCopies = (r) => {
    let t;
    try { t = takeCopies({ config }); } catch (e) { return told({ ...r, took: { copies: [], files: 0, error: (e && e.message) || String(e) } }); }
    return told(t.copies.length ? { ...r, took: t } : r);
  };
  if (listed(config, REF)) return withCopies({ ok: true, said: 'registered already', changed: staged.changed, ...more });
  if (!claude) return told({ ok: false, step: 'finding the claude program', said: 'no claude program was found', changed: staged.changed });
  const added = await run(claude, ['plugin', 'marketplace', 'add', marketDir(home)], env);
  if (!added.ok) return told({ ok: false, step: 'claude plugin marketplace add', said: added.said, changed: staged.changed });
  const installed = await run(claude, ['plugin', 'install', REF], env);
  if (!installed.ok) return told({ ok: false, step: `claude plugin install ${REF}`, said: installed.said, changed: staged.changed });
  if (!listed(config, REF)) return told({ ok: false, step: `claude plugin install ${REF}`, said: 'Claude Code does not list it afterwards', changed: staged.changed });
  return withCopies({ ok: true, said: installed.said, changed: staged.changed, ...more });
}

/** agent-work-plan registered under another marketplace, listed in installed_plugins.json or named in settings.json,
    and not disabled there. */
function copiesLoaded(config = configDir()) {
  const r = record(config, 'installed_plugins.json');
  const listedRefs = r && typeof r === 'object' && r.plugins && typeof r.plugins === 'object' ? Object.keys(r.plugins) : [];
  const d = readJson(path.join(config, 'settings.json'));
  const set = d && typeof d === 'object' && d.enabledPlugins && typeof d.enabledPlugins === 'object' ? Object.keys(d.enabledPlugins) : [];
  return [...new Set([...listedRefs, ...set])].filter((ref) => ref !== REF && ref.split('@')[0] === PLUGIN && enabledIn(config, ref)).sort();
}

/** The folders Claude Code's records name for the marketplace `market`: known_marketplaces.json and settings.json. */
function marketFolders(config, market) {
  const out = [];
  const known = record(config, 'known_marketplaces.json');
  const m = known && typeof known === 'object' ? known[market] : null;
  const s = readJson(path.join(config, 'settings.json'));
  const extra = s && typeof s === 'object' && s.extraKnownMarketplaces && typeof s.extraKnownMarketplaces === 'object' ? s.extraKnownMarketplaces[market] : null;
  for (const e of [m, extra]) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.installLocation === 'string') out.push(e.installLocation);
    if (e.source && typeof e.source === 'object' && typeof e.source.path === 'string') out.push(e.source.path);
  }
  return [...new Set(out.filter(Boolean))];
}

/** The id of the extension whose global storage `dir` is in, lower case, or '' when it is in none. */
function ownerOf(dir) {
  const parts = path.resolve(String(dir || '')).split(/[\\/]+/);
  const i = parts.map((p) => p.toLowerCase()).lastIndexOf('globalstorage');
  const id = i >= 0 ? parts[i + 1] || '' : '';
  return /^[\w-]+\.[\w.-]+$/.test(id) ? id.toLowerCase() : '';
}

/** Whether an editor on this machine holds a copy of extension `id` it has not marked for deletion. */
const installedHere = (id, home = os.homedir()) => copies.roots(undefined, home).some((d) => copies.liveCopies(d, id).length > 0);

/*
 * Whether an installed extension keeps the copy `ref` up to date. Its marketplace's folder in an extension's global
 * storage: that extension is installed (`installed(id)`) and is not one Agent Tower replaces. In a folder of no
 * extension: the folder is there. With no folder on record, nothing tells it apart from a kept one, so it counts as kept.
 */
function kept(config, ref, installed = installedHere) {
  const dirs = marketFolders(config, ref.slice(ref.indexOf('@') + 1));
  const owners = [...new Set(dirs.map(ownerOf).filter(Boolean))];
  if (owners.length) return owners.some((id) => { if (REPLACED.includes(id)) return false; try { return !!installed(id); } catch (_) { return true; } });
  return !dirs.length || dirs.some((d) => fs.existsSync(d));
}

/** The other copies of this plugin Claude Code loads that no installed extension keeps. */
function strays({ config = configDir(), installed } = {}) {
  return copiesLoaded(config).filter((ref) => !kept(config, ref, installed));
}

/**
 * Disables in Claude Code each copy strays() lists, leaving its plans where they are. Resolves to { dropped, left }:
 * the copies disabled, and those still loaded because disabling them failed (with what claude said).
 */
async function dropStrays({ claude, env = process.env, config = configDir(env), installed } = {}) {
  const dropped = [], left = [];
  for (const ref of strays({ config, installed })) {
    const r = claude ? await run(claude, ['plugin', 'disable', ref], env) : { ok: false, said: 'no claude program was found' };
    if (r.ok || ALREADY.test(r.said)) dropped.push(ref); else left.push({ ref, said: r.said });
  }
  return { dropped, left };
}

/** The record of the token mode's choices (LOADING_FILE) in Agent Tower's folder `home` (~/.agent-tower by default). */
const loadingFile = (home) => path.join(home || path.join(os.homedir(), '.agent-tower'), 'engines', 'claude', LOADING_FILE);
const loadingKey = (config) => path.resolve(String(config));

/** What LOADING_FILE holds: { newer, configs, windows }, `newer` true for a later format, whose `configs` and `windows`
    are then not read ({}). A file that is missing or does not read holds nothing. */
function loadingRecord({ home } = {}) {
  const d = readJson(loadingFile(home));
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { newer: false, configs: {}, windows: {} };
  if (typeof d.v === 'number' && d.v > LOADING_FORMAT) return { newer: true, configs: {}, windows: {} };
  const map = (x) => (d.v === LOADING_FORMAT && x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  return { newer: false, configs: map(d.configs), windows: map(d.windows) };
}

const choiceIn = (configs, config) => {
  const e = configs[loadingKey(config)];
  return e && typeof e === 'object' && typeof e.unload === 'boolean' && Number.isFinite(e.at) ? e : null;
};

/** The choice the record keeps for Claude Code's folder `config`, or null. */
const loadingChoice = ({ home, config = configDir() } = {}) => choiceIn(loadingRecord({ home }).configs, config);

/* Whether a window whose choice is `mine` may follow it while the record keeps `had`: there is none, it is the same way,
   it is later, or it is that window's own. */
const mayFollow = (had, mine) => !had || had.unload === mine.unload || mine.at > had.at || (!!mine.writer && had.writer === mine.writer);
/* Whether the record then keeps `mine` in place of `had`. */
const keepsMine = (had, mine) => !had || had.unload !== mine.unload || mine.at > had.at || (had.writer === mine.writer && had.mode !== mine.mode);

const noteOf = (n) => (n && typeof n === 'object' && Number.isInteger(n.pid) && n.pid > 0 ? n : null);
/* Whether the window note `n` is of may still be running: on this machine (pid domain `own`), its process with the start
   it noted; on another, whose processes cannot be looked at from here, a note written in the last NOTE_TTL_MS. A window
   whose note was dropped notes itself again on its next pass. */
const noteLive = (n, own, now) => !!noteOf(n) && (String(n.domain || '') === own ? procStart.alive(n.pid, n.start || null) : now - (Number(n.at) || 0) < NOTE_TTL_MS);

/*
 * Whether this window may follow the token mode's choice `mine` for Claude Code's folder `config`, keeping it in the
 * record, with the other folders' choices, when it is the one to keep. The window also notes itself in the record's
 * `windows` once, when no note of its process is there, whether it follows its choice or defers; notes of this machine
 * whose process has gone are dropped then. Two windows that write at the same moment can both follow theirs once; at
 * its next pass the one whose choice is not kept defers, and a note one of them lost is written again.
 */
function takeChoice({ home, config, mine, build }) {
  const rec = loadingRecord({ home });
  if (rec.newer) return false;
  const had = choiceIn(rec.configs, config);
  const follows = mayFollow(had, mine);
  const keep = follows && keepsMine(had, mine);
  const note = mine.writer ? noteOf(rec.windows[mine.writer]) : null;
  const noted = !mine.writer || (!!note && note.pid === process.pid);
  if (!keep && noted) return follows;
  const b = build || buildOf();
  const built = { version: b.version, installed: b.installed, build: b.build || '' };
  const own = String(pythons.ownDomain() || ''), now = Date.now();
  const windows = {};
  for (const [w, n] of Object.entries(rec.windows)) if (w !== mine.writer && noteLive(n, own, now)) windows[w] = n;
  if (mine.writer) {
    windows[mine.writer] = noted ? note : { pid: process.pid, start: procStart.startOf(process.pid) || '', domain: own, window: mine.window, app: mine.app,
      build: built, at: now };
  }
  const configs = keep ? { ...rec.configs, [loadingKey(config)]: { ...mine, pid: process.pid, machine: pythons.machineName(), build: built } } : rec.configs;
  const file = loadingFile(home);
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify({ v: LOADING_FORMAT, configs, windows }, null, 1) + '\n');
    fs.renameSync(tmp, file);
  } catch (_) {
    /* A folder that cannot be written keeps no record: the window follows its mode, as a build without one did. */
    try { fs.unlinkSync(tmp); } catch (_e) { /* not made */ }
  }
  return follows;
}

/* The Agent Tower windows of this machine whose entries for the supervisors (src/supervisors/window.js, in `shared`) are
   live, other than this one: [{ pid, window }]. Every build writes them, and they name no build. */
function windowsHere(shared) {
  const own = String(pythons.ownDomain() || '');
  let list = [];
  try { list = windowEntries.others(path.join(shared || sharedHome(), 'supervisors'), { self: process.pid, domain: own }); } catch (_) { list = []; }
  return list.filter((e) => windowEntries.checkable(e.domain, own)).map((e) => ({ pid: e.pid, window: typeof e.name === 'string' ? e.name : '' }));
}

/**
 * The windows of this machine that note nothing in the record (LOADING_FILE in `home`), as a build from before it does:
 * those windowsHere() lists (supervisors' entries in `shared`, ~/.agent-work-plan) with no live note of their process.
 * [{ pid, start, window }], `start` the process's start (src/supervisors/proc-start.js), '' where it cannot be read.
 */
function unnoted({ home, shared } = {}) {
  const own = String(pythons.ownDomain() || ''), now = Date.now();
  const noted = new Set(Object.values(loadingRecord({ home }).windows).filter((n) => noteLive(n, own, now) && String(n.domain || '') === own).map((n) => n.pid));
  return windowsHere(shared).filter((w) => !noted.has(w.pid)).map((w) => ({ ...w, start: procStart.startOf(w.pid) || '' }));
}

/* Whether every window of `by` (unnoted()) has gone: its entry is no longer live, or its pid runs no process of the
   start noted. False for none. */
function writersGone(by, shared) {
  if (!Array.isArray(by) || !by.length) return false;
  const live = new Set(windowsHere(shared).map((w) => w.pid));
  return by.every((w) => !live.has(w.pid) || !procStart.alive(w.pid, w.start || null));
}

/* settings.json of Claude Code's folder `config` as it stands, to tell whether something wrote it since. */
const settingsStat = (config) => { try { const s = fs.statSync(path.join(config, 'settings.json')); return `${s.ino}:${s.size}:${s.mtimeMs}`; } catch (_) { return ''; } };

/*
 * A window's turns (follow() `turns`), which it keeps from pass to pass:
 *   set      what it last had Claude Code do, { unload, stat }, `stat` settings.json just after (settingsStat)
 *   undone   how many passes in a row found that undone: the plugin the other way again, settings.json written since
 *   held     while it leaves Claude Code's settings as they are: { at, unload, mode, choice, by, since }, `choice` the
 *            time of the choice it held at, `by` the windows unnoted() named then, `since` when settings.json was last
 *            written
 *   freed    why the last hold ended, for the log: 'gone', 'changed', 'settled' or 'deferred'; '' otherwise
 */
const clearTurns = (t) => { t.freed = t.held ? 'deferred' : ''; t.set = null; t.undone = 0; t.held = null; };

/*
 * Whether a window with turns `t` leaves Claude Code's settings as they are this pass, whose choice `mine` has them
 * the way of `unload` and `need` says whether that takes a change. Only a writer that keeps no record changes them back
 * while this window may follow its choice: a window of this build whose choice is the other way and later notes it
 * first, and this one then defers. UNDONE_TIMES passes in a row that find its change undone have it hold. It holds until
 * the windows unnoted() named have gone (then it changes the settings once more), its choice changes (the user changed
 * the mode here, which is the only way out when none was named), or the settings are as it has them.
 */
function holds(t, { unload, mine, need, config, home, shared }) {
  t.freed = '';
  if (!need) {
    if (t.held) t.freed = 'settled';
    t.held = null;
    t.undone = 0;
    return false;
  }
  if (t.held) {
    if (t.held.unload !== unload || t.held.choice !== mine.at || t.held.mode !== mine.mode) t.freed = 'changed';
    else if (writersGone(t.held.by, shared)) t.freed = 'gone';
    else return true;
    t.held = null;
    t.undone = 0;
    t.set = null;
    return false;
  }
  const undone = !!t.set && t.set.unload === unload && t.set.stat !== settingsStat(config);
  t.undone = undone ? (Number(t.undone) || 0) + 1 : 0;
  if (t.undone < UNDONE_TIMES) return false;
  let since = 0;
  try { since = fs.statSync(path.join(config, 'settings.json')).mtimeMs; } catch (_) { since = 0; }
  t.held = { at: Date.now(), unload, mode: mine.mode, choice: mine.at, by: unnoted({ home, shared }), since };
  return true;
}

/**
 * Has Claude Code load this copy, registered already, unless `unload` keeps it off. The mark in the plan folder says
 * the token mode disabled it, so a plugin the user disabled is left alone; the YIELDED_MARKER an earlier build left is
 * taken as one too.
 *
 * `choice` is the window's: { mode, at, how, window, app, writer }, `at` when it took up `mode` and `how` 'started' or
 * 'changed', `writer` naming the window. With it, the window follows the mode only when the record (LOADING_FILE in
 * `home`) keeps no choice the other way that is later than this one and not the window's own, and nothing is changed
 * while the record is of a later format; `build` (buildOf()) is noted with a choice kept, and with the window's note.
 * Without it, as for a caller that keeps no record, the mode is followed. With `turns` as well (an object the window
 * keeps, holds() above), a change found undone UNDONE_TIMES passes in a row has the window leave the settings as they
 * are; `shared` is the folder of the supervisors' window entries (~/.agent-work-plan).
 * Resolves to 'unloaded', 'loaded', 'left', 'failed', 'deferred', the last when another window's choice decides, or
 * 'held', while the window leaves the settings to a writer that keeps no record.
 */
async function follow({ unload, claude, env = process.env, config = configDir(env), choice, home, build, turns, shared }) {
  let mine = null;
  if (choice && typeof choice === 'object') {
    mine = { unload: !!unload, mode: String(choice.mode || ''), at: Number(choice.at) || 0, how: choice.how === 'changed' ? 'changed' : 'started',
      window: String(choice.window || ''), app: String(choice.app || ''), writer: String(choice.writer || '') };
    if (!takeChoice({ home, config, mine, build })) { if (turns && typeof turns === 'object') clearTurns(turns); return 'deferred'; }
  }
  const t = mine && turns && typeof turns === 'object' ? turns : null;
  const marks = { unload: path.join(planDir(config), UNLOADED_MARKER), other: path.join(planDir(config), YIELDED_MARKER) };
  const marked = () => fs.existsSync(marks.unload) || fs.existsSync(marks.other);
  const drop = () => { for (const f of Object.values(marks)) { try { fs.unlinkSync(f); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; } } };
  const on = listed(config, REF) && enabledIn(config, REF);
  if (t && holds(t, { unload: !!unload, mine, need: unload ? on : marked() && !on && listed(config, REF), config, home, shared })) return 'held';
  const did = () => { if (t) t.set = { unload: !!unload, stat: settingsStat(config) }; };
  if (unload) {
    if (!on) return marked() ? 'unloaded' : 'left';
    if (!claude) return 'failed';
    fs.mkdirSync(planDir(config), { recursive: true });
    fs.writeFileSync(marks.unload, new Date().toISOString() + '\n');
    const r = await run(claude, ['plugin', 'disable', REF], env);
    if (!r.ok && !ALREADY.test(r.said)) return 'failed';
    did();
    return 'unloaded';
  }
  if (!marked()) return 'left';
  if (on || !listed(config, REF)) { drop(); return 'left'; }
  if (!claude) return 'failed';
  const r = await run(claude, ['plugin', 'enable', REF], env);
  if (!r.ok && !ALREADY.test(r.said)) return 'failed';
  drop();
  did();
  return 'loaded';
}

const followTokenMode = (opts) => follow(opts);

/** The files the plans folder `dir` keeps for conversation `id`: [{ path, bytes, plan }], `plan` true for the plan
    itself and the rows closed from it (sessions.js planFilesOf). */
const sideFiles = (id, dir = planDir()) => planFilesOf(dir, id);

/** Deletes the files sideFiles() lists for conversation `id`, and its plan's lock folder when it is empty. Returns the
    paths removed. */
const removeSessionFiles = (id, dir = planDir()) => removePlanFiles(dir, id);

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
    const lock = /\.lock$/i.test(name), temp = !lock && TEMP_FILE.test(name);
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
  for (const m of [UNLOADED_MARKER, YIELDED_MARKER]) { try { fs.unlinkSync(path.join(planDir(config), m)); } catch (_) { /* none */ } }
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
  for (const m of [UNLOADED_MARKER, YIELDED_MARKER]) { try { fs.unlinkSync(path.join(planDir(config), m)); } catch (_) { /* none */ } }
  return { ...reg, said: `Claude Code loads ${REF} again`, enabled: true };
}

/** Whether Claude Code's records name this plugin's marketplace: known_marketplaces.json, or settings.json's
    extraKnownMarketplaces, where `claude plugin marketplace add` declares a folder. */
function marketKnown(config) {
  const has = (o) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, MARKETPLACE);
  const s = readJson(path.join(config, 'settings.json'));
  return has(record(config, 'known_marketplaces.json')) || has(s && typeof s === 'object' ? s.extraKnownMarketplaces : null);
}

/*
 * The files and folders of Claude Code's folder `config` that `claude plugin uninstall` and `marketplace remove`
 * write, those there that this process cannot write. In a folder only partly writable the uninstall can delete the
 * plans folder and then fail on a record, so nothing is run while one is listed.
 */
function unwritable(config) {
  const out = [];
  for (const p of [config, path.join(config, 'settings.json'), path.join(config, 'plugins'), path.join(config, 'plugins', 'installed_plugins.json'),
    path.join(config, 'plugins', 'known_marketplaces.json'), dataRoot(config), planDir(config)]) {
    try { fs.accessSync(p, fs.constants.W_OK); } catch (e) { if (!e || e.code !== 'ENOENT') out.push(p); }
  }
  return out;
}

/* The bytecode the hooks' Python leaves in the plans folder is not copied with the plans. */
const BYTECODE = new Set(['__pycache__', 'pycache']);
const BACKUP_NOTE = 'WHAT-THIS-IS.txt';

/* Beside the copied plans, since nothing else says what the folder is. */
const savedNote = (config) => `These files are work plans from Agent Tower's work plan plugin for Claude Code, one group of files
for each conversation, named by its session id.

Agent Tower copied them here before removing the plugin from Claude Code, which deletes the plugin's data directory with
it. Nothing reads this folder; keep it or delete it.

To use them again, install Agent Tower, then copy these files back into
${planDir(config)}
`;

/*
 * Copies the plans folder `from` into a new folder `to`, with `note` beside the files as WHAT-THIS-IS.txt, each file
 * read back by its size. Returns `to`, or '' when the folder keeps no conversation's file (a plan, a file beside one,
 * or one in closed/ or stewards-told/). Throws when `to` is there already or a file is not copied whole.
 */
function backupPlans(from, to, note) {
  const files = filesUnder(from, (r, isDir) => (isDir ? !BYTECODE.has(path.basename(r)) : !r.endsWith('.pyc')));
  const top = (r) => r.split(path.sep)[0];
  if (!files.some((r) => SIDE_FILE.test(r) || top(r) === CLOSED_DIR || top(r) === TOLD_DIR)) return '';
  if (fs.existsSync(to)) throw new Error(`${to} is there already`);
  for (const rel of files) {
    const src = path.join(from, rel), dst = path.join(to, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    if (fs.statSync(dst).size !== fs.statSync(src).size) throw new Error(`${dst} was not copied whole`);
  }
  fs.writeFileSync(path.join(to, BACKUP_NOTE), note, 'utf8');
  return to;
}

/* The claude program run with `args`, waited for: { ok, said }, as run() gives. */
function runSync(claude, args, env = process.env, platform = process.platform) {
  let command = claude, all = args;
  if (platform === 'win32') {
    try { ({ command, args: all } = windowsLaunch({ command: claude, args, env })); } catch (e) { return { ok: false, said: (e && e.message) || String(e) }; }
  }
  const r = cp.spawnSync(command, all, { timeout: TIMEOUT_MS, windowsHide: true, env, encoding: 'utf8' });
  const ok = !r.error && r.status === 0;
  const text = (String(r.stdout || '') + String(r.stderr || '')).trim();
  return { ok, said: text ? text.split('\n').pop().trim() : r.error ? r.error.message : ok ? '' : `it exited with ${r.status}` };
}

/**
 * Takes the plugin out of Claude Code's folder `config`, synchronously, for the uninstall hook, which runs with plain
 * Node once no editor holds a copy of Agent Tower (src/uninstall.js). `home` is the ~/.agent-tower folder, `claude` the
 * program to run: by default the one a channel naming none starts (src/engines/claude/launch.js findProgram), and none
 * when it is ''.
 *
 * In order, stopping at the first step that cannot be done:
 *   1. Neither the plugin nor its marketplace registered in `config`: the marketplace folder is deleted.
 *   2. No claude program: the marketplace folder is deleted, so that no Claude Code loads the plugin, and the
 *      registration and the plans are left where they are.
 *   3. A file or folder of `config` the commands write cannot be written: the registration and the plans are left
 *      where they are, and the marketplace folder is deleted, so that no Claude Code loads the plugin.
 *   4. The plans are copied to <home>/backup/plans-<stamp>/claude/ (backupPlans()); when they cannot be, the
 *      registration and the plans are left where they are, and the marketplace folder is deleted as in step 3.
 *   5. `claude plugin uninstall`, which deletes the plans folder, and `claude plugin marketplace remove`, each read back
 *      from Claude Code's records; the marketplace folder stays while either is still there.
 *   6. The marketplace folder is deleted.
 *
 * Returns { outcome, kept, said }: `outcome` 'removed', 'not registered', 'no claude program', 'not writable',
 * 'copy failed' or 'failed'; `kept` the folder the plans were copied to, '' when none were; `said` a line for the log.
 * Each step is safe to run again.
 */
function removeSync({ claude, env = process.env, config = configDir(env), home, stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const staged = marketDir(home);
  const dropStaged = () => {
    try { fs.rmSync(staged, { recursive: true, force: true }); } catch (e) { return `; its marketplace folder ${staged} could not be deleted: ${(e && e.message) || e}`; }
    try { fs.rmdirSync(path.dirname(staged)); } catch (_) { /* not empty, or not there */ }
    return '';
  };
  const registered = listed(config, REF);
  if (!registered && !marketKnown(config)) return { outcome: 'not registered', kept: '', said: `${REF} is not registered in ${config}${dropStaged()}` };
  const program = claude !== undefined ? claude : require('../../../src/engines/claude/launch').findProgram({ env });
  if (!program) {
    return { outcome: 'no claude program', kept: '', said: `no claude program was found to take ${REF} out of ${config}, so it stays registered there with its plans; `
      + `its marketplace folder is deleted, so Claude Code does not load it${dropStaged()}` };
  }
  const locked = unwritable(config);
  if (locked.length) {
    return { outcome: 'not writable', kept: '', said: `${locked.join(', ')} cannot be written, so ${REF} was left registered in ${config} with its plans; `
      + `its marketplace folder is deleted, so Claude Code does not load it${dropStaged()}` };
  }
  let kept = '';
  try { kept = backupPlans(planDir(config), path.join(home || path.join(os.homedir(), '.agent-tower'), 'backup', `plans-${stamp}`, 'claude'), savedNote(config)); } catch (e) {
    return { outcome: 'copy failed', kept: '', said: `the plans in ${planDir(config)} could not be copied (${(e && e.message) || e}), so ${REF} was left registered with them; `
      + `its marketplace folder is deleted, so Claude Code does not load it${dropStaged()}` };
  }
  const copied = kept ? `; its plans were copied to ${kept}` : '';
  if (registered) {
    const r = runSync(program, ['plugin', 'uninstall', REF], env);
    if (listed(config, REF)) return { outcome: 'failed', kept, said: `claude plugin uninstall ${REF} left it registered in ${config}: ${r.said}${copied}` };
  }
  if (marketKnown(config)) {
    const r = runSync(program, ['plugin', 'marketplace', 'remove', MARKETPLACE], env);
    if (marketKnown(config)) return { outcome: 'failed', kept, said: `claude plugin marketplace remove ${MARKETPLACE} left it registered in ${config}: ${r.said}${copied}` };
  }
  return { outcome: 'removed', kept, said: `${REF} was taken out of ${config}${copied}${dropStaged()}` };
}

module.exports = {
  PLUGIN, MARKETPLACE, REF, DATA, UNLOADED_MARKER, YIELDED_MARKER, SIDE_SUFFIXES, SETTLED_MS, configDir, planDir, dataDirOf, marketDir, sourceDir,
  STAGED_BY, buildOf, stampText, sameBuild, sameFolder, compareVersions, newerBuild, listed, enabledIn, copiesLoaded, marketFolders, ownerOf, installedHere, kept, strays, dropStrays, digest, fitHooks, stage, run, register,
  RESOURCES_SKILL, resourcesChoice, SCHEDULES_SKILL, schedulesChoice,
  HOOK_COMMAND, SKILL_RUN, launcherFor, programWord, skillRun, withoutNode, configsOf, PYTHONS_REL,
  COPY_PREFIX, TAKEN_FILE, uninstallCopies, takeCopies,
  follow, followTokenMode, LOADING_FILE, LOADING_FORMAT, UNDONE_TIMES, loadingFile, loadingRecord, loadingChoice, unnoted,
  sideFiles, removeSessionFiles, liveSessions, sweepOrphans, stopLoading, load, marketKnown, unwritable, backupPlans, BACKUP_NOTE, runSync, removeSync,
};
