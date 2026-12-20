// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines (src/engines/contract.js) behind one backend for the chat pages. Each conversation belongs to one
 * engine, which the router learns from the lists, when it creates the conversation, or by calling each engine's
 * owns(); an id none of them owns goes to the engine whose ids have its shape (SHAPES: Codex's thread ids), so that it
 * is the one to say why it cannot open it, and any other to OpenCode. A model id `claude/<model>`, `codex/<model>` or
 * `antigravity/<model>` belongs to that engine, any other to OpenCode. When one engine fails to list, the lists of the others are still
 * returned.
 *
 * createBackend({ engines, log, onListError, loadEngine }):
 *   engines        { opencode?, claude?, codex?, antigravity? }: the EngineContext of each engine to load
 *   onListError(engineId, error)   called when an engine fails to list its conversations or models
 *   loadEngine     test seam: (id) => module, in place of require
 */
const { ENGINE_IDS, REWIND_MODES, EngineError } = require('./contract');

const MODULES = { opencode: './opencode', claude: './claude', codex: './codex', antigravity: './antigravity' };
const LABELS = { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };
const PREFIXED = ['claude', 'codex', 'antigravity'];
/* The ids of an engine no other engine's ids look like: Codex names its threads with time-ordered UUIDs (version 7),
   where Claude Code's and Antigravity's session ids are random ones (version 4) and OpenCode's start with ses_. An id Codex does not know
   (its owns() answers no for one it has no record of) then still reaches Codex, which says it has no record of it. */
const SHAPES = Object.freeze({ codex: /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i });

function engineOfModel(model) {
  const id = String((model && typeof model === 'object' ? model.id : model) || '');
  const head = id.split('/')[0];
  return id.includes('/') && PREFIXED.includes(head) ? head : 'opencode';
}

/* The modes of a rewindModes() answer that are known, each once, in REWIND_MODES's order. */
function rewindModesOf(list) {
  const got = new Set(Array.isArray(list) ? list.filter((m) => typeof m === 'string') : []);
  return REWIND_MODES.filter((m) => got.has(m));
}

function bare(model) {
  const id = String((model && typeof model === 'object' ? model.id : model) || '');
  return engineOfModel(id) !== 'opencode' ? id.slice(id.indexOf('/') + 1) : id;
}

function createBackend({ engines: contexts = {}, log: logTo, onListError, loadEngine } = {}) {
  const log = (line) => { try { if (logTo) logTo(line); } catch (_) { /* not logged */ } };
  const load = loadEngine || ((id) => require(MODULES[id]));

  const loaded = new Map();
  for (const id of ENGINE_IDS) {
    const ctx = contexts[id];
    if (!ctx) continue;
    try {
      const m = load(id);
      if (!m || typeof m.createEngine !== 'function') { log(`the ${LABELS[id]} engine exports no createEngine; leaving it out`); continue; }
      const e = m.createEngine(ctx);
      if (e) loaded.set(id, e);
    } catch (e) {
      log(`the ${LABELS[id]} engine could not be loaded: ${(e && e.message) || e}`);
    }
  }
  const fallback = loaded.has('opencode') ? 'opencode' : [...loaded.keys()][0] || '';
  const labelOf = (id) => (loaded.get(id) && loaded.get(id).label) || LABELS[id] || id;

  const owner = new Map();
  const tag = (eid, c) => {
    if (c && typeof c === 'object' && c.id) { owner.set(c.id, eid); if (!c.engine) c.engine = eid; }
    return c;
  };

  async function whose(id) {
    if (owner.has(id)) return owner.get(id);
    for (const [eid, e] of loaded) {
      if (eid === fallback) continue;
      let yes = false;
      try { yes = typeof e.owns === 'function' && (await e.owns(id)) === true; } catch (_) { yes = false; }
      if (yes) { owner.set(id, eid); return eid; }
    }
    const shaped = [...loaded.keys()].filter((eid) => eid !== fallback && SHAPES[eid] && SHAPES[eid].test(String(id || '')));
    if (shaped.length === 1) { owner.set(id, shaped[0]); return shaped[0]; }
    return fallback;
  }

  const engineOrThrow = (eid) => {
    const e = loaded.get(eid);
    if (!e) throw new EngineError('notFound', `${labelOf(eid)} conversations are not available here`);
    return e;
  };

  async function routed(id, name, ...args) {
    const eid = await whose(id);
    const e = engineOrThrow(eid);
    if (typeof e[name] !== 'function') throw new EngineError('unsupported', `${e.label} cannot do ${name}()`);
    return e[name](id, ...args);
  }

  /* The last listing failure logged for each engine and kind of list: the same failure again, such as a program that is
     not installed, is not logged on every refresh. */
  const failedLast = new Map();
  /* Why each engine's last listing of its models failed, by engine id (modelErrors()): an engine that lists none
     is not one that failed. */
  const modelFailures = new Map();
  const noteModels = (eid, err) => {
    if (err === undefined) modelFailures.delete(eid);
    else modelFailures.set(eid, String((err && err.message) || err || 'the list could not be read').slice(0, 2000));
  };
  /* [[engine id, list]] of `name` asked of every engine loaded, or of engine `only` alone when it is named. */
  async function gather(name, what, ...args) {
    return gatherOf('', name, what, ...args);
  }
  async function gatherOf(only, name, what, ...args) {
    const lists = await Promise.all([...loaded].filter(([eid]) => !only || eid === only).map(([eid, e]) => Promise.resolve().then(() => e[name](...args)).then(
      (l) => { failedLast.delete(`${eid}\0${name}`); if (name === 'listModels') noteModels(eid); return [eid, Array.isArray(l) ? l : []]; },
      (err) => {
        if (name === 'listModels') noteModels(eid, err);
        const line = `listing ${labelOf(eid)} ${what} failed: ${(err && err.message) || err}`;
        if (failedLast.get(`${eid}\0${name}`) !== line) log(line);
        failedLast.set(`${eid}\0${name}`, line);
        try { if (onListError) onListError(eid, err); } catch (_) { /* still listed */ }
        return [eid, []];
      })));
    return lists;
  }

  /* OpenCode's `name`(...args). When OpenCode or that call is missing: `otherwise` if one was passed, else an
     EngineError thrown. */
  function ocCall(name, otherwise, ...args) {
    const e = loaded.get('opencode');
    if (e && typeof e[name] === 'function') return e[name](...args);
    if (arguments.length > 1) return otherwise;
    throw new EngineError('notFound', 'OpenCode is not available here');
  }

  const cap = (id, name, method) => {
    const eid = id ? owner.get(id) || fallback : fallback;
    const e = loaded.get(eid);
    if (!e) return false;
    return typeof e[name] === 'function' ? e[name]() === true : typeof e[method] === 'function';
  };

  return {
    /* `opts.folders`: the window's folders, for an engine that lists by folder (Claude Code's). */
    listSessions: async (opts = {}) => {
      const out = [];
      for (const [eid, l] of await gather('listSessions', 'conversations', opts)) {
        for (const s of l) {
          const id = s && String(s.id || s.sessionId || '');
          if (!id) continue;
          owner.set(id, eid);
          out.push({ ...s, engine: eid });
        }
      }
      return out;
    },
    onDidChangeSessions(fn) {
      const subs = [];
      for (const e of loaded.values()) if (typeof e.onDidChangeSessions === 'function') subs.push(e.onDidChangeSessions(fn));
      return { dispose() { for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
    },
    /* opts: { engine?, model?, channel?, effort? }. Without `engine`, the model's engine is used. */
    createSession: async (cwd, opts = {}) => {
      const { engine: asked, ...rest } = opts;
      const eid = asked || (rest.model ? engineOfModel(rest.model) : fallback);
      const e = engineOrThrow(eid);
      if (rest.model) rest.model = bare(rest.model);
      return tag(eid, await e.createSession(cwd, rest));
    },
    session: async (id, opts = {}) => {
      const eid = await whose(id);
      const e = engineOrThrow(eid);
      const where = typeof e.runningElsewhere === 'function' ? await Promise.resolve().then(() => e.runningElsewhere(id)).catch(() => '') : '';
      /* Shaped as an engine's own refusal: the program that holds it lets go some time, and the page opens it then. */
      if (where) {
        throw Object.assign(new EngineError('elsewhere', `This conversation is open in ${where}. Close it there to continue it here.`),
          { engine: eid, retryable: true, where });
      }
      return tag(eid, await e.session(id, opts));
    },
    renameSession: (id, title) => routed(id, 'renameSession', title),
    /* `opts` ({ keepScratch }) goes to the engine only when given. */
    deleteSession: (id, opts) => (opts ? routed(id, 'deleteSession', opts) : routed(id, 'deleteSession')),
    forkSession: async (id) => tag(await whose(id), await routed(id, 'forkSession')),
    /* `opts` ({ code }) goes to the engine only when given, as an engine without the option takes two arguments. */
    forkBefore: async (id, messageId, opts) => tag(await whose(id), await (opts ? routed(id, 'forkBefore', messageId, opts) : routed(id, 'forkBefore', messageId))),
    /* What a rewind of `id` can take back (contract.js rewindModes): the engine's answer, or ['conversation'] from an
       engine that can rewind but does not say, [] from one that cannot. */
    rewindModes: async (id) => {
      const e = loaded.get(await whose(id));
      if (!e) return [];
      if (typeof e.rewindModes === 'function') return rewindModesOf(await e.rewindModes(id));
      const can = typeof e.canRewind === 'function' ? e.canRewind() === true : typeof e.rewindStage === 'function';
      return can ? ['conversation'] : [];
    },
    rewindStage: (id, messageId, opts) => (opts ? routed(id, 'rewindStage', messageId, opts) : routed(id, 'rewindStage', messageId)),
    rewindCheck: (id, messageId, opts) => (opts ? routed(id, 'rewindCheck', messageId, opts) : routed(id, 'rewindCheck', messageId)),
    /* Resolves what the engine's commit does: undefined, or the conversation it goes on in, which is then the same
       engine's. `opts` ({ mode }) goes to the engine only when given. */
    rewindCommit: async (id, opts) => {
      const r = await (opts ? routed(id, 'rewindCommit', opts) : routed(id, 'rewindCommit'));
      if (r && typeof r === 'object' && typeof r.id === 'string' && r.id) tag(await whose(id), r);
      return r;
    },
    rewindClear: (id) => routed(id, 'rewindClear'),
    userMessages: (id) => routed(id, 'userMessages'),
    /* Keeps a supervisor's model and effort for a conversation no window has open; false when its engine cannot. */
    keepSupervisorChoice: async (id, choice) => {
      const e = loaded.get(await whose(id));
      return !!e && typeof e.keepSupervisorChoice === 'function' && (await e.keepSupervisorChoice(id, choice)) === true;
    },
    /* Without an id these answer for OpenCode, or for the first engine loaded when OpenCode is not; with one, for that
       conversation's engine. */
    canRename: (id) => cap(id, 'canRename', 'renameSession'),
    canFork: (id) => cap(id, 'canFork', 'forkSession'),
    canForkBefore: (id) => cap(id, 'canForkBefore', 'forkBefore'),
    canRewind: (id) => cap(id, 'canRewind', 'rewindStage'),
    isChild: (id) => {
      const e = loaded.get(owner.get(id) || fallback);
      return !!e && typeof e.isChild === 'function' && e.isChild(id) === true;
    },
    /* Every engine's models, or engine `only`'s alone (Connect a Model Provider and Test OpenCode Connection count
       OpenCode's without waiting for the others). */
    listModels: async (only) => (await gatherOf(typeof only === 'string' ? only : '', 'listModels', 'models')).flatMap(([, l]) => l),
    defaultModel: () => {
      const e = loaded.get(fallback);
      return e && typeof e.defaultModel === 'function' ? e.defaultModel() : null;
    },
    /* What only OpenCode has: its Amazon Bedrock status, its program (detect, restart, info), its MCP servers, folders
       and credentials. Without OpenCode, the lookups answer null, restart() does nothing and the rest throw. */
    bedrockStatus: () => ocCall('bedrockStatus', null),
    detect: () => ocCall('detect'),
    restart: (next) => ocCall('restart', undefined, next),
    info: () => ocCall('info', null),
    mcpList: () => ocCall('mcpList'),
    savedData: (op, args) => { const e = loaded.get('opencode'); if (e && typeof e.savedData === 'function') return e.savedData(op, args); throw new EngineError('notFound', 'OpenCode is not available here'); },
    dataPaths: () => ocCall('dataPaths'),
    credentials: () => ocCall('credentials', null),
    sessionStore: () => ocCall('sessionStore', null),
    /* The models listed anew (after a sign-in, say) by each engine that can list them anew (OpenCode's and
       Antigravity's refreshModels()), with the other engines' as they are; with `only`, that engine's alone. */
    refreshModels: async (only) => (await Promise.all([...loaded].filter(([eid]) => typeof only !== 'string' || !only || eid === only).map(([eid, e]) => Promise.resolve().then(() => (typeof e.refreshModels === 'function' ? e.refreshModels() : e.listModels()))
      .then((l) => { noteModels(eid); return Array.isArray(l) ? l : []; },
        (err) => { noteModels(eid, err); log(`listing ${labelOf(eid)} models failed: ${(err && err.message) || err}`); return []; })))).flat(),
    /* Why the engines whose last listing of models failed could not list them: { [engine id]: words }. */
    modelErrors: () => Object.freeze(Object.fromEntries(modelFailures)),
    /* The engine id of a conversation the router has seen, or '' */
    engineOf: (id) => owner.get(id) || '',
    /* Promise of the engine id a conversation belongs to, asking the engines' owns() as session() does */
    ownerOf: (id) => whose(id),
    /* An engine's own object, for calls only it has, or null */
    engine: (id) => loaded.get(id) || null,
    /* The engines that loaded: [{ id, label, loginArgs, channels(), program() }] */
    engines: () => [...loaded].map(([id, e]) => ({
      id, label: e.label || LABELS[id], loginArgs: Array.isArray(e.loginArgs) ? e.loginArgs.slice() : [],
      channels: () => (contexts[id] && typeof contexts[id].channels === 'function' ? contexts[id].channels() : []),
      program: () => Promise.resolve().then(() => (typeof e.program === 'function' ? e.program() : '')).catch(() => ''),
    })),
    dispose: async () => {
      await Promise.all([...loaded.values()].map((e) => Promise.resolve().then(() => (typeof e.dispose === 'function' ? e.dispose() : undefined)).catch(() => {})));
    },
  };
}

module.exports = { createBackend, engineOfModel, bare, rewindModesOf };
