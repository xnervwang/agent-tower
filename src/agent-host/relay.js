// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The newer host's side of a hand-over one conversation at a time (handoff.js). An earlier host asked to hand over
 * this way (host.js retire()) lets go of its entry and its lock, tells its windows to go, and goes on running the
 * conversations it has open, letting go of each once nothing of it runs; the windows reach this host, which relays
 * each of those conversations to them until the earlier host lets go of it, and then opens it here.
 *
 *   findRetiring(d, selfId)      the earlier host's retiring.json ({ instanceId, pid, socket, build, to, at }) while
 *                                its process runs and the file is there, or null
 *   createRelay({ d, info, version, build, installed, log, onMoved(key), onClosed(key), onList(list), onGone() })
 *                                the connection to that host's own entry (remote.js with options.relay), which says
 *                                `successor` as it connects. onList hears the conversations that host has open, on
 *                                each connection; onMoved(key, ops, { running }), that it let go of one for this host to
 *                                open (its `moved`), `ops` the operation ids of the windows' messages that conversation
 *                                took there, `running` true when it left the conversation's program running for this host
 *                                to take on;
 *                                onClosed, that it closed one for another reason (deleted, or let go of with no
 *                                message); onGone, once that host has gone, after its last notification
 *     start()                    connects
 *     open(id, cwd)              the earlier host's conversation, as remote.js gives a window one
 *     request(method, params)    any request to the earlier host
 *     restartPending(eid), onDidChangeRestart(eid, fn)
 *                                whether that host's engine `eid` waits to start its program again with new settings,
 *                                as its meta says, and fn({ pending }) on each change
 *     caughtUp()                 resolves once the connection is up and the conversations that catch up as it comes
 *                                back have, one at a time (remote.js)
 *     hostVersion                the version that host's hello named, '' before it connected or when it named none
 *     alive                      whether the earlier host is still there
 *     dispose()
 *   wrap(conv, { log, leaving })  the stand-in a record of this host keeps as its conversation: it gives `conv`'s
 *                                calls, fields and events while the earlier host has the conversation; moving(ops)
 *                                holds the calls made from then on; swapTo(local) has them, and the events, go to the
 *                                conversation opened here (with { hold: true }, the held calls go on at release()). A message whose send the earlier host turned away because it
 *                                had let go of the conversation (remote.js answers null: not taken) goes to the one here
 *                                once it is open, so that it is sent once; but not one that conversation took there: a
 *                                window's sent again (`again`), or one whose operation id is among `ops`. Such a send
 *                                resolves with nothing, as a message taken whose turn's end is not known. One turned
 *                                away while leaving() says the earlier host is stopping or gone waits the same way, for
 *                                the conversation to be opened or taken on here.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { readJson, processAlive } = require('./files');
const { instanceDirs } = require('./dirs');
const { subscribe } = require('../../chat/src/host/history-from');

/* How long the earlier host may take to exit once its connection has gone, before this host goes on without it. */
const GONE_WAIT_MS = 15000;
const GONE_STEP_MS = 100;

function findRetiring(d, selfId) {
  let names = [];
  try { names = fs.readdirSync(d.instances); } catch (_) { return null; }
  let best = null;
  for (const n of names) {
    if (n === selfId) continue;
    const r = readJson(instanceDirs(d, n).retiring);
    if (!r || r.instanceId !== n || !r.socket || !processAlive(Number(r.pid))) continue;
    if (!best || Number(r.at) > Number(best.at)) best = r;
  }
  return best;
}

function createRelay({ d, info, version = '', build = '', installed = 0, log = () => {}, onMoved = () => {}, onClosed = () => {}, onList = () => {}, onGone = () => {},
  connectHost = null, goneWaitMs = GONE_WAIT_MS }) {
  const say = (l) => { try { log(l); } catch (_) { /* not logged */ } };
  const file = instanceDirs(d, info.instanceId).retiring;
  let leaving = false;
  let gone = false;
  let disposed = false;
  const there = () => !gone && processAlive(Number(info.pid)) && fs.existsSync(file);
  const make = connectHost || require('./remote').connectHost;
  const backend = make({
    dirs: { ...d, socket: info.socket }, version, build, installed, log: (l) => say(`the earlier host's link: ${l}`), connectMs: 5000, reconnectMs: 500,
    engines: {},
    relay: {
      onNote(method, params) {
        if (method === 'stopping') leaving = true;
        else if (method === 'moved' && params && params.key) onMoved(String(params.key), Array.isArray(params.ops) ? params.ops.map(String) : [], { running: params.running === true });
        else if (method === 'closed' && params && params.key && params.moved !== true) onClosed(String(params.key));
      },
      onSuccessor(answer) { onList(Array.isArray(answer && answer.conversations) ? answer.conversations : []); },
      reconnect: () => !disposed && !leaving && there(),
    },
  });
  /* Once the connection has gone and the earlier host does not come back: it is waited for to exit, for at most
     goneWaitMs, so that what it leaves (its runners, its journals) is all there for this host. */
  let ending = null;
  const end = () => {
    if (ending) return ending;
    ending = (async () => {
      const until = Date.now() + goneWaitMs;
      while (processAlive(Number(info.pid)) && fs.existsSync(path.dirname(file)) && Date.now() < until) await new Promise((r) => setTimeout(r, GONE_STEP_MS));
      gone = true;
      say(`the earlier host (instance ${info.instanceId}, process ${info.pid}) has gone${processAlive(Number(info.pid)) ? ', or no longer answers' : ''}`);
      if (!disposed) { try { await onGone(); } catch (e) { say(`after the earlier host went: ${(e && e.stack) || e}`); } }
    })();
    return ending;
  };
  if (typeof backend.onDisconnect === 'function') {
    backend.onDisconnect(() => {
      if (disposed) return;
      if (leaving || !there()) { end(); return; }
      say('the connection to the earlier host dropped; connecting again');
    });
  }
  return {
    info,
    /* The version the earlier host's hello named, '' before the connection is up or when it named none. */
    get hostVersion() {
      let h = null;
      try { h = typeof backend.hello === 'function' ? backend.hello() : null; } catch (_) { h = null; }
      return h && typeof h.hostVersion === 'string' ? h.hostVersion : '';
    },
    get alive() { return !gone && !disposed; },
    get leaving() { return leaving; },
    async start() {
      try { await backend.connect(); } catch (e) {
        say(`connecting to the earlier host (instance ${info.instanceId}): ${(e && e.message) || e}`);
        if (!there()) end();
        throw e;
      }
    },
    open: (id, cwd) => backend.session(String(id), { cwd: String(cwd || '') }),
    request: (method, params) => backend.hostRequest(method, params),
    /* Whether the earlier host's engine `eid` waits to start its program again with new settings, as that host's meta
       says (remote.js engineView restartState()), and fn({ pending }) on each change; false and no call for a host of a
       build whose meta does not say. */
    restartPending: (eid) => { try { return backend.engineView(String(eid)).restartState().pending === true; } catch (_) { return false; } },
    onDidChangeRestart: (eid, fn) => { try { return backend.engineView(String(eid)).onDidChangeRestart(fn); } catch (_) { return { dispose() {} }; } },
    caughtUp: () => (typeof backend.caughtUp === 'function' ? backend.caughtUp() : Promise.resolve()),
    /* Resolves once onGone() has run (or at once, when it is not going). */
    ended: () => ending || Promise.resolve(),
    end,
    dispose: async () => { disposed = true; try { await backend.dispose(); } catch (_) { /* gone */ } },
  };
}

/* The names a stand-in answers itself; every other one is its current conversation's. */
const OWN = new Set(['on', 'send', 'dispose', 'onEvent', 'relayed']);

function wrap(first, { log = () => {}, leaving = () => false } = {}) {
  let cur = first;
  let remote = true;
  let waiting = null;
  /* Settles once the conversation goes on here or the stand-in is let go of. */
  let resolveHome = null;
  const home = new Promise((r) => { resolveHome = r; });
  const away = () => { try { return leaving() === true; } catch (_) { return false; } };
  /* The operation ids of the windows' messages the conversation took in the earlier host (moving()). */
  const tookThere = new Set();
  let resolveWait = null;
  const subs = new Set();
  let off = () => {};
  const listen = (c) => {
    off = subscribe(c, (ev) => {
      if (c !== cur) return;
      for (const fn of [...subs]) { try { fn(ev); } catch (e) { log(`a listener failed: ${(e && e.stack) || e}`); } }
    });
  };
  listen(first);
  function on(fn) {
    if (typeof fn !== 'function') return () => {};
    subs.add(fn);
    const undo = () => { subs.delete(fn); };
    undo.dispose = undo;
    return undo;
  }
  /* A message the earlier host turned away once it had let go of the conversation: sent to the one here, once it is open. */
  async function send(text, extra, how) {
    const op = how && typeof how.op === 'string' ? how.op : '';
    /* A window's message the conversation took in the earlier host, sent again. */
    const tookIt = () => {
      if (!how || !(how.again === true || (op && tookThere.has(op)))) return false;
      log('a window\'s message the conversation took in the earlier host came again; it is not sent a second time');
      return true;
    };
    if (waiting) await waiting;
    if (!remote) return tookIt() ? undefined : extra ? cur.send(text, extra) : cur.send(text);
    const from = cur;
    let r;
    let err = null;
    try { r = await from.send(text, extra, how); } catch (e) { err = e; }
    const notTaken = r === null || (err && err.code === 'unsent');
    if (notTaken && (waiting || !remote || cur !== from || away())) {
      await (waiting || (remote ? home : null));
      if (tookIt()) return undefined;
      if (!remote && cur !== from) {
        log(`a message the earlier host did not take, as it had let the conversation go, goes to the conversation here`);
        return extra ? cur.send(text, extra) : cur.send(text);
      }
    }
    if (err) throw err;
    return r;
  }
  function dispose(...a) {
    off();
    resolveHome();
    if (waiting && resolveWait) { const r = resolveWait; resolveWait = null; r(); }
    try { if (typeof cur.dispose === 'function') return cur.dispose(...a); } catch (e) { log(`letting go: ${(e && e.message) || e}`); }
    return undefined;
  }
  const conv = new Proxy({}, {
    get(_, k) {
      if (k === 'on') return on;
      if (k === 'send') return send;
      if (k === 'dispose') return dispose;
      if (k === 'relayed') return remote;
      if (k === 'onEvent') return undefined;
      const c = cur;
      const v = c[k];
      if (typeof v !== 'function') return v;
      if (waiting) return (...a) => waiting.then(() => { const f = cur[k]; return typeof f === 'function' ? f.apply(cur, a) : undefined; });
      return v.bind(c);
    },
    has(_, k) { return OWN.has(k) ? k !== 'onEvent' : k in cur; },
  });
  return {
    conv,
    get remote() { return remote; },
    /* The earlier host let go of the conversation: calls wait for the one opened here (swapTo), or for dispose(). */
    moving(ops = []) {
      for (const op of Array.isArray(ops) ? ops : []) tookThere.add(String(op));
      if (!waiting && remote) waiting = new Promise((r) => { resolveWait = r; });
      return waiting || Promise.resolve();
    },
    /* With `hold`, the calls held since moving() go on only at release(), once the record that hears the conversation
       here is in place. */
    swapTo(local, { hold = false } = {}) {
      off();
      const was = cur;
      cur = local;
      remote = false;
      listen(local);
      try { if (was && typeof was.dispose === 'function') was.dispose(); } catch (_) { /* gone */ }
      if (!hold) this.release();
    },
    release() {
      if (resolveWait) { const r = resolveWait; resolveWait = null; waiting = null; r(); } else waiting = null;
      if (!remote) resolveHome();
    },
  };
}

module.exports = { findRetiring, createRelay, wrap, GONE_WAIT_MS };
