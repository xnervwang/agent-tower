// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96z-codex-cmp.js, loaded through FAKE_CODEX_EXTRA. Each turn asks
 * one thing and replies with the JSON of the answer it got, so a check reads exactly what Codex was sent.
 *
 *   turn/start "run-listed"   a command approval that lists its decisions as Codex 0.177 does for a command it runs in
 *                             a shell: accept, a rule for commands starting `touch`, and cancel, without decline; its
 *                             command is the shell's line, and commandActions the command inside it
 *   turn/start "run-two"      a command approval whose line runs two commands, which commandActions name apart
 *   turn/start "run-declines" one that lists decline itself
 *   thread/read, resume       for FAKE_CODEX_CMP_THREAD: a thread on a model model/list does not give, its rollout
 *                             FAKE_CODEX_CMP_ROLLOUT
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
const UNLISTED = 'gpt-unlisted';

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (r) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: JSON.stringify(r) }, completedAtMs: Date.now() });
  const base = { threadId, turnId, startedAtMs: Date.now(), cwd: '/w', reason: 'Write next to the project.' };
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'run-listed') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c1', kind: 'command', command: "/bin/bash -c 'touch /out.txt'",
      commandActions: [{ type: 'unknown', command: 'touch /out.txt' }], proposedExecpolicyAmendment: ['touch'],
      availableDecisions: ['accept', { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['touch'] } }, 'cancel'] }));
  } else if (text === 'run-two') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c2', kind: 'command', command: "/bin/bash -lc 'cat a.txt && wc -l a.txt'",
      commandActions: [{ type: 'read', command: 'cat a.txt', name: 'a.txt', path: '/w/a.txt' }, { type: 'unknown', command: 'wc -l a.txt' }],
      availableDecisions: ['accept', 'cancel'] }));
  } else if (text === 'run-declines') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c3', kind: 'command', command: 'make test',
      availableDecisions: ['accept', 'decline'] }));
  }
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

const TEXTS = new Set(['run-listed', 'run-two', 'run-declines']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); });
    return true;
  }
  const id = process.env.FAKE_CODEX_CMP_THREAD;
  if (id && params && params.threadId === id && (method === 'thread/read' || method === 'thread/resume')) {
    const t = { ...fake.thread(id, '/w'), model: UNLISTED, turns: [], path: process.env.FAKE_CODEX_CMP_ROLLOUT || null };
    fake.threads.set(id, t);
    fake.reply(method === 'thread/read' ? { thread: t }
      : { thread: t, model: UNLISTED, modelProvider: PROVIDER, reasoningEffort: null, approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  return false;
}

module.exports = { handle, UNLISTED };
