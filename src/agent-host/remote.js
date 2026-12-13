// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's backend with the engines of HOST_ENGINES running in the conversation host (host.js): createBackend()
 * takes the options of src/engines/index.js createBackend and gives its calls, through that same router, with each
 * host engine replaced by a view of the host (engineView()) and the others loaded in the window as before. The chat
 * pages (chat/src/host/backend.js) use it in place of src/engines/index.js while agentPlus.chat.runInBackground is on.
 * Claude Code and Codex join HOST_ENGINES once their engines meet src/engines/contract.js's conditions for the host.
 *
 * connectHost() is the host's side of it. The host starts on the first call that needs it. A conversation's events
 * come numbered; history() attaches with 0 and gets every event so far, and the events after it come as the
 * conversation's own. When the connection drops the window connects again every two seconds, starting the host again
 * if it is gone, and asks for the events after the last one it had. When the host can no longer give those (its ring
 * moved on, it reloaded the conversation, or it is a new host), the conversation is read again whole and
 * onDidReset({ id, events }) hands the events to the pages, which draw it again from them.
 *
 * What a window reads without waiting comes along with the host's answers: a conversation's fields (its snap, host.js),
 * each engine's abilities and OpenCode's running program (meta), and which engine each listed or opened conversation
 * belongs to. isChild() answers false for an id it has not asked about yet, asks the host, and reports a change of the
 * session list when the answer is yes.
 *
 * Extra calls: usesHost (true), onDidReset(fn), conversations() and stop() of the host this window uses.
 *
 * connectWindow() is the window's other link to the host, for what the host's modules need of a window
 * (src/supervisors/window.js): it takes the window actions it is given (window-actions.js) and asks the modules
 * (`module` requests). It never starts a host, and while one runs it stays connected, connecting again after a drop.
 */
const crypto = require('crypto');
const { dirs: dirsOf, home } = require('./dirs');
const { createClient, GONE } = require('./client');
const windowActions = require('./window-actions');
const { pack, packOpenCode, windowEnv, LABELS } = require('./context');
const { createBackend: createRouter, engineOfModel } = require('../engines/index');

/* The engines that run in the conversation host; the others run in the window. */
const HOST_ENGINES = Object.freeze(['opencode']);

const CALLS = ['renameSession', 'deleteSession', 'forkSession', 'forkBefore', 'rewindStage', 'rewindCommit', 'rewindClear', 'userMessages',
  'keepSupervisorChoice', 'listModels', 'defaultModel', 'refreshModels', 'bedrockStatus', 'detect', 'mcpList', 'dataPaths', 'credentials', 'sessionStore'];

function modelValue(m) {
  if (!m) return '';
  if (typeof m === 'string') return m;
  if (typeof m.id === 'string') return m.id;
  return '';
}

/* The plain fields of a model or a value, as it can cross the line. */
const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

/* `method` (conversations, stop) on the host under `d` if one runs, over a connection that starts none; null when
   none answers. */
async function askHost(method, { d = dirsOf(home()), version = '', log = () => {}, makeClient = createClient } = {}) {
  const once = makeClient({ d, version, log, connectMs: 1 });
  try { return await once.request(method); } catch (e) { if (e && GONE.has(e.code)) return null; throw e; } finally { once.close(); }
}

/*
 * options: { engines, log } as src/engines/index.js createBackend takes them; only the contexts of `hostEngines` go to
 * the host. Test seams: dirs (dirs.js dirs()), start() (in place of install.js and launch.js), makeClient(deps),
 * version, connectMs, reconnectMs.
 */
function connectHost(options = {}) {
  const log = (line) => { try { if (options.log) options.log(line); } catch (_) { /* not logged */ } };
  const hostIds = options.hostEngines || HOST_ENGINES;
  const contexts = Object.fromEntries(Object.entries(options.engines || {}).filter(([id]) => hostIds.includes(id)));
  const d = options.dirs || dirsOf(home());
  let version = options.version || '';
  if (!version) { try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; } }
  let meta = { engines: [], caps: {}, info: null, fallback: '' };
  const owner = new Map();
  const childKnown = new Map();
  const childAsking = new Set();
  let childTimer = null;
  const sessionListeners = new Set();
  const resetListeners = new Set();
  const proxies = new Map();
  let stoppedByUser = false;
  let disposed = false;

  const start = options.start || (() => {
    const { install } = require('./install');
    const { launch } = require('./launch');
    const { main } = install({ hostDir: d.host, version });
    const pid = launch({ main, d, log });
    log(`started the conversation host (process ${pid || 'unknown'}) from ${main}`);
  });

  const configuration = () => ({ engines: pack(contexts), env: windowEnv(process.env) });
  const make = options.makeClient || createClient;
  const client = make({
    d, version, log,
    start: () => { stoppedByUser = false; return start(); },
    connectMs: options.connectMs, reconnectMs: options.reconnectMs,
    shouldReconnect: () => !disposed && !stoppedByUser && [...proxies.values()].some((p) => !p.disposed),
    init: (hello, direct) => {
      if (hello && hello.meta) meta = hello.meta;
      if (hello && hello.hostVersion && hello.hostVersion !== version) log(`the conversation host runs version ${hello.hostVersion}; this window is ${version}`);
      return direct('configure', configuration());
    },
  });
  client.onNotification((method, params) => onNote(client, method, params));
  client.onReconnect(() => {
    for (const p of proxies.values()) if (!p.disposed && p.attached) p.resync();
    fireSessions({});
  });

  /* Sends the channels again when the user changes them. */
  const subs = [];
  for (const ctx of Object.values(contexts)) {
    if (ctx && typeof ctx.onDidChangeChannels === 'function') {
      try { subs.push(ctx.onDidChangeChannels(() => { if (client.connected) client.request('configure', configuration()).catch(() => {}); })); } catch (_) { /* no settings */ }
    }
  }

  function fireSessions(e) { for (const fn of [...sessionListeners]) { try { fn(e); } catch (_) { /* the others still run */ } } }

  function onNote(c, method, params) {
    if (method === 'meta') { meta = params; return; }
    if (method === 'sessionsChanged') { fireSessions(params && params.sessionId ? { sessionId: params.sessionId } : {}); return; }
    if (method === 'stopping') { if (params && params.byUser) stoppedByUser = true; return; }
    const p = params && proxies.get(params.key);
    if (!p || p.client !== c) return;
    if (method === 'event') p.take(params);
    else if (method === 'snap') { if (params.epoch === p.epoch) p.snap = params.snap || p.snap; }
    else if (method === 'reset') p.resync(true);
    else if (method === 'closed') { if (params.epoch === p.epoch) p.closedByHost(); }
  }

  /* ---------- conversations ---------- */

  function makeProxy(c, rec) {
    const listeners = new Set();
    const buffered = [];
    const open = new Set();
    const p = {
      client: c,
      key: rec.key,
      id: rec.id,
      engine: rec.engine,
      epoch: rec.epoch,
      seq: 0,
      snap: rec.snap || {},
      attached: false,
      disposed: false,
      gone: false,
      resyncing: null,
      attaching: 0,
      held: [],
    };
    const emit = (ev) => {
      if (!listeners.size) { buffered.push(ev); return; }
      for (const fn of [...listeners]) { try { fn(ev); } catch (e) { log(`a listener of ${p.id} failed: ${(e && e.stack) || e}`); } }
    };
    const note = (ev) => {
      if (!ev) return;
      if (ev.type === 'permission') open.add(ev.requestId);
      else if (ev.type === 'question' && !ev.settled) open.add(ev.requestId);
      else if (ev.type === 'permissionSettled' || ev.type === 'questionSettled') open.delete(ev.requestId);
      else if (ev.type === 'turnEnd') open.clear();
    };
    const replay = (events) => { open.clear(); for (const ev of events) note(ev); };

    /* Attaches with `since`; a full answer replaces everything, and is handed to the pages when `redraw`. Events that
       come while it waits (they follow its answer on the line) are kept and taken after it. */
    async function attach(since, redraw) {
      p.attaching += 1;
      try {
        return await attachOnce(since, redraw);
      } finally {
        p.attaching -= 1;
        if (!p.attaching) for (const q of p.held.splice(0)) p.take(q);
      }
    }
    async function attachOnce(since, redraw) {
      let r;
      try {
        r = await c.request('attach', { key: p.key, since, epoch: p.epoch });
      } catch (e) {
        if (!e || e.code !== 'notOpen') throw e;
        /* The host closed it, or is another host now: open it again. */
        const again = await c.request('open', { id: p.id, cwd: p.snap.cwd || '' });
        p.key = again.key;
        p.epoch = again.epoch;
        p.snap = again.snap || p.snap;
        proxies.delete(rec.key);
        proxies.set(p.key, p);
        r = await c.request('attach', { key: p.key, since: 0, epoch: p.epoch });
      }
      p.attached = true;
      p.gone = false;
      p.epoch = r.epoch;
      p.snap = r.snap || p.snap;
      if (r.full) {
        p.seq = r.seq;
        const events = Array.isArray(r.events) ? r.events : [];
        replay(events);
        if (redraw) for (const fn of [...resetListeners]) { try { fn({ id: p.id, events: events.slice() }); } catch (e) { log(`redrawing ${p.id}: ${(e && e.message) || e}`); } }
        return events;
      }
      for (const x of Array.isArray(r.events) ? r.events : []) if (x.seq > p.seq) { p.seq = x.seq; note(x.ev); emit(x.ev); }
      p.seq = Math.max(p.seq, r.seq);
      return null;
    }

    Object.assign(p, {
      take(params) {
        if (p.attaching) { p.held.push(params); return; }
        if (params.epoch !== p.epoch || !p.attached) return;
        if (params.snap) p.snap = params.snap;
        if (params.seq <= p.seq) return;
        if (params.seq !== p.seq + 1) { p.resync(); return; }
        p.seq = params.seq;
        note(params.ev);
        emit(params.ev);
      },
      /* Asks for what came after the last event seen; `whole` reads everything again. */
      resync(whole = false) {
        if (p.disposed || p.resyncing) return p.resyncing;
        p.resyncing = attach(whole ? 0 : p.seq, true).catch((e) => { log(`catching up ${p.id}: ${(e && e.message) || e}`); }).finally(() => { p.resyncing = null; });
        return p.resyncing;
      },
      closedByHost() { p.gone = true; p.attached = false; },
      /* Before a request: a conversation the host closed opens again. */
      async live() {
        if (p.disposed) throw new Error('the conversation was closed in this window');
        if (p.resyncing) await p.resyncing;
        if (p.gone || !p.attached) await attach(p.attached ? p.seq : 0, p.seq > 0);
      },
    });

    const conv = {
      get id() { return p.id; },
      get engine() { return p.engine; },
      get cwd() { return String(p.snap.cwd || ''); },
      get title() { return String(p.snap.title || ''); },
      get status() { return p.snap.status || 'idle'; },
      get waitingTool() { return String(p.snap.waitingTool || ''); },
      get waitingKind() { return String(p.snap.waitingKind || ''); },
      get lastUserAt() { return Number(p.snap.lastUserAt) || 0; },
      get lastReplyAt() { return Number(p.snap.lastReplyAt) || 0; },
      on(fn) {
        if (typeof fn !== 'function') return () => {};
        listeners.add(fn);
        if (buffered.length) {
          const held = buffered.splice(0);
          Promise.resolve().then(() => { for (const ev of held) emit(ev); });
        }
        const off = () => { listeners.delete(fn); };
        off.dispose = off;
        return off;
      },
      /* Every event so far; from then on the new ones come to on(). */
      async history() { const events = await attach(0, false); return events || []; },
      /* A message the connection lost on its way is sent again once, with the same operation id, which the host
         takes only once. */
      async send(text, extra) {
        const op = crypto.randomBytes(8).toString('hex');
        const params = () => ({ key: p.key, text: String(text || ''), extra: Array.isArray(extra) ? { images: extra } : (extra || {}), op });
        for (let i = 0; i < 2; i++) {
          try {
            await p.live();
            const r = await c.request('send', params());
            return (r && r.end) || null;
          } catch (e) {
            if (i === 0 && e && e.code === 'disconnected') continue;
            log(`sending to ${p.id}: ${(e && e.message) || e}`);
            return null;
          }
        }
        return null;
      },
      abort() { p.live().then(() => c.request('abort', { key: p.key })).catch((e) => log(`stopping ${p.id}: ${(e && e.message) || e}`)); },
      async setModel(model) {
        const v = modelValue(model);
        if (v) p.snap = { ...p.snap, model: v };
        await p.live();
        await c.request('setModel', { key: p.key, model: plain(model) });
      },
      getModel() { return String(p.snap.model || ''); },
      preferEffort(value) { p.live().then(() => c.request('preferEffort', { key: p.key, value: String(value || '') })).catch(() => {}); },
      options() { return Array.isArray(p.snap.options) ? p.snap.options : []; },
      async setOption(id, value) {
        await p.live();
        await c.request('setOption', { key: p.key, id, value });
      },
      commands() { return Array.isArray(p.snap.commands) ? p.snap.commands : []; },
      attachments() { return p.snap.attachments && typeof p.snap.attachments === 'object' ? p.snap.attachments : { images: false, files: true, selection: true }; },
      respondPermission(requestId, decision) {
        if (!open.has(requestId)) return false;
        open.delete(requestId);
        c.request('respondPermission', { key: p.key, requestId, decision }).catch((e) => log(`answering ${requestId} of ${p.id}: ${(e && e.message) || e}`));
        return true;
      },
      respondQuestion(requestId, answer) {
        if (!open.has(requestId)) return false;
        open.delete(requestId);
        c.request('respondQuestion', { key: p.key, requestId, answer: plain(answer) }).catch((e) => log(`answering ${requestId} of ${p.id}: ${(e && e.message) || e}`));
        return true;
      },
      async reload() {
        await p.live();
        const r = await c.request('reload', { key: p.key });
        p.epoch = r.epoch;
        p.seq = r.seq;
        const events = Array.isArray(r.events) ? r.events : [];
        replay(events);
        return events;
      },
      checkBackground() { if (p.attached && !p.gone) c.notify('checkBackground', { key: p.key }); },
      /* Messages the host has are its engine's to send; a window keeps none. */
      unsent() { return []; },
      /* Lets go of the conversation in this window; the host keeps it, and a turn that runs goes on. */
      dispose() {
        if (p.disposed) return;
        p.disposed = true;
        listeners.clear();
        buffered.length = 0;
        if (proxies.get(p.key) === p) proxies.delete(p.key);
        if (p.attached && c.connected) c.request('detach', { key: p.key }).catch(() => {});
        p.attached = false;
      },
    };
    p.conv = conv;
    proxies.set(p.key, p);
    owner.set(p.id, p.engine);
    return conv;
  }

  function proxyOf(c, rec) {
    const had = proxies.get(rec.key);
    if (had && !had.disposed && had.client === c) return had.conv;
    return makeProxy(c, rec);
  }

  /* `method` on the host if one runs, through this window's connection or one of its own that starts nothing. */
  const whenRunning = (method) => (client.connected ? client.request(method) : askHost(method, { d, version, log, makeClient: make }));

  const request = (method, params) => {
    if (disposed) return Promise.reject(new Error('the agent backend was disposed'));
    stoppedByUser = false;
    return client.request(method, params);
  };

  async function session(id, opts = {}) {
    const sid = String(id || '');
    for (const p of proxies.values()) if (p.id === sid && !p.disposed) return p.conv;
    return proxyOf(client, await request('open', { id: sid, cwd: opts.cwd || '' }));
  }

  function askChildren() {
    childTimer = null;
    const ids = [...childAsking].slice(0, 500);
    for (const id of ids) childAsking.delete(id);
    if (!ids.length || !client.connected) return;
    client.request('isChild', { ids }).then((r) => {
      let any = false;
      for (const id of ids) { const yes = !!(r && r[id]); childKnown.set(id, yes); if (yes) any = true; }
      if (any) fireSessions({});
    }, () => {});
  }

  const capOf = (id, name) => {
    const eid = (id && owner.get(id)) || meta.fallback;
    const c = meta.caps && meta.caps[eid];
    return !!(c && c[name]);
  };

  const backend = {
    usesHost: true,
    listSessions: async () => {
      const rows = await request('listSessions');
      for (const r of Array.isArray(rows) ? rows : []) if (r && r.id && r.engine) owner.set(String(r.id), r.engine);
      return Array.isArray(rows) ? rows : [];
    },
    onDidChangeSessions(fn) {
      sessionListeners.add(fn);
      return { dispose: () => sessionListeners.delete(fn) };
    },
    createSession: async (cwd, opts = {}) => proxyOf(client, await request('createSession', { cwd, opts: plain(opts) || {} })),
    session,
    canRename: (id) => capOf(id, 'canRename'),
    canFork: (id) => capOf(id, 'canFork'),
    canForkBefore: (id) => capOf(id, 'canForkBefore'),
    canRewind: (id) => capOf(id, 'canRewind'),
    isChild(id) {
      const sid = String(id || '');
      if (childKnown.has(sid)) return childKnown.get(sid);
      if (sid && client.connected) {
        childAsking.add(sid);
        if (!childTimer) { childTimer = setTimeout(askChildren, 50); if (typeof childTimer.unref === 'function') childTimer.unref(); }
      }
      return false;
    },
    engineOf: (id) => owner.get(id) || '',
    engine: () => null,
    engines: () => (meta.engines || []).map((e) => ({
      id: e.id, label: e.label, loginArgs: Array.isArray(e.loginArgs) ? e.loginArgs.slice() : [],
      channels: () => (contexts[e.id] && typeof contexts[e.id].channels === 'function' ? contexts[e.id].channels() : []),
      program: () => request('program', { engine: e.id }).catch(() => ''),
    })),
    info: () => meta.info || null,
    restart: (next) => request('restart', { opencode: packOpenCode(next) }),
    onDidReset(fn) { resetListeners.add(fn); return { dispose: () => resetListeners.delete(fn) }; },
    /* The conversations the host has open: [{ key, id, engine, title, state, waitingFor, attached }], or null when no
       host runs. Neither this nor stop() starts one. */
    conversations: () => whenRunning('conversations'),
    /* Closes every conversation of the host and stops it; null when no host runs. */
    stop: () => whenRunning('stop'),
    dispose: async () => {
      disposed = true;
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
      for (const p of [...proxies.values()]) p.conv.dispose();
      await new Promise((r) => setTimeout(r, 20));
      client.close();
    },
  };
  for (const name of CALLS) {
    backend[name] = async (...args) => {
      const r = await request('call', { name, args: plain(args) });
      if (name === 'sessionStore') {
        if (!r || !Array.isArray(r.store)) return null;
        return Object.fromEntries(r.store.map((k) => [k, (...a) => request('store', { name: k, args: plain(a) })]));
      }
      if (name === 'forkSession' || name === 'forkBefore') { if (r && r.id) { const src = owner.get(String(args[0])); if (src) owner.set(r.id, src); } }
      return r;
    };
  }

  /* The host's engine `eid` as an Engine of src/engines/contract.js, for the window's router. */
  backend.engineView = (eid) => {
    const caps = () => (meta.caps && meta.caps[eid]) || {};
    const own = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => (r.engine || meta.fallback) === eid);
    const view = {
      id: eid,
      label: LABELS[eid] || eid,
      get loginArgs() { const e = (meta.engines || []).find((x) => x.id === eid); return e && Array.isArray(e.loginArgs) ? e.loginArgs.slice() : []; },
      program: () => request('program', { engine: eid }).catch(() => ''),
      async owns(id) {
        if (owner.has(id)) return owner.get(id) === eid;
        const e = await request('ownerOf', { id }).catch(() => '');
        if (e) owner.set(id, e);
        return e === eid;
      },
      listSessions: async () => own(await backend.listSessions()),
      onDidChangeSessions: backend.onDidChangeSessions,
      createSession: (cwd, opts = {}) => backend.createSession(cwd, { ...opts, engine: eid }),
      session: backend.session,
      canRename: () => caps().canRename === true,
      canFork: () => caps().canFork === true,
      canForkBefore: () => caps().canForkBefore === true,
      canRewind: () => caps().canRewind === true,
      isChild: backend.isChild,
      info: backend.info,
      restart: backend.restart,
      listModels: async () => (await backend.listModels()).filter((m) => engineOfModel(m) === eid),
      refreshModels: async () => (await backend.refreshModels()).filter((m) => engineOfModel(m) === eid),
      dispose: async () => {},
    };
    for (const name of CALLS) if (!(name in view)) view[name] = backend[name];
    return view;
  };
  return backend;
}

/*
 * options: actions ({ name: (args) => result }, window-actions.js NAMES), shouldReconnect() (whether to connect again
 * after a drop; by default always), log; test seams as connectHost's (dirs, makeClient, version, connectMs,
 * reconnectMs). Returns { running(), request(method, params), module(name, args),
 * onConnect(fn), dispose() }: running() connects when it can and resolves whether a host answers; module() rejects with
 * a code of client.js GONE when none does.
 */
function connectWindow(options = {}) {
  const log = (line) => { try { if (options.log) options.log(line); } catch (_) { /* not logged */ } };
  const d = options.dirs || dirsOf(home());
  let version = options.version || '';
  if (!version) { try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; } }
  let disposed = false;
  let served = null;
  const connects = new Set();
  const client = (options.makeClient || createClient)({
    d, version, log,
    connectMs: options.connectMs > 0 ? options.connectMs : 1,
    reconnectMs: options.reconnectMs,
    shouldReconnect: () => { if (disposed) return false; try { return typeof options.shouldReconnect !== 'function' || options.shouldReconnect() !== false; } catch (_) { return false; } },
    init: async (hello, direct) => {
      if (served) await served.announce(direct);
      for (const fn of [...connects]) { try { fn(hello); } catch (e) { log(`after connecting to the conversation host: ${(e && e.message) || e}`); } }
    },
  });
  served = windowActions.serve(client, options.actions || {}, { log });
  const request = (method, params) => (disposed ? Promise.reject(Object.assign(new Error('closed'), { code: 'closed' })) : client.request(method, params));
  return {
    get connected() { return client.connected; },
    running: () => request('conversations').then(() => true, (e) => { if (e && GONE.has(e.code)) return false; throw e; }),
    request,
    module: (name, args) => request('module', { name, args: plain(args === undefined ? null : args) }),
    onConnect(fn) { connects.add(fn); return { dispose: () => connects.delete(fn) }; },
    onDisconnect: (fn) => client.onDisconnect(fn),
    /* Connects again now if a drop left it apart and shouldReconnect() says so. */
    nudge: () => client.nudge(),
    dispose() { disposed = true; if (served) served.dispose(); client.close(); },
  };
}

/*
 * The chat pages' backend with the host: src/engines/index.js's router over the host's engines (connectHost) and the
 * window's own. options as connectHost takes them, plus onListError and loadEngine (a test seam for the window's
 * engines).
 */
function createBackend(options = {}) {
  const hostIds = options.hostEngines || HOST_ENGINES;
  const conn = connectHost(options);
  const load = options.loadEngine || ((id) => require(`../engines/${id}`));
  const router = createRouter({
    engines: options.engines || {},
    log: options.log,
    onListError: options.onListError,
    loadEngine: (id) => (hostIds.includes(id) ? { createEngine: () => conn.engineView(id) } : load(id)),
  });
  return Object.assign({}, router, {
    usesHost: true,
    onDidReset: conn.onDidReset,
    conversations: conn.conversations,
    stop: conn.stop,
    dispose: async () => { await router.dispose(); await conn.dispose(); },
  });
}

module.exports = { createBackend, connectHost, connectWindow, askHost, HOST_ENGINES };
