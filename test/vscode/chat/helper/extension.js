// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Loaded as a development extension into the window that test/vscode/chat/run.js drives, which cannot reach the vscode
 * API from outside. run.js writes <id>.req.json into the folder AGENT_PLUS_CHAT_UI_CONTROL names; this runs its body as
 * an async function of (vscode, require, arg) and writes <id>.res.json. Files rather than a socket, because the window
 * is reloaded during a run and a request left in the folder waits for the next extension host, which announces itself
 * in host-<pid>.json.
 *
 * It also keeps the chat pages' test handle where a request's body finds it. With AGENT_PLUS_CHAT_TEST_CONTROL set,
 * chat/index.js's activate() returns that handle, and Agent Plus's extension.js starts the chat pages without passing
 * it on in its exports. So as soon as this file loads it wraps that activate(), once extension.js loads chat/index.js,
 * to keep what it returns in globalThis.__agentPlusChatTest; lib/window.js CHAT reads the handle from Agent Plus's
 * exports when they carry it, and from there when they do not. That needs this file to load before Agent Plus's
 * activate() runs. Besides "*", package.json lists the events that start Agent Plus while a window is restored (its
 * views and its chat editor shown again): VS Code activates the extensions of one event together, loading each one's
 * code before it calls any activate(), while "*" alone can come after Agent Plus has started for a restored view.
 */
const fs = require('fs');
const Module = require('module');
const path = require('path');

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const CORE = 'xnervwang.agent-plus';

/* Wraps the activate() of Agent Plus's chat/index.js once it is loaded, to keep the handle it returns. */
function keepChatHandle(vscode) {
  if (!process.env.AGENT_PLUS_CHAT_TEST_CONTROL || globalThis.__agentPlusChatKeep) return;
  const core = vscode.extensions.getExtension(CORE);
  if (!core) return;
  /* A path as one spelling: resolved through links, and on Windows, where the drive letter's case and short 8.3 names
     can differ between VS Code's extensionPath and Node's resolution, compared without case. */
  const one = (p) => {
    let r = p;
    try { r = fs.realpathSync.native(p); } catch (_) { r = p; }
    r = path.resolve(r);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const target = one(path.join(core.extensionPath, 'chat', 'index.js'));
  /* What the hook saw, for the error lib/window.js CHAT gives when there is no handle. */
  const seen = globalThis.__agentPlusChatSeen = { target, active: core.isActive, files: [] };
  const wrap = (exported) => {
    if (!exported || typeof exported.activate !== 'function' || exported.activate.__kept) return;
    const real = exported.activate;
    const kept = function activate(...args) {
      const handle = real.apply(this, args);
      globalThis.__agentPlusChatTest = handle;
      return handle;
    };
    kept.__kept = true;
    exported.activate = kept;
  };
  const load = Module._load;
  globalThis.__agentPlusChatKeep = true;
  Module._load = function (request, parent, ...rest) {
    const exported = load.call(this, request, parent, ...rest);
    if (typeof request === 'string' && /chat/.test(request) && exported && typeof exported.activate === 'function' && !exported.activate.__kept) {
      let file = '';
      try { file = Module._resolveFilename(request, parent); } catch (_) { file = ''; }
      if (seen.files.length < 20) seen.files.push(file ? one(file) : `unresolved ${request}`);
      if (file && one(file) === target) wrap(exported);
    }
    return exported;
  };
  if (core.isActive) console.log('agent-plus-chat-ui-helper: Agent Plus was active before this helper; the chat test handle is not kept');
}

keepChatHandle(require('vscode'));

function activate(context) {
  const vscode = require('vscode');
  const dir = process.env.AGENT_PLUS_CHAT_UI_CONTROL;
  if (!dir) return;
  const write = (name, value) => {
    const tmp = path.join(dir, `.${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, path.join(dir, name));
  };
  const busy = new Set();
  const take = async (name) => {
    const id = name.slice(0, -'.req.json'.length);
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
  write(`host-${process.pid}.json`, { pid: process.pid, at: Date.now(), version: vscode.version });
}

module.exports = { activate, deactivate() {} };
