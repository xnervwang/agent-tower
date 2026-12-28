// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for chat/test/host/extension-codex-standby-name.test.js, loaded through
 * FAKE_CODEX_EXTRA: a new thread as Codex starts one, which has neither a name nor a preview before its first message,
 * and names as Codex keeps them.
 *
 *   thread/start       a thread with no preview and no name; the stand-in's own answer otherwise
 *   thread/name/set    keeps the name on the thread, answers, and sends thread/name/updated with it
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
function handle(method, params, fake) {
  if (method === 'thread/start') {
    const t = { ...fake.thread(fake.uuid(), params.cwd || '/w'), preview: '', name: null };
    fake.threads.set(t.id, t);
    fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium',
      approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  if (method === 'thread/name/set') {
    const t = fake.threads.get(params.threadId);
    if (t) t.name = String(params.name || '');
    fake.reply({});
    fake.send({ method: 'thread/name/updated', params: { threadId: params.threadId, threadName: String(params.name || '') } });
    return true;
  }
  return false;
}

module.exports = { handle };
