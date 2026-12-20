// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Loaded as a development extension into the window that test/vscode/chat/run.js drives, which cannot reach the vscode
 * API from outside. run.js writes <id>.req.json into the folder AGENT_TOWER_CHAT_UI_CONTROL names; this runs its body
 * as an async function of (vscode, require, arg) and writes <id>.res.json. Files rather than a socket, because the
 * window is reloaded during a run and a request left in the folder waits for the next extension host, which announces
 * itself in host-<pid>.json. A request written as <id>.next.json is run only by an extension host that starts after it
 * was written, while that host activates: this is for work that must happen as the window comes back from a reload.
 * This extension has Agent Tower's activation events too, so such a request starts while Agent Tower is activating. A
 * copy of this folder with a control.json in it serves another window of the same VS Code on a control folder of its
 * own (lib/window.js openWindow()); host-<pid>.json names the window's folders and workspace file.
 *
 * When an extension opens a window from one of these windows (vscode.openFolder with forceNewWindow, as Agent Tower's
 * Open Its Folder in a New Window does), the new window starts with that window's arguments and environment, so it
 * loads the same copy of this extension and finds the same control folder. lib/window.js writes the folder or workspace
 * file it opened the window on into window.json in the control folder. A window on any other folder or file
 * (forThisWindow) takes no request, announces no host and writes stray-<pid>.json instead, so that every request is
 * answered by the window it is for.
 */
const fs = require('fs');
const path = require('path');

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/* The control folder of this copy of the helper. A copy that lib/window.js made for another window of the same VS Code
   has a control.json beside it that names the folder (each window loads its own copy and so answers its own requests);
   otherwise it is the folder AGENT_TOWER_CHAT_UI_CONTROL names. */
function controlDir() {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'control.json'), 'utf8'));
    if (d && typeof d.control === 'string' && d.control) return d.control;
  } catch (_) { /* the helper as it is in the repository */ }
  return process.env.AGENT_TOWER_CHAT_UI_CONTROL;
}

/* Whether a window whose workspace folders have the paths `folders` and whose workspace file is `workspaceFile` is the
   one `want` names (window.json: { folder } or { workspace }). Paths are compared as the file system resolves them,
   ignoring case on Windows. When `want` names nothing, every window matches. */
function forThisWindow(want, folders, workspaceFile, platform = process.platform) {
  if (!want || (!want.folder && !want.workspace)) return true;
  const norm = (p) => {
    let r = path.resolve(String(p));
    try { r = fs.realpathSync(r); } catch (_) { /* gone: compare the path as given */ }
    return platform === 'win32' ? r.toLowerCase() : r;
  };
  if (want.workspace) return !!workspaceFile && norm(workspaceFile) === norm(want.workspace);
  return (folders || []).some((f) => norm(f) === norm(want.folder));
}

function activate(context) {
  const vscode = require('vscode');
  const dir = controlDir();
  if (!dir) return;
  const write = (name, value) => {
    const tmp = path.join(dir, `.${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, path.join(dir, name));
  };
  let want = null;
  try { want = JSON.parse(fs.readFileSync(path.join(dir, 'window.json'), 'utf8')); } catch (_) { /* a window lib/window.js did not name */ }
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  const workspaceFile = vscode.workspace.workspaceFile ? vscode.workspace.workspaceFile.fsPath : '';
  if (!forThisWindow(want, folders, workspaceFile)) {
    try { write(`stray-${process.pid}.json`, { pid: process.pid, at: Date.now(), folders, workspaceFile, want }); } catch (_) { /* the folder is gone */ }
    return;
  }
  const busy = new Set();
  const take = async (name) => {
    const id = name.slice(0, name.endsWith('.next.json') ? -'.next.json'.length : -'.req.json'.length);
    const taken = path.join(dir, `${id}.taken-${process.pid}`);
    try { fs.renameSync(path.join(dir, name), taken); } catch (_) { return; }
    let reply;
    try {
      const { body, arg } = JSON.parse(fs.readFileSync(taken, 'utf8'));
      reply = { ok: true, value: await new AsyncFunction('vscode', 'require', 'arg', body)(vscode, require, arg) };
    } catch (e) {
      reply = { ok: false, error: String((e && e.stack) || e) };
    }
    try { write(`${id}.res.json`, reply); } catch (e) { write(`${id}.res.json`, { ok: false, error: `the result could not be sent: ${e.message}` }); }
    fs.rmSync(taken, { force: true });
  };
  const timer = setInterval(() => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    for (const n of names) {
      if (!n.endsWith('.req.json') || busy.has(n)) continue;
      busy.add(n);
      take(n).finally(() => busy.delete(n));
    }
  }, 150);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  write(`host-${process.pid}.json`, { pid: process.pid, at: Date.now(), version: vscode.version, folders, workspaceFile });
  let next = [];
  try { next = fs.readdirSync(dir).filter((n) => n.endsWith('.next.json')); } catch (_) { next = []; }
  for (const n of next) take(n);
}

module.exports = { activate, deactivate() {}, forThisWindow };
