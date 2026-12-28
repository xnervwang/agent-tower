// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For test/vscode/chat/lib/cx-judge.js (loaded through FAKE_CODEX_EXTRA): a model list whose default model does not
 * take the "persistent" reasoning effort and whose other model does, as Codex lists models for a sign-in that has
 * Persistent mode; a conversation, CODE_THREAD, whose earlier reply has a code block of two lines and one of one line;
 * and thread/settings/update answered, as Codex answers it.
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const efforts = (list) => list.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
const MODELS = [
  { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', isDefault: true, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high']) },
  { id: 'gpt-long', model: 'gpt-long', displayName: 'GPT Long', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: efforts(['low', 'medium', 'high', 'persistent']) },
];
const CODE_THREAD = '01a2c0de-0000-7000-8000-000000000001';
const QUESTION = 'Show me two code blocks';
const REPLY = 'Two blocks:\n\n```python\nx = 1\nprint(x)\n```\n\n```\nprint("hi")\n```';

function handle(method, params, fake) {
  if (method === 'model/list') {
    fake.reply({ data: MODELS, nextCursor: null });
    return true;
  }
  if (method === 'thread/settings/update') {
    fake.reply({});
    return true;
  }
  if (method === 'thread/resume' && params.threadId === CODE_THREAD) {
    const t = fake.thread(CODE_THREAD, '/w', [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
      items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: QUESTION, text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: REPLY }] }]);
    fake.threads.set(t.id, t);
    fake.reply({ thread: params.excludeTurns ? { ...t, turns: [] } : t, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium',
      approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  return false;
}

module.exports = { handle, MODELS, CODE_THREAD, QUESTION, REPLY };
