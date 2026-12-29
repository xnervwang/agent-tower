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
 * asking, which the window gives as its quietFolder function. Antigravity's context has its channels, its storage folder
 * and antigravitySettings, whose model and effort of new conversations only the router reads
 * (src/engines/start-choice.js): its engine (src/engines/antigravity) reads no settings object.
 *
 * A configure also carries the window's environment (windowEnv()), which the host keeps in memory only, with
 * SSH_AUTH_SOCK pointing at run/<host>/ssh-agent.sock, a link to the agent socket of the window that configured last,
 * so that a program that runs on after its window reconnected over SSH still reaches an agent. The host keeps each
 * window's environment with the conversations that window created or opened, and runs what it does for a conversation
 * inside withEnv(): a program started from there gets that environment as ctx.env. Outside it, ctx.env is the
 * environment of the window that configured last.
 *
 * Each window's channels and Claude Code's, Codex's, OpenCode's and Antigravity's own settings (claudeSettings,
 * codexSettings, opencodeSettings, antigravitySettings) are kept for that
 * window the same way: what a conversation does reads the values of the window whose environment it runs with, so a
 * window's launch of Claude Code, a workspace's value of a window setting, or the window's own name, applies only to
 * work that runs with that window. A window that configures again carries its earlier environment along (update's
 * `previous`), so a program started before reads that window's newer values. An engine runs what it does for one of
 * its conversations, wherever it is called from, with that conversation's window through ctx.inConversation(), which
 * asks the host which window the conversation is in (createContexts' envOf).
 *
 * Outside a conversation's work, as for a wake-up, and for a conversation whose window the host does not know, the
 * channels and settings are the machine's: those of the windows of the newest build that configured (build-order.js
 * newerBuild, the builds being install.js buildOf's hashes the windows name in their hello). A window of an older build,
 * or of one that cannot be ordered against the build that set them (the same version, an install stamp missing), keeps
 * its values for its own conversations and leaves the machine's alone: a window left from before an update, whose
 * settings may be long out of date, does not decide how the conversations of the others start.
 *
 * A host no window configured loads the engines with settings a window gave earlier, kept on disk (engines-config.js),
 * and the login shell's environment: a configure marked `alone`, from no window. Its values are the machine's until a
 * window configures; that window's values then replace them whatever its build, OpenCode's options included, as a first
 * configure's would, since the kept ones lack every variable and may be older than any window running now.
 *
 * The folder an engine keeps a conversation in follows from the environment its program runs with, the channel's
 * variables over the window's (Claude Code's CLAUDE_CONFIG_DIR, Codex's CODEX_HOME), and so does the work plan
 * plugin's data folder in it, where the plans and the files beside them are. engineEnv() is that environment, so that
 * what the host reads or writes there is where the conversation's own program has it; the host process's own
 * environment is a window's only when a window started it, and has neither variable when the launcher did.
 */
const crypto = require('crypto');
const fs = require('fs');
const { AsyncLocalStorage } = require('async_hooks');
const path = require('path');
const { newerBuild } = require('../build-order');
const { normalizeChannels, pick } = require('../engines/channels');
const engineRegistry = require('../engines/registry');

/* Each engine's display name (src/engines/registry.js). */
const LABELS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.map((d) => [d.id, d.label])));
/* The field of each engine's context that gives its own settings object, for the engines that have one. */
const SETTINGS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.filter((d) => d.ownSettings).map((d) => [d.id, d.ownSettings])));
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
    if (id === 'opencode' && typeof ctx.opencodeSettings === 'function') {
      try { out[id].opencodeSettings = ctx.opencodeSettings() || null; } catch (_) { out[id].opencodeSettings = null; }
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

/* What of packed OpenCode options `o` OpenCode starts with: not `root`, which only the first configure gives. */
function openCodeKey(o) {
  if (!o || typeof o !== 'object') return '';
  return JSON.stringify({ binaryPath: String(o.binaryPath || ''), env: o.env || {}, permissions: o.permissions !== false, configs: o.configs || null,
    config: o.config || null, scratch: o.scratch === true, disabledProviders: Array.isArray(o.disabledProviders) ? o.disabledProviders : [] });
}

/* The window a configure came from, as the host names it: { pid, build, installed, version } of its hello. */
function senderOf(from) {
  const f = from && typeof from === 'object' ? from : {};
  return { pid: Number(f.pid) || 0, build: String(f.build || ''), installed: Number(f.installed) || 0, version: String(f.version || '') };
}

/* Whether a configure from window `from` sets the machine's values, those of `setter` having been set by the window
   that set them last: when no known build set them, when `from` is of that build, and when it is newer by
   build-order.js; not when it cannot be ordered against it, nor when its build is not known. */
function maySet(setter, from) {
  if (!setter || !setter.build || from.build === setter.build) return true;
  if (!from.build) return false;
  return newerBuild({ installed: from.installed, version: from.version }, { installed: setter.installed, version: setter.version });
}

const named = (w) => `window ${w.pid || 'of an unknown process'} (build ${w.build || 'unknown'}, version ${w.version || 'unknown'})`;

/* How the Claude Code channels a window sent start the program, for the log: each channel's program and arguments
   and the names of its variables (not their values, which can hold keys), the process wrapper, and the folder of
   Claude Code's extension the window loaded. */
function launchOf(claude) {
  const s = claude && claude.claudeSettings && typeof claude.claudeSettings === 'object' ? claude.claudeSettings : {};
  const each = normalizeChannels(claude && claude.channels, LABELS.claude).channels.map((ch) => {
    const vars = Object.keys(ch.env).sort();
    return `"${ch.name}" ${ch.program || 'the program Agent Tower finds'}${ch.args.length ? ` with arguments ${JSON.stringify(ch.args)}` : ''}`
      + `${vars.length ? `, variables ${vars.join(', ')}` : ''}`;
  });
  return `${each.join('; ')}; process wrapper ${s.processWrapper || 'none'}; Claude Code's extension ${s.extensionPath || 'not found'}`;
}

/* Points `link` at `target`, replacing what was there in one step. */
function relink(link, target) {
  const part = `${link}.${crypto.randomBytes(4).toString('hex')}`;
  fs.symlinkSync(target, part);
  try { fs.renameSync(part, link); } catch (e) { try { fs.unlinkSync(part); } catch (_) { /* gone */ } throw e; }
}

/*
 * The contexts the host's engines get. The first configure decides which engines load and their storage folders;
 * later ones replace the configuring window's channels, and the machine's when that window may set them, and an engine
 * hears of a change of either through onDidChangeChannels; Claude Code's and Codex's own settings (claudeSettings,
 * codexSettings) likewise, through onDidChangeSettings. The OpenCode options of a window's later configure replace the
 * kept ones when they changed since that same window's configure before (its `previous` environment), they differ from
 * the kept ones in what OpenCode starts with (openCodeKey()), and the window may set the machine's values: its settings
 * changed while its restart() could not reach the host. takeOpenCode() then gives them once, for the host to restart
 * OpenCode with, as a window's restart() asks. A window's first configure leaves them as they are, so that windows whose
 * settings differ (two VS Code installations on one machine) do not restart OpenCode in turn as each connects. Each
 * window's launch of Claude Code goes to the log when it differs from the last one that window sent.
 *
 * deps: log; spawn (runners.js), given to the engines as ctx.spawn; d (dirs.js dirs()), for the agent link and each
 * engine's own folder (ctx.dataDir); envOf(engine, id), the environment the host keeps for that engine's conversation
 * `id` (the window it is in), or null when it knows none; markOf(engine, id), where the host's journal of that
 * conversation stands (host.js markOf()), given to the engines as ctx.journalMark(id); scratchDir (test seam).
 */
function createContexts({ log = () => {}, spawn, d, envOf, markOf, scratchDir } = {}) {
  let packed = null;
  let openCode = null;
  /* Whether a configure replaced openCode since takeOpenCode() last gave it. */
  let openCodeNew = false;
  let env = null;
  const scope = new AsyncLocalStorage();
  const listeners = new Map();
  const listen = (id, map = listeners) => (fn) => {
    if (!map.has(id)) map.set(id, new Set());
    map.get(id).add(fn);
    return { dispose: () => { map.get(id).delete(fn); } };
  };
  const settingsListeners = new Map();
  /* Each window's channels and settings, keyed by the environment it sent in each configure; one record per window,
     which the window's next configure updates and links its new environment to. `launch` is its launch of Claude
     Code as last logged (launchOf), `left` the build whose values it was last told it leaves to. */
  const records = new WeakMap();
  /* Gives each window record its name (windowOfConversation). */
  let windows = 0;
  /* The window that set the machine's values last (senderOf). */
  let setter = null;
  /* Whether the machine's values are those a configure with no window gave (update's `alone`), until a window's. */
  let provisional = false;
  const ownWindow = () => {
    const s = scope.getStore();
    return s && s.env ? records.get(s.env) || null : null;
  };
  const machineSettings = (id) => (packed && packed[id] && packed[id][SETTINGS[id]]) || null;
  const machineChannels = (id) => (packed && packed[id] ? packed[id].channels : []);
  /* What work that runs with window record `w` reads: its own values where it sent them, else the machine's. */
  const settingsIn = (w, id) => (w && w.settings[id]) || machineSettings(id);
  const channelsIn = (w, id) => (w && w.channels[id] ? w.channels[id] : machineChannels(id));
  const ownSettings = (id) => { const w = ownWindow(); return w && w.settings[id] ? w.settings[id] : null; };
  const channelsOf = (id) => normalizeChannels(channelsIn(ownWindow(), id), LABELS[id]).channels;
  /* The environment the host keeps for engine `engine`'s conversation `id`, or null. */
  const conversationEnv = (engine, id) => {
    if (typeof envOf !== 'function') return null;
    try { return envOf(engine, String(id)) || null; } catch (e) { log(`finding the window of conversation ${id}: ${e.message}`); return null; }
  };
  function takeEnv(given) {
    if (!given || typeof given !== 'object') return;
    const next = windowEnv(given);
    if (next.SSH_AUTH_SOCK && d && process.platform !== 'win32') {
      try { relink(d.sshAgent, next.SSH_AUTH_SOCK); next.SSH_AUTH_SOCK = d.sshAgent; } catch (e) { log(`linking the SSH agent: ${e.message}`); }
    }
    env = next;
  }
  const currentEnv = () => { const s = scope.getStore(); return (s && s.env) || env || windowEnv(process.env); };
  /* The environment of engine `engine`'s program on channel `ch` (normalizeChannels' shape) in the work that runs now. */
  const onChannel = (ch) => ({ ...currentEnv(), ...((ch && ch.env) || {}) });
  return {
    get configured() { return !!packed; },
    /* Whether the machine's values came with no window and no window has configured since. */
    get provisional() { return provisional; },
    /* The environment the programs started now get: the one of the conversation being worked on (withEnv), else that
       of the window that configured last. */
    env: currentEnv,
    /* The environment the program of engine `engine`'s conversation `id` runs with on its channel `channel` (the first
       channel when none is named or none has that name, as the engines pick one): its window's environment, or the
       machine's when the host knows no window for it, with that window's or the machine's channel's variables on top.
       For a host no window has configured, the login shell's environment and the channels kept on disk. */
    engineEnv: (engine, id, channel = '') => scope.run({ env: conversationEnv(engine, id) }, () => onChannel(pick(channelsOf(engine), String(channel || '')))),
    /* The same for each of the channels in turn, for a conversation whose channel is not known: an engine looks for one
       in the folder of every channel. */
    engineEnvs: (engine, id) => scope.run({ env: conversationEnv(engine, id) }, () => channelsOf(engine).map(onChannel)),
    /* The environment of the window that configured last, as the host keeps it for that window. */
    lastEnv: () => env,
    /* Runs fn() with `given` (an environment lastEnv() gave, or null for the last one) as ctx.env for whatever it
       starts, including after its awaits. */
    withEnv: (given, fn) => (given ? scope.run({ env: given }, fn) : fn()),
    /* Runs fn() with conversation `id` of engine `engine`'s window as ctx.env, channels and settings for whatever it
       reads, including after its awaits, and with the machine's when the host knows no window for it; returns what
       fn returns. */
    inConversation: (engine, id, fn) => scope.run({ env: conversationEnv(engine, id) }, fn),
    /* The name of the window the host knows engine `engine`'s conversation `id` by, '' when it knows none for it. */
    windowOfConversation: (engine, id) => { const e = conversationEnv(engine, id); const w = e ? records.get(e) : null; return (w && w.key) || ''; },
    /* Takes a configure's { engines, env }; `previous`, the environment the same window configured with before, if
       any; and `from`, the window it came from ({ pid, build, installed, version } of its hello). Returns the ids
       whose channels changed for that window or for the machine. */
    update(params, previous = null, from = null, { alone = false } = {}) {
      const p = params && typeof params === 'object' ? params : {};
      const who = senderOf(from);
      /* A configure with no window comes only before any other. */
      if (alone && packed) return [];
      takeEnv(p.env);
      const next = p.engines && typeof p.engines === 'object' ? p.engines : {};
      /* The window's record, and what work that runs with it read until now: its values, or the machine's for a window
         that had none. */
      let w = null;
      const before = {};
      /* The window's OpenCode options and what the same window sent the time before (null for its first configure). */
      const oc = next.opencode && next.opencode.opencode;
      let ocWas = null;
      if (p.env && env && !alone) {
        w = (previous && records.get(previous)) || null;
        for (const id of Object.keys(packed || {})) before[id] = { channels: channelsIn(w, id), settings: settingsIn(w, id) };
        if (!w) { windows += 1; w = { key: `window-${windows}`, settings: {}, channels: {}, launch: '', left: null, openCode: null }; }
        for (const [id, key] of Object.entries(SETTINGS)) if (next[id]) w.settings[id] = next[id][key] || null;
        for (const id of Object.keys(LABELS)) if (next[id]) w.channels[id] = next[id].channels || [];
        ocWas = w.openCode;
        if (oc) w.openCode = openCodeKey(oc);
        records.set(env, w);
        if (next.claude) {
          const launch = launchOf(next.claude);
          if (launch !== w.launch) { w.launch = launch; log(`${named(who)} starts Claude Code: ${launch}`); }
        }
      }
      if (!packed) {
        packed = {};
        for (const id of Object.keys(LABELS)) if (next[id]) packed[id] = { channels: next[id].channels || [], storageDir: String(next[id].storageDir || '') };
        if (next.opencode) openCode = next.opencode.opencode || null;
        for (const [id, key] of Object.entries(SETTINGS)) if (next[id] && packed[id]) packed[id][key] = next[id][key] || null;
        setter = alone ? null : who;
        provisional = alone;
        return [];
      }
      /* The first window after the engines were loaded with no window. */
      if (provisional) {
        provisional = false;
        setter = null;
        if (next.opencode) openCode = next.opencode.opencode || null;
      }
      const sets = maySet(setter, who);
      if (sets && w && oc && ocWas !== null && ocWas !== w.openCode && w.openCode !== openCodeKey(openCode)) { openCode = oc; openCodeNew = true; }
      if (sets) { setter = who; if (w) w.left = null; } else if (w && w.left !== setter.build) {
        w.left = setter.build;
        log(`${named(who)} keeps its channels and settings for its own conversations: the machine's are those of build ${setter.build} (version ${setter.version || 'unknown'}), which it is not newer than`);
      }
      /* The machine's settings follow a window that may set them: what an engine reads each time, such as whether a
         wake-up is sent or a notice is given, follows them at once; what a conversation is loaded with, such as Codex's
         context window, from the next conversation it opens. */
      const changed = new Set();
      for (const [id, key] of Object.entries(SETTINGS)) {
        if (!next[id] || !packed[id]) continue;
        if (sets) {
          const value = next[id][key] || null;
          if (!same(value, packed[id][key] || null)) changed.add(id);
          packed[id][key] = value;
        }
        if (w && before[id] && !same(settingsIn(w, id), before[id].settings)) changed.add(id);
      }
      for (const id of changed) for (const fn of [...(settingsListeners.get(id) || [])]) { try { fn(); } catch (e) { log(`a settings listener of ${id} failed: ${e.message}`); } }
      const moved = new Set();
      for (const id of Object.keys(packed)) {
        if (!next[id]) continue;
        if (sets && !same(next[id].channels || [], packed[id].channels)) { packed[id].channels = next[id].channels || []; moved.add(id); }
        if (w && before[id] && !same(channelsIn(w, id), before[id].channels)) moved.add(id);
      }
      for (const id of moved) for (const fn of [...(listeners.get(id) || [])]) { try { fn(); } catch (e) { log(`a channel listener of ${id} failed: ${e.message}`); } }
      return [...moved];
    },
    /* The packed OpenCode options of a window's restart(), kept for the next start. */
    setOpenCode(o) { openCode = o || null; openCodeNew = false; return unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir }); },
    /* The newer host's OpenCode options (host.js openCodeFrom): they replace the kept ones when they differ from them in
       what OpenCode starts with, and the options for chat/src/opencode restart() are given; null when they do not. */
    offerOpenCode(o) {
      if (!o || typeof o !== 'object' || openCodeKey(o) === openCodeKey(openCode)) return null;
      openCode = o;
      openCodeNew = false;
      return unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir });
    },
    /* The kept OpenCode options as they crossed the line and the environment of the window that configured last, for
       the earlier host this one relays from (host.js syncEarlier()); null while no window has configured. */
    openCodeNow: () => (!packed || provisional || !env ? null : { packed: openCode, env }),
    /* Once after a configure replaced the kept OpenCode options (update()): { options, packed }, `options` for
       chat/src/opencode restart(); null otherwise. */
    takeOpenCode() {
      if (!openCodeNew) return null;
      openCodeNew = false;
      return { options: unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir }), packed: openCode };
    },
    contexts() {
      const out = {};
      const self = this;
      for (const id of Object.keys(packed || {})) {
        const label = LABELS[id];
        const dataDir = d ? path.join(d.base, 'engines', id) : '';
        out[id] = {
          log: (line) => log(`${label}: ${line}`),
          channels: () => channelsOf(id),
          /* Runs fn() with conversation `cid`'s window, or the machine's values when the host knows none (inConversation). */
          inConversation: (cid, fn) => self.inConversation(id, cid, fn),
          /* The name of conversation `cid`'s window, '' when the host knows none for it (windowOfConversation). */
          windowOfConversation: (cid) => self.windowOfConversation(id, cid),
          onDidChangeChannels: listen(id),
          storageDir: packed[id].storageDir || dataDir,
          dataDir,
          get env() { return self.env(); },
        };
        if (typeof spawn === 'function') out[id].spawn = spawn;
        /* Where the host's journal of conversation `cid` stands, { epoch, seq }, for the checkpoint the engine writes
           now (src/engines/contract.js); null when the host has none. */
        if (typeof markOf === 'function') out[id].journalMark = (cid) => { try { return markOf(id, String(cid)) || null; } catch (_) { return null; } };
        if (id === 'opencode') out[id].opencode = () => unpackOpenCode(openCode, { log: (l) => log(`OpenCode: ${l}`), scratchDir });
        if (id === 'codex') out[id].codexSettings = () => ownSettings('codex') || (packed.codex && packed.codex.codexSettings) || {};
        if (id === 'claude') out[id].claudeSettings = () => ownSettings('claude') || (packed.claude && packed.claude.claudeSettings) || {};
        if (id === 'opencode') out[id].opencodeSettings = () => ownSettings('opencode') || (packed.opencode && packed.opencode.opencodeSettings) || {};
        if (SETTINGS[id]) out[id].onDidChangeSettings = listen(id, settingsListeners);
      }
      return out;
    },
  };
}

module.exports = { pack, packOpenCode, unpackOpenCode, openCodeKey, createContexts, windowEnv, LABELS };
