// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stream-json protocol of Claude Code's program over a pair of streams: one JSON object per line each way.
 *
 * Messages that are not control traffic (system, stream_event, assistant, user, result and the rest) go to `onMessage`.
 * Requests sent from here (`request`: initialize, interrupt, set_model and the like) carry a request_id and are settled
 * by the control_response with that id: a `success` resolves with its `response`, an `error` rejects with its text and
 * code. Requests the program sends (control_request: can_use_tool and others) go to the handler registered for their
 * subtype, whose result is sent back as the success response; a subtype with no handler, or a handler that throws, is
 * answered with an error so that the program does not wait for it. A control_cancel_request withdraws a request the
 * program sent earlier; its handler's `signal` is aborted.
 *
 * A line that is not JSON is passed to `onNoise` (the program writes some of its warnings to stdout) and dropped.
 */
const DEFAULT_TIMEOUT_MS = 60000;

class ControlError extends Error {
  constructor(message, code, fields) {
    super(message);
    this.name = 'ControlError';
    this.code = code || '';
    Object.assign(this, fields || {});
  }
}

/*
 * `output` is the program's stdout (a readable stream), `input` its stdin (a writable stream).
 *   onMessage(msg)    every message that is not control traffic, in order
 *   onNoise(line)     a line that is not JSON
 *   onClose()         once output has ended
 */
function createProtocol({ output, input, onMessage = () => {}, onNoise = () => {}, onClose = () => {}, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  let buf = '', seq = 0, closed = false;
  const pending = new Map();
  const handlers = new Map();
  const incoming = new Map();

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

  return {
    /* Sends a message that is not a control request, such as a user message. False when the program's input is gone. */
    send: (msg) => write(msg),
    /* Sends a control request; resolves with the response's `response`, rejects with a ControlError. */
    request(subtype, fields = {}, { timeout = timeoutMs } = {}) {
      if (closed) return Promise.reject(new ControlError('Claude Code is not running.', 'closed'));
      const id = `req_${Date.now().toString(36)}_${++seq}`;
      return new Promise((resolve, reject) => {
        const timer = timeout > 0 ? setTimeout(() => {
          if (pending.delete(id)) reject(new ControlError(`Claude Code did not answer ${subtype} in time.`, 'timeout'));
        }, timeout) : null;
        pending.set(id, { resolve, reject, timer });
        if (!write({ type: 'control_request', request_id: id, request: { subtype, ...fields } })) {
          pending.delete(id);
          clearTimeout(timer);
          reject(new ControlError('Claude Code is not running.', 'closed'));
        }
      });
    },
    /* Registers the handler of a control request the program sends; returns a function that removes it. */
    handle(subtype, fn) { handlers.set(subtype, fn); return () => { if (handlers.get(subtype) === fn) handlers.delete(subtype); }; },
    /* Feeds text as if it came from the program, for a caller that reads the stream itself. */
    feed(chunk) { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); dispatch(line); } },
    close,
    get closed() { return closed; },
    get waiting() { return pending.size; },
  };
}

module.exports = { createProtocol, ControlError, DEFAULT_TIMEOUT_MS };
