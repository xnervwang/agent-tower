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
 *   - its checkpoint in the conversation host is marked 'antigravity';
 *   - deleting: `agy conversations clean <id> --yes` after the channel's own arguments, from agy 1.5.19 on
 *     (src/engines/registry.js deletesFrom), which deletes the conversation agy saved in its data folder and its
 *     subagents, and leaves one another Antigravity CLI or app process has open, and from 1.6.7 on one its summary
 *     database still marks active (deleteSession below);
 *   - the work plan plugin's review: from agy 1.6.2 on, agy keeps a plugin with hooks off until the user reviews its
 *     hooks in /plugin, and `agy plugin list --json` says whether it loads one (pluginReview below);
 *   - its part of the session list's Account & usage section: the quota `agy usage --json` reports after the channel's
 *     own arguments, from agy 1.5.22 on (accountInfo and onDidChangeAccountInfo, usage.js).
 * agy offers no way to rename or delete a conversation over ACP, nor to rewind one.
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const paths = require('../paths');
const transport = require('../opencode/client');
const ocMapper = require('../opencode/mapper');
const { EngineError } = require('../../../src/engines/contract');
const engineRegistry = require('../../../src/engines/registry');
const { isTowerTurn } = require('../opencode/tower-turns');
const { notTyped } = require('../notices');
const program = require('./program');
const { createAcpHandle, promptOf: acpPrompt, startAcp, stopAcp, valuesOf } = require('./handle');
const { createUsage } = require('./usage');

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
/* How long `agy conversations clean` may run, and how much it may print. */
const CLEAN_MS = 60000;
const CLEAN_MAX = 256 * 1024;
/* From agy 1.6.7 on, `agy conversations clean` also leaves a conversation its summary database marks active, and so
   one the agy acp running here has just let go of may still be marked (Antigravity's CLI changelog, 1.6.7): how long
   a delete waits for `agy conversations list` to show it idle, how often it looks, and how long and how much a look
   may run and print. */
const CLEAN_SKIPS_ACTIVE = '1.6.7';
const RELEASE_MS = 15000;
const RELEASE_POLL_MS = 1000;
const LIST_MS = 30000;
const LIST_MAX = 8 * 1024 * 1024;
/* From agy 1.6.2 on, a plugin with hooks stays off until the user reviews its hooks in agy's /plugin (the changelog,
   1.6.2); how long `agy plugin list --json` may run, and how much it may print. */
const REVIEWS_HOOKS = '1.6.2';
const PLUGIN_LIST_MS = 30000;
const PLUGIN_LIST_MAX = 4 * 1024 * 1024;
/* From agy 1.5.22 on, `agy usage` reports the account's quota (the changelog, 1.5.22); how long `agy usage --json` may
   run, and how much it may print. */
const USAGE_FROM = '1.5.22';
const USAGE_MS = 30000;
const USAGE_MAX = 1024 * 1024;
const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;

/* Whether `version`, as program.js reads one ({ text } or a string; null when unread), is x.y.z `from` or later. */
function atLeast(version, from) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String((version && typeof version === 'object' ? version.text : version) || ''));
  if (!m) return false;
  const v = [+m[1], +m[2], +m[3]];
  const f = from.split('.').map(Number);
  const at = f.findIndex((n, i) => n !== v[i]);
  return at < 0 || v[at] > f[at];
}

/* Runs agy as `launch` (handle.js launchFor) gives it, with `more` after the channel's arguments, in `cwd`: resolves
   { command, stdout, output, failed, timedOut }, `output` its standard output and error without colours, `failed` why
   it did not succeed ('' when it did). */
function runAgy(launch, more, { ms, max, cwd }) {
  const args = [...launch.channel.args, ...more];
  const command = [launch.found.path, ...args].join(' ');
  return new Promise((resolve) => {
    childProcess.execFile(launch.found.path, args, { cwd, env: launch.env, timeout: ms, maxBuffer: max, windowsHide: true }, (err, stdout, stderr) => {
      const output = [String(stdout || ''), String(stderr || '')].map((x) => x.replace(ANSI, '').trim()).filter(Boolean).join('\n');
      let failed = '';
      if (err && err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') failed = `printed more than ${Math.round(max / 1024)} KB`;
      else if (err && err.killed) failed = `did not finish within ${ms / 1000} seconds`;
      else if (err && typeof err.code === 'number') failed = `exited with code ${err.code}`;
      else if (err && err.signal) failed = `was stopped by ${err.signal}`;
      else if (err) failed = `could not be started: ${err.message}`;
      resolve({ command, stdout: String(stdout || ''), output, failed, timedOut: !!(err && err.killed) });
    });
  });
}

/* The STATUS `agy conversations list` printed in `stdout` for conversation `id`: 'active' or 'idle', '' when it lists
   no row of that id. A row is the full id, its size, its date and time, its status and its title
   (https://antigravity.google/docs/cli/conversations/, "Listing, cleaning, and compacting saved conversations"); the
   status is the first of its words after the id that is one of the two, which the title comes after. */
function statusIn(stdout, id) {
  for (const line of String(stdout || '').replace(ANSI, '').split(/\r?\n/)) {
    const words = line.trim().split(/\s+/);
    if (words[0] !== id) continue;
    return words.slice(1).find((w) => w === 'active' || w === 'idle') || '';
  }
  return '';
}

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
 *   cleanMs        how long `agy conversations clean` may run (CLEAN_MS when not given)
 *   releaseMs, releasePollMs   how long a delete waits for agy 1.6.7 or later to show the conversation idle, and how
 *                  often it looks (RELEASE_MS, RELEASE_POLL_MS when not given)
 *   usageMs, usageDirtyMs   how long `agy usage --json` may run (USAGE_MS when not given), and how long after a reading
 *                  the end of a turn reads it again at the soonest (usage.js DIRTY_MS when not given)
 *   spawn          what starts agy, in place of child_process.spawn (the conversation host's runners)
 *   findAgy, startAcp   test seams
 */
function createAntigravity(opts = {}) {
  const root = opts.root || path.join(paths.root(), 'antigravity');
  const home = opts.home || os.homedir();
  const dataHome = opts.dataHome || path.join(home, '.gemini', 'antigravity-cli');
  const find = opts.findAgy || program.findAgy;
  /* The reader of the Account & usage part (below), which hears of each turn's end. */
  let usage = null;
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
      /* A turn used some of the quota: the Account & usage part reads it again. */
      turnOver: (id) => { if (usage) usage.turnOver(id); },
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

  /* Why agy cannot delete a conversation here now, words for after "Not deleted automatically: " (the registry's
     deleteRefusal() of the version of the agy a start would run, detect()), or that no agy is found; '' when it can. */
  api.deleteRefusal = function deleteRefusal() {
    let found;
    try { found = api.detect(); } catch (_) { return engineRegistry.deleteRefusal('antigravity', false); }
    return engineRegistry.deleteRefusal('antigravity', found && found.version);
  };

  /* The names in agy's conversations/ folder that are conversation `id`'s files: <id> and <id>.<anything>. */
  const savedFiles = (id) => {
    let names = [];
    try { names = fs.readdirSync(path.join(dataHome, 'conversations')); } catch (_) { return []; }
    return names.filter((n) => n === id || n.startsWith(`${id}.`));
  };
  const cleanMs = opts.cleanMs > 0 ? opts.cleanMs : CLEAN_MS;
  const releaseMs = opts.releaseMs > 0 ? opts.releaseMs : RELEASE_MS;
  const releasePollMs = opts.releasePollMs > 0 ? opts.releasePollMs : RELEASE_POLL_MS;
  const log = (line) => { try { if (typeof opts.log === 'function') opts.log(line); } catch (_) { /* not logged */ } };
  const cwdOf = () => (fs.existsSync(root) ? root : undefined);
  const saidOf = (r) => (r.output ? `: ${r.output.split('\n').slice(-3).join(' ').slice(0, 300)}` : '');
  /* `agy conversations clean <id> --yes`, logged. */
  const clean = async (launch, s) => {
    const r = await runAgy(launch, ['conversations', 'clean', s, '--yes'], { ms: cleanMs, max: CLEAN_MAX, cwd: cwdOf() });
    log(`agy conversations clean ${s}: ${r.failed || 'exited with code 0'}${saidOf(r)}`);
    return r;
  };
  /* What `agy conversations list --limit 0` says of conversation `s`: { status } ('active', 'idle', or '' for no row of
     it), or { failed } when it did not succeed. */
  const listed = async (launch, s) => {
    const r = await runAgy(launch, ['conversations', 'list', '--limit', '0'], { ms: LIST_MS, max: LIST_MAX, cwd: cwdOf() });
    return r.failed ? { failed: r.failed } : { status: statusIn(r.stdout, s) };
  };
  /* Looks at `agy conversations list` until it no longer shows conversation `s` active, or until `releaseMs` is over:
     resolves the last look (listed()). */
  const released = async (launch, s) => {
    const until = Date.now() + releaseMs;
    let said = false;
    for (;;) {
      const st = await listed(launch, s);
      if (st.status !== 'active') {
        log(`agy conversations list: ${st.failed ? `failed: it ${st.failed}` : `${s} is ${st.status || 'not listed'}`}${said ? ' now' : ''}`);
        return st;
      }
      if (!said) { log(`agy conversations list: ${s} is active; waiting up to ${releaseMs / 1000} seconds for agy to let go of it`); said = true; }
      const left = until - Date.now();
      if (left <= 0) return st;
      await new Promise((r) => setTimeout(r, Math.min(releasePollMs, left)));
    }
  };
  /* Deletes conversation `id` with `agy conversations clean <id> --yes`, with the program, arguments and environment a
     start of agy for it would have (handle.js launchFor). Only one agy saved in its data folder is asked about: before
     1.5.20 agy listed the conversations of other apps, such as the Antigravity app's, which keeps its own elsewhere.
     agy leaves a conversation another Antigravity CLI or app process has open; its file still there afterwards says
     so. From 1.6.7 on it also leaves one its summary database marks active (the changelog, 1.6.7), and one the agy acp
     running here had open and has closed (releaseSaved() closedHere) may still be marked for a while: left so, the
     delete looks at `agy conversations list` until that shows it no longer active, for at most releaseMs, and cleans
     once more, whatever the first clean exited with (how agy 1.6.7 exits when it skips one is not documented). One
     the agy here did not have open is left at once, as before, since another process has it. Rejects with an
     EngineError: 'unsupported' for an agy too old to delete or whose version cannot be read (deleteRefusal()),
     'noConversation' for one not saved there, 'elsewhere' for one agy left, 'deleteFailed' when the command failed;
     resolves {} once it is gone, and the listings forget it. */
  api.deleteSession = async function deleteSession(id) {
    const s = String(id || '');
    if (!SESSION_ID.test(s)) throw new EngineError('badRequest', `Not a conversation id: ${s.slice(0, 80)}`);
    const launch = api.launchFor(s);
    const why = engineRegistry.deleteRefusal('antigravity', launch.found.version);
    if (why) throw new EngineError('unsupported', `${why.charAt(0).toUpperCase()}${why.slice(1)}.`);
    const folder = path.join(dataHome, 'conversations');
    if (!savedFiles(s).length) throw new EngineError('noConversation', `Not found among the conversations Antigravity CLI saved in ${folder}.`);
    /* The agy acp running here closes it first, so that it does not count as open there. */
    const held = (await api.releaseSaved(s)) || {};
    let r = await clean(launch, s);
    if (savedFiles(s).length && held.closedHere && !r.timedOut && atLeast(launch.found.version, CLEAN_SKIPS_ACTIVE)) {
      const st = await released(launch, s);
      if (st.status === 'active') {
        throw new EngineError('elsewhere', `Antigravity CLI left it in place and still lists it as active ${releaseMs / 1000} seconds after Agent Tower closed it${saidOf(r)}`);
      }
      r = await clean(launch, s);
    }
    const said = saidOf(r);
    if (r.failed) throw new EngineError('deleteFailed', `Antigravity CLI could not delete it: it ${r.failed}${said}`);
    if (savedFiles(s).length) {
      throw new EngineError('elsewhere', `Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open${said}`);
    }
    api.forgetSaved(s);
    return {};
  };

  /* Whether agy loads plugin `name` (Agent Tower's work plan plugin by default) on the first channel, for the window's
     work plan (chat/src/host/antigravity-work-plan.js): `agy plugin list --json` after that channel's arguments, from
     agy 1.6.2 on, which keeps a plugin with hooks off until the user reviews its hooks (the changelog, 1.6.2; how agy
     records a review is not documented, so the list's `enabled` is what is read). Resolves { applies, version,
     listed, enabled, path, command, failed }: `applies` false for an agy before 1.6.2 or whose version cannot be read,
     with nothing run; `listed` whether the list has the plugin, `enabled` its `enabled` (null when not a boolean),
     `path` its folder ('' when not given). Rejects with the program's EngineError when there is no agy to run. */
  api.pluginReview = async function pluginReview(name = 'agent-work-plan') {
    const want = typeof name === 'string' && name ? name : 'agent-work-plan';
    const launch = api.launchFor('');
    const version = launch.found.version && launch.found.version.text ? launch.found.version.text : '';
    if (!atLeast(launch.found.version, REVIEWS_HOOKS)) return { applies: false, version, listed: false, enabled: null, path: '', command: '', failed: '' };
    const r = await runAgy(launch, ['plugin', 'list', '--json'], { ms: PLUGIN_LIST_MS, max: PLUGIN_LIST_MAX, cwd: cwdOf() });
    const out = { applies: true, version, listed: false, enabled: null, path: '', command: r.command, failed: r.failed };
    if (r.failed) return out;
    let list;
    try { list = JSON.parse(r.stdout); } catch (_) { list = null; }
    if (!Array.isArray(list)) return { ...out, failed: 'printed no JSON list of plugins' };
    const p = list.find((x) => x && typeof x === 'object' && x.name === want);
    if (!p) return out;
    return { ...out, listed: true, enabled: typeof p.enabled === 'boolean' ? p.enabled : null, path: typeof p.path === 'string' ? p.path : '' };
  };

  /* Antigravity's part of the session list's Account & usage section (src/engines/contract.js accountInfo(sessionId)
     and onDidChangeAccountInfo(fn), usage.js): `agy usage --json` after the channel's own arguments, with the program
     and environment a start of agy for conversation `sessionId` would have (handle.js launchFor), from agy 1.5.22 on;
     the command is stopped when it runs longer than usageMs. */
  const usageMs = opts.usageMs > 0 ? opts.usageMs : USAGE_MS;
  usage = createUsage({
    launchFor: (sid) => api.launchFor(sid),
    supports: (launch) => atLeast(launch.found.version, USAGE_FROM),
    run: (launch) => runAgy(launch, ['usage', '--json'], { ms: usageMs, max: USAGE_MAX, cwd: cwdOf() }),
    now: typeof opts.now === 'function' ? opts.now : Date.now,
    log,
    ...(opts.usageDirtyMs > 0 ? { dirtyMs: opts.usageDirtyMs } : {}),
  });
  api.accountInfo = (sessionId) => usage.accountInfo(sessionId);
  api.onDidChangeAccountInfo = (fn) => usage.onDidChangeAccountInfo(fn);
  /* Called when the engine's channels change: the next accountInfo() reads the agy they name now. */
  api.accountChannelsChanged = () => usage.channelsChanged();
  const disposeAcp = api.dispose;
  api.dispose = (...args) => { usage.dispose(); return disposeAcp.apply(api, args); };
  return api;
}

/* Each conversation sends `pending` (src/engines/contract.js) once its turn is over: agy leaves nothing running that
   Agent Tower knows of, so the list is always empty. */
const REPORTS_PENDING = true;

module.exports = { createAntigravity, REPORTS_PENDING, AUTH_MESSAGE, modelValue, isAuthError, promptOf, startAcp, stopAcp, statusIn, atLeast,
  CLEAN_SKIPS_ACTIVE, REVIEWS_HOOKS, USAGE_FROM };
