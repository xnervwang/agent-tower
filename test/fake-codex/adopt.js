// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for the checks of an app-server taken on by a later conversation host
 * (test/parts/96w-codex-adopt.js), loaded through FAKE_CODEX_EXTRA before the others:
 *
 *   fake/ask        { threadId, kind, ms? }  asks the client a question for `threadId` outside any turn, as Codex asks
 *                   an MCP server's form: kind 'form' a blocking one, 'countdown' one declined by the client when `ms`
 *                   is up (its _meta.autoResolutionMs). Answered at once with { id }, the request's id; once the client
 *                   answers it, the notification fake/answered { id, result } follows.
 *   fake/pid        { pid }, this process's id.
 *
 * Each answer the client writes to one of these requests, and to any request whose id it does not know, is logged as
 * a line { answer: id, result } in FAKE_CODEX_LOG, so that an answer written twice is seen twice.
 */
const fs = require('fs');

const logFile = process.env.FAKE_CODEX_LOG || '';
let nextAsk = 5000;
const open = new Map();
const note = (x) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify(x)}\n`); };

/* The answers to this module's requests come on standard input as lines without a method; they are taken here before
   the stand-in's own reader, which knows only its own. */
let buf = '';
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (_) { continue; }
    if (msg.method || msg.id === undefined) continue;
    if (open.has(msg.id) || msg.id >= 5000) {
      note({ answer: msg.id, result: msg.result === undefined ? null : msg.result, ...(msg.error ? { error: msg.error } : {}) });
      const send = open.get(msg.id);
      open.delete(msg.id);
      if (send) send({ method: 'fake/answered', params: { id: msg.id, result: msg.result === undefined ? null : msg.result } });
    }
  }
});

function handle(method, params, fake) {
  if (method === 'fake/pid') { fake.reply({ pid: process.pid }); return true; }
  if (method !== 'fake/ask') return false;
  const id = nextAsk++;
  open.set(id, fake.send);
  fake.reply({ id });
  const threadId = String(params.threadId || '');
  const countdown = params.kind === 'countdown';
  fake.send({ id, method: 'mcpServer/elicitation/request', params: { threadId, serverName: 'tools', mode: 'form', message: countdown ? 'Go on?' : 'Your name?',
    requestedSchema: { type: 'object', properties: { name: { type: 'string' } } }, ...(countdown ? { _meta: { autoResolutionMs: Number(params.ms) || 5000 } } : {}) } });
  return true;
}

module.exports = { handle };
