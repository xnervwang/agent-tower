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
 * change, or when <section>.claude.usePythonEnvironment changes. With the setting off, it reports each folder
 * with no environment. If the Python extension is not installed, it sends no report.
 *
 * This module waits for the Python extension to start without starting it. It checks every few seconds for a
 * limited number of attempts. It also checks whenever a Python file or notebook opens, since that is when the
 * extension starts on its own or is asked to start.
 *
 * The engine may run in the conversation host. This window can make remote calls to the host only after the host
 * announces which calls its engines support. Until then, the module retries the report on the same schedule and
 * when a Python file or notebook opens.
 */
const path = require('path');

const RETRY_MS = 2000;
const TRIES = 30;
const PYTHON = 'ms-python.python';

async function sysPrefixOf(api, uri) {
  const at = api.environments.getActiveEnvironmentPath(uri);
  if (!at || !at.path) return '';
  const env = await api.environments.resolveEnvironment(at);
  const type = env && env.environment && env.environment.type;
  if (type !== 'VirtualEnvironment' && type !== 'Conda') return '';
  const exe = env.executable || {};
  return exe.sysPrefix || (exe.uri ? path.dirname(path.dirname(exe.uri.fsPath)) : '');
}

/* section: the chat pages' settings section; retryMs, tries: for the checks. */
function reportPythonEnvironments({ vscode, engine, section = 'agentTower.chat', log = () => {}, retryMs = RETRY_MS, tries: most = TRIES }) {
  const subs = [];
  let timer = null;
  let disposed = false;
  let watching = false;
  const folders = () => (vscode.workspace.workspaceFolders || []).filter((x) => x.uri.scheme === 'file');
  const on = () => { try { return vscode.workspace.getConfiguration(`${section}.claude`).get('usePythonEnvironment') !== false; } catch (_) { return true; } };
  const pythonOpen = () => {
    try {
      return (vscode.workspace.textDocuments || []).some((d) => d.languageId === 'python') || (vscode.workspace.notebookDocuments || []).length > 0;
    } catch (_) { return false; }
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
    if (!ext.isActive && !pythonOpen()) { later(tries); return; }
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
  report();
  return { dispose() { disposed = true; clearTimeout(timer); for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { reportPythonEnvironments, sysPrefixOf };
