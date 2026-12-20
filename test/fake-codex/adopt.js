// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Requests the stand-in app-server answers for test/parts/96w-codex-adopt.js, which checks that a later conversation
 * host can take over an app-server an earlier host left running. Loaded through FAKE_CODEX_EXTRA before the other
 * modules:
 *
 *   fake/ask        { threadId, kind, ms? }  asks the client a question for `threadId` outside any turn, as Codex asks
 *                   an MCP server's form: kind 'form' asks a blocking one, 'countdown' one that the client declines
 *                   when `ms` is up (its _meta.autoResolutionMs). Answered at once with { id }, the request's id; once
 *                   the client answers it, the notification fake/answered { id, result } follows.
 *   fake/pid        { pid }, this process's id.
 *   fake/notify     { notifications: [{ method, params }] }  writes each of them, in order, as a notification from
 *                   Codex, and then answers {}: once the answer is read, so are they.
 *   turn/start      for the message "ask approval", a turn that asks to run a command
 *                   (item/commandExecution/requestApproval, with an id from this module) and replies
 *                   "approved: <decision>" once answered; for "ask question", a turn that asks "Red or blue?"
 *                   (item/tool/requestUserInput) and replies "You chose <answer>." once answered; for
 *                   "stream <n> <ms>", a turn whose reply comes in n pieces "0," "1," ..., one every ms milliseconds;
 *                   for "tokens <n> after <ms>", a turn that replies "counted", ends, and ms milliseconds later is
 *                   followed by thread/tokenUsage/updated with n tokens, as Codex sends a count between turns.
 *                   Each of these turns ends after its reply. Other messages go to the next module.
 *
 * Each answer the client writes to one of these requests, or to any request whose id it does not know, is logged as
 * a line { answer: id, result } in FAKE_CODEX_LOG, so a duplicate answer shows up as two lines. Each initialize and
 * thread/resume is logged with this process's id as well, { method, pid }, as several stand-ins may share that log.
 */
const fs = require('fs');

const logFile = process.env.FAKE_CODEX_LOG || '';
let nextAsk = 5000;
const open = new Map();
const note = (x) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify(x)}\n`); };

/* The answers to this module's requests come on standard input as lines without a method; they are taken here before
   the stand-in's own reader, which knows only the requests it sent itself. */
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
      const then = open.get(msg.id);
      open.delete(msg.id);
      if (then) then({ method: 'fake/answered', params: { id: msg.id, result: msg.result === undefined ? null : msg.result } });
    }
  }
});

let turns = 0;
const textOf = (input) => ((input || []).find((c) => c && c.type === 'text') || {}).text || '';

function startTurn(params, fake) {
  const text = textOf(params.input);
  const stream = /^stream (\d+) (\d+)$/.exec(text);
  const tokens = /^tokens (\d+) after (\d+)$/.exec(text);
  if (text !== 'ask approval' && text !== 'ask question' && !stream && !tokens) return false;
  const threadId = String(params.threadId || '');
  const turnId = `turn-a${process.pid}-${++turns}`;
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const user = { type: 'userMessage', id: `u-${turnId}`, content: params.input, clientId: params.clientUserMessageId || null };
  const end = (reply) => {
    n('item/completed', { item: { type: 'agentMessage', id: `a-${turnId}`, text: reply }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  };
  setImmediate(() => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: user, startedAtMs: Date.now() });
    n('item/completed', { item: user, completedAtMs: Date.now() });
    if (tokens) {
      end('counted');
      const n = Number(tokens[1]);
      setTimeout(() => fake.send({ method: 'thread/tokenUsage/updated', params: { threadId, turnId,
        tokenUsage: { last: { inputTokens: n, outputTokens: 0, cachedInputTokens: 0, reasoningOutputTokens: 0, totalTokens: n }, total: null, modelContextWindow: null } } }), Number(tokens[2]));
      return;
    }
    if (stream) {
      const count = Number(stream[1]);
      const every = Number(stream[2]);
      n('item/started', { item: { type: 'agentMessage', id: `a-${turnId}`, text: '' }, startedAtMs: Date.now() });
      let i = 0;
      const next = () => {
        if (i >= count) { end(Array.from({ length: count }, (_, k) => `${k},`).join('')); return; }
        n('item/agentMessage/delta', { itemId: `a-${turnId}`, delta: `${i},` });
        i += 1;
        setTimeout(next, every);
      };
      next();
      return;
    }
    if (text === 'ask question') {
      const id = nextAsk++;
      open.set(id, (msg) => {
        const r = msg && msg.params && msg.params.result;
        const got = r && r.answers && r.answers.color ? r.answers.color.answers.join(',') : 'none';
        end(`You chose ${got}.`);
      });
      fake.send({ id, method: 'item/tool/requestUserInput', params: { threadId, turnId, itemId: `q-${turnId}`, isBlocking: true, autoResolutionMs: null,
        questions: [{ id: 'color', header: 'Colour', question: 'Red or blue?', isOther: false, isSecret: false, options: [{ label: 'red', description: '' }, { label: 'blue', description: '' }] }] } });
      return;
    }
    const cmd = { type: 'commandExecution', id: `c-${turnId}`, command: 'echo hi', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
    n('item/started', { item: cmd, startedAtMs: Date.now() });
    const id = nextAsk++;
    open.set(id, (msg) => {
      const decision = msg && msg.params && msg.params.result ? msg.params.result.decision : '';
      n('item/completed', { item: { ...cmd, status: decision === 'accept' ? 'completed' : 'declined', aggregatedOutput: 'hi\n', exitCode: 0 }, completedAtMs: Date.now() });
      end(`approved: ${decision}`);
    });
    fake.send({ id, method: 'item/commandExecution/requestApproval', params: { threadId, turnId, itemId: cmd.id, kind: 'command', startedAtMs: Date.now(), command: 'echo hi', cwd: '/w', reason: 'needs approval' } });
  });
  return true;
}

function handle(method, params, fake) {
  if (method === 'initialize' || method === 'thread/resume') { note({ method, pid: process.pid }); return false; }
  if (method === 'fake/pid') { fake.reply({ pid: process.pid }); return true; }
  if (method === 'fake/notify') {
    for (const n of Array.isArray(params.notifications) ? params.notifications : []) if (n && n.method) fake.send({ method: n.method, params: n.params || {} });
    fake.reply({});
    return true;
  }
  if (method === 'turn/start') return startTurn(params, fake);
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
