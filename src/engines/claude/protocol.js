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
 * `position` is the byte of the program's output after the last line handled, counted from `offset`, the byte the
 * output given starts at. A conversation host that hands the program over to the next one freezes the protocol
 * (freeze()): from then on nothing more is handled or written, and none of the program's requests is answered or
 * withdrawn, so that the program goes on waiting for what it asked. The requests sent from here that have no answer
 * yet are rejected then with a ControlError of code 'handedOver', nothing written for them: their answers come to the
 * next host, which does not settle them, and what waits for them here goes on as after a timeout. freeze() gives the
 * position, which the next host reads the output again
 * up to (`replay`). There, the lines that end at or before `replay.to` are those the host before handled: a
 * control_request among them is served only when its id is one that host had not answered yet (`replay.open`), a
 * control_response is not settled (it answers that host's requests), and every other message goes to onMessage as it
 * would. Once the position reaches `replay.to` (or the output ends before it), `replay.done()` is called and the lines
 * after it wait until resume().
 *
 * `steady` says whether every line before `position` has been handled whole and every request of the program's among
 * them has reached its handler: no line is being handled, and none of the requests served waits for its handler to be
 * called, which it is in a microtask after its line. A caller that keeps where it is while the program runs (the
 * engine's running checkpoint, conversation.js) takes `position` only then, so that what it has heard is all that the
 * output before it says. `beforeLine()` is called before each line is handled once the output is no longer read again,
 * `onServed()` after a request's handler has been called, and `onDone(id)` once a request of the program's is done
 * with: answered or refused here, withdrawn by the program, or forgotten (forget()) as answered elsewhere.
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
function createProtocol({ output, input, onMessage = () => {}, onNoise = () => {}, onClose = () => {}, timeoutMs = DEFAULT_TIMEOUT_MS, offset = 0, replay = null,
  beforeLine = () => {}, onServed = () => {}, onDone = () => {} }) {
  let seq = 0, closed = false;
  /* The pieces of the line not ended yet, joined once its newline comes: a line of megabytes comes in many chunks, and
     each chunk is looked through once. `dropped` counts the times what is buffered was thrown away (freeze(),
     skipTo()), which also ends the lines of the chunk being split. */
  let rest = [];
  let dropped = 0;
  /* The byte after the last line handled; set once the protocol is frozen (freeze()). */
  let position = Math.max(0, Number(offset) || 0);
  let frozen = false;
  /* True while a line is handled; the requests served whose handler has not been called yet (`steady`). */
  let handling = false;
  const due = new Set();
  const hook = (fn, arg) => { try { fn(arg); } catch (_) { /* the caller's */ } };
  /* Reading the output again up to `replay.to` (see above); then the lines wait in `held` until resume(), and a close
     that comes meanwhile after them. */
  let replaying = !!(replay && Number(replay.to) > position);
  const replayTo = replaying ? Number(replay.to) : 0;
  const replayOpen = new Set(replay && Array.isArray(replay.open) ? replay.open.map(String) : []);
  let paused = false, released = false, closeHeld = false;
  const held = [];
  const pending = new Map();
  const handlers = new Map();
  const incoming = new Map();
  /* The MCP servers serveMcp() gave, by name. */
  const mcpServers = new Map();

  const write = (obj) => {
    if (closed || frozen || !input || input.destroyed || input.writableEnded) return false;
    try { input.write(JSON.stringify(obj) + '\n'); return true; } catch (_) { return false; }
  };

  const settle = (msg) => {
    const r = msg.response || {};
    const p = pending.get(r.request_id);
    if (!p) return;
    pending.delete(r.request_id);
    clearTimeout(p.timer);
    if (r.subtype === 'success') {
      if (p.onAnswer) { try { p.onAnswer(r.response || {}); } catch (_) { /* the caller's */ } }
      p.resolve(r.response || {});
    } else {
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
    due.add(id);
    Promise.resolve().then(() => {
      if (!due.delete(id)) return handler(req, { requestId: id, signal: ctl.signal });
      try { return handler(req, { requestId: id, signal: ctl.signal }); } finally { hook(onServed); }
    }).then(
      (result) => { if (incoming.delete(id) && !ctl.signal.aborted) { answer(id, result); hook(onDone, String(id)); } },
      (err) => { if (incoming.delete(id) && !ctl.signal.aborted) { refuse(id, (err && err.message) || String(err)); hook(onDone, String(id)); } },
    );
  };

  /* `before`: a line the host before this one handled (`replay`). */
  const dispatch = (line, before = false) => {
    const t = line.trim();
    if (!t) return;
    let msg;
    try { msg = JSON.parse(t); } catch (_) { onNoise(t); return; }
    if (!msg || typeof msg !== 'object') { onNoise(t); return; }
    if (msg.type === 'control_response') { if (!before) settle(msg); }
    else if (msg.type === 'control_request') { if (!before || replayOpen.has(String(msg.request_id))) serve(msg); }
    else if (msg.type === 'control_cancel_request') {
      const ctl = incoming.get(msg.request_id);
      if (ctl) { incoming.delete(msg.request_id); ctl.abort(); hook(onDone, String(msg.request_id)); }
    } else onMessage(msg);
  };
  /* The output has been read again up to `replay.to`: what follows waits for resume(), unless that came first. */
  const replayed = () => {
    if (!replaying) return;
    replaying = false;
    if (!released) paused = true;
    try { replay.done(); } catch (_) { /* the caller's */ }
  };
  /* One whole line of the output, without its newline. */
  const take = (line) => {
    if (!replaying) hook(beforeLine);
    if (frozen || closed) return;
    const end = position + Buffer.byteLength(line, 'utf8') + 1;
    const before = replaying && end <= replayTo;
    position = end;
    handling = true;
    try { dispatch(line, before); } finally { handling = false; }
    if (replaying && position >= replayTo) replayed();
  };
  const lineOf = (line) => { if (frozen || closed) return; if (paused) held.push(line); else take(line); };
  /* A chunk of the output: each whole line in it, the first after the pieces before it. */
  const split = (chunk) => {
    const at = dropped;
    let from = 0, i;
    while ((i = chunk.indexOf('\n', from)) >= 0) {
      const piece = chunk.slice(from, i);
      from = i + 1;
      const line = rest.length ? rest.join('') + piece : piece;
      rest = [];
      lineOf(line);
      if (dropped !== at) return;
    }
    if (from < chunk.length) rest.push(from ? chunk.slice(from) : chunk);
  };

  const close = () => {
    if (closed || frozen) return;
    if (replaying) replayed();
    if (paused) { closeHeld = true; return; }
    closed = true;
    const tail = rest.join('');
    rest = [];
    if (tail.trim()) dispatch(tail);
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new ControlError('Claude Code exited before it answered.', 'closed')); }
    pending.clear();
    for (const [, ctl] of incoming) ctl.abort();
    incoming.clear();
    due.clear();
    onClose();
  };

  if (output) {
    output.setEncoding && output.setEncoding('utf8');
    output.on('data', (chunk) => split(String(chunk)));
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
     * (see above); the signal's reason, when it is an Error, gives the rejection its message. `onAnswer`, when given,
     * hears a successful answer as its line is read, before the lines of the program's output after it are handled;
     * the promise's own handlers run only after the rest of that read.
     */
    request(subtype, fields = {}, { timeout = timeoutMs, signal, onAnswer } = {}) {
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
        pending.set(id, { subtype, resolve: (v) => { unhook(); resolve(v); }, reject: (e) => { unhook(); reject(e); }, timer, ...(typeof onAnswer === 'function' ? { onAnswer } : {}) });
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
    feed(chunk) { split(String(chunk)); },
    close,
    /*
     * Stops here for a host that hands the program over (see above): nothing more is handled or written, the
     * program's requests served are dropped as they are, the program still waiting for their answers, and those sent
     * from here are rejected ('handedOver'). Returns the position, the byte of the output the next host goes on from.
     */
    freeze() {
      if (!frozen) {
        frozen = true;
        const left = [...pending.values()];
        pending.clear();
        for (const p of left) {
          clearTimeout(p.timer);
          p.reject(new ControlError(`The conversation host handed Claude Code over before it answered the ${p.subtype} request.`, 'handedOver'));
        }
        incoming.clear();
        due.clear();
        held.length = 0;
        rest = [];
        dropped += 1;
      }
      return position;
    },
    /* The ids of the program's requests served and not answered yet. */
    openRequests: () => [...incoming.keys()].map(String),
    /* Drops request `id` of the program's, served here, without answering it: the program had its answer from elsewhere
       (a host before this one). Whether it was open. */
    forget(id) {
      for (const rid of incoming.keys()) {
        if (String(rid) !== String(id)) continue;
        incoming.delete(rid);
        due.delete(rid);
        hook(onDone, String(rid));
        return true;
      }
      return false;
    },
    /* The output read again is missing the bytes before `at` (the runner no longer keeps them). */
    skipTo(at) {
      const n = Number(at) || 0;
      if (n <= position) return;
      rest = [];
      dropped += 1;
      position = n;
      if (replaying && position >= replayTo) replayed();
    },
    /* The lines that waited after a replay are handled, and the ones after them as they come. */
    resume() {
      released = true;
      if (!paused) return;
      paused = false;
      for (const line of held.splice(0)) { if (frozen || closed) break; take(line); }
      if (closeHeld) { closeHeld = false; close(); }
    },
    get position() { return position; },
    /* See above; `handling` while a line is handled, the events it gives among them. */
    get steady() { return !handling && due.size === 0; },
    get handling() { return handling; },
    get frozen() { return frozen; },
    get closed() { return closed; },
    get waiting() { return pending.size; },
  };
}

module.exports = { createProtocol, ControlError, DEFAULT_TIMEOUT_MS };
