// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * JSON-RPC over the stdio of `codex app-server`, one JSON object per line. The app-server leaves out the "jsonrpc"
 * member and so does this side. Approvals, questions and MCP forms that the app-server asks for go to `onRequest`,
 * whose promise may stay pending until the user answers.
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

/*
 * opts.onRequest(method, params, id) -> result or Promise of it; throw { code, message } to answer with an error.
 * opts.onNotification(method, params), opts.onExit({ code, signal, error, message }), opts.log(line).
 */
function createRpc(child, opts = {}) {
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const pending = new Map();
  let nextId = 1;
  let buf = [];
  let closed = false;

  function write(msg) {
    if (closed) return false;
    try { child.stdin.write(`${JSON.stringify(msg)}\n`); return true; } catch (e) { log(`codex app-server write failed: ${e.message}`); return false; }
  }

  async function answer(msg) {
    let reply;
    try {
      if (typeof opts.onRequest !== 'function') throw { code: METHOD_NOT_FOUND, message: `Method not found: ${msg.method}` };
      reply = { id: msg.id, result: (await opts.onRequest(msg.method, msg.params || {}, msg.id)) ?? null };
    } catch (e) {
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
    if (msg.error) p.reject(new CodexRpcError(msg.error, p.method)); else p.resolve(msg.result);
  }

  /* A line can be several megabytes (a long history) and arrive in many chunks, so only each new chunk is searched for
     line ends. */
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    let from = 0;
    for (let i = chunk.indexOf('\n'); i >= 0; i = chunk.indexOf('\n', from)) {
      buf.push(chunk.slice(from, i));
      const line = buf.join('').trim();
      buf = [];
      from = i + 1;
      if (line) onLine(line);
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
    /* timeoutMs 0 means no time limit. */
    request(method, params, { timeoutMs = 60000 } = {}) {
      if (closed) return Promise.reject(new CodexRpcError({ code: CLOSED, message: 'codex app-server is not running' }, method));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject, method, timer: null };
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
    /* Ends the stream without waiting for the process: pending requests fail at once. */
    close(message = 'codex app-server was stopped') { shut({ code: null, signal: null, message }); },
    get closed() { return closed; },
    /* How many requests sent have had no answer yet. */
    get pending() { return pending.size; },
  };
}

module.exports = { createRpc, CodexRpcError, METHOD_NOT_FOUND, TIMED_OUT, CLOSED };
