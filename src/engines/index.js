// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines (src/engines/contract.js) behind one backend for the chat pages. Each conversation belongs to one
 * engine, which the router learns from the lists, when it creates the conversation, or by calling each engine's
 * owns(); an id none of them owns goes to the engine whose ids have its shape (SHAPES: Codex's thread ids), so that it
 * is the one to say why it cannot open it, and any other to the default engine (src/engines/registry.js isDefault),
 * which is then the one to say so. A model id that starts with an engine's prefix (`claude/<model>`, `codex/<model>`,
 * `antigravity/<model>`) belongs to that engine, any other to the engine whose model ids carry no prefix. What the
 * router is asked without a conversation (the questions of what it can do, a new conversation that names neither an
 * engine nor a model, the default model, the calls that reach a program) goes to the default engine. When one engine
 * fails to list, the lists of the others are still returned.
 *
 * createBackend({ engines, log, onListError, loadEngine, kept }):
 *   engines        { opencode?, claude?, codex?, antigravity? }: the EngineContext of each engine to load
 *   onListError(engineId, error)   called when an engine fails to list its conversations or models
 *   loadEngine     test seam: (id) => module, in place of require
 *   kept           optional: the models and efforts used last (start-choice.js createKept()); with it, a new
 *                  conversation's model and effort follow the settings of new conversations (createSession), and
 *                  startModels({ cwd }) says the model each agent's new conversations start with
 */
const { ENGINE_IDS, REWIND_MODES, EngineError } = require('./contract');
const registry = require('./registry');
const startChoice = require('./start-choice');
const { NOT_ASKED, markListed } = require('../list-wanted');

/* The ids of an engine no other engine's ids look like (registry.js idShape): an id none of them owns that has one
   goes to that engine. */
const SHAPES = Object.freeze(Object.fromEntries(registry.ENGINES.filter((d) => d.idShape).map((d) => [d.id, d.idShape])));

/* The engine of a model id or ModelInfo: the engine whose prefix it starts with, any other the engine whose models
   carry no engine prefix (registry.js ofModel). */
const engineOfModel = (model) => registry.ofModel(model);

/* The modes of a rewindModes() answer that are known, each once, in REWIND_MODES's order. */
function rewindModesOf(list) {
  const got = new Set(Array.isArray(list) ? list.filter((m) => typeof m === 'string') : []);
  return REWIND_MODES.filter((m) => got.has(m));
}

/* A model's id without its engine prefix (registry.js bareModel). */
const bare = (model) => registry.bareModel(model);

function createBackend({ engines: contexts = {}, log: logTo, onListError, loadEngine, kept: keptChoices = null } = {}) {
  const log = (line) => { try { if (logTo) logTo(line); } catch (_) { /* not logged */ } };
  const load = loadEngine || ((id) => require(registry.byId(id).module));
  /* The settings of engine `eid`'s new conversations, { model, effort }, from its own settings object. */
  const newSettingsOf = (eid) => {
    const name = registry.isEngine(eid) ? registry.byId(eid).ownSettings : '';
    const fn = name && contexts[eid] ? contexts[eid][name] : null;
    let s = null;
    try { s = typeof fn === 'function' ? fn() : null; } catch (_) { s = null; }
    const v = (k) => (s && typeof s[k] === 'string' ? s[k].trim() : '');
    return { model: v('newModel'), effort: v('newEffort') };
  };
  /* What a new conversation of `eid` with `opts` starts with (start-choice.js pick()); the engine's models are listed
     only where a fixed model or effort, or a model kept here, has to be found among them. */
  async function startOf(eid, opts) {
    const fixed = newSettingsOf(eid);
    let kept = { model: '', efforts: {} };
    try { kept = keptChoices.read(eid); } catch (_) { /* nothing kept */ }
    const needs = !!(fixed.model || fixed.effort || kept.model || (opts.model && Object.keys(kept.efforts || {}).length));
    let models = null;
    if (needs) {
      try { models = (await gatherOf(eid, 'listModels', 'models')).flatMap(([, l]) => l); } catch (_) { models = null; }
    }
    return startChoice.pick({ engine: eid, asked: { model: opts.model || '', effort: opts.effort || '' }, fixed, kept, models });
  }

  const loaded = new Map();
  for (const id of ENGINE_IDS) {
    const ctx = contexts[id];
    if (!ctx) continue;
    try {
      const m = load(id);
      if (!m || typeof m.createEngine !== 'function') { log(`the ${registry.labelOf(id)} engine exports no createEngine; leaving it out`); continue; }
      const e = m.createEngine(ctx);
      if (e) loaded.set(id, e);
    } catch (e) {
      log(`the ${registry.labelOf(id)} engine could not be loaded: ${(e && e.message) || e}`);
    }
  }
  /* The default engine when it loaded, else the first engine loaded. */
  const fallback = loaded.has(registry.defaultEngine().id) ? registry.defaultEngine().id : [...loaded.keys()][0] || '';
  const labelOf = (id) => (loaded.get(id) && loaded.get(id).label) || registry.labelOf(id) || id;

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
  /* [[engine id, list, asked]] of `name` asked of every engine loaded, or of engine `only` alone when it is named;
     `asked` true where the list is the engine's answer from its program: it did not fail, nor answer NOT_ASKED. */
  async function gather(name, what, ...args) {
    return gatherOf('', name, what, ...args);
  }
  async function gatherOf(only, name, what, ...args) {
    const lists = await Promise.all([...loaded].filter(([eid]) => !only || eid === only).map(([eid, e]) => Promise.resolve().then(() => e[name](...args)).then(
      (l) => {
        /* An answer the engine gave without asking its program (src/list-wanted.js NOT_ASKED): its last failure stays. */
        const asked = !(l && l[NOT_ASKED]);
        if (asked) failedLast.delete(`${eid}\0${name}`);
        if (name === 'listModels') noteModels(eid);
        return [eid, Array.isArray(l) ? l : [], asked && Array.isArray(l)];
      },
      (err) => {
        if (name === 'listModels') noteModels(eid, err);
        const line = `listing ${labelOf(eid)} ${what} failed: ${(err && err.message) || err}`;
        if (failedLast.get(`${eid}\0${name}`) !== line) log(line);
        failedLast.set(`${eid}\0${name}`, line);
        try { if (onListError) onListError(eid, err); } catch (_) { /* still listed */ }
        return [eid, [], false];
      })));
    return lists;
  }

  /* The default engine's `name`(...args), for a call that names no conversation (contract.js bedrockStatus() ...
     sessionStore()); an EngineError when that engine or the call is missing. No other engine is asked: another
     engine's call of the same name (Antigravity's engine runs on OpenCode's transport and has them) is not the one the
     caller means. programOr() gives `otherwise` in place of the error. */
  const programOf = (name) => { const e = loaded.get(registry.defaultEngine().id); return e && typeof e[name] === 'function' ? e : null; };
  function program(name, ...args) {
    const e = programOf(name);
    if (e) return e[name](...args);
    throw new EngineError('notFound', `${labelOf(registry.defaultEngine().id)} is not available here`);
  }
  function programOr(name, otherwise, ...args) {
    const e = programOf(name);
    return e ? e[name](...args) : otherwise;
  }

  /* The one loaded engine whose ids have the shape of `id` (registry.js idShape), or ''. */
  const shapeOf = (id) => {
    const shaped = [...loaded.keys()].filter((eid) => SHAPES[eid] && SHAPES[eid].test(String(id || '')));
    return shaped.length === 1 ? shaped[0] : '';
  };
  /* What the engine of conversation `id` can do, by its can<Name>() or the method's presence; without an id, what the
     default engine can do. For a conversation the router has not seen, the engine its id's shape names (an OpenCode
     tab restored before OpenCode lists it); with no such engine, no: its engine is not known. */
  const cap = (id, name, method) => {
    const eid = id ? owner.get(id) || shapeOf(id) : fallback;
    const e = loaded.get(eid);
    if (!e) return false;
    return typeof e[name] === 'function' ? e[name]() === true : typeof e[method] === 'function';
  };

  return {
    /* `opts.folders`: the window's folders, for an engine that lists by folder (Claude Code's). The answer names the
       engines whose own list it holds (src/list-wanted.js LISTED). */
    listSessions: async (opts = {}) => {
      const out = [];
      const whole = [];
      for (const [eid, l, asked] of await gather('listSessions', 'conversations', opts)) {
        if (asked) whole.push(eid);
        for (const s of l) {
          const id = s && String(s.id || s.sessionId || '');
          if (!id) continue;
          owner.set(id, eid);
          out.push({ ...s, engine: eid });
        }
      }
      return markListed(out, whole);
    },
    onDidChangeSessions(fn) {
      const subs = [];
      for (const e of loaded.values()) if (typeof e.onDidChangeSessions === 'function') subs.push(e.onDidChangeSessions(fn));
      return { dispose() { for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
    },
    /* opts: { engine?, model?, channel?, effort? }. Without `engine`, the model's engine is used. With `kept`, a model
       or effort `opts` does not name is the one its settings or the last one used give (start-choice.js), and the
       conversation's `startNotes` say why a fixed one was passed over. */
    createSession: async (cwd, opts = {}) => {
      const { engine: asked, ...rest } = opts;
      const eid = asked || (rest.model ? engineOfModel(rest.model) : fallback);
      const e = engineOrThrow(eid);
      const chosen = keptChoices ? await startOf(eid, rest) : null;
      if (chosen) {
        if (chosen.model) rest.model = chosen.model;
        if (chosen.effort) rest.effort = chosen.effort;
        if (chosen.effortFor) rest.effortFor = chosen.effortFor;
      }
      if (rest.model) rest.model = bare(rest.model);
      const conv = tag(eid, await e.createSession(cwd, rest));
      const notes = chosen ? [...chosen.notes, ...startChoice.checkAfter(eid, chosen, conv)] : [];
      if (notes.length && conv && typeof conv === 'object') {
        try { Object.defineProperty(conv, 'startNotes', { value: notes.map((n) => startChoice.noteText(eid, n)), configurable: true }); } catch (_) { /* not shown */ }
      }
      return conv;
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
    /* Without an id these answer for the default engine, or for the first engine loaded when it is not; with one, for
       that conversation's engine, the engine its id's shape names for one the router has not seen, and no for one
       whose engine is not known. */
    canRename: (id) => cap(id, 'canRename', 'renameSession'),
    canFork: (id) => cap(id, 'canFork', 'forkSession'),
    canForkBefore: (id) => cap(id, 'canForkBefore', 'forkBefore'),
    canRewind: (id) => cap(id, 'canRewind', 'rewindStage'),
    /* Whether a conversation is a subagent's: its engine's answer, or for one the router has not seen, whether any
       engine says it is one of its own. */
    isChild: (id) => {
      const childOf = (e) => !!e && typeof e.isChild === 'function' && e.isChild(id) === true;
      return owner.has(id) ? childOf(loaded.get(owner.get(id))) : [...loaded.values()].some(childOf);
    },
    /* Every engine's models, or engine `only`'s alone (Connect a Model Provider and Test OpenCode Connection count
       OpenCode's without waiting for the others). */
    listModels: async (only) => (await gatherOf(typeof only === 'string' ? only : '', 'listModels', 'models')).flatMap(([, l]) => l),
    defaultModel: () => {
      const e = loaded.get(fallback);
      return e && typeof e.defaultModel === 'function' ? e.defaultModel() : null;
    },
    /* The model each agent's new conversations in folder `cwd` start with now, { [engine id]: model id }, for Choose
       Model for New Conversations to mark: what startOf() gives a conversation no caller names a model for, else, for
       an agent whose program decides the model (Claude Code's settings.json, Codex's config.toml), the engine's answer
       (its startModel(), or Codex's newConversationModel()). An agent that starts on none this router can name (agy's
       own default, OpenCode asking with the first message) is left out, as is one whose engine could not answer; the
       others in the registry's order. None without the models used last (`kept`), where the router applies no
       settings either. */
    startModels: async ({ cwd = '' } = {}) => {
      if (!keptChoices) return {};
      const answers = await Promise.all([...loaded].filter(([eid]) => startChoice.SETTINGS[eid]).map(async ([eid, e]) => {
        try {
          const chosen = await startOf(eid, {});
          if (chosen && chosen.model) return [eid, chosen.model];
          if (typeof e.startModel === 'function') return [eid, String((await e.startModel({ cwd })) || '')];
          if (typeof e.newConversationModel === 'function') { const n = await e.newConversationModel({ cwd }); return [eid, n && typeof n.model === 'string' ? n.model : '']; }
        } catch (err) { log(`what new ${labelOf(eid)} conversations start with could not be read: ${(err && err.message) || err}`); }
        return [eid, ''];
      }));
      const order = registry.ids();
      return Object.fromEntries(answers.filter(([, m]) => m).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])));
    },
    /* The calls that name no conversation, each the default engine's when it has it (contract.js): its program's
       Amazon Bedrock status, the program (detect, restart, info), its MCP servers, what it keeps for a folder, its
       folders and credentials. Without them, the lookups answer null, restart() does nothing and the rest throw. */
    bedrockStatus: () => programOr('bedrockStatus', null),
    detect: () => program('detect'),
    restart: (next) => programOr('restart', undefined, next),
    info: () => programOr('info', null),
    mcpList: () => program('mcpList'),
    savedData: (op, args) => program('savedData', op, args),
    dataPaths: () => program('dataPaths'),
    credentials: () => programOr('credentials', null),
    sessionStore: () => programOr('sessionStore', null),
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
    /* The engines that loaded: [{ id, label, loginArgs, channels(), program(), askProgram(), signedIn(channelName) }].
       Both give the engine's program(); where the engine could not say, as a view of the conversation host's engine
       while no host answers (src/agent-host/remote.js), program() gives '', for what starts the program, and
       askProgram() rejects, for what tells whether the program is there. askProgram() is the engine's own askProgram()
       where it has one, as that view has, which also gives up on a host that does not answer in time. signedIn() is
       the engine's own answer to whether its program is signed in on that channel where it has one (Antigravity's,
       which that view reaches once the host lists it among the engine's remoteCalls), else null. */
    engines: () => [...loaded].map(([id, e]) => {
      const run = (name) => () => Promise.resolve().then(() => (typeof e[name] === 'function' ? e[name]() : ''));
      const ask = run('program');
      return {
        id, label: e.label || registry.labelOf(id), loginArgs: Array.isArray(e.loginArgs) ? e.loginArgs.slice() : [],
        channels: () => (contexts[id] && typeof contexts[id].channels === 'function' ? contexts[id].channels() : []),
        program: () => ask().catch(() => ''),
        askProgram: typeof e.askProgram === 'function' ? run('askProgram') : ask,
        signedIn: (channelName) => Promise.resolve().then(() => (typeof e.signedIn === 'function' ? e.signedIn(channelName) : null)),
      };
    }),
    dispose: async () => {
      await Promise.all([...loaded.values()].map((e) => Promise.resolve().then(() => (typeof e.dispose === 'function' ? e.dispose() : undefined)).catch(() => {})));
    },
  };
}

module.exports = { createBackend, engineOfModel, bare, rewindModesOf };
