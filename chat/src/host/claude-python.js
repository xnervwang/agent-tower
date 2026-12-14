// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This window's Python environments for the Claude Code engine (src/engines/claude/python-env.js), found as Claude
 * Code's panel finds the one it activates: the Python extension's active environment of each workspace folder, when it
 * is a virtual environment or a Conda one, by its sysPrefix. They are sent again when the extension says the active
 * environment changed, when the folders change, and when <section>.claude.usePythonEnvironment does; with that setting
 * off every folder is sent with none. Without the Python extension nothing is sent.
 *
 * The Python extension is not started for this: while it has not started, the report waits for it, looking again every
 * few seconds a limited number of times and whenever a Python file or a notebook opens, which is when it starts or is
 * asked to.
 *
 * The engine may run in the conversation host, whose remote calls a window has once the host has said which ones its
 * engines have; until then the report is tried again in the same way.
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
