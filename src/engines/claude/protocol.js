// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's stream-json protocol: one JSON object per line on the program's stdin and stdout.
 *
 * Messages other than control traffic (system, stream_event, assistant, user, result) go to `onMessage`. Requests sent
 * from here (`request`, such as initialize or interrupt) carry a request_id and are settled by the control_response
 * with that id: a `success` resolves with its `response`, an `error` rejects with its text and code. A request given a
 * `signal` is withdrawn when the signal aborts, as the Agent SDK withdraws one: the program is sent a
 * control_cancel_request with its id, and the request rejects with code 'cancelled'. Requests the
 * program sends (control_request, such as can_use_tool) go to the handler registered for their subtype, whose result
 * is sent back as the success response; a subtype with no handler, or a handler that throws, is answered with an error
 * so that the program does not wait for it. A control_cancel_request withdraws a request the program sent earlier; its
 * handler's `signal` is aborted.
 *
 * A line that is not JSON is passed to `onNoise` (the program writes some of its warnings to stdout) and dropped.
 *
 * MCP servers of the host's own (serveMcp) reach the program over the same channel, as the Agent SDK's in-process
 * servers do: the initialize request names them in sdkMcpServers, and the program sends each MCP message for one of
 * them as a control request mcp_message { server_name, message }, answered with { mcp_response }. A message without an
 * id is a notification, answered with an empty result as the SDK answers it.
 */
const DEFAULT_TIMEOUT_MS = 60000;
/* What the Agent SDK answers an MCP notification with: the program waits for a response to every control request. */
const NOTIFIED = Object.freeze({ jsonrpc: '2.0', result: {}, id: 0 });

class ControlError extends Error {
  constructor(message, code, fields) {
    super(message);
    this.name = 'ControlError';
    this.code = code || '';
    Object.assign(this, fields || {});
  }
}

/*
 * `output` is the program's stdout, `input` its stdin.
 *   onMessage(msg)    every message that is not control traffic, in order
 *   onNoise(line)     a line that is not JSON
 *   onClose()         once output has ended
 */
function createProtocol({ output, input, onMessage = () => {}, onNoise = () => {}, onClose = () => {}, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  let buf = '', seq = 0, closed = false;
  const pending = new Map();
  const handlers = new Map();
  const incoming = new Map();
  /* The MCP servers serveMcp() gave, by name. */
  const mcpServers = new Map();

  const write = (obj) => {
    if (closed || !input || input.destroyed || input.writableEnded) return false;
    try { input.write(JSON.stringify(obj) + '\n'); return true; } catch (_) { return false; }
  };

  const settle = (msg) => {
    const r = msg.response || {};
    const p = pending.get(r.request_id);
    if (!p) return;
    pending.delete(r.request_id);
    clearTimeout(p.timer);
    if (r.subtype === 'success') p.resolve(r.response || {});
    else {
      const { subtype, request_id, error, error_code, ...rest } = r;
      p.reject(new ControlError(typeof error === 'string' && error ? error : 'The request failed.', error_code, rest));
    }
  };

  const answer = (id, result) => write({ type: 'control_response', response: { subtype: 'success', request_id: id, response: result || {} } });
  const refuse = (id, message) => write({ type: 'control_response', response: { subtype: 'error', request_id: id, error: message } });

  const serve = (msg) => {
    const id = msg.request_id, req = msg.request || {};
    const handler = handlers.get(req.subtype);
    if (!handler) { refuse(id, `Unsupported control request: ${req.subtype}`); return; }
    const ctl = new AbortController();
    incoming.set(id, ctl);
    Promise.resolve().then(() => handler(req, { requestId: id, signal: ctl.signal })).then(
      (result) => { if (incoming.delete(id) && !ctl.signal.aborted) answer(id, result); },
      (err) => { if (incoming.delete(id) && !ctl.signal.aborted) refuse(id, (err && err.message) || String(err)); },
    );
  };

  const dispatch = (line) => {
    const t = line.trim();
    if (!t) return;
    let msg;
    try { msg = JSON.parse(t); } catch (_) { onNoise(t); return; }
    if (!msg || typeof msg !== 'object') { onNoise(t); return; }
    if (msg.type === 'control_response') settle(msg);
    else if (msg.type === 'control_request') serve(msg);
    else if (msg.type === 'control_cancel_request') {
      const ctl = incoming.get(msg.request_id);
      if (ctl) { incoming.delete(msg.request_id); ctl.abort(); }
    } else onMessage(msg);
  };

  const close = () => {
    if (closed) return;
    closed = true;
    if (buf.trim()) dispatch(buf);
    buf = '';
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new ControlError('Claude Code exited before it answered.', 'closed')); }
    pending.clear();
    for (const [, ctl] of incoming) ctl.abort();
    incoming.clear();
    onClose();
  };

  if (output) {
    output.setEncoding && output.setEncoding('utf8');
    output.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        dispatch(line);
      }
    });
    output.on('end', close);
    output.on('close', close);
  }

  /* One mcp_message: the server's answer to a request, or the empty result for a notification. */
  const serveMcpMessage = async (req, { signal }) => {
    const name = typeof req.server_name === 'string' ? req.server_name : '';
    const server = mcpServers.get(name);
    if (!server) throw new Error(`No MCP server named ${name || '(none)'} here.`);
    const message = req.message && typeof req.message === 'object' ? req.message : {};
    const answer = await server.handle(message, { signal });
    if (message.id === undefined || message.id === null) return { mcp_response: NOTIFIED };
    return { mcp_response: answer && typeof answer === 'object' ? answer : { jsonrpc: '2.0', id: message.id, result: {} } };
  };

  return {
    /* Sends a message that is not a control request, such as a user message. False when the program's input is gone. */
    send: (msg) => write(msg),
    /*
     * Gives the program MCP servers of the host's own: `servers` is { name: { handle(message, { signal }) } }, handle
     * resolving with the JSON-RPC response to `message` (it is called for notifications too, whose answer is not used).
     * Call it before the initialize request, which then names them. Returns the names.
     */
    serveMcp(servers) {
      for (const [name, s] of Object.entries(servers || {})) {
        if (/^[\w.-]+$/.test(name) && s && typeof s.handle === 'function') mcpServers.set(name, s);
      }
      if (mcpServers.size) handlers.set('mcp_message', serveMcpMessage);
      return [...mcpServers.keys()];
    },
    /*
     * Sends a control request; a `timeout` of 0 waits for the answer without a limit. Aborting `signal` withdraws it
     * (see above); the signal's reason, when it is an Error, gives the rejection its message.
     */
    request(subtype, fields = {}, { timeout = timeoutMs, signal } = {}) {
      if (closed) return Promise.reject(new ControlError('Claude Code is not running.', 'closed'));
      const withdrawn = () => new ControlError(signal.reason instanceof Error && signal.reason.message ? signal.reason.message : `The ${subtype} request was withdrawn.`, 'cancelled');
      if (signal && signal.aborted) return Promise.reject(withdrawn());
      if (subtype === 'initialize' && mcpServers.size && !(fields && fields.sdkMcpServers)) fields = { ...fields, sdkMcpServers: [...mcpServers.keys()] };
      const id = `req_${Date.now().toString(36)}_${++seq}`;
      return new Promise((resolve, reject) => {
        let onAbort = null;
        const unhook = () => { if (onAbort) signal.removeEventListener('abort', onAbort); };
        const timer = timeout > 0 ? setTimeout(() => {
          if (pending.delete(id)) { unhook(); reject(new ControlError(`Claude Code did not answer the ${subtype} request in time.`, 'timeout')); }
        }, timeout) : null;
        pending.set(id, { resolve: (v) => { unhook(); resolve(v); }, reject: (e) => { unhook(); reject(e); }, timer });
        if (!write({ type: 'control_request', request_id: id, request: { subtype, ...fields } })) {
          pending.delete(id);
          clearTimeout(timer);
          reject(new ControlError('Claude Code is not running.', 'closed'));
          return;
        }
        if (signal) {
          onAbort = () => {
            if (!pending.delete(id)) return;
            clearTimeout(timer);
            write({ type: 'control_cancel_request', request_id: id });
            reject(withdrawn());
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
      });
    },
    handle(subtype, fn) { handlers.set(subtype, fn); return () => { if (handlers.get(subtype) === fn) handlers.delete(subtype); }; },
    /* Feeds text as if it came from the program, for a caller that reads the stream itself. */
    feed(chunk) { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); dispatch(line); } },
    close,
    get closed() { return closed; },
    get waiting() { return pending.size; },
  };
}

module.exports = { createProtocol, ControlError, DEFAULT_TIMEOUT_MS };
