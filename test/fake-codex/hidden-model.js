// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A catalog with a hidden model, and two threads, for the stand-in app-server (test/fake-codex-app-server.js,
 * FAKE_CODEX_EXTRA), for the chat window test's cx-hiddenmodel step (test/vscode/chat/lib/cx-hiddenmodel.js):
 *
 *   model/list    two models Codex lists and gpt-5.6-sol, which it marks hidden: the hidden one only with includeHidden,
 *                 as Codex gives it
 *   thread/read   FAKE_CODEX_HIDDEN_THREAD runs gpt-5.6-sol at high effort, and FAKE_CODEX_HELD (the thread another
 *                 process holds, whose resume the app-server refuses) has one earlier turn, for the history a page
 *                 shows under the banner of a conversation open elsewhere
 *
 * thread/resume of FAKE_CODEX_HIDDEN_THREAD is the app-server's own, whose model FAKE_CODEX_THREAD_MODEL names.
 */
const HIDDEN = 'gpt-5.6-sol';
const effort = (e) => ({ reasoningEffort: e, description: '' });
const CATALOG = [
  { id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', isDefault: true, hidden: false, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh'].map(effort) },
  { id: 'gpt-6.1-terra', model: 'gpt-6.1-terra', displayName: 'GPT-6.1-Terra', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: ['low', 'medium', 'high'].map(effort) },
  { id: HIDDEN, model: HIDDEN, displayName: 'GPT-5.6-Sol', isDefault: false, hidden: true, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'ultra'].map(effort) },
];
const EARLIER = [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
  items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] }];

function handle(method, params, fake) {
  if (method === 'model/list') {
    fake.reply({ data: params && params.includeHidden ? CATALOG : CATALOG.filter((m) => !m.hidden), nextCursor: null });
    return true;
  }
  if (method === 'thread/read' && params) {
    const id = params.threadId;
    if (id && id === process.env.FAKE_CODEX_HIDDEN_THREAD) {
      const had = fake.threads.get(id);
      fake.reply({ thread: { ...(had || fake.thread(id, '/w', EARLIER)), model: HIDDEN, reasoningEffort: 'high' } });
      return true;
    }
    if (id && id === process.env.FAKE_CODEX_HELD) {
      fake.reply({ thread: { ...fake.thread(id, '/w', EARLIER), name: 'Held elsewhere' } });
      return true;
    }
  }
  return false;
}

module.exports = { handle, HIDDEN, CATALOG };
