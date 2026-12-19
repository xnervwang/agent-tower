// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * JSON-RPC over the stdio of `codex app-server`, one JSON object per line. The app-server leaves out the "jsonrpc"
 * member and so does this side. Approvals, questions and MCP forms that the app-server asks for go to `onRequest`,
 * whose promise may stay pending until the user answers; one that resolves NO_ANSWER is answered later with reply(),
 * or not at all.
 *
 * `offset` is the byte of the app-server's output just past the last line taken, counted from opts.offset (where the
 * child's stdout starts, for a program a conversation host took on from an earlier one: src/agent-host/runners.js),
 * and `lineStart` the byte the line being taken starts at. opts.nextId numbers the requests from there (past the ones
 * an earlier connection to the same program sent), and expect(id) waits for the answer to a request it sent.
 */

class CodexRpcError extends Error {
  constructor(error, method) {
    const e = error && typeof error === 'object' ? error : { code: -32603, message: String(error) };
    super(typeof e.message === 'string' ? e.message : JSON.stringify(e));
    this.code = typeof e.code === 'number' ? e.code : -32603;
    this.data = e.data;
    this.method = method;
  }
}

const METHOD_NOT_FOUND = -32601;
/* Our own codes: no answer in time, and the process gone. */
const TIMED_OUT = -32001;
const CLOSED = -32000;
/* What onRequest resolves for a request it answers later with reply(), or never. */
const NO_ANSWER = Symbol('noAnswer');

/*
 * opts.onRequest(method, params, id) -> result or Promise of it; throw { code, message } to answer with an error.
 * opts.onNotification(method, params), opts.onExit({ code, signal, error, message }), opts.log(line), opts.afterLine()
 * after each line is taken, opts.offset, opts.nextId.
 */
function createRpc(child, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const pending = new Map();
  let nextId = Number(opts.nextId) > 0 ? Math.floor(Number(opts.nextId)) : 1;
  let buf = [];
  let closed = false;
  /* Set by detach(): the connection is let go of for another conversation host, which goes on with the program. */
  let detached = false;
  let offset = Number(opts.offset) > 0 ? Math.floor(Number(opts.offset)) : (Number(child.outputStart) > 0 ? Math.floor(Number(child.outputStart)) : 0);
  let lineStart = offset;
  let inLine = false;

  function write(msg) {
    if (closed) return false;
    try { child.stdin.write(`${JSON.stringify(msg)}\n`); return true; } catch (e) { log(`codex app-server write failed: ${e.message}`); return false; }
  }

  async function answer(msg) {
    let reply;
    try {
      if (typeof opts.onRequest !== 'function') throw { code: METHOD_NOT_FOUND, message: `Method not found: ${msg.method}` };
      const result = await opts.onRequest(msg.method, msg.params || {}, msg.id);
      if (result === NO_ANSWER) return;
      reply = { id: msg.id, result: result ?? null };
    } catch (e) {
      if (e === NO_ANSWER) return;
      const code = e && typeof e.code === 'number' ? e.code : -32603;
      reply = { id: msg.id, error: { code, message: String((e && e.message) || e) } };
    }
    write(reply);
  }

  function onLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch (_) { log(`codex app-server sent a line that is not JSON: ${line.slice(0, 200)}`); return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.method && msg.id !== undefined && msg.id !== null) { answer(msg); return; }
    if (msg.method) {
      try { if (opts.onNotification) opts.onNotification(msg.method, msg.params || {}); } catch (e) { log(`codex notification handler failed: ${(e && e.stack) || e}`); }
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (p.timer) clearTimeout(p.timer);
    if (p.onAnswer) { try { p.onAnswer(lineStart); } catch (e) { log(`codex answer to ${p.method}: ${(e && e.message) || e}`); } }
    if (msg.error) p.reject(new CodexRpcError(msg.error, p.method)); else p.resolve(msg.result);
  }

  /* A line can be several megabytes (a long history) and arrive in many chunks, so only each new chunk is searched for
     line ends. The decoder keeps a character split between two chunks for the next one, so each line's bytes are
     counted whole. */
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    if (detached) return;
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
      if (opts.afterLine) { try { opts.afterLine(); } catch (e) { log(`codex after a line: ${(e && e.stack) || e}`); } }
      if (detached) return;
    }
    if (from < chunk.length) buf.push(chunk.slice(from));
  });

  function shut(info) {
    if (closed) return;
    closed = true;
    for (const p of pending.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(new CodexRpcError({ code: CLOSED, message: info.message }, p.method));
    }
    pending.clear();
    try { if (opts.onExit) opts.onExit(info); } catch (_) { /* reported */ }
  }
  child.on('exit', (code, signal) => shut({ code, signal, message: `codex app-server exited (${signal || `code ${code}`})` }));
  child.on('error', (error) => shut({ code: null, signal: null, error, message: `codex app-server could not run: ${error.message}` }));
  if (child.stdin && typeof child.stdin.on === 'function') child.stdin.on('error', (e) => log(`codex app-server stdin: ${e.message}`));

  return {
    /* timeoutMs 0 means no time limit. onId(id) hears the request's id before it is written, and onAnswer(at) the byte
       the line of its answer starts at, before the answer is given. */
    request(method, params, { timeoutMs = 60000, onId, onAnswer } = {}) {
      if (closed) return Promise.reject(new CodexRpcError({ code: CLOSED, message: 'codex app-server is not running' }, method));
      const id = nextId++;
      if (onId) { try { onId(id); } catch (e) { log(`codex request ${method}: ${(e && e.message) || e}`); } }
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject, method, timer: null, onAnswer: onAnswer || null };
        if (timeoutMs > 0) {
          entry.timer = setTimeout(() => {
            pending.delete(id);
            reject(new CodexRpcError({ code: TIMED_OUT, message: `${method} timed out after ${Math.round(timeoutMs / 1000)}s` }, method));
          }, timeoutMs);
        }
        pending.set(id, entry);
        if (!write(params === undefined ? { id, method } : { id, method, params })) {
          pending.delete(id);
          if (entry.timer) clearTimeout(entry.timer);
          reject(new CodexRpcError({ code: CLOSED, message: 'codex app-server is not running' }, method));
        }
      });
    },
    notify(method, params) { write(params === undefined ? { method } : { method, params }); },
    /* The answer to request `id`, which an earlier connection to the same program sent. */
    expect(id, method = '', { onAnswer } = {}) {
      if (closed) return Promise.reject(new CodexRpcError({ code: CLOSED, message: 'codex app-server is not running' }, method));
      return new Promise((resolve, reject) => { pending.set(id, { resolve, reject, method, timer: null, onAnswer: onAnswer || null }); });
    },
    /* Answers the app-server's request `id` (one onRequest left with NO_ANSWER), with a result or with an error. */
    reply(id, result) { return write({ id, result: result ?? null }); },
    replyError(id, e) {
      const code = e && typeof e.code === 'number' ? e.code : -32603;
      return write({ id, error: { code, message: String((e && e.message) || e) } });
    },
    /* Ends the stream without waiting for the process: pending requests fail at once. */
    close(message = 'codex app-server was stopped') { shut({ code: null, signal: null, message }); },
    /* Lets go of the program for another conversation host, which takes it on (app-server.js adoptAppServer()): nothing
       more is read or written here, and the requests waiting get no answer, nor does onExit hear of the process. */
    detach() {
      if (detached) return;
      detached = true;
      closed = true;
      for (const p of pending.values()) if (p.timer) clearTimeout(p.timer);
      pending.clear();
    },
    /* The output goes on from byte `at`, what came before it no longer kept (a runner's gap): what was read of a line
       that did not end is dropped with it. */
    jumpTo(at) { buf = []; offset = Math.max(0, Math.floor(Number(at) || 0)); lineStart = offset; },
    get closed() { return closed; },
    get detached() { return detached; },
    /* How many requests sent have had no answer yet. */
    get pending() { return pending.size; },
    get offset() { return offset; },
    get lineStart() { return lineStart; },
    /* Whether a line is being taken now: lineStart is then that line's start. */
    get inLine() { return inLine; },
    get nextId() { return nextId; },
  };
}

module.exports = { createRpc, CodexRpcError, METHOD_NOT_FOUND, TIMED_OUT, CLOSED, NO_ANSWER };
