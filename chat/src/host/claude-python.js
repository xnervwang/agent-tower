// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This module reports this window's Python environments to the Claude Code engine
 * (src/engines/claude/python-env.js) for the claude programs the engine starts.
 *
 * It selects environments the same way Claude Code's panel chooses one to activate. For each workspace folder
 * on disk, it reports the sysPrefix of the Python extension's active environment if it is a virtual environment
 * or a Conda environment. Otherwise it reports the folder with no environment.
 *
 * It reports again when the Python extension signals an active environment change, when the workspace folders
 * change, when <section>.claude.usePythonEnvironment changes, and when the Python extension is installed or enabled
 * while the window is open. With the setting off, it reports each folder with no environment. If the Python extension
 * is not installed, it sends no report.
 *
 * When the Python extension has not started, the module first waits for it to start on its own. It checks every few
 * seconds for a limited number of attempts, and whenever a Python file or notebook opens, since that is when the
 * extension starts on its own or is asked to start. It starts the extension itself, as Claude Code's panel does when
 * it starts a program, when something says the window uses Python: a workspace folder holds a file or folder that
 * Claude Code's panel takes as a sign of Python (a .venv or .conda, requirements files, pyproject.toml, .py files and
 * the like), VIRTUAL_ENV or CONDA_PREFIX is set for the window, or the extension was installed while the window was
 * open. Without such a sign it is not started: in a window that does not use Python it would only add its own start.
 *
 * The engine may run in the conversation host. This window can make remote calls to the host only after the host
 * announces which calls its engines support. Until then, the module retries the report on the same schedule and
 * when a Python file or notebook opens.
 */
const fs = require('fs');
const path = require('path');

const RETRY_MS = 2000;
const TRIES = 30;
const PYTHON = 'ms-python.python';
/* The names Claude Code's panel takes as a sign of Python at the top of a folder: a file or folder of these names, or
   a folder whose name has one of the words of SIGN_DIRS. A folder with more entries than MAX_ENTRIES counts as one. */
const SIGNS = /^(pipfile.*|requirements.*|(environment|conda).*\.ya?ml|\.(venv|conda|python-version)|(pyvenv|setup)\.cfg|(tox|pytest)\.ini|(uv|poetry|pdm)\.lock|mspythonconfig\.json|(pyproject|pylock.*|pixi|hatch)\.toml|.*\.(py|pyi|ipynb))$/i;
const SIGN_DIRS = /env|conda|pixi|py/i;
const MAX_ENTRIES = 1000;

async function sysPrefixOf(api, uri) {
  const at = api.environments.getActiveEnvironmentPath(uri);
  if (!at || !at.path) return '';
  const env = await api.environments.resolveEnvironment(at);
  const type = env && env.environment && env.environment.type;
  if (type !== 'VirtualEnvironment' && type !== 'Conda') return '';
  const exe = env.executable || {};
  return exe.sysPrefix || (exe.uri ? path.dirname(path.dirname(exe.uri.fsPath)) : '');
}

/* Whether folder `dir` shows a sign of Python at its top; false when it cannot be read. */
async function showsPython(dir, readdir = (d) => fs.promises.readdir(d, { withFileTypes: true })) {
  let entries;
  try { entries = await readdir(dir); } catch (_) { return false; }
  if (!Array.isArray(entries)) return false;
  if (entries.length > MAX_ENTRIES) return true;
  const name = (e) => String(typeof e === 'string' ? e : e && e.name || '');
  return entries.some((e) => SIGNS.test(name(e)) || (SIGN_DIRS.test(name(e)) && e && typeof e.isFile === 'function' && !e.isFile()));
}

/*
 * section: the chat pages' settings section; retryMs, tries: for the checks; env: the window's environment;
 * readdir(dir): a folder's entries as fs.promises.readdir with file types gives them, for the checks.
 */
function reportPythonEnvironments({ vscode, engine, section = 'agentTower.chat', log = () => {}, retryMs = RETRY_MS, tries: most = TRIES,
  env = process.env, readdir } = {}) {
  const subs = [];
  let timer = null;
  let disposed = false;
  let watching = false;
  /* The Python extension came while this window was open: it is started without waiting for a sign. */
  let installedHere = false;
  let present = !!safeGet(() => vscode.extensions.getExtension(PYTHON));
  const folders = () => (vscode.workspace.workspaceFolders || []).filter((x) => x.uri.scheme === 'file');
  const on = () => { try { return vscode.workspace.getConfiguration(`${section}.claude`).get('usePythonEnvironment') !== false; } catch (_) { return true; } };
  const pythonOpen = () => {
    try {
      return (vscode.workspace.textDocuments || []).some((d) => d.languageId === 'python') || (vscode.workspace.notebookDocuments || []).length > 0;
    } catch (_) { return false; }
  };
  const signed = async () => {
    if (installedHere || (env && (env.VIRTUAL_ENV || env.CONDA_PREFIX))) return true;
    for (const f of folders()) if (await showsPython(f.uri.fsPath, readdir)) return true;
    return false;
  };
  const later = (tries) => {
    if (tries <= 0 || disposed) return;
    clearTimeout(timer);
    timer = setTimeout(() => report(tries - 1), retryMs);
    if (timer.unref) timer.unref();
  };
  const send = async (list, tries) => {
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (!e || typeof e.setPythonEnvironments !== 'function') { later(tries); return; }
    try { await e.setPythonEnvironments(list); } catch (err) { log(`the Python environments could not be given to Claude Code: ${(err && err.message) || err}`); }
  };
  async function report(tries = most) {
    if (disposed) return;
    if (!on()) { await send(folders().map((f) => ({ folder: f.uri.fsPath, sysPrefix: '' })), tries); return; }
    const ext = vscode.extensions.getExtension(PYTHON);
    if (!ext) return;
    if (!ext.isActive && !pythonOpen() && !(await signed())) { later(tries); return; }
    if (disposed) return;
    let api;
    try { if (!ext.isActive) await ext.activate(); api = ext.exports; } catch (e) { log(`the Python extension did not start: ${(e && e.message) || e}`); return; }
    if (!api || !api.environments) return;
    if (!watching && typeof api.environments.onDidChangeActiveEnvironmentPath === 'function') {
      watching = true;
      subs.push(api.environments.onDidChangeActiveEnvironmentPath(() => report()));
    }
    const list = [];
    for (const f of folders()) {
      let sysPrefix = '';
      try { sysPrefix = await sysPrefixOf(api, f.uri); } catch (e) { log(`the Python environment of ${f.uri.fsPath} could not be read: ${(e && e.message) || e}`); }
      list.push({ folder: f.uri.fsPath, sysPrefix });
    }
    await send(list, tries);
  }
  const listen = (event, fn) => { if (typeof event === 'function') subs.push(event(fn)); };
  listen(vscode.workspace.onDidChangeWorkspaceFolders, () => report());
  listen(vscode.workspace.onDidChangeConfiguration, (e) => { if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(`${section}.claude.usePythonEnvironment`)) report(); });
  listen(vscode.workspace.onDidOpenTextDocument, (d) => { if (d && d.languageId === 'python' && !watching) report(); });
  listen(vscode.workspace.onDidOpenNotebookDocument, () => { if (!watching) report(); });
  /* An extension installed, enabled or removed while the window is open: the Python extension coming is reported. */
  listen(vscode.extensions.onDidChange, () => {
    const now = !!safeGet(() => vscode.extensions.getExtension(PYTHON));
    const came = now && !present;
    present = now;
    if (!came || watching) return;
    installedHere = true;
    report();
  });
  report();
  return { dispose() { disposed = true; clearTimeout(timer); for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

function safeGet(fn) { try { return fn(); } catch (_) { return undefined; } }

module.exports = { reportPythonEnvironments, sysPrefixOf, showsPython };
