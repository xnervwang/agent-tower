// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations backed by Google Antigravity's agy over the Agent Client Protocol: Antigravity's dialect, and the
 * engine that the ACP session handle (handle.js createAcpHandle) assembles from it. One `agy acp --disable-telemetry`
 * process runs per window, after the first channel's own arguments; the handle does the rest of what this engine does
 * over ACP. It runs on the OpenCode engine's transport (src/opencode/client.js) and event mapper (src/opencode/mapper.js,
 * dialect 'antigravity'), which leaves out what only OpenCode sends.
 *
 * What is agy's own:
 *   - the program: the one a channel names, else the agy program.js finds; its data folder ~/.gemini/antigravity-cli;
 *   - sign-in: before one agy answers each session request with -32000 "Authentication required", which is
 *     AUTH_MESSAGE to the engine's callers;
 *   - models: agy's `model` config option, named antigravity/<agy's id> and kept in antigravity-models.json; its
 *     `thought_level` is the conversation's `effort` option and its `mode` the `mode` option;
 *   - ids: agy's conversation ids are UUIDs of version 4, as Claude Code's are, so owns() goes by what agy listed or
 *     made here and by the conversations/ and brain/ folders of its data folder, never by an id's shape;
 *   - its checkpoint in the conversation host is marked 'antigravity'.
 * agy offers no way to rename or delete a conversation over ACP, nor to rewind one.
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const paths = require('../paths');
const transport = require('../opencode/client');
const ocMapper = require('../opencode/mapper');
const { isTowerTurn } = require('../opencode/tower-turns');
const { notTyped } = require('../notices');
const program = require('./program');
const { createAcpHandle, promptOf: acpPrompt, startAcp, stopAcp, valuesOf } = require('./handle');

const LABEL = 'Antigravity';
const MODEL_PREFIX = 'antigravity/';
const AUTH_MESSAGE = 'Sign in to Antigravity to continue';
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
/* Set to "1" for every agy started here: it tells the work plan plugin's hooks, which inherit agy's environment, that a
   chat page that draws a reply's images shows its conversations (plan_agent.py PANEL_ENV, in_panel). It goes in the base
   environment, so a channel that sets it keeps its own value, as with Claude Code's AGENT_WORK_PLAN_PANEL_SESSION. */
const PANEL_VAR = 'AGENT_TOWER_ANTIGRAVITY_PANEL';
/* The config options shown next to the model, in this order: [the conversation's option id, agy's config id]. */
const SHOWN_OPTIONS = Object.freeze([['mode', 'mode'], ['effort', 'thought_level']]);
/* How long `agy mcp list` may run, and how much it may print. */
const MCP_LIST_MS = 60000;
const MCP_LIST_MAX = 1024 * 1024;
/* How long `agy login --status` may run. */
const LOGIN_STATUS_MS = 10000;
const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;

/* The engine's id of the model agy names `v`. */
const modelId = (v) => (v ? `${MODEL_PREFIX}${v}` : '');

/* agy's own id of a model given as antigravity/<id>, <id>, or a ModelInfo. */
function modelValue(m) {
  const id = String((m && typeof m === 'object' ? m.invokeId || m.id : m) || '');
  return id.startsWith(MODEL_PREFIX) ? id.slice(MODEL_PREFIX.length) : id;
}

/* contracts.js ModelInfo[] of agy's model config option. */
function modelsOf(option) {
  return valuesOf(option).map((o) => ({
    id: modelId(o.value),
    invokeId: o.value,
    name: String(o.name || o.value),
    vendor: 'Google',
    providerId: 'antigravity',
    contextWindow: 0,
    maxOutputTokens: 0,
    supports: { tools: true, parallelTools: true, images: true, documents: false, temperature: false, promptCache: false, reasoning: 'none' },
    known: false,
  }));
}

/* Whether `e` is agy's answer to a session request before a sign-in. The transport's own -32000 says the program
   exited or is not running, in other words. */
const isAuthError = (e) => !!e && e.code === -32000 && /authenticat|sign.?in|log.?in|unauthori[sz]ed/i.test(String(e.message || ''));

/* Antigravity's dialect of the ACP session handle (handle.js). */
const DIALECT = Object.freeze({
  id: 'antigravity',
  label: LABEL,
  program: 'agy',
  authMessage: AUTH_MESSAGE,
  isAuthError,
  sessionId: SESSION_ID,
  modelOption: 'model',
  shownOptions: SHOWN_OPTIONS,
  modelId,
  modelValue,
  models: modelsOf,
  modelCache: 'antigravity-models.json',
});

/* The event mapper in Antigravity's dialect. */
const MAPPER = Object.freeze({
  createMapper: (o) => ocMapper.createMapper({ ...o, dialect: 'antigravity' }),
  imageAttachment: ocMapper.imageAttachment,
});

/* The ACP blocks of a message and what the page shows for what went with it (handle.js promptOf). */
const promptOf = (text, extra, caps) => acpPrompt(text, extra, caps, ocMapper.imageAttachment);

/*
 * opts:
 *   channels()     the engine's channels ({ name, program, args, env }, the default first), read at each start
 *   baseEnv()      the environment agy starts from, with PANEL_VAR added and the channel's variables over it
 *   inConversation(id, fn), windowOfConversation(id)
 *                  the conversation host's: fn() with the channels and base environment of the window conversation
 *                  `id` is in, and that window's name ('' when none is known); a start of agy made for a conversation
 *                  reads them so (handle.js)
 *   root           this engine's own folder (its model list)
 *   home           the home folder agy is looked for under; dataHome agy's data folder (~/.gemini/antigravity-cli)
 *   idleStopMs, now, log
 *   newSessionTimeoutMs, initializeTimeoutMs, restartFirstMs, restartMostMs, stableMs, stopWaitMs
 *                  override the handle's waits of those names
 *   mcpListMs      how long `agy mcp list` may run (MCP_LIST_MS when not given)
 *   loginStatusMs  how long `agy login --status` may run (LOGIN_STATUS_MS when not given)
 *   spawn          what starts agy, in place of child_process.spawn (the conversation host's runners)
 *   findAgy, startAcp   test seams
 */
function createAntigravity(opts = {}) {
  const root = opts.root || path.join(paths.root(), 'antigravity');
  const home = opts.home || os.homedir();
  const dataHome = opts.dataHome || path.join(home, '.gemini', 'antigravity-cli');
  const find = opts.findAgy || program.findAgy;
  const api = createAcpHandle({
    transport,
    mapper: MAPPER,
    dialect: DIALECT,
    runner: {
      root,
      find: (channel, env) => find({ configured: channel.program, channel: channel.name, args: channel.args, env, home }),
      args: (channel) => [...channel.args, 'acp', '--disable-telemetry'],
      start: opts.startAcp || startAcp,
      spawn: opts.spawn,
      idleStopMs: opts.idleStopMs,
      newSessionTimeoutMs: opts.newSessionTimeoutMs,
      initializeTimeoutMs: opts.initializeTimeoutMs,
      restartFirstMs: opts.restartFirstMs,
      restartMostMs: opts.restartMostMs,
      stableMs: opts.stableMs,
      stopWaitMs: opts.stopWaitMs,
    },
    hooks: {
      channels: opts.channels,
      baseEnv: () => ({ ...((typeof opts.baseEnv === 'function' && opts.baseEnv()) || process.env), [PANEL_VAR]: '1' }),
      inConversation: opts.inConversation,
      windowOfConversation: opts.windowOfConversation,
      now: opts.now,
      log: opts.log,
      /* A wake-up's message and a notice of Agent Tower's are not the user's (tower-turns.js). */
      typedByUser: (text) => !notTyped(text) && !isTowerTurn(text),
      /* A conversation agy keeps in its data folder: its conversations/ or brain/ folder has an entry of that name. */
      ownsSaved(id) {
        for (const sub of ['conversations', 'brain']) {
          let names = [];
          try { names = fs.readdirSync(path.join(dataHome, sub)); } catch (_) { continue; }
          if (names.some((n) => n === id || n.startsWith(`${id}.`))) return true;
        }
        return false;
      },
    },
  });

  /* Show Status's lines about agy (src/engine-status.js), starting none: the program the first channel runs, the
     process running in this window, and a sign-in agy asked for. */
  api.statusRows = function statusRows() {
    let program;
    try {
      const found = api.detect();
      program = `Antigravity program: ${found.path}${found.version && found.version.text ? `, version ${found.version.text}` : ''}`;
    } catch (e) { program = `Antigravity program: ${(e && e.message) || e}`; }
    const p = api.info();
    const rows = [program, p ? `Antigravity agy acp: running as process ${p.pid}, channel ${p.channel}` : 'Antigravity agy acp: not running in this window'];
    if (api.needsSignIn()) rows.push('Antigravity sign-in: agy asks for one; run Sign In to an Agent and pick Antigravity');
    return rows;
  };

  /* Show MCP Servers' listing for conversation `sessionId` (chat/src/host/mcp-servers.js): `agy mcp list` after the
     channel's own arguments, with the program and environment a start of agy for that conversation would have
     (handle.js launchFor), in the conversation's folder `cwd` when it exists. agy 1.6 lists there only the servers of
     its global configuration, ~/.gemini/config/mcp_config.json, so the listing also names those of the enabled plugins,
     which `agy plugin list --json` gives on the same channel, and those of the workspace configuration in the folder,
     .agents/mcp_config.json (https://antigravity.google/docs/mcp/, "Global and workspace server configs").
     Resolves { command, output, failed, plugins: { command, servers: [{ plugin, name }], failed }, workspace: { file,
     servers: [name], why } }: each command line, what `agy mcp list` printed on its standard output and error, why a
     command did not succeed ('' when it did), and why no workspace servers were read ('' when the file was).
     Rejects with the program's EngineError when there is no agy to run. */
  const mcpListMs = opts.mcpListMs > 0 ? opts.mcpListMs : MCP_LIST_MS;
  api.mcpListing = function mcpListing({ sessionId = '', cwd = '' } = {}) {
    let launch;
    try { launch = api.launchFor(typeof sessionId === 'string' ? sessionId : ''); } catch (e) { return Promise.reject(e); }
    const isDir = (p) => { try { return !!p && fs.statSync(p).isDirectory(); } catch (_) { return false; } };
    const folder = typeof cwd === 'string' && isDir(cwd) ? cwd : '';
    const where = folder || (isDir(root) ? root : undefined);
    /* Runs agy with `more` after the channel's arguments: { command, stdout, output, failed }. */
    const run = (more) => new Promise((resolve) => {
      const args = [...launch.channel.args, ...more];
      const command = [launch.found.path, ...args].join(' ');
      childProcess.execFile(launch.found.path, args, { cwd: where, env: launch.env, timeout: mcpListMs, maxBuffer: MCP_LIST_MAX, windowsHide: true }, (err, stdout, stderr) => {
        const output = [String(stdout || ''), String(stderr || '')].map((x) => x.replace(ANSI, '').trim()).filter(Boolean).join('\n');
        let failed = '';
        if (err && err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') failed = `printed more than ${MCP_LIST_MAX / 1024 / 1024} MB`;
        else if (err && err.killed) failed = `did not finish within ${mcpListMs / 1000} seconds`;
        else if (err && typeof err.code === 'number') failed = `exited with code ${err.code}`;
        else if (err && err.signal) failed = `was stopped by ${err.signal}`;
        else if (err) failed = `could not be started: ${err.message}`;
        resolve({ command, stdout: String(stdout || ''), output, failed });
      });
    });
    const plugins = run(['plugin', 'list', '--json']).then((r) => {
      if (r.failed) return { command: r.command, servers: [], failed: r.failed };
      let list;
      try { list = JSON.parse(r.stdout); } catch (_) { list = null; }
      if (!Array.isArray(list)) return { command: r.command, servers: [], failed: 'printed no JSON list of plugins' };
      const servers = [];
      for (const p of list) {
        if (!p || typeof p !== 'object' || p.enabled === false || !Array.isArray(p.mcpServers)) continue;
        for (const name of p.mcpServers) if (typeof name === 'string' && name) servers.push({ plugin: String(p.name || ''), name });
      }
      return { command: r.command, servers, failed: '' };
    });
    const workspace = (() => {
      if (!folder) return { file: '', servers: [], why: 'the conversation has no folder here' };
      const file = path.join(folder, '.agents', 'mcp_config.json');
      let text;
      try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { file, servers: [], why: e && e.code === 'ENOENT' ? 'there is no such file' : `it could not be read: ${e.message}` }; }
      let v;
      try { v = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return { file, servers: [], why: `it is not JSON: ${e.message}` }; }
      const s = v && typeof v === 'object' && v.mcpServers && typeof v.mcpServers === 'object' && !Array.isArray(v.mcpServers) ? v.mcpServers : null;
      return s ? { file, servers: Object.keys(s), why: '' } : { file, servers: [], why: 'it has no mcpServers object' };
    })();
    return Promise.all([run(['mcp', 'list']), plugins]).then(([own, p]) => ({ command: own.command, output: own.output, failed: own.failed, plugins: p, workspace }));
  };

  /* Whether agy is signed in on the channel named `channelName`, for Sign In to an Agent (chat/src/host/sign-in.js):
     `agy login --status` after that channel's own arguments, with the program and environment a start of agy on it
     would have (handle.js launchFor), among the channels of where it is asked. agy exits 0 when it is signed in and 1
     when it is not. Resolves { signedIn, command, failed }: whether it exited 0 in time, the command line ('' when no
     channel has that name), and why not ('' when it did). Rejects with the program's EngineError when there is no agy
     to run. */
  const loginStatusMs = opts.loginStatusMs > 0 ? opts.loginStatusMs : LOGIN_STATUS_MS;
  api.signedIn = function signedIn(channelName) {
    const name = typeof channelName === 'string' ? channelName : '';
    let launch;
    try { launch = name ? api.launchFor('', name) : null; } catch (e) { return Promise.reject(e); }
    if (!launch) return Promise.resolve({ signedIn: false, command: '', failed: `there is no channel named "${name}" here` });
    const args = [...launch.channel.args, 'login', '--status'];
    const command = [launch.found.path, ...args].join(' ');
    return new Promise((resolve) => {
      childProcess.execFile(launch.found.path, args, { cwd: fs.existsSync(root) ? root : undefined, env: launch.env, timeout: loginStatusMs, windowsHide: true }, (err) => {
        let failed = '';
        if (err && err.killed) failed = `did not finish within ${loginStatusMs / 1000} seconds`;
        else if (err && typeof err.code === 'number') failed = `exited with code ${err.code}`;
        else if (err && err.signal) failed = `was stopped by ${err.signal}`;
        else if (err) failed = `could not be started: ${err.message}`;
        resolve({ signedIn: !err, command, failed });
      });
    });
  };
  return api;
}

/* Each conversation sends `pending` (src/engines/contract.js) once its turn is over: agy leaves nothing running that
   Agent Tower knows of, so the list is always empty. */
const REPORTS_PENDING = true;

module.exports = { createAntigravity, REPORTS_PENDING, AUTH_MESSAGE, modelValue, isAuthError, promptOf, startAcp, stopAcp };
