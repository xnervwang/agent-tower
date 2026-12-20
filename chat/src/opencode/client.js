// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * JSON-RPC 2.0 over a child's stdio, one JSON object per line: the transport the Agent Client Protocol uses. Requests
 * the agent sends us (session/request_permission, elicitation/create) go to `onRequest`, whose promise may stay pending
 * for as long as the user takes to answer; one that resolves NO_ANSWER is answered later with reply(), or not at all.
 *
 * `offset` is the byte of the child's output just past the last line taken, counted from opts.offset (where the child's
 * stdout starts, for a program a host took on: src/agent-host/runners.js), and `lineStart` the byte the line being
 * taken starts at. opts.nextId numbers the requests from there (after the ones an earlier connection sent), and
 * expect(id) waits for the answer to a request it sent.
 */

class RpcError extends Error {
  constructor(error, method) {
    const e = error && typeof error === 'object' ? error : { code: -32603, message: String(error) };
    super(typeof e.message === 'string' ? e.message : JSON.stringify(e));
    this.code = typeof e.code === 'number' ? e.code : -32603;
    this.data = e.data;
    this.method = method;
  }
}

const METHOD_NOT_FOUND = -32601;
/* What onRequest resolves for a request it answers later, or never. */
const NO_ANSWER = Symbol('noAnswer');
/* Our own code for a request that got no answer in time. */
const TIMED_OUT = -32001;

/*
 * opts.onRequest(method, params, id) -> result or Promise of it; throw { code, message } to answer with an error.
 * opts.onNotification(method, params), opts.onExit({ code, signal, error }), opts.log(line), opts.afterLine() after
 * each line is taken, opts.offset, opts.nextId, and opts.label, the program's name in the errors ('OpenCode' when not
 * given).
 */
function createConnection(child, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const label = typeof opts.label === 'string' && opts.label ? opts.label : 'OpenCode';
  const pending = new Map();
  let nextId = opts.nextId > 0 ? Math.floor(opts.nextId) : 1;
  let buf = [];
  let closed = false;
  let offset = Number(opts.offset) > 0 ? Math.floor(Number(opts.offset)) : (Number(child.outputStart) > 0 ? Math.floor(Number(child.outputStart)) : 0);
  let lineStart = offset;
  let inLine = false;

  function write(msg) {
    if (closed) return false;
    try { child.stdin.write(`${JSON.stringify(msg)}\n`); return true; } catch (e) { log(`acp write failed: ${e.message}`); return false; }
  }

  async function answer(msg) {
    let reply;
    try {
      if (typeof opts.onRequest !== 'function') throw { code: METHOD_NOT_FOUND, message: `Method not found: ${msg.method}` };
      const result = await opts.onRequest(msg.method, msg.params || {}, msg.id);
      if (result === NO_ANSWER) return;
      reply = { jsonrpc: '2.0', id: msg.id, result: result ?? null };
    } catch (e) {
      const code = e && typeof e.code === 'number' ? e.code : -32603;
      reply = { jsonrpc: '2.0', id: msg.id, error: { code, message: String((e && e.message) || e) } };
    }
    write(reply);
  }

  function onLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch (_) { log(`acp sent a line that is not JSON: ${line.slice(0, 200)}`); return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.method && msg.id !== undefined && msg.id !== null) { answer(msg); return; }
    if (msg.method) {
      try { if (opts.onNotification) opts.onNotification(msg.method, msg.params || {}); } catch (e) { log(`acp notification handler failed: ${(e && e.stack) || e}`); }
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (p.timer) clearTimeout(p.timer);
    if (msg.error) p.reject(new RpcError(msg.error, p.method)); else p.resolve(msg.result);
  }

  /* Search only the new chunk for line ends, and keep the start of an unfinished line as pieces, joined once it ends: a
     line of several megabytes (a replayed image) arrives in many chunks, and searching all of it again for each one
     takes seconds. */
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    let from = 0;
    for (let i = chunk.indexOf('\n'); i >= 0; i = chunk.indexOf('\n', from)) {
      buf.push(chunk.slice(from, i));
      const raw = buf.join('');
      buf = [];
      from = i + 1;
      lineStart = offset;
      offset += Buffer.byteLength(raw) + 1;
      const line = raw.trim();
      inLine = true;
      try { if (line) onLine(line); } finally { inLine = false; }
      if (opts.afterLine) { try { opts.afterLine(); } catch (e) { log(`after a line: ${(e && e.stack) || e}`); } }
    }
    if (from < chunk.length) buf.push(chunk.slice(from));
  });

  function shut(info) {
    if (closed) return;
    closed = true;
    for (const p of pending.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(new RpcError({ code: -32000, message: info.message }, p.method));
    }
    pending.clear();
    try { if (opts.onExit) opts.onExit(info); } catch (_) { /* reported */ }
  }
  child.on('exit', (code, signal) => shut({ code, signal, message: `${label} exited (${signal || `code ${code}`})` }));
  child.on('error', (error) => shut({ code: null, signal: null, error, message: `${label} could not run: ${error.message}` }));
  if (child.stdin && typeof child.stdin.on === 'function') child.stdin.on('error', (e) => log(`acp stdin: ${e.message}`));

  return {
    /* timeoutMs 0 waits as long as it takes (session/prompt runs for the whole turn). onId(id) hears the request's id
       before it is written. */
    request(method, params, { timeoutMs = 60000, onId } = {}) {
      if (closed) return Promise.reject(new RpcError({ code: -32000, message: `${label} is not running` }, method));
      const id = nextId++;
      if (onId) { try { onId(id); } catch (_) { /* heard */ } }
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject, method, timer: null };
        if (timeoutMs > 0) {
          entry.timer = setTimeout(() => {
            pending.delete(id);
            reject(new RpcError({ code: TIMED_OUT, message: `${method} timed out after ${Math.round(timeoutMs / 1000)}s` }, method));
          }, timeoutMs);
        }
        pending.set(id, entry);
        if (!write({ jsonrpc: '2.0', id, method, params })) {
          pending.delete(id);
          if (entry.timer) clearTimeout(entry.timer);
          reject(new RpcError({ code: -32000, message: `${label} is not running` }, method));
        }
      });
    },
    notify(method, params) { write({ jsonrpc: '2.0', method, params }); },
    /* The answer to request `id`, which an earlier connection to the same program sent. */
    expect(id, method = '') {
      if (closed) return Promise.reject(new RpcError({ code: -32000, message: `${label} is not running` }, method));
      return new Promise((resolve, reject) => { pending.set(id, { resolve, reject, method, timer: null }); });
    },
    /* Answers the agent's request `id` (one onRequest left with NO_ANSWER). */
    reply(id, result) { return write({ jsonrpc: '2.0', id, result: result ?? null }); },
    get closed() { return closed; },
    get offset() { return offset; },
    get lineStart() { return lineStart; },
    /* Where the turn a line starts begins: the line's own start while it is being taken, else past the last one. */
    get turnFrom() { return inLine ? lineStart : offset; },
    get nextId() { return nextId; },
  };
}

module.exports = { createConnection, RpcError, METHOD_NOT_FOUND, TIMED_OUT, NO_ANSWER };
