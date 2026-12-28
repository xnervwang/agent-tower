// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation in the conversation host made a request, judged the way the chat pages judge it in a window:
 * the calls of chat/src/host/messages.js (message.py send, message_conversation) and chat/src/host/supervise.js
 * (steward-relay.py, supervise_*), fed with the events of every conversation the host has open (moduleApi onEvent).
 * A conversation is watched from its first event after the host's modules started; a call in its stored history
 * belongs to an earlier request.
 *
 * It also gives the sources that src/messages.js and src/confirm-request.js ask in a window, one per agent whose
 * engine runs in the host (`registry`): madeRequest() is these checks, deliverAnswer() the host's deliver(), and
 * canDeliver() whether the host has the conversation open. confirm() is confirmRequest() over them. A send from a
 * Claude Code conversation the host does not run, such as a claude --bg session, is confirmed from its transcript, as a
 * window confirms it.
 *
 * createScheduleChecks() is the same for the requests a model makes about the scheduled tasks (schedule-calls.js: the
 * schedule_* tools and schedule-task.py), which only the host takes (schedule-requests.js): fed the same events, it
 * confirms a request only from the conversation's own calls, and has no transcript to fall back on, since a task can
 * only send to a conversation the host can reach.
 *
 * No editor API here.
 */
const { createMessageChecks } = require('../../chat/src/host/messages');
const { createSuperviseChecks } = require('../../chat/src/host/supervise');
const { createScheduleCalls } = require('./schedule-calls');
const confirmRequest = require('../confirm-request');
const sourceIds = require('../source-ids');
const codexPlanOn = require('../codex-plan-on');
const antigravityPlanOn = require('../antigravity-plan-on');
const engineRegistry = require('../engines/registry');

/* The environments the conversation host's engine `engine` runs its programs with for conversation `id`, one per
   channel (moduleApi engineEnvs: the conversation's window's or the machine's, with each channel's variables), else
   this process's own. */
const envsOf = (api, engine, id) => {
  let l = null;
  try { l = api && typeof api.engineEnvs === 'function' ? api.engineEnvs(engine, id) : null; } catch (_) { l = null; }
  return Array.isArray(l) && l.length ? l : [process.env];
};

/* The transcript of Claude Code conversation `id`, or '': looked for in the Claude Code folder of each channel, as the
   engine looks for one (src/engines/claude/index.js), and not in the host's own environment's, which has no
   CLAUDE_CONFIG_DIR when the launcher started the host. */
function claudeTranscriptIn(api, id) {
  const { transcriptOf } = require('../engines/claude/sessions');
  for (const env of envsOf(api, 'claude', id)) {
    const file = transcriptOf(id, { env });
    if (file) return file;
  }
  return '';
}

/* The environments engine `engine`'s programs run with: those of the machine's channels, then those of the channels of
   each of its conversations the host has open, which a window's own settings can give (envsOf). */
function channelEnvs(api, engine) {
  const out = [...envsOf(api, engine, '')];
  let open = [];
  try { open = (api && typeof api.conversations === 'function' ? api.conversations() || [] : []).filter((c) => c && c.engine === engine); } catch (_) { open = []; }
  for (const c of open) out.push(...envsOf(api, engine, String(c.id)));
  return out.filter((env) => env && typeof env === 'object');
}

/* The CODEX_HOME of each of those environments of Codex's. */
function codexHomesIn(api) {
  const { codexHomeIn } = require('../engines/codex/plugin-names');
  return [...new Set(channelEnvs(api, 'codex').map((env) => codexHomeIn(env)))];
}

/* The Antigravity folder agy uses with each of those environments of Antigravity's (plugin.js programHome). */
function antigravityHomesIn(api) {
  const { programHome } = require('../engines/antigravity/plugin');
  return [...new Set(channelEnvs(api, 'antigravity').map((env) => programHome(env)))];
}

/*
 * api: the host's moduleApi(); engines: the engine ids running in the host; confirmMs, pollMs (test seams), log(line);
 * codexHome() and antigravityHome() (test seams), the one Codex home and the one Antigravity folder whose plugin and
 * work plan settings the Codex and Antigravity sources' 'supervise' follow, by default those of every channel
 * (codexHomesIn(api) and antigravityHomesIn(api));
 * transcriptOf(id) (a test seam), the path of a Claude Code conversation's transcript, by default
 * claudeTranscriptIn(api, id).
 */
function createChecks(api, { engines = ['opencode'], confirmMs, pollMs, log = () => {}, codexHome, antigravityHome, transcriptOf = (id) => claudeTranscriptIn(api, id) } = {}) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  /* session id -> engine, for the conversations the host has open */
  const engineById = new Map();
  const refreshOpen = () => {
    engineById.clear();
    try { for (const c of api.conversations() || []) engineById.set(c.id, c.engine); } catch (_) { /* none */ }
  };
  const isOpen = (id) => { refreshOpen(); return engineById.has(id); };
  /* '' for a conversation the host does not have open: the checks then judge its calls as no agent's own. */
  const engineOf = (id) => { if (!engineById.has(id)) refreshOpen(); return engineById.get(id) || ''; };
  const opts = { isOpen, engineOf, log: say };
  if (confirmMs !== undefined) opts.confirmMs = confirmMs;
  if (pollMs !== undefined) opts.pollMs = pollMs;
  const messageChecks = createMessageChecks({ ...opts, transcriptOf });
  const superviseChecks = createSuperviseChecks(opts);

  /* id -> Set of listeners, the conversations' on() as the checks see them */
  const listeners = new Map();
  const conversationOf = (id) => ({
    on(fn) {
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id).add(fn);
      return () => { const s = listeners.get(id); if (s) s.delete(fn); };
    },
  });
  const tracked = new Map();
  const sub = api.onEvent(({ id, engine, ev }) => {
    if (!tracked.has(id)) {
      engineById.set(id, engine);
      const conv = conversationOf(id);
      tracked.set(id, [messageChecks.track(id, conv), superviseChecks.track(id, conv)]);
    }
    for (const fn of [...(listeners.get(id) || [])]) { try { fn(ev); } catch (e) { say(`checking the calls of ${id}: ${(e && e.message) || e}`); } }
  });

  /* Lets go of the conversations the host no longer has open. */
  function forget() {
    refreshOpen();
    for (const [id, offs] of [...tracked]) {
      if (engineById.has(id)) continue;
      for (const off of offs) { try { off(); } catch (_) { /* gone */ } }
      tracked.delete(id);
      listeners.delete(id);
    }
    const ids = [...engineById.keys()];
    messageChecks.forget(ids);
    superviseChecks.forget(ids);
  }

  /* `engine`: the agent of the source that asks, so that a send from a Claude Code conversation the host does not run
     is looked for in its transcript. */
  const madeRequest = (id, kind, text, details, engine) => (kind === 'send' ? messageChecks.madeRequest(id, kind, text, details, { engine })
    : superviseChecks.madeRequest(id, kind, text, details));

  /* The sources, by the source id each engine's conversations have; OpenCode's under either of its ids. */
  const sourceOf = new Map();
  /* A Codex or Antigravity conversation supervises while the work plan runs in its agent: the plugin is installed (in
     Antigravity, Agent Tower's copy, and loaded) and the settings a window wrote for its hooks keep the plan on, as a
     window's planOn with `full` has it (chat/index.js), in the folder the agent's program uses on one of its channels.
     The folders are read from the environments the host runs that agent's programs with (moduleApi engineEnvs), not
     the host's own, which a launcher may have started bare; they are worked out again at most every SEEN_MS, as each
     folder's plugin is looked at. */
  const SEEN_MS = antigravityPlanOn.SEEN_MS;
  const every = (fn) => { let at = -Infinity; let v = []; return () => { const t = Date.now(); if (t - at >= SEEN_MS) { at = t; v = fn(); } return v; }; };
  const codexHomes = codexHome ? () => [codexHome()] : every(() => codexHomesIn(api));
  const antigravityHomes = antigravityHome ? () => [antigravityHome()] : every(() => antigravityHomesIn(api));
  /* Whether the plan runs in some folder of `homes()`, each looked at through a plan-on of its own. */
  const runsIn = (homes, create, valuesIn) => {
    const plans = new Map();
    return () => homes().some((home) => {
      if (!plans.has(home)) plans.set(home, create({ home: () => home }));
      const p = plans.get(home);
      return p.on(valuesIn(home)) && p.loaded();
    });
  };
  const BOTH = Object.freeze(['messages', 'supervise']);
  const MESSAGES = Object.freeze(['messages']);
  /* Where a work plan runs in an agent (src/engines/registry.js workPlan), Codex's and Antigravity's plugins can still be
     off or not loaded: whether each runs. */
  const PLUGIN_RUNS = Object.freeze({
    codex: runsIn(codexHomes, codexPlanOn.createCodexPlanOn, codexPlanOn.valuesIn),
    antigravity: runsIn(antigravityHomes, antigravityPlanOn.createAntigravityPlanOn, antigravityPlanOn.valuesIn),
  });
  const planOff = (engine) => !!engineRegistry.byId(engine) && !engineRegistry.byId(engine).workPlan;
  const featuresOf = (engine) => (!planOff(engine) && (!Object.prototype.hasOwnProperty.call(PLUGIN_RUNS, engine) || PLUGIN_RUNS[engine]()) ? BOTH : MESSAGES);
  const sourceFor = (engine) => {
    if (sourceOf.has(engine)) return sourceOf.get(engine);
    const id = api.sourceIdOf(engine);
    const source = Object.freeze({
      id, protocol: 1, label: engineRegistry.labelOf(engine) || engine, get features() { return featuresOf(engine); },
      messaging: Object.freeze({ generic: true, channels: Object.freeze([]) }),
      madeRequest: (sessionId, kind, text, details) => madeRequest(sessionId, kind, text, details, engine),
      canDeliver: (sessionId) => !!api.record(`${engine}:${sessionId}`),
      deliverAnswer: (sessionId, text) => api.deliver(`${engine}:${sessionId}`, text),
    });
    sourceOf.set(engine, source);
    return source;
  };
  const engineOfSource = (sourceId) => {
    const e = api.engineOfSource(sourceId);
    return engines.includes(e) ? e : '';
  };
  const registry = {
    entry(given) {
      const e = engineOfSource(given);
      if (!e) return null;
      const source = sourceFor(e);
      return { id: sourceIds.isOpencode(given) ? api.sourceIdOf('opencode') : source.id, source };
    },
    get(given) { const x = registry.entry(given); return x ? x.source : null; },
    list() { return engines.map((e) => ({ id: api.sourceIdOf(e), source: sourceFor(e) })); },
    all() { return engines.map((e) => sourceFor(e)); },
  };

  let gone = false;
  const confirm = confirmRequest.create({ registry, trusted: () => true, closing: () => gone, say });

  return {
    registry,
    madeRequest,
    confirm,
    forget,
    dispose() {
      gone = true;
      try { sub.dispose(); } catch (_) { /* gone */ }
      messageChecks.dispose();
      superviseChecks.dispose();
      listeners.clear();
      tracked.clear();
    },
  };
}

/*
 * The checks of the scheduled tasks' requests: madeRequest(sessionId, engine, op, call, { at, via }) resolves to whether
 * that conversation made the call (schedule-calls.js); forget() lets go of the conversations the host no longer has
 * open. api: the host's moduleApi(); confirmMs, pollMs (test seams), log(line).
 */
function createScheduleChecks(api, { confirmMs, pollMs, log = () => {} } = {}) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  const opts = { log: say };
  if (confirmMs !== undefined) opts.confirmMs = confirmMs;
  if (pollMs !== undefined) opts.pollMs = pollMs;
  const calls = createScheduleCalls(opts);
  const listeners = new Map();
  const tracked = new Map();
  /* A host that gives no events confirms nothing. */
  const sub = typeof api.onEvent !== 'function' ? { dispose() {} } : api.onEvent(({ id, engine, ev }) => {
    if (!tracked.has(id)) {
      const conv = { on(fn) { if (!listeners.has(id)) listeners.set(id, new Set()); listeners.get(id).add(fn); return () => { const s = listeners.get(id); if (s) s.delete(fn); }; } };
      tracked.set(id, calls.track(id, engine, conv));
    }
    for (const fn of [...(listeners.get(id) || [])]) { try { fn(ev); } catch (e) { say(`checking the calls of ${id}: ${(e && e.message) || e}`); } }
  });
  function forget() {
    const open = new Set();
    try { for (const c of (typeof api.conversations === 'function' ? api.conversations() : null) || []) open.add(c.id); } catch (_) { return; }
    for (const [id, off] of [...tracked]) {
      if (open.has(id)) continue;
      try { off(); } catch (_) { /* gone */ }
      tracked.delete(id);
      listeners.delete(id);
    }
    calls.forget([...tracked.keys()]);
  }
  return {
    madeRequest: (...a) => calls.madeRequest(...a),
    forget,
    dispose() {
      try { sub.dispose(); } catch (_) { /* gone */ }
      calls.dispose();
      listeners.clear();
      tracked.clear();
    },
  };
}

module.exports = { createChecks, createScheduleChecks, claudeTranscriptIn, codexHomesIn, antigravityHomesIn };
