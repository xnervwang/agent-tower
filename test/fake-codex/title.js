// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zh-codex-model-title.js, loaded through FAKE_CODEX_EXTRA: the
 * temporary thread a new conversation's short title is asked for in, as Codex 0.180 runs one.
 *
 *   thread/start with ephemeral    a thread of its own, announced with thread/started as Codex announces every thread
 *   turn/start on that thread      a turn whose last message is what FAKE_TITLE_MODE says: 'json' (the default) the
 *                                  JSON {"title": FAKE_TITLE}, 'text' plain words, 'fail' a failed turn, 'hold' none
 *                                  until turn/interrupt. With FAKE_TITLE_GATE naming a file, the turn goes on only once
 *                                  that file exists.
 *   turn/interrupt, thread/unsubscribe on that thread   answered, the turn ending interrupted, the thread closed
 *   thread/name/set                the name kept on the thread, which thread/read then gives, and thread/name/updated
 *                                  sent, as Codex sends it
 *   config/read                    with FAKE_TITLE_MCP set, config.toml names an MCP server, work_plan
 *   FAKE_TITLE_FAIL_MODEL          a model whose temporary turns fail at once, as a model the account is throttled on
 *                                  does (429 Too Many Requests)
 *
 * Each request on a temporary thread, and each thread/name/set, goes as a JSON line { method, params } into the file
 * FAKE_TITLE_LOG names.
 */
const fs = require('fs');

const logFile = process.env.FAKE_TITLE_LOG || '';
const note = (method, params) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ method, params })}\n`); };
const mode = process.env.FAKE_TITLE_MODE || 'json';
/* Temporary thread id -> the model thread/start asked for. */
const ephemeral = new Map();
let seq = 0;

/* Runs `fn` once the file FAKE_TITLE_GATE names exists, at once without one. */
function afterGate(fn) {
  const gate = process.env.FAKE_TITLE_GATE || '';
  if (!gate || fs.existsSync(gate)) { setImmediate(fn); return; }
  const timer = setInterval(() => { if (fs.existsSync(gate)) { clearInterval(timer); fn(); } }, 20);
}

function handle(method, params, fake) {
  const p = params || {};
  if (method === 'thread/start' && p.ephemeral === true) {
    note(method, p);
    const t = { ...fake.thread(fake.uuid(), p.cwd || '/w'), ephemeral: true, preview: '' };
    ephemeral.set(t.id, String(p.model || ''));
    fake.send({ method: 'thread/started', params: { thread: t } });
    fake.reply({ thread: t, model: p.model || 'gpt-test', modelProvider: 'openai', reasoningEffort: 'low', approvalPolicy: 'never', sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  if (method === 'turn/start' && ephemeral.has(p.threadId)) {
    note(method, p);
    const turnId = `title-turn-${++seq}`;
    const n = (m, x) => fake.send({ method: m, params: { threadId: p.threadId, turnId, ...x } });
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    const failModel = process.env.FAKE_TITLE_FAIL_MODEL || '';
    if (failModel && ephemeral.get(p.threadId) === failModel) {
      setImmediate(() => {
        n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
        n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error: { message: 'exceeded retry limit, last status: 429 Too Many Requests',
          codexErrorInfo: { responseTooManyFailedAttempts: { httpStatusCode: 429 } } } } });
      });
      return true;
    }
    if (mode === 'hold') return true;
    afterGate(() => {
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      if (mode === 'fail') {
        n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error: { message: 'The model does not take a schema.' } } });
        return;
      }
      const text = mode === 'text' ? 'A title for you' : JSON.stringify({ title: process.env.FAKE_TITLE || 'Add a budget check' });
      n('item/agentMessage/delta', { itemId: 'title-msg', delta: text });
      n('item/completed', { item: { type: 'agentMessage', id: 'title-msg', text } });
      n('thread/tokenUsage/updated', { tokenUsage: { total: { totalTokens: 40, inputTokens: 30, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 10, reasoningOutputTokens: 0 },
        last: { totalTokens: 40, inputTokens: 30, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 10, reasoningOutputTokens: 0 }, modelContextWindow: 400000 } });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'turn/interrupt' && ephemeral.has(p.threadId)) {
    note(method, p);
    fake.reply({});
    fake.send({ method: 'turn/completed', params: { threadId: p.threadId, turn: { id: p.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'thread/unsubscribe' && ephemeral.has(p.threadId)) {
    note(method, p);
    fake.reply({ status: 'unsubscribed' });
    fake.send({ method: 'thread/closed', params: { threadId: p.threadId } });
    return true;
  }
  if (method === 'thread/name/set') {
    note(method, p);
    const t = fake.threads.get(p.threadId);
    if (t) t.name = p.name;
    fake.reply({});
    fake.send({ method: 'thread/name/updated', params: { threadId: p.threadId, threadName: p.name } });
    return true;
  }
  if (method === 'config/read' && process.env.FAKE_TITLE_MCP) {
    fake.reply({ config: { skills: { config: [] }, mcp_servers: { work_plan: { command: 'node', args: ['plan.js'] } } } });
    return true;
  }
  return false;
}

/* `ephemeral`: the stand-in leaves temporary threads to this module (fake-codex-app-server.js refuses them without it). */
module.exports = { handle, ephemeral: true };
