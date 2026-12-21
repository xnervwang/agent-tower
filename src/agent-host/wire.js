// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line format between a window and the conversation host: one JSON object per line, in the shape codex app-server
 * uses.
 *
 *   request        { id, method, params }
 *   answer         { id, result } or { id, error: { message, name, code?, kind?, ... } }
 *   notification   { method, params }            from the host: event, snap, reset, closed, sessionsChanged, meta,
 *                                                 stopping (host.js), windowAction { id, name, args }
 *
 * A windowAction is something only a window can do (window-actions.js). The host sends it to one window that said it
 * takes that name (request windowActions { names }), and the window answers with the request windowResult { id,
 * result }, { outcome: 'notHere' } when it cannot do it there, so that the host asks the next one.
 *
 * A connection starts with a challenge from the host and a hello from the window, and nothing else is read before:
 *
 *   host → { method: 'challenge', params: { instanceId, nonce, protocols: { min, max }, hostVersion } }
 *   window → { id: 0, method: 'hello', params: { proof, nonce, protocols: { min, max }, clientVersion, capabilities,
 *                                                client: { pid, build, loadedAt, installed } } }
 *   host → { id: 0, result: { protocol, hostVersion, instanceId, proof, capabilities, build, buildAt, installed, meta } }
 *
 * `build` is the content hash of the scripts each side runs, `installed` when VS Code installed that build (0 when it
 * did not) and `loadedAt` when the window loaded it; `buildAt` is when the newest window of the host's build loaded,
 * and `capabilities` names 'yield' (handoff.js).
 *
 * `proof` is HMAC-SHA256 of the other side's nonce under the secret in run/<host>/instances/<instanceId>/secret
 * (files.js): the window shows it can read the user's files, and the host that it is the instance it says. `protocol`
 * is the highest both speak; when they share none the answer is an error with code 'tooOld' and `side`, 'host' or
 * 'window', saying which one is older.
 *
 * A host reads lines of up to FRAME_MAX bytes from a window and ends a connection whose unsent answers and events grow
 * past BUFFER_MAX: the window connects again and catches up (host.js attach).
 */

const { StringDecoder } = require('string_decoder');

/* A message a page sends with its images and its PDF and text files at the page's limits (8 images of 5 MB, files of
   64 MB together) is about 139 MB in base64. */
const FRAME_MAX = 160 * 1024 * 1024;
const BUFFER_MAX = 64 * 1024 * 1024;
/* What a window reads in one line: an answer with a conversation's whole history can be long. */
const WINDOW_FRAME_MAX = 512 * 1024 * 1024;

/* Calls onMessage(object) for each line written to the returned function; onBad(reason) for a line that is not a JSON
   object, or one longer than `max`, after which nothing more is read. A long line comes in many chunks: only each new
   chunk is searched for its end, and a character split between two chunks is put together again. */
function lineReader(onMessage, onBad = () => {}, max = FRAME_MAX) {
  const text = new StringDecoder('utf8');
  let parts = [];
  let size = 0;
  let dead = false;
  return (chunk) => {
    if (dead) return;
    let rest = typeof chunk === 'string' ? chunk : text.write(chunk);
    let nl;
    while ((nl = rest.indexOf('\n')) >= 0) {
      const line = parts.length ? parts.join('') + rest.slice(0, nl) : rest.slice(0, nl);
      parts = [];
      size = 0;
      rest = rest.slice(nl + 1);
      if (line.length > max) { dead = true; onBad('a line too long'); return; }
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch (_) { dead = true; onBad('a line that is not JSON'); return; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) { dead = true; onBad('a line that is not a JSON object'); return; }
      onMessage(msg);
      if (dead) return;
    }
    if (rest) { parts.push(rest); size += rest.length; }
    if (size > max) { dead = true; onBad('a line too long'); }
  };
}

/* Writes `msg` as one line; false when the socket is gone. With `limit`, a socket whose unsent bytes are past it is
   ended instead. */
function write(socket, msg, limit = 0) {
  if (!socket || socket.destroyed || !socket.writable) return false;
  if (limit > 0 && socket.writableLength > limit) { socket.destroy(); return false; }
  try { socket.write(`${JSON.stringify(msg)}\n`); return true; } catch (_) { return false; }
}

/* An error as it crosses the line: its message and the fields the chat pages read (an EngineError's code, an
   OpenCodeError's code and kind, notKept's engine and temporary, the notInstalled and engine of any engine's error that
   says its program is not installed, which a page offers to install it by, a refused rewind's detail, why and root, and
   git's answer to it, `result`, while it is small, and a Claude Code plugin write's `failure`, the program's account of
   why it failed, which the Plugins dialog's answers are drawn from). */
const FIELDS = ['code', 'kind', 'engine', 'notInstalled', 'temporary', 'side', 'detail', 'why', 'root', 'failure'];
const RESULT_MAX = 20000;
/* The most of a field that is an object, as JSON. */
const OBJECT_MAX = 64 * 1024;
/* A plain object's JSON copy, or undefined for anything else or one too large. */
function plainCopy(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.getPrototypeOf(v) !== Object.prototype) return undefined;
  try {
    const j = JSON.stringify(v);
    return j.length <= OBJECT_MAX ? JSON.parse(j) : undefined;
  } catch (_) { return undefined; }
}
function errorOut(e) {
  const out = { message: String((e && e.message) || e || 'failed'), name: String((e && e.name) || 'Error') };
  for (const k of FIELDS) {
    if (!e || e[k] === undefined) continue;
    if (typeof e[k] === 'string' || typeof e[k] === 'number' || typeof e[k] === 'boolean') out[k] = e[k];
    else { const copy = plainCopy(e[k]); if (copy !== undefined) out[k] = copy; }
  }
  if (e && e.result && typeof e.result === 'object') {
    try { const s = JSON.stringify(e.result); if (s.length <= RESULT_MAX) out.result = JSON.parse(s); } catch (_) { /* left out */ }
  }
  return out;
}

/* The Error a window throws for an answer's `error`. */
function errorIn(o) {
  const e = new Error(String((o && o.message) || 'failed'));
  if (o && typeof o.name === 'string') e.name = o.name;
  for (const k of FIELDS) if (o && o[k] !== undefined) e[k] = o[k];
  if (o && o.result && typeof o.result === 'object') e.result = o.result;
  return e;
}

/* The highest version in both ranges ({ min, max }), or 0. */
function settle(a, b) {
  const hi = Math.min(Number(a && a.max) || 0, Number(b && b.max) || 0);
  const lo = Math.max(Number(a && a.min) || 0, Number(b && b.min) || 0);
  return hi >= lo && hi > 0 ? hi : 0;
}

module.exports = { lineReader, write, errorOut, errorIn, settle, FRAME_MAX, BUFFER_MAX, WINDOW_FRAME_MAX };
