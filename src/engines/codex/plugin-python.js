// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Python files of the work plan plugin in a CODEX_HOME, once Codex holds a copy whose hooks and MCP server all start
 * the Node form of their scripts (plugin.js fitHooks), and when they may go.
 *
 * Earlier builds registered each hook as `python3 <script>.py` (on Linux and macOS through hooks/run-python.sh) and the
 * MCP server as a Python program. A Codex conversation started before Codex held a Node copy keeps the hooks and the
 * MCP server it read at its start: its hook commands name <copy>/hooks/<script>.py, and its MCP server, a Python
 * process, runs other scripts of the copy and imports the skill search's library from vendor/ as it needs them. Codex
 * installs a copy at the same path for the same plugin version, in place of the one there. So a copy staged for it takes
 * the plugin's Python files (isPython) from the copy in Codex's cache at that path (cachedCopy, carry), before Codex
 * installs it in place of that one, and never from the plugin this extension carries: the conversation finds there the
 * very files it started with, and a copy that has none passes none on. They stop being needed once no codex program that
 * may have started before then is running.
 *
 *   lookAtOldPython(home, { now, starts, machine })
 *            Called at each install and at each pass of the window (chat/src/host/codex-work-plan.js), as plugin-strays.js
 *            dropOldCaches is. While a copy in Codex's cache for CODEX_HOME `home` registers a .py, or none is there, there
 *            is nothing to wait for and the record below goes. The first call that finds every copy there registering
 *            Node writes the record (LEFT_FILE, { at }) beside the plans: a codex program started after `at` read that
 *            copy. A later call, once every codex program of the user on this machine started after `at` (`starts()`,
 *            codex-starts.js), writes that down for machine `machine` (clearFile()); when the start times cannot be read
 *            it writes nothing, so the files stay. Machines that share the home folder share CODEX_HOME and each sees
 *            only its own processes, so the files go once every machine that may run codex with it has written that
 *            down: this one and each with a Python on record in the plan folder that a machine rewrote within
 *            pythons.js RECORD_TTL_MS (plugin-strays.js machinesOf). Then the bytecode the hooks kept in the plan folder
 *            (PYCACHE) goes, and the record says `done`. Resolves to what it found: 'no copy', 'python registered',
 *            'recorded', 'cannot tell', 'running', 'other machines', 'done' (this call) or 'gone' (an earlier one).
 *   keepsPython(home)
 *            Whether a copy staged for CODEX_HOME `home` takes the Python files of the copy in Codex's cache: until the
 *            record says `done`. From then on a staged copy holds none.
 *   isPython(rel), pythonFiles(pluginDir)
 *            The plugin's Python files: each .py under hooks/ and vendor/, and hooks/run-python.sh; Python's bytecode
 *            folders are not among them. pythonFiles() lists those of plugin folder `pluginDir`, as paths relative to it
 *            with forward slashes.
 *   cachedCopy(home, version)
 *            The folder of the copy of version `version` in Codex's cache for CODEX_HOME `home`, or null when there is
 *            none.
 *   carry(from, to)
 *            Copies the Python files of plugin folder `from` into plugin folder `to`, each to the same place and with
 *            its mode, so that run-python.sh can still be run; a file that cannot be copied stops it.
 *
 * Nothing here changes a copy in Codex's cache. Codex runs every conversation's hooks from that copy and checks the
 * hash of all its files before each hook it runs, so a file taken out of it would stop every hook until the user trusts
 * them again. Its .py files go with it when Codex next installs the plugin, from a copy staged without them.
 */
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');
const strays = require('./plugin-strays');
const { codexStarts } = require('./codex-starts');
const pythons = require('../../../chat/src/claude-workplan/pythons');

/* Beside the plans: { at, done? } (epoch milliseconds). */
const LEFT_FILE = 'python-left.json';
/* Beside it, one for each machine that found none of its codex programs started before `at`: { at }. */
const CLEAR_PREFIX = 'python-clear.';
const clearFile = (machine) => `${CLEAR_PREFIX}${machine}.json`;
/* Where the hooks keep Python's bytecode in the plan folder: plugin.js PYCACHE, hook_runner.py CACHE_DIR. */
const PYCACHE = 'pycache';
const RUN_PYTHON = 'run-python.sh';

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* Whether text `s` names a .py file or run-python.sh. */
const namesPy = (s) => /\.py(?![A-Za-z0-9_])/.test(String(s || '')) || String(s || '').includes(RUN_PYTHON);

/* Whether the plugin folder `dir` registers a Python script: a hook command, or the MCP server's command or arguments,
   that names a .py or run-python.sh. A folder whose hooks.json cannot be read counts as one that does. */
function registersPython(dir) {
  const hooks = readJson(path.join(dir, 'hooks', 'hooks.json'));
  if (!hooks || typeof hooks !== 'object') return true;
  for (const groups of Object.values(hooks.hooks || {})) {
    for (const group of Array.isArray(groups) ? groups : []) {
      for (const h of (group && Array.isArray(group.hooks)) ? group.hooks : []) if (h && namesPy(h.command)) return true;
    }
  }
  const mcp = readJson(path.join(dir, '.mcp.json'));
  for (const server of Object.values((mcp && mcp.mcpServers) || {})) {
    if (server && (namesPy(server.command) || (Array.isArray(server.args) && server.args.some(namesPy)))) return true;
  }
  return false;
}

/* The copies of the plugin in Codex's cache for CODEX_HOME `home`, one folder for each version. */
function cachedCopies(home) {
  const dir = names.cacheDir(home);
  let list = [];
  try { list = fs.readdirSync(dir); } catch (_) { return []; }
  return list.map((v) => path.join(dir, v)).filter((d) => fs.existsSync(path.join(d, '.codex-plugin')));
}

function cachedCopy(home, version) {
  const dir = path.join(names.cacheDir(home), String(version || ''));
  return version && fs.existsSync(path.join(dir, '.codex-plugin')) ? dir : null;
}

function isPython(rel) {
  const p = String(rel || '').split(/[\\/]+/).filter(Boolean);
  if (p.length < 2 || (p[0] !== 'hooks' && p[0] !== 'vendor') || p.includes('__pycache__')) return false;
  const name = p[p.length - 1];
  return name.endsWith('.py') || (p.length === 2 && p[0] === 'hooks' && name === RUN_PYTHON);
}

function pythonFiles(pluginDir) {
  const out = [];
  const walk = (rel) => {
    let list = [];
    try { list = fs.readdirSync(path.join(pluginDir, ...rel.split('/')), { withFileTypes: true }); } catch (_) { return; }
    for (const e of list) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== '__pycache__') walk(r); } else if (e.isFile() && isPython(r)) out.push(r);
    }
  };
  walk('hooks');
  walk('vendor');
  return out.sort();
}

function carry(from, to) {
  const list = pythonFiles(from);
  for (const rel of list) {
    const src = path.join(from, ...rel.split('/'));
    const dst = path.join(to, ...rel.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    fs.chmodSync(dst, fs.statSync(src).mode & 0o7777);
  }
  return list;
}

function keepsPython(home) {
  const rec = readJson(path.join(names.planDir(home), LEFT_FILE));
  return !(rec && rec.done === true);
}

/* Removes what every machine wrote down in plan folder `mine`. */
function dropClears(mine) {
  let list = [];
  try { list = fs.readdirSync(mine); } catch (_) { return; }
  for (const n of list) if (n.startsWith(CLEAR_PREFIX) && n.endsWith('.json')) { try { fs.unlinkSync(path.join(mine, n)); } catch (_) { /* gone */ } }
}

async function lookAtOldPython(home, { now = Date.now(), starts = codexStarts, machine = pythons.machineName() } = {}) {
  const mine = names.planDir(home);
  const record = path.join(mine, LEFT_FILE);
  const copies = cachedCopies(home);
  if (!copies.length || copies.some(registersPython)) {
    try { fs.unlinkSync(record); } catch (_) { /* none */ }
    dropClears(mine);
    return copies.length ? 'python registered' : 'no copy';
  }
  const rec = readJson(record);
  const at = rec && Number(rec.at) > 0 ? Number(rec.at) : 0;
  if (rec && rec.done === true && at) return 'gone';
  if (!at) {
    try { fs.mkdirSync(mine, { recursive: true }); fs.writeFileSync(record, `${JSON.stringify({ at: now })}\n`); } catch (_) { /* written next time */ }
    return 'recorded';
  }
  const cleared = (m) => { const c = readJson(path.join(mine, clearFile(m))); return !!c && Number(c.at) === at; };
  if (!cleared(machine)) {
    const list = await starts();
    if (!Array.isArray(list)) return 'cannot tell';
    if (list.some((ms) => !(ms > at))) return 'running';
    try { fs.writeFileSync(path.join(mine, clearFile(machine)), `${JSON.stringify({ at })}\n`); } catch (_) { return 'cannot tell'; }
  }
  if (!strays.machinesOf(mine, machine, now).every(cleared)) return 'other machines';
  try { fs.rmSync(path.join(mine, PYCACHE), { recursive: true, force: true }); } catch (_) { return 'running'; }
  try { fs.writeFileSync(record, `${JSON.stringify({ at, done: true })}\n`); } catch (_) { return 'cannot tell'; }
  dropClears(mine);
  return 'done';
}

module.exports = { LEFT_FILE, CLEAR_PREFIX, clearFile, PYCACHE, registersPython, cachedCopies, cachedCopy, isPython, pythonFiles, carry, keepsPython,
  lookAtOldPython };
