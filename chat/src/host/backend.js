// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent behind the chat pages: Agent Tower's engines (src/engines/index.js at the extension's root), which put
 * OpenCode (chat/src/opencode/index.js), Claude Code and Codex behind one set of calls, or with `host` the same calls
 * of src/agent-host/remote.js, whose engines run in the conversation host and go on when the window goes. This file is
 * the one place that knows those modules' names; the rest of src/host/ sees:
 *
 *   listSessions(opts?)          Promise<SessionInfo[]>; opts.folders, the window's folders, goes to the engines
 *   onDidChangeSessions(fn)      { dispose }
 *   createSession(cwd, opts)     Promise of the new session object
 *   renameSession(id, title)     Promise; OpenCode 1 refuses it
 *   canRename(id)                whether the conversation's engine can rename it; without an id, whether OpenCode can
 *                                (version 2 or later). Asking loads the module but does not start OpenCode
 *   deleteSession(id, opts)      Promise; opts { keepScratch } leaves the scratch folders (docs/protocol.md, Actions)
 *   forkSession(id), canFork(id) a copy of the whole conversation: Promise of { id, cwd }; whether its engine offers
 *                                it (for OpenCode, known once it has started)
 *   forkBefore(id, messageId, opts?), canForkBefore(id)
 *                                a copy of the history before one user message: Promise of { id, cwd, title }; opts.code
 *                                also puts the files back as they were then (src/engines/contract.js)
 *   refreshModels()              Promise<ModelInfo[]> once OpenCode has started again, as after a provider sign-in; where
 *                                the module cannot load a new list, the one it already has
 *   rewindModes(id)              Promise of what a rewind of it can take back: 'both', 'code', 'conversation'; [] when
 *                                its engine cannot rewind or the call fails
 *   rewindStage(id, messageId, opts?), rewindCommit(id, opts?), rewindClear(id), canRewind(id)
 *                                rewinding to before a user message, opts.mode saying what goes back (contract.js):
 *                                stage lists the files ({ messageId, tracked, files, restored?, modes? }, `restored`
 *                                when they are back already), commit carries it out, in opts.mode when given, and
 *                                resolves undefined or the new conversation it goes on in ({ id, warning? }), clear
 *                                undoes stage
 *                                Codex's options also take scope: 'turn' (only that turn's files) and reapply: true
 *   rewindCheck(id, messageId, opts?)
 *                                whether staging with these options would put the files back: Promise of
 *                                { ok, why, files }, where the engine has it
 *   userMessages(id)             Promise of [{ id, text, at }], the user's messages as OpenCode stored them
 *   mcpList()                    Promise of the text `opencode mcp list` prints
 *   savedData(op, args)          what OpenCode 2 keeps on disk for a folder (its saved permission rules, MCP servers,
 *                                skills, instruction files), read or changed (src/opencode/index.js savedData)
 *   credentials()                optional: Promise of [{ id, name, credentials }] or null when OpenCode cannot list them
 *   dataPaths()                  Promise of OpenCode's folders ({ db, data, ... })
 *   info()                       the running OpenCode: { path, version, pid, agent, capabilities }, or null
 *   session(id, { cwd })         Promise of the session object: id, cwd, title, status, waitingTool, waitingKind,
 *                                lastUserAt, lastReplyAt, on(listener) of AgentEvents, send(text, { images, files }?),
 *                                abort(), setModel(model), getModel(), preferEffort(value), options(), setOption(id,
 *                                value), commands(), attachments(), respondPermission(requestId, decision),
 *                                respondQuestion(requestId, answer), history(), reload(), checkBackground(), dispose()
 *   statusEngine(id)             for Show Status (src/engine-status.js): the loaded engine of that id, or with `host` the
 *                                host's engine as the window sees it, whose statusRows() is there when the engine lists it
 *                                among its remoteCalls; null before the engines have been made
 *   ownerOf(id)                  Promise of the engine id a conversation goes to, as session() picks it; ''
 *                                when the backend cannot say
 *   isChild(id)                  whether a session is a subagent's; false until the module is loaded
 *   listModels(), defaultModel() Promise<ModelInfo[]>, Promise<ModelInfo | string | null>
 *   startModels({ cwd })         Promise of { [engine id]: model id }: the model each agent's new conversations in `cwd`
 *                                start with now (src/engines/index.js startModels); {} where the module cannot say
 *   modelErrors()                Promise of { [engine id]: words }: why each engine whose last listing of its models
 *                                failed could not list them; {} where the engines cannot say
 *   keepSupervisorChoice(id, { model, effort })  Promise<boolean>: a supervisor's choice for a conversation no window
 *                                shows, set when it next opens
 *   bedrockStatus(), restart(settings), detect()   passed through
 *   onDidReset(fn)               { dispose }; fn({ id, events }) when the conversation host gave a conversation's
 *                                events anew (after it restarted, or reloaded it for another window): its pages draw
 *                                it again from them
 *   onDidReconnect(fn)           { dispose }; with the host, fn() each time the window connects to it, the first time
 *                                too
 *   usesHost                     whether the engines run in the conversation host
 *   hostStarts()                 how many conversation hosts this window started (0 without the host)
 *   endHeldHost({ instanceId, pid })
 *                                with the host: ends an earlier host that has stopped answering and still has
 *                                conversations open, as its leaseHeld error named it (src/agent-host/host.js endHeld);
 *                                Promise of { ended, reason? }, or null without the host
 *   dispose()                    Promise; with the host, its conversations go on
 *
 * SessionInfo (normInfo): { id, title, cwd, createdAt, lastActiveAt, status: 'working' | 'waiting' | 'idle',
 * waitingFor?: { kind, tool, input? }, lastUserAt, lastReplyAt }, times in epoch milliseconds, and when the engine gives
 * them kind, parentId, branch, worktree, unseen, goal, elsewhere, processes, hover, leftRunning, named, namedAt and
 * titleFrom (see normInfo). The module is required on first use,
 * not at activation.
 */
const { KINDS: WAIT_KINDS } = require('../../../src/wait-reason');

const num = (v) => {
  const n = typeof v === 'string' && !/^\d+$/.test(v) ? Date.parse(v) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function normInfo(s) {
  if (!s || typeof s !== 'object') return null;
  const id = String(s.id || s.sessionId || '');
  if (!id) return null;
  const out = {
    id,
    title: typeof s.title === 'string' ? s.title : '',
    cwd: String(s.cwd || s.directory || ''),
    createdAt: num(s.createdAt),
    lastActiveAt: num(s.lastActiveAt) || num(s.updatedAt) || num(s.createdAt),
    status: s.status === 'working' || s.status === 'waiting' ? s.status : 'idle',
    lastUserAt: num(s.lastUserAt),
    lastReplyAt: num(s.lastReplyAt),
  };
  const tool = (s.waitingFor && s.waitingFor.tool) || s.waitingTool || '';
  if (s.open === true) out.open = true;
  if (typeof s.engine === 'string' && s.engine) out.engine = s.engine;
  if (typeof s.channel === 'string' && s.channel) out.channel = s.channel;
  /* The session list's fields an engine gives for its row (src/engines/codex/session-list.js, goals.js, elsewhere.js;
     `prompt`, src/engines/contract.js listSessions); engine-source.js toSession() turns them into the Session's
     fields. */
  if (['user', 'background', 'subagent'].includes(s.kind)) out.kind = s.kind;
  for (const k of ['parentId', 'branch', 'worktree', 'prompt']) if (typeof s[k] === 'string' && s[k]) out[k] = s[k];
  if (s.unseen === true) out.unseen = true;
  /* Its engine runs a program of its own now, shown in a window or not (src/engines/contract.js listSessions). */
  if (s.live === true) out.live = true;
  /* Whether Codex has named the conversation, and when it did (src/engines/codex/items.js), for who gave it its title
     (src/host/codex-titles.js). */
  if (s.named === true) out.named = true;
  if (num(s.namedAt)) out.namedAt = num(s.namedAt);
  /* Where a Claude Code conversation's title came from ('custom', 'ai' or 'prompt', src/engines/claude/sessions.js),
     for who gave it its title (src/host/claude-titles.js). */
  if (typeof s.titleFrom === 'string' && s.titleFrom) out.titleFrom = s.titleFrom;
  if (s.goal && typeof s.goal === 'object' && typeof s.goal.status === 'string') out.goal = s.goal;
  if (Array.isArray(s.elsewhere) && s.elsewhere.length) out.elsewhere = s.elsewhere;
  /* How many processes have it open, when more than one (src/engines/claude/index.js). */
  if (Number.isInteger(s.processes) && s.processes > 1) out.processes = s.processes;
  /* Each of the processes, with its pid, start and place (src/engines/claude/sessions.js processRow). */
  if (Array.isArray(s.procs) && s.procs.length) out.procs = s.procs;
  /* What still runs for it: the hover's lines, and what one not open here left running (src/engines/contract.js). */
  if (Array.isArray(s.hover) && s.hover.length) out.hover = s.hover;
  if (s.leftRunning && typeof s.leftRunning === 'object') out.leftRunning = s.leftRunning;
  /* What it waits for, of the kinds src/wait-reason.js knows (a plan to review, a choice, ...); a permission keeps what
     the call is about (`input`), which the engine gives for one it runs. */
  if (out.status === 'waiting') {
    const w = s.waitingFor && typeof s.waitingFor === 'object' ? s.waitingFor : {};
    const kind = WAIT_KINDS.includes(w.kind) ? w.kind : 'permission';
    out.waitingFor = kind === 'permission' ? { kind, tool: String(tool), ...(typeof w.input === 'string' && w.input ? { input: w.input } : {}) } : { kind, tool: '' };
  }
  return out;
}

/* `options` (an object, or a function returning one when the module is loaded) go to the module's factory
   (createOpenCode) as they are; `load` replaces require for the tests. `host` loads src/agent-host/remote.js instead
   of src/engines/index.js. `onError(e)` hears every error a call below rejects with, before its caller does (the offer
   to download OpenCode listens for notFound). */
function createBackend({ options = {}, load, onError, host = false } = {}) {
  let made = null;
  const listeners = new Set();
  let hooked = null;
  const resets = new Set();
  let resetHooked = null;
  const reaches = new Set();
  let reachHooked = null;
  const hook = () => {
    if (hooked) return;
    const b = get();
    const fn = (...a) => { for (const l of [...listeners]) { try { l(...a); } catch (_) { /* the others still run */ } } };
    hooked = typeof b.onDidChangeSessions === 'function' ? b.onDidChangeSessions(fn) : { dispose() {} };
  };
  const get = () => {
    if (made) return made;
    const mod = load ? load() : require(host ? '../../../src/agent-host/remote' : '../../../src/engines');
    const factory = mod.createOpenCode || mod.createBackend || mod.create;
    if (typeof factory !== 'function') throw new Error('the agent backend exports no factory');
    made = factory(typeof options === 'function' ? options() : options);
    /* The engines in this window answer a list of another engine's conversations without listing (list-wanted.js);
       with `host`, the host's do, and the window passes the engines it wants on to it. */
    if (!host) require('../../../src/list-wanted').wanted(made);
    /* Listeners added before the module was loaded are hooked up to it here. */
    if (listeners.size) { try { hook(); } catch (_) {} }
    if (typeof made.onDidReset === 'function') {
      resetHooked = made.onDidReset((e) => { for (const fn of [...resets]) { try { fn(e); } catch (_) { /* the others still run */ } } });
    }
    if (typeof made.onDidReconnect === 'function') reachHooked = made.onDidReconnect(() => { for (const fn of [...reaches]) { try { fn(); } catch (_) { /* the others still run */ } } });
    return made;
  };
  const call = (name, ...args) => Promise.resolve().then(() => {
    const b = get();
    if (typeof b[name] !== 'function') throw new Error(`the agent backend has no ${name}()`);
    return b[name](...args);
  }).catch((e) => {
    if (onError) { try { onError(e); } catch (_) { /* the caller still hears it */ } }
    throw e;
  });

  return {
    get started() { return !!made; },
    get usesHost() { return host === true; },
    onDidReset(fn) { resets.add(fn); return { dispose: () => resets.delete(fn) }; },
    /* With the host, fn() each time the window connects to it (src/agent-host/remote.js onDidReconnect); never
       without it. */
    onDidReconnect(fn) { reaches.add(fn); return { dispose: () => reaches.delete(fn) }; },
    listSessions: (opts) => call('listSessions', opts).then((l) => (Array.isArray(l) ? l.map(normInfo).filter(Boolean) : [])),
    onDidChangeSessions(fn) {
      listeners.add(fn);
      if (made) hook();
      return { dispose: () => listeners.delete(fn) };
    },
    /* Subscribes to the module's session changes. It loads the module, so it is called only after something else has. */
    listen() { try { hook(); } catch (_) { /* not available */ } },
    createSession: (cwd, opts) => call('createSession', cwd, opts || {}),
    renameSession: (id, title) => call('renameSession', id, title),
    canRename: (id) => {
      try {
        const b = get();
        return typeof b.canRename === 'function' ? b.canRename(id) === true : typeof b.renameSession === 'function';
      } catch (_) { return false; }
    },
    deleteSession: (id, opts) => (opts ? call('deleteSession', id, opts) : call('deleteSession', id)),
    forkSession: (id) => call('forkSession', id),
    canFork: (id) => { try { const b = made; return !!b && typeof b.canFork === 'function' && b.canFork(id) === true; } catch (_) { return false; } },
    canRewind: (id) => { try { const b = get(); return typeof b.canRewind === 'function' && b.canRewind(id) === true; } catch (_) { return false; } },
    forkBefore: (id, messageId, opts) => (opts ? call('forkBefore', id, messageId, opts) : call('forkBefore', id, messageId)),
    canForkBefore: (id) => { try { const b = get(); return typeof b.canForkBefore === 'function' && b.canForkBefore(id) === true; } catch (_) { return false; } },
    refreshModels: () => call(typeof get().refreshModels === 'function' ? 'refreshModels' : 'listModels').then((l) => (Array.isArray(l) ? l : [])),
    rewindModes: (id) => Promise.resolve().then(() => {
      const b = get();
      if (typeof b.rewindModes === 'function') return b.rewindModes(id);
      return typeof b.canRewind === 'function' && b.canRewind(id) === true ? ['conversation'] : [];
    }).then((l) => (Array.isArray(l) ? l : []), () => []),
    rewindStage: (id, messageId, opts) => (opts ? call('rewindStage', id, messageId, opts) : call('rewindStage', id, messageId)),
    rewindCheck: (id, messageId, opts) => (opts ? call('rewindCheck', id, messageId, opts) : call('rewindCheck', id, messageId)),
    rewindCommit: (id, opts) => (opts ? call('rewindCommit', id, opts) : call('rewindCommit', id)),
    rewindClear: (id) => call('rewindClear', id),
    userMessages: (id) => call('userMessages', id),
    mcpList: () => call('mcpList'),
    savedData: (op, args) => call('savedData', op, args),
    credentials: () => (made && typeof made.credentials !== 'function' ? Promise.resolve(null) : call('credentials')).catch(() => null),
    /* A backend that keeps its own session records for the session list (the window tests' fake): { rows, view, stats }. */
    sessionStore: () => Promise.resolve().then(() => { const b = get(); return typeof b.sessionStore === 'function' ? b.sessionStore() : null; }).catch(() => null),
    dataPaths: () => call('dataPaths'),
    info: () => { try { return made && typeof made.info === 'function' ? made.info() || null : null; } catch (_) { return null; } },
    /* How many conversation hosts this window started (0 without the host). */
    hostStarts: () => { try { return made && typeof made.hostStarts === 'function' ? Number(made.hostStarts()) || 0 : 0; } catch (_) { return 0; } },
    endHeldHost: (p) => (made && typeof made.endHeldHost === 'function' ? Promise.resolve().then(() => made.endHeldHost(p)) : Promise.resolve(null)),
    session: (id, opts) => call(typeof get().session === 'function' ? 'session' : 'openSession', id, opts || {}),
    /* 'opencode', 'claude' or 'codex', or '' for a conversation the backend has not listed or opened yet. */
    engineOf: (id) => { try { return made && typeof made.engineOf === 'function' ? String(made.engineOf(id) || '') : ''; } catch (_) { return ''; } },
    /* Promise of the engine id the backend gives conversation `id` to, as session() picks it (src/engines/index.js
       ownerOf); '' when it cannot say. */
    ownerOf: (id) => Promise.resolve().then(() => { const b = get(); return typeof b.ownerOf === 'function' ? b.ownerOf(id) : (typeof b.engineOf === 'function' ? b.engineOf(id) : ''); })
      .then((e) => String(e || ''), () => ''),
    /* The loaded engine of that id, or null; null too before the engines have been made, which this does not do. */
    engine: (id) => { try { return made && typeof made.engine === 'function' ? made.engine(id) || null : null; } catch (_) { return null; } },
    statusEngine: (id) => {
      try {
        if (!made) return null;
        const e = typeof made.engine === 'function' ? made.engine(id) : null;
        return e || (typeof made.engineView === 'function' ? made.engineView(id) || null : null);
      } catch (_) { return null; }
    },
    /* The engines that loaded: [{ id, label, loginArgs, channels(), program(), askProgram() }] (src/engines/index.js). */
    engines: () => { try { const b = get(); return typeof b.engines === 'function' ? b.engines() : []; } catch (_) { return []; } },
    isChild: (id) => { try { return !!made && typeof made.isChild === 'function' && made.isChild(id) === true; } catch (_) { return false; } },
    listModels: () => call('listModels').then((l) => (Array.isArray(l) ? l : [])),
    modelErrors: () => (made && typeof made.modelErrors !== 'function' ? Promise.resolve({}) : call('modelErrors'))
      .then((o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), () => ({})),
    keepSupervisorChoice: (id, choice) => call('keepSupervisorChoice', id, choice || {}).then((r) => r === true),
    defaultModel: () => (made && typeof made.defaultModel !== 'function' ? Promise.resolve(null) : call('defaultModel')),
    startModels: (o) => (made && typeof made.startModels !== 'function' ? Promise.resolve({}) : call('startModels', o || {}))
      .then((v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})),
    bedrockStatus: () => (made && typeof made.bedrockStatus !== 'function' ? Promise.resolve(null) : call('bedrockStatus')),
    detect: () => call('detect'),
    restart: (next) => (made && typeof made.restart === 'function' ? Promise.resolve().then(() => made.restart(next)) : Promise.resolve()),
    dispose() {
      listeners.clear();
      resets.clear();
      reaches.clear();
      try { if (hooked && typeof hooked.dispose === 'function') hooked.dispose(); } catch (_) { /* gone */ }
      try { if (resetHooked && typeof resetHooked.dispose === 'function') resetHooked.dispose(); } catch (_) { /* gone */ }
      try { if (reachHooked && typeof reachHooked.dispose === 'function') reachHooked.dispose(); } catch (_) { /* gone */ }
      return Promise.resolve().then(() => (made && typeof made.dispose === 'function' ? made.dispose() : undefined)).catch(() => {});
    },
  };
}

module.exports = { createBackend, normInfo };
