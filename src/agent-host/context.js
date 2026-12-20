// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The EngineContext of each engine in the conversation host (src/engines/contract.js), built from what the windows send
 * in `configure`. A window's own context holds functions (its settings, its log); what crosses the line is their value
 * at that moment (pack()), and the host turns it back into a context here (createContexts()).
 *
 * Packed, per engine: { channels, storageDir }, and for OpenCode also `opencode`, the options OpenCode starts with:
 * { binaryPath, env, permissions, disabledProviders, root, configs, config, scratch }. `configs` holds the inline
 * configuration for each OpenCode line ({ 1: ..., 2: ... }) where the window's `config` was a function of the line;
 * `scratch` says that a write in a conversation's own scratch folder (chat/src/workplan scratchDir) is allowed without
 * asking, which the window gives as its quietFolder function. Antigravity's context has nothing of its own beyond its
 * channels and storage folder: its engine (src/engines/antigravity) reads no settings object.
 *
 * A configure also carries the window's environment (windowEnv()), which the host keeps in memory only, with
 * SSH_AUTH_SOCK pointing at run/<host>/ssh-agent.sock, a link to the agent socket of the window that configured last,
 * so that a program that runs on after its window reconnected over SSH still reaches an agent. The host keeps each
 * window's environment with the conversations that window created or opened, and runs what it does for a conversation
 * inside withEnv(): a program started from there gets that environment as ctx.env. Outside it, ctx.env is the
 * environment of the window that configured last.
 *
 * Claude Code's and Codex's own settings (claudeSettings, codexSettings) are kept for each window the same way: what a
 * conversation does reads the settings of the window whose environment it runs with, so a workspace's value of a window
 * setting, or the window's own name, applies only to work that runs with that window. A window that configures again
 * carries its earlier environment along (update's `previous`), so a program started before reads that window's newer
 * values. Outside a conversation's work, as for a wake-up, they come from the same window as ctx.env does then.
 */
const crypto = require('crypto');
const fs = require('fs');
const { AsyncLocalStorage } = require('async_hooks');
const path = require('path');
const { normalizeChannels } = require('../engines/channels');

const LABELS = Object.freeze({ opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' });
/* Variables of VS Code's extension host that describe the extension host itself, not the user's environment. */
const OWN = /^(VSCODE_(IPC_HOOK|PID$|PARENT_PID|HANDLES_|NLS_CONFIG|AMD_ENTRYPOINT|ESM_ENTRYPOINT|CRASH_REPORTER|CODE_CACHE_PATH|EXTHOST_|RECONNECTION_)|ELECTRON_RUN_AS_NODE$|ELECTRON_NO_ATTACH_CONSOLE$)/;

/* The window's environment as it crosses the line: its strings, without the extension host's own variables. */
function windowEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && !OWN.test(k)) out[k] = v;
  return out;
}

/* The value of the OpenCode options a window would start OpenCode with, as they cross the line. */
function packOpenCode(o) {
  if (!o || typeof o !== 'object') return null;
  let configs = null;
  let config = null;
  if (typeof o.config === 'function') {
    configs = {};
    for (const line of [1, 2]) { try { configs[line] = o.config(line) || null; } catch (_) { configs[line] = null; } }
  } else if (o.config && typeof o.config === 'object') config = o.config;
  const out = { binaryPath: String(o.binaryPath || ''), env: { ...(o.env || {}) }, permissions: o.permissions !== false, configs, config, scratch: typeof o.quietFolder === 'function' };
  if (Array.isArray(o.disabledProviders)) out.disabledProviders = o.disabledProviders.slice();
  if (typeof o.root === 'string' && o.root) out.root = o.root;
  return out;
}

/* A window's engine contexts ({ opencode?, claude?, codex?, antigravity? }) as they cross the line. */
function pack(contexts) {
  const out = {};
  for (const [id, ctx] of Object.entries(contexts || {})) {
    if (!ctx || !LABELS[id]) continue;
    let channels = [];
    try { channels = typeof ctx.channels === 'function' ? ctx.channels() : []; } catch (_) { channels = []; }
    out[id] = { channels: Array.isArray(channels) ? channels : [], storageDir: String(ctx.storageDir || '') };
    if (id === 'opencode' && typeof ctx.opencode === 'function') {
      try { out[id].opencode = packOpenCode(ctx.opencode()); } catch (_) { out[id].opencode = null; }
    }
    if (id === 'codex' && typeof ctx.codexSettings === 'function') {
      try { out[id].codexSettings = ctx.codexSettings() || null; } catch (_) { out[id].codexSettings = null; }
    }
    if (id === 'claude' && typeof ctx.claudeSettings === 'function') {
      try { out[id].claudeSettings = ctx.claudeSettings() || null; } catch (_) { out[id].claudeSettings = null; }
    }
  }
  return out;
}

/* The options chat/src/opencode createOpenCode() and restart() take, from packed ones. */
function unpackOpenCode(o, { log = () => {}, scratchDir } = {}) {
  if (!o || typeof o !== 'object') return { log };
  const configs = o.configs && typeof o.configs === 'object' ? o.configs : null;
  const root = typeof o.root === 'string' && o.root ? o.root : undefined;
  const scratchOf = scratchDir || ((id) => require('../../chat/src/workplan').scratchDir(id, root));
  const out = {
    binaryPath: String(o.binaryPath || ''),
    env: { ...(o.env || {}) },
    permissions: o.permissions !== false,
    config: configs ? (line) => configs[Number(line) >= 2 ? 2 : 1] || null : (o.config || null),
    quietFolder: o.scratch === true ? (id) => scratchOf(id) : null,
    log,
  };
  if (Array.isArray(o.disabledProviders)) out.disabledProviders = o.disabledProviders.slice();
  if (root) out.root = root;
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Points `link` at `target`, replacing what was there in one step. */
function relink(link, target) {
  const part = `${link}.${crypto.randomBytes(4).toString('hex')}`;
  fs.symlinkSync(target, part);
  try { fs.renameSync(part, link); } catch (e) { try { fs.unlinkSync(part); } catch (_) { /* gone */ } throw e; }
}

/*
 * The contexts the host's engines get. The first configure decides which engines load and their storage folders;
 * later ones replace the channels, and an engine hears of a change through onDidChangeChannels; Claude Code's and
 * Codex's own settings (claudeSettings, codexSettings) likewise, through onDidChangeSettings, when a later configure
 * brings other values. The OpenCode options of a later configure are kept for nothing: changing them restarts
 * OpenCode, which only a window's restart() asks.
 *
 * deps: log; spawn (runners.js), given to the engines as ctx.spawn; d (dirs.js dirs()), for the agent link and each
 * engine's own folder (ctx.dataDir); scratchDir (test seam).
 */
function createContexts({ log = () => {}, spawn, d, scratchDir } = {}) {
  let packed = null;
  let openCode = null;
  let env = null;
  const scope = new AsyncLocalStorage();
  const listeners = new Map();
  const listen = (id, map = listeners) => (fn) => {
    if (!map.has(id)) map.set(id, new Set());
    map.get(id).add(fn);
    return { dispose: () => { map.get(id).delete(fn); } };
  };
  const settingsListeners = new Map();
  const SETTINGS = Object.freeze({ claude: 'claudeSettings', codex: 'codexSettings' });
  /* Each window's settings, keyed by the environment it sent in each configure; one record per window, which the
     window's next configure updates and links its new environment to. */
  const windowOf = new WeakMap();
  const ownSettings = (id) => {
    const s = scope.getStore();
    const w = s && s.env ? windowOf.get(s.env) : null;
    return w && w.settings[id] ? w.settings[id] : null;
  };
  const channelsOf = (id) => {
    const c = packed && packed[id] ? packed[id].channels : [];
    return normalizeChannels(c, LABELS[id]).channels;
  };
  function takeEnv(given) {
    if (!given || typeof given !== 'object') return;
    const next = windowEnv(given);
    if (next.SSH_AUTH_SOCK && d && process.platform !== 'win32') {
      try { relink(d.sshAgent, next.SSH_AUTH_SOCK); next.SSH_AUTH_SOCK = d.sshAgent; } catch (e) { log(`linking the SSH agent: ${e.message}`); }
    }
    env = next;
  }
  return {
    get configured() { return !!packed; },
    /* The environment the programs started now get: the one of the conversation being worked on (withEnv), else that
       of the window that configured last. */
    env: () => { const s = scope.getStore(); return (s && s.env) || env || windowEnv(process.env); },
    /* The environment of the window that configured last, as the host keeps it for that window. */
    lastEnv: () => env,
    /* Runs fn() with `given` (an environment lastEnv() gave, or null for the last one) as ctx.env for whatever it
       starts, including after its awaits. */
    withEnv: (given, fn) => (given ? scope.run({ env: given }, fn) : fn()),
    /* Takes a configure's { engines, env }, and `previous`, the environment the same window configured with before, if
       any; returns the ids whose channels changed. */
    update(params, previous = null) {
      const p = params && typeof params === 'object' ? params : {};
      takeEnv(p.env);
      const next = p.engines && typeof p.engines === 'object' ? p.engines : {};
      if (p.env && env) {
        const w = (previous && windowOf.get(previous)) || { settings: {} };
        for (const [id, key] of Object.entries(SETTINGS)) if (next[id]) w.settings[id] = next[id][key] || null;
        windowOf.set(env, w);
      }
      if (!packed) {
        packed = {};
        for (const id of Object.keys(LABELS)) if (next[id]) packed[id] = { channels: next[id].channels || [], storageDir: String(next[id].storageDir || '') };
        if (next.opencode) openCode = next.opencode.opencode || null;
        if (next.codex && packed.codex) packed.codex.codexSettings = next.codex.codexSettings || null;
        if (next.claude && packed.claude) packed.claude.claudeSettings = next.claude.claudeSettings || null;
        return [];
      }
      /* An engine's own settings of the latest configure: what it reads each time, such as whether a wake-up is sent or
         a notice is given, follows them at once; what a conversation is loaded with, such as Codex's context window,
         from the next conversation it opens. */
      const changed = [];
      for (const [id, key] of Object.entries(SETTINGS)) {
        if (!next[id] || !packed[id]) continue;
        const value = next[id][key] || null;
        if (JSON.stringify(value) !== JSON.stringify(packed[id][key] || null)) changed.push(id);
        packed[id][key] = value;
      }
      for (const id of changed) for (const fn of [...(settingsListeners.get(id) || [])]) { try { fn(); } catch (e) { log(`a settings listener of ${id} failed: ${e.message}`); } }
      const moved = [];
      for (const id of Object.keys(packed)) {
        if (!next[id] || same(next[id].channels || [], packed[id].channels)) continue;
        packed[id].channels = next[id].channels || [];
        moved.push(id);
      }
      for (const id of moved) for (const fn of [...(listeners.get(id) || [])]) { try { fn(); } catch (e) { log(`a channel listener of ${id} failed: ${e.message}`); } }
      return moved;
    },
    /* The packed OpenCode options of a window's restart(), kept for the next start. */
    setOpenCode(o) { openCode = o || null; return unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir }); },
    contexts() {
      const out = {};
      const self = this;
      for (const id of Object.keys(packed || {})) {
        const label = LABELS[id];
        const dataDir = d ? path.join(d.base, 'engines', id) : '';
        out[id] = {
          log: (line) => log(`${label}: ${line}`),
          channels: () => channelsOf(id),
          onDidChangeChannels: listen(id),
          storageDir: packed[id].storageDir || dataDir,
          dataDir,
          get env() { return self.env(); },
        };
        if (typeof spawn === 'function') out[id].spawn = spawn;
        if (id === 'opencode') out[id].opencode = () => unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir });
        if (id === 'codex') out[id].codexSettings = () => ownSettings('codex') || (packed.codex && packed.codex.codexSettings) || {};
        if (id === 'claude') out[id].claudeSettings = () => ownSettings('claude') || (packed.claude && packed.claude.claudeSettings) || {};
        if (SETTINGS[id]) out[id].onDidChangeSettings = listen(id, settingsListeners);
      }
      return out;
    },
  };
}

module.exports = { pack, packOpenCode, unpackOpenCode, createContexts, windowEnv, LABELS };
