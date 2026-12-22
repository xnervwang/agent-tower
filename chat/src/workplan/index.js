// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's side of the work plan on OpenCode: copies the OpenCode plugin (opencode-plugin/agent-work-plan) and
 * the shared scripts, which run on Node, to a fixed folder, and says what to add to OpenCode's launch.
 * No vscode API here.
 *
 * Copies go under paths.root() rather than being used from the extension's folder: that folder is named by version
 * and removed on update, while an OpenCode another window started before the update still loads the plugin and runs
 * the scripts from where it was told. (OpenCode 2's `acp` runs a private server that ends with it; it does not use the
 * shared background service.) Every editor on the machine shares that folder, so install() notes which build put the
 * copy there and leaves a newer build's copy in place.
 *
 * The scripts ran on Python in earlier builds, and an OpenCode process started before this build's copy replaced such a
 * build's keeps the plugin it loaded then, which runs <hooks>/<name>.py. So the copy keeps the Python files of the copy it
 * replaced (pythonFiles()) until no such process can be left: install() writes PYTHON_LEFT in the plans folder, which a
 * copy replaces nothing of, when its copy is the first to replace one that has them; notePythonGone() writes down for
 * this machine, once every opencode program of the user here started after that time (opencode-starts.js), that none of
 * them runs the Python files; and once every machine that may run OpenCode with this home folder wrote that down, the
 * next install() leaves them out and removes both records.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const url = require('url');
const paths = require('../paths');
const ownId = require('../host/source-id');
const pythons = require('../claude-workplan/pythons');
const { openCodeStarts } = require('./opencode-starts');
/* The note of the build that put a copy in place (STAGED_BY), the digest of a copy and how two builds compare, as for
   the Claude Code plugin's copy. */
const stamps = require('../claude-workplan');

const PLUGIN_ID = 'agent-work-plan';
/* An OpenCode session id, on 1.x and 2.x alike; the plugin and the shared scripts name plans by it. */
const SESSION_ID = /^ses_[0-9A-Za-z]{8,64}$/;
const NEEDS_V2 = 'The work plan needs OpenCode 2';
/* What the shared hooks keep for one conversation in the plans folder, <session id><suffix>: the plan and the *_SUFFIX
   files of plan_common.py. */
const SIDE_SUFFIXES = Object.freeze(['.json', '.turn', '.nudged', '.settled', '.offered', '.watermark', '.tz', '.images-told',
  '.compacted', '.briefed', '.injected', '.skills', '.skills-seen', '.skill-search-told']);
/* Beside a plan this extension also keeps the latest reply (src/host/reply-file.js), the conversation's lead
   supervisor (src/host/steward.js), its title records (src/host/title-record.js) and its model
   (src/host/model-file.js). */
const OWN_SUFFIXES = Object.freeze(['.reply.json', '.steward.json', '.title.json', '.titling.json', '.model.json']);
/* A conversation's wake-up, which the plugin's set_wakeup writes, when this extension last sent it, and the folder a
   send is claimed with (src/host/wakeups.js). */
const WAKE_SUFFIXES = Object.freeze(['.wakeup', '.woke']);
const WAKE_CLAIM = '.waking';
/* The plugin's records in stewards-told/: <session id>.json holds the lead supervisor it last named to the
   conversation, as steward.py (shared/plugin/claude/) keeps its own, and <session id>.supervisor.json the version of the
   supervisor skill a conversation that supervises was given. */
const TOLD_DIR = 'stewards-told';
const TOLD_SUFFIXES = Object.freeze(['.json', '.supervisor.json']);
/* The handoffs to the steward, their results and their temporary files: <session id>.handoff-<key>.json and so on. */
const HANDOFF = /^\.handoff-[0-9A-Za-z]{8,64}(\.result\.json|\.json|\.taken-\d+|\.\d+\.tmp|\.tmp)$/;
/* A Codex thread id, which names a Codex conversation's plan files in Codex's plan folder. */
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* Beside a Codex conversation's plan, Codex's work plan plugin also keeps its wake-up (.wakeup, .woke) and a model change
   waiting for the turn to end (.model-pending.json), and makes the lock folders <plan>.lock and <id>.wakeup.lock around
   a write. */
const THREAD_SUFFIXES = Object.freeze(['.wakeup', '.woke', '.model-pending.json']);
const THREAD_LOCKS = Object.freeze(['.json.lock', '.wakeup.lock']);

/* The plugin as it ships in this extension. */
function sourceFile() {
  return path.join(__dirname, '..', '..', 'opencode-plugin', PLUGIN_ID, 'index.js');
}

/* The folder OpenCode is told to load the plugin from. */
function pluginDir(root = paths.root()) {
  return path.join(root, 'opencode-plugin', PLUGIN_ID);
}

/* The skills' folder beside the plugin, one <name>/SKILL.md each, which the plugin reads (set_title's description). */
function skillsDir(root = paths.root()) {
  return path.join(root, 'opencode-plugin', 'skills');
}

/* The shared scripts' folder beside the plugin: what AGENT_TOWER_CHAT_HOOKS_DIR names. */
function scriptsDir(root = paths.root()) {
  return path.join(pluginDir(root), 'hooks');
}

/* Third-party code as released, beside hooks/: skill-search.js requires skillfind from vendor/skillfind. */
function vendorDir(root = paths.root()) {
  return path.join(pluginDir(root), 'vendor');
}

/* Writes `data` to `file` unless it already holds exactly that; true when it wrote. */
function writeIfDifferent(file, data) {
  try {
    if (fs.readFileSync(file).equals(data)) return false;
  } catch (_) { /* absent */ }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
  return true;
}

/* Copies the plugin into pluginDir(root). Returns { dir, file, changed }. Throws when it cannot write. */
function installPlugin({ root = paths.root(), source = sourceFile() } = {}) {
  const dir = pluginDir(root);
  const file = path.join(dir, 'index.js');
  const changed = writeIfDifferent(file, fs.readFileSync(source));
  return { dir, file, changed };
}

/*
 * Copies the shared scripts (every *.js file directly in `source`) into scriptsDir(root). Files only there are left:
 * the plugin runs scripts by name, and each machine's Python record in pythons/ there is written by whoever finds Python
 * on that machine (writeLauncher). The *.py files the source still holds are not copied: the plugin runs the scripts on
 * Node, and the Python files a copy keeps are only those carried over for the processes of earlier builds (install()).
 * Returns { dir, changed: [names written] }.
 */
function installScripts({ root = paths.root(), source }) {
  const dir = scriptsDir(root);
  const changed = [];
  for (const name of fs.readdirSync(source).sort()) {
    const from = path.join(source, name);
    if (!/\.js$/.test(name) || !fs.statSync(from).isFile()) continue;
    if (writeIfDifferent(path.join(dir, name), fs.readFileSync(from))) changed.push(name);
  }
  return { dir, changed };
}

/*
 * Copies every file under `source` (the plugin's vendor/ folder) into vendorDir(root) but Python's: its *.py files and
 * __pycache__ folders, as installScripts() leaves them. Returns { dir, changed: [paths written, relative] }.
 */
function installVendor({ root = paths.root(), source }) {
  const dir = vendorDir(root);
  const changed = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(source, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const sub = path.join(rel, e.name);
      if (e.isDirectory()) { if (e.name !== '__pycache__') walk(sub); continue; }
      if (e.name.endsWith('.py')) continue;
      if (e.isFile() && writeIfDifferent(path.join(dir, sub), fs.readFileSync(path.join(source, sub)))) changed.push(sub.split(path.sep).join('/'));
    }
  };
  walk('');
  return { dir, changed };
}

/* Copies every <name>/SKILL.md in `source` into skillsDir(root). Returns { dir, changed: [names written] }. */
function installSkills({ root = paths.root(), source }) {
  const dir = skillsDir(root);
  const changed = [];
  for (const name of fs.readdirSync(source).sort()) {
    const from = path.join(source, name, 'SKILL.md');
    if (!fs.existsSync(from)) continue;
    if (writeIfDifferent(path.join(dir, name, 'SKILL.md'), fs.readFileSync(from))) changed.push(name);
  }
  return { dir, changed };
}

/* The folder that holds the plugin and its skills, which install() replaces as one. */
function groupDir(root = paths.root()) {
  return path.join(root, 'opencode-plugin');
}

/* The plugin, its scripts, vendored code and skills as this extension ships them. */
function sourceRoot() {
  return path.join(__dirname, '..', '..', 'opencode-plugin');
}

/*
 * Puts the OpenCode plugin, its scripts, its vendored code and its skills as they are in `from` into groupDir(root),
 * replacing the copy there whole when it differs, by the rules of the Claude Code plugin's copy
 * (chat/src/claude-workplan stage()). The build that put a copy there is noted beside it (STAGED_BY): `build`, by default
 * this one's buildOf(), its `plugin` being the digest of the copy it puts there and its `id` its package's build id,
 * which names the build in the log and plays no part in which build is newer. The copy is left in place when the note
 * names a build newer than `build` (newerBuild()), or one of which neither is newer, unless it names `build` itself
 * (sameBuild()) or its folder on this machine (sameFolder()). A note is believed only while the folder still holds what
 * it says was put there: a build that keeps no note copies its files over whatever is there, one by one, and the copy
 * it leaves is its own whatever the note says.
 *
 * The copy is assembled in a folder of its own beside groupDir(root) and renamed into place, so no reader sees part of
 * one build's files beside another's, and files only the replaced copy had go with it. The machines' Python records in
 * hooks/pythons/ (writeLauncher) are carried over, and so are the Python files of the copy in place (pythonFiles()) while
 * an OpenCode process started before they were first replaced may still run them: when there is no PYTHON_LEFT yet and
 * the copy in place has them, or while not every machine wrote down that none of its processes is that old
 * (pythonCleared()). They are carried before the digest is taken, so that the copy in place, which has them, is not
 * replaced again at each start. The first copy to replace one with them writes PYTHON_LEFT, at the time it is in
 * place; the first copy without them once they are cleared removes PYTHON_LEFT and what each machine wrote down. `machine`
 * and `now` are for the checks. Returns { dir, changed }, with `newer`, the note of a newer build whose copy was left,
 * or `tie`, that of a build neither newer nor older. Throws when it cannot write.
 */
function install({ root = paths.root(), from = sourceRoot(), build = null, machine = pythons.machineName(), now = Date.now() } = {}) {
  const to = groupDir(root);
  const tag = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const stageRoot = `${tag}.new`, old = `${tag}.old`;
  const next = groupDir(stageRoot);
  const dir = pluginDir(root);
  const plans = plansOf(root);
  let aside = false;
  try {
    installPlugin({ root: stageRoot, source: path.join(from, PLUGIN_ID, 'index.js') });
    installScripts({ root: stageRoot, source: path.join(from, PLUGIN_ID, 'hooks') });
    installVendor({ root: stageRoot, source: path.join(from, PLUGIN_ID, 'vendor') });
    installSkills({ root: stageRoot, source: path.join(from, 'skills') });
    const left = atIn(path.join(plans, PYTHON_LEFT));
    const held = pythonFiles(to);
    const first = !left && held.some((r) => r.endsWith('.py'));
    const carry = first || (left > 0 && !pythonCleared(root, left, machine, now));
    if (carry) carryFiles(to, next, held);
    /* Once they are cleared, the copy in place is one without them, and nothing is left to wait for. */
    const settle = () => { if (left && !carry) dropPythonRecords(plans); };
    const want = stamps.digest(next);
    const have = stamps.digest(to);
    if (want && have === want) { settle(); return { dir, changed: false }; }
    const me = { ...(build || stamps.buildOf()), plugin: want };
    let noted = null;
    try { noted = JSON.parse(fs.readFileSync(path.join(to, stamps.STAGED_BY), 'utf8')); } catch (_) { noted = null; }
    if (!noted || typeof noted !== 'object' || Array.isArray(noted) || noted.plugin !== have) noted = null;
    if (noted && stamps.newerBuild(noted, me)) return { dir, changed: false, newer: noted };
    if (noted && !stamps.newerBuild(me, noted) && !stamps.sameBuild(noted, me) && !stamps.sameFolder(noted, me)) return { dir, changed: false, tie: noted };
    fs.writeFileSync(path.join(next, stamps.STAGED_BY), JSON.stringify(me) + '\n');
    pythons.carry(path.join(to, PLUGIN_ID, 'hooks'), path.join(next, PLUGIN_ID, 'hooks'));
    try { fs.renameSync(to, old); aside = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    try { fs.renameSync(next, to); } catch (e) {
      if (aside && !fs.existsSync(to)) { try { fs.renameSync(old, to); aside = false; } catch (_) { /* left beside it */ } }
      /* Another window renamed the same copy into place first. */
      if (stamps.digest(to) !== want) throw e;
    }
    /* Taken once the copy is in place: an OpenCode started after it loads this copy's plugin. */
    if (first) notePythonLeft(plans, Math.max(now, Date.now()));
    settle();
    return { dir, changed: true };
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
    if (aside && fs.existsSync(to)) fs.rmSync(old, { recursive: true, force: true });
  }
}

/*
 * The records of the Python files a copy keeps (install()), in the plans folder beside the copy, which a copy replaces
 * nothing of: PYTHON_LEFT holds { at }, the time the first copy that runs the scripts on Node was in place of one with
 * them, and pythonClearFile(machine) the same { at } once no opencode program of that machine started before it. One
 * file per machine, so that machines writing at once lose nothing. The plugin is loaded as OpenCode starts, so an
 * OpenCode that started after `at` loaded a plugin that runs only the .js files, and so does every one started later.
 */
const PYTHON_LEFT = 'python-left.json';
const pythonClearFile = (machine) => `python-clear.${machine}.json`;
const PYTHON_CLEAR = /^python-clear\..+\.json$/;

const plansOf = (root) => path.join(root, 'plans');
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
/* The time the file `file` holds as { at }, 0 when it holds none. */
const atIn = (file) => { try { return Number(JSON.parse(fs.readFileSync(file, 'utf8')).at) || 0; } catch (_) { return 0; } };

/*
 * The files of the copy in groupDir `group` that only the plugin of a build that ran the scripts on Python uses, relative
 * to `group`: its hooks/*.py, the hooks/launcher.json earlier builds wrote, and the *.py of vendor/, from where
 * skill-search.py imports skillfind.
 */
function pythonFiles(group) {
  const out = [];
  const hooks = path.join(PLUGIN_ID, 'hooks');
  let names = [];
  try { names = fs.readdirSync(path.join(group, hooks)); } catch (_) { names = []; }
  for (const n of names.sort()) if ((n.endsWith('.py') || n === 'launcher.json') && isFile(path.join(group, hooks, n))) out.push(path.join(hooks, n));
  const walk = (rel) => {
    let list = [];
    try { list = fs.readdirSync(path.join(group, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) { if (e.name !== '__pycache__') walk(r); } else if (e.isFile() && e.name.endsWith('.py')) out.push(r);
    }
  };
  walk(path.join(PLUGIN_ID, 'vendor'));
  return out;
}

/* Copies each of `files` (relative paths) from groupDir `from` into groupDir `to` where `to` has none. */
function carryFiles(from, to, files) {
  for (const rel of files) {
    const dst = path.join(to, rel);
    if (fs.existsSync(dst)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(from, rel), dst);
  }
}

/* The machines that may run OpenCode with the copy of `root`: `machine`, and each with a Python record in the copy's
   hooks/pythons/ that a machine rewrote within RECORD_TTL_MS (writeLauncher, which each machine's windows rewrite). */
function machinesOf(root, machine, now) {
  const out = new Set([machine]);
  const hooks = scriptsDir(root);
  for (const n of pythons.names(hooks)) {
    try { if (now - fs.statSync(path.join(hooks, pythons.DIR, n)).mtimeMs <= pythons.RECORD_TTL_MS) out.add(n); } catch (_) { /* gone */ }
  }
  return [...out];
}

/* Whether every machine that may run OpenCode with the copy of `root` wrote down that none of its opencode programs
   started before `at`. */
const pythonCleared = (root, at, machine, now) => machinesOf(root, machine, now).every((m) => atIn(path.join(plansOf(root), pythonClearFile(m))) === at);

/* Writes PYTHON_LEFT with `at` in `plans`, unless a window writing at once wrote it first. */
function notePythonLeft(plans, at) {
  try {
    fs.mkdirSync(plans, { recursive: true });
    fs.writeFileSync(path.join(plans, PYTHON_LEFT), `${JSON.stringify({ at })}\n`, { flag: 'wx' });
  } catch (_) { /* there already, or written by the next copy that replaces one with Python files */ }
}

function dropPythonRecords(plans) {
  let list = [];
  try { list = fs.readdirSync(plans); } catch (_) { return; }
  for (const n of list) if (n === PYTHON_LEFT || PYTHON_CLEAR.test(n)) { try { fs.unlinkSync(path.join(plans, n)); } catch (_) { /* gone */ } }
}

/*
 * For this machine: once every opencode program of the user running here started after the time in PYTHON_LEFT
 * (`starts()`, opencode-starts.js), writes that down (pythonClearFile(machine)), so that the next install() on the last
 * machine to write it leaves the Python files out. Nothing is written while one started earlier, nor when the start
 * times cannot be read. The windows call it at each start, after install(). Resolves to whether this machine's record is
 * written. `starts` and `machine` are for the checks.
 */
async function notePythonGone({ root = paths.root(), starts = openCodeStarts, machine = pythons.machineName() } = {}) {
  const plans = plansOf(root);
  const at = atIn(path.join(plans, PYTHON_LEFT));
  if (!at) return false;
  const file = path.join(plans, pythonClearFile(machine));
  if (atIn(file) === at) return true;
  let list = null;
  try { list = await starts(); } catch (_) { list = null; }
  if (!Array.isArray(list) || list.some((ms) => !(ms > at))) return false;
  try { fs.writeFileSync(file, `${JSON.stringify({ at })}\n`); } catch (_) { return false; }
  return true;
}

function majorOf(version) {
  if (typeof version === 'number') return version;
  return version && typeof version.major === 'number' ? version.major : 0;
}

/* `dir`, and its real path when a symbolic link leads to it, for a folder that may not exist yet. */
function spellings(dir) {
  let at = dir;
  let rest = '';
  for (;;) {
    try {
      const real = path.join(fs.realpathSync(at), rest);
      return real === dir ? [dir] : [dir, real];
    } catch (_) {
      const up = path.dirname(at);
      if (up === at) return [dir];
      rest = path.join(path.basename(at), rest);
      at = up;
    }
  }
}

/*
 * The inline OpenCode configuration the work plan needs for OpenCode `version` ({ major } or a number). It is merged
 * over the launch's own (src/opencode acpLaunch `config`), where arrays are appended, so these rules come last and win.
 * OpenCode 2 takes the plugin's folder under `plugins`, and two rules that let the model read the plans folder, which
 * is outside every project, without asking: the plan text tells it to read the plan after a compaction. Writing there
 * still asks; the plan tools write without going through a permission. OpenCode matches these rules against canonical
 * paths, so a folder reached through a symbolic link is listed under both names. OpenCode 1 gets a file URL under
 * `plugin`, where the plugin only logs that it needs OpenCode 2.
 */
function configFor(version, { dir = pluginDir(), plans = planDir() } = {}) {
  if (majorOf(version) >= 2) {
    const permissions = [];
    for (const p of spellings(plans)) {
      permissions.push({ action: 'external_directory', resource: `${p}/*`, effect: 'allow' },
        { action: 'read', resource: `${p}/*`, effect: 'allow' });
    }
    return { plugins: [dir], permissions };
  }
  return { plugin: [url.pathToFileURL(path.join(dir, 'index.js')).href] };
}

/* The environment of the plugin and the shared scripts it runs; AGENT_TOWER_OPENCODE_ID is the source id this window
   registered (src/host/source-id.js). */
function pluginEnv({ hooksDir = scriptsDir(), home = paths.root() } = {}) {
  return { AGENT_TOWER_CHAT_HOOKS_DIR: hooksDir, AGENT_TOWER_CHAT_HOME: home, [ownId.ENV]: ownId.current() };
}

/* Whether conversations on OpenCode `version` keep a work plan; `message` is what to tell the user when they do not. */
function support(version) {
  const major = majorOf(version);
  if (major >= 2) return { workPlan: true, message: '' };
  const named = version && version.text ? `, and this is OpenCode ${version.text}` : '';
  return { workPlan: false, message: `${NEEDS_V2}${named}. Update OpenCode to keep a work plan in these conversations.` };
}

/* For the Agent Tower source: the folder of plan files, and one conversation's plan (null when the id is not an OpenCode
   session id). */
function planDir() {
  return paths.plansDir();
}

function planPath(sessionId) {
  return typeof sessionId === 'string' && SESSION_ID.test(sessionId) ? path.join(planDir(), `${sessionId}.json`) : null;
}

/*
 * Removes a deleted conversation's plan, the files the hooks and this extension keep beside it (its wake-up too), any handoff to its steward
 * left behind, its rows moved to closed/ and the plugin's record in stewards-told/. Agent Tower only reads the plans folder, so nothing else clears them. Only
 * names built from a session id of OpenCode's shape are touched. Returns the names removed, relative to `dir`.
 */
function removePlan(sessionId, dir = planDir()) {
  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return [];
  const removed = removeFiles(sessionId, dir, WAKE_SUFFIXES);
  try {
    const claim = path.join(dir, `${sessionId}${WAKE_CLAIM}`);
    if (fs.existsSync(claim)) { fs.rmSync(claim, { recursive: true, force: true }); removed.push(`${sessionId}${WAKE_CLAIM}`); }
  } catch (_) { /* in use */ }
  return removed;
}

/*
 * removePlan for a Codex conversation, in Codex's plan folder `dir` (src/host/engine-source.js planDirFor): the same
 * files, the ones only Codex's plugin keeps, and its lock folders, which are removed only when empty. Only names built
 * from a Codex thread id are touched.
 */
function removeThreadPlan(threadId, dir) {
  if (typeof threadId !== 'string' || !THREAD_ID.test(threadId) || typeof dir !== 'string' || !dir) return [];
  const removed = removeFiles(threadId, dir, THREAD_SUFFIXES);
  for (const lock of THREAD_LOCKS) {
    try { fs.rmdirSync(path.join(dir, `${threadId}${lock}`)); removed.push(`${threadId}${lock}`); } catch (_) { /* not there, or in use */ }
  }
  return removed;
}

function removeFiles(id, dir, extra) {
  let handoffs = [];
  try { handoffs = fs.readdirSync(dir).filter((n) => n.startsWith(id) && HANDOFF.test(n.slice(id.length))).sort(); } catch (_) { /* no folder */ }
  const names = [...SIDE_SUFFIXES, ...OWN_SUFFIXES, ...extra].map((s) => `${id}${s}`)
    .concat(handoffs, path.join('closed', `${id}.json`), ...TOLD_SUFFIXES.map((s) => path.join(TOLD_DIR, `${id}${s}`)));
  const removed = [];
  for (const name of names) {
    try { fs.unlinkSync(path.join(dir, name)); removed.push(name); } catch (_) { /* not there */ }
  }
  return removed;
}

/*
 * One conversation's image folder, as the shared hooks name it (plan_agent.py scratch_dir: <root>/scratch/<id>), or
 * null unless `sessionId` matches SESSION_ID. Nothing creates it here; the model does when it first saves an image.
 */
function scratchDir(sessionId, root = paths.root()) {
  return typeof sessionId === 'string' && SESSION_ID.test(sessionId) ? path.join(root, 'scratch', sessionId) : null;
}

/*
 * Removes a deleted conversation's scratch folder and everything in it. A symbolic link there is removed, not
 * followed. Returns whether there was something to remove.
 */
function removeScratch(sessionId, root = paths.root()) {
  const dir = scratchDir(sessionId, root);
  if (!dir) return false;
  try { fs.lstatSync(dir); } catch (_) { return false; }
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

/*
 * Tells the plugin which Python to start on this machine: `python` is the result of findPython in
 * src/shared/python-runtime.js, null when there is none. Several machines can share one home folder (a home on NFS),
 * and with it this folder, while each has its own Python, so each machine keeps a record of its own beside the scripts,
 * pythons/<machine>, as chat/src/claude-workplan/pythons.js writeRecord() keeps them for the Claude Code and Codex
 * plugins (`machine` is its machineName()). Its first line is the command that starts Python, which OpenCode runs
 * without a shell, and an empty record says this machine has none. This build's plugin runs the scripts on Node and reads
 * no record; the plugin of an earlier build, still loaded in an OpenCode started before this build's copy replaced its
 * own, reads the record of the machine it runs on (its index.js launcher()), and install() counts the machines with a
 * record among those that may still run one (machinesOf()). Called again with the same Python, it marks the record as
 * rewritten, so that another machine does not remove it as one nobody uses. Returns whether the record changed.
 */
function writeLauncher(python, dir = scriptsDir(), machine = pythons.machineName()) {
  return pythons.writeRecord(dir, machine, python || null);
}

module.exports = {
  PLUGIN_ID,
  SESSION_ID,
  sourceFile,
  pluginDir,
  scriptsDir,
  vendorDir,
  skillsDir,
  installPlugin,
  installScripts,
  installVendor,
  installSkills,
  install,
  groupDir,
  sourceRoot,
  configFor,
  pluginEnv,
  support,
  planDir,
  planPath,
  writeLauncher,
  notePythonGone,
  pythonFiles,
  PYTHON_LEFT,
  pythonClearFile,
  removePlan,
  removeThreadPlan,
  scratchDir,
  removeScratch,
  SIDE_SUFFIXES,
  OWN_SUFFIXES,
  WAKE_SUFFIXES,
  THREAD_SUFFIXES,
};
