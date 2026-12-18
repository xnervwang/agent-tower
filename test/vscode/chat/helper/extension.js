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

function activate(context) {
  const vscode = require('vscode');
  const dir = controlDir();
  if (!dir) return;
  const write = (name, value) => {
    const tmp = path.join(dir, `.${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, path.join(dir, name));
  };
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
  write(`host-${process.pid}.json`, { pid: process.pid, at: Date.now(), version: vscode.version,
    folders: (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath), workspaceFile: vscode.workspace.workspaceFile ? vscode.workspace.workspaceFile.fsPath : '' });
  let next = [];
  try { next = fs.readdirSync(dir).filter((n) => n.endsWith('.next.json')); } catch (_) { next = []; }
  for (const n of next) take(n);
}

module.exports = { activate, deactivate() {} };
