// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's connection to the conversation host (host.js, wire.js). It connects on the first request; when nothing
 * answers on the entry it calls start() once (install.js, launch.js) and tries again for up to connectMs. Each
 * connection goes through the challenge and hello of wire.js, then runs init(hello, direct) (the backend's configure)
 * (a host that says it is stopping counts as none, and another is started START_AGAIN_MS after the last one)
 * before any other request goes; init's own requests go through `direct`. When the connection drops, the requests
 * waiting on it fail with code 'disconnected', and while shouldReconnect() says so it connects again every
 * reconnectMs, starting a host again if none answers; onReconnect(hello) follows each connection after the first.
 *
 * unreached(e) says, in words for the user, why no host took a request that failed with `e`: the error this side gave
 * when it could not reach a host, lost the connection to it or was turned away in the handshake, or a host's own answer
 * that it is stopping. Any other answer of a host, as an engine's error, is not one, whatever its code: a program that
 * could not be started has the code ENOENT too.
 */
const crypto = require('crypto');
const net = require('net');
const { lineReader, write, errorIn, settle, WINDOW_FRAME_MAX } = require('./wire');
const { readSecret, proof, sameProof } = require('./files');
const { PROTOCOLS, instanceDirs } = require('./dirs');

/* What says no host is there to answer (yet): one that is stopping counts. */
const GONE = new Set(['ENOENT', 'ECONNREFUSED', 'ENOTSOCK', 'EPIPE', 'ECONNRESET', 'noSecret', 'closed', 'timedOut', 'stopping']);
/* How long after starting a host one is started again while none answers: the first may have found another one
   still stopping, and left. */
const START_AGAIN_MS = 3000;

/* The mark of an error this side gave because no host took the request (unreached()). An answer of a host is made by
   wire.js errorIn() and never has it. */
const UNREACHED = Symbol('no host took it');
function marked(e) {
  if (e && typeof e === 'object') { try { Object.defineProperty(e, UNREACHED, { value: true }); } catch (_) { /* a frozen error stays unmarked */ } }
  return e;
}
function fail(code, message) { const e = new Error(message); e.code = code; return marked(e); }

/* Why, by the code of an error this side gave; a code of the system's not named here is given as it is. */
const WHY = Object.freeze({
  ENOENT: 'it is not running', ENOTSOCK: 'it is not running', notRunning: 'it has been stopped', ECONNREFUSED: 'it refused the connection',
  timedOut: 'it did not answer', closed: 'the connection to it was lost', disconnected: 'the connection to it was lost',
  ECONNRESET: 'the connection to it was lost', EPIPE: 'the connection to it was lost', stopping: 'it is stopping',
  EACCES: 'this window is not allowed to connect to it', EPERM: 'this window is not allowed to connect to it',
  denied: 'it could not be verified', noSecret: 'it could not be verified', tooOld: 'it runs a version this window cannot talk to',
});
function unreached(e) {
  if (!e || typeof e !== 'object') return '';
  const code = typeof e.code === 'string' ? e.code : '';
  if (e[UNREACHED] !== true && code !== 'stopping') return '';
  if (Object.prototype.hasOwnProperty.call(WHY, code)) return WHY[code];
  return /^[A-Za-z]{1,32}$/.test(code) ? `the connection to it failed (${code})` : 'the connection to it failed';
}

/*
 * Connects to the entry `d.socket` and goes through the handshake. Resolves { sock, hello, take(fn) }: `take` gets
 * every line after the hello's answer. Rejects with a code from GONE when no host answers.
 */
function handshake(d, { version = '', protocols = PROTOCOLS, timeoutMs = 10000, client = {} } = {}) {
  return new Promise((resolve, reject) => {
    const s = net.connect(d.socket);
    let stage = 0;
    let settled = false;
    let mine = '';
    let secret = '';
    let taker = null;
    const early = [];
    const t = setTimeout(() => done(fail('timedOut', 'the conversation host did not answer')), timeoutMs);
    function done(err, v) {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      if (err) { try { s.destroy(); } catch (_) { /* gone */ } reject(err); } else resolve(v);
    }
    s.setEncoding('utf8');
    s.on('error', (e) => done(marked(e)));
    s.on('close', () => done(fail('closed', 'the conversation host closed the connection')));
    s.on('data', lineReader((m) => {
      if (stage === 0) {
        if (m.method !== 'challenge' || !m.params) { done(fail('denied', 'the entry did not start with a challenge')); return; }
        const id = String(m.params.instanceId || '');
        secret = /^[a-f0-9]{8,64}$/.test(id) ? readSecret(instanceDirs(d, id).secret) : '';
        if (!secret) { done(fail('noSecret', 'the conversation host left no secret to read')); return; }
        mine = crypto.randomBytes(16).toString('hex');
        stage = 1;
        write(s, { id: 0, method: 'hello', params: { proof: proof(secret, m.params.nonce), nonce: mine, protocols, clientVersion: version, capabilities: [], client: { ...client, pid: process.pid } } });
        return;
      }
      if (stage === 1) {
        if (m.id !== 0) return;
        if (m.error) { done(marked(errorIn(m.error))); return; }
        const h = m.result || {};
        if (!sameProof(h.proof, proof(secret, mine))) { done(fail('denied', 'the conversation host could not prove it is the instance it named')); return; }
        if (!settle(protocols, { min: h.protocol, max: h.protocol })) { done(fail('tooOld', `the conversation host chose protocol ${h.protocol}`)); return; }
        stage = 2;
        done(null, { sock: s, hello: h, take(fn) { taker = fn; for (const x of early.splice(0)) fn(x); } });
        return;
      }
      if (taker) taker(m); else early.push(m);
    }, () => s.destroy(), WINDOW_FRAME_MAX));
  });
}

/*
 * deps: d (dirs.js dirs()), version; client (more fields of the hello's `client`: the window's build and when it
 * loaded, handoff.js); start() (optional: without it a host that does not answer is an error); mayStart() (optional:
 * while it says no, a host that does not answer is an error with code 'notRunning' at once, and none is started);
 * init(hello, direct) (optional); shouldReconnect(); log; connectMs (20 s), reconnectMs (2 s).
 */
function createClient(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const connectMs = deps.connectMs > 0 ? deps.connectMs : 20000;
  const reconnectMs = deps.reconnectMs > 0 ? deps.reconnectMs : 2000;
  const notes = new Set();
  const reconnects = new Set();
  const drops = new Set();
  let sock = null;
  let ready = null;
  let hello = null;
  let nextId = 1;
  const waiting = new Map();
  let closed = false;
  let timer = null;
  let connections = 0;

  function onMessage(m) {
    if (m.id !== undefined && waiting.has(m.id)) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) w.reject(errorIn(m.error)); else w.resolve(m.result);
      return;
    }
    if (typeof m.method === 'string') for (const fn of [...notes]) { try { fn(m.method, m.params || {}); } catch (e) { log(`a host notification listener failed: ${(e && e.stack) || e}`); } }
  }

  function dropped(s) {
    if (sock !== s) return;
    sock = null;
    ready = null;
    for (const [, w] of waiting) w.reject(fail('disconnected', 'the conversation host went away'));
    waiting.clear();
    for (const fn of [...drops]) { try { fn(); } catch (_) { /* the others still run */ } }
    schedule();
  }

  function schedule() {
    if (closed || timer || !(deps.shouldReconnect && deps.shouldReconnect())) return;
    timer = setTimeout(() => {
      timer = null;
      if (closed || !(deps.shouldReconnect && deps.shouldReconnect())) return;
      /* An attempt a request has under way is this one: ensure() gives it, and once it fails the next is scheduled. */
      ensure().catch((e) => { log(`reconnecting to the conversation host: ${e.message}`); schedule(); });
    }, reconnectMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  function direct(method, params) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      if (!write(sock, { id, method, params: params || {} })) { waiting.delete(id); reject(fail('disconnected', 'the conversation host went away')); }
    });
  }

  /* Connects, starting a host when none answers; resolves the hello result once init has run. */
  function ensure() {
    if (closed) return Promise.reject(fail('closed', 'the connection to the conversation host was closed'));
    if (ready) return ready;
    ready = (async () => {
      const until = Date.now() + connectMs;
      let startedAt = 0;
      let wait = 100;
      for (;;) {
        let got = null;
        try {
          got = await handshake(deps.d, { version: deps.version || '', client: deps.client || {} });
          if (got.hello && got.hello.stopping) throw fail('stopping', 'the conversation host is stopping');
          const s = got.sock;
          sock = s;
          hello = got.hello;
          s.on('close', () => dropped(s));
          s.on('error', () => {});
          got.take(onMessage);
          connections += 1;
          if (deps.init) await deps.init(hello, direct);
          if (connections > 1) for (const fn of [...reconnects]) { try { fn(hello); } catch (e) { log(`after reconnecting: ${(e && e.stack) || e}`); } }
          return hello;
        } catch (e) {
          if (got) { try { got.sock.destroy(); } catch (_) { /* gone */ } }
          if (!GONE.has(e && e.code)) throw e;
          const may = !deps.mayStart || deps.mayStart();
          /* One that is stopping still answers: it is waited for before saying that none runs. A host that is not to be
             started is said to be stopped however long the try took: connectMs is the time a started one has to answer. */
          if (!may && !(e && e.code === 'stopping')) throw fail('notRunning', 'no conversation host runs, and none is started now');
          if (Date.now() > until) throw e;
          if (may && deps.start && (!startedAt || Date.now() - startedAt >= START_AGAIN_MS)) {
            startedAt = Date.now();
            try { await deps.start(); } catch (err) { log(`starting the conversation host: ${err.message}`); }
          } else if (!deps.start) throw e;
          await new Promise((r) => setTimeout(r, wait));
          wait = Math.min(1000, wait * 2);
        }
      }
    })();
    ready.catch(() => { ready = null; });
    return ready;
  }

  return {
    ensure,
    get connected() { return !!sock; },
    get hello() { return hello; },
    request(method, params) { return ensure().then(() => direct(method, params)); },
    /* Sends without waiting for an answer, only on a connection that is up. */
    notify(method, params) { if (sock) write(sock, { method, params: params || {} }); },
    onNotification(fn) { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
    onReconnect(fn) { reconnects.add(fn); return { dispose: () => reconnects.delete(fn) }; },
    onDisconnect(fn) { drops.add(fn); return { dispose: () => drops.delete(fn) }; },
    /* Connects again if a reconnect is due (after shouldReconnect() changed). */
    nudge() { schedule(); },
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      const s = sock;
      sock = null;
      ready = null;
      for (const [, w] of waiting) w.reject(fail('closed', 'the connection to the conversation host was closed'));
      waiting.clear();
      if (s) { try { s.end(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createClient, handshake, unreached, GONE };
