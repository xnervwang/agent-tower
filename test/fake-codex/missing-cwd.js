// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations recorded in folders that may since have gone, for the checks of src/engines/codex/missing-cwd.js,
 * answered as Codex 0.177.4 answers. FAKE_CODEX_CWDS is the JSON of { threadId: folder }: thread/resume and
 * thread/read give that thread that folder, or the cwd thread/resume is given, and one earlier turn. Its
 * thread/settings/update takes a cwd, answers {} and sends thread/settings/updated with it, as Codex does; with
 * FAKE_CODEX_NO_CWD_SETTINGS set it does not know the method, as a Codex before it. With FAKE_CODEX_LIST_RECORDED set,
 * thread/list gives those threads in the folders they were first recorded in, as Codex's list keeps them after a move:
 * those of FAKE_CODEX_CWDS, or with a JSON { threadId: folder } those it names.
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const ASKING = Object.freeze({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
const cwds = JSON.parse(process.env.FAKE_CODEX_CWDS || '{}');
const TURNS = [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
  items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] }];

const listed = process.env.FAKE_CODEX_LIST_RECORDED || '';
const recorded = listed.startsWith('{') ? JSON.parse(listed) : { ...cwds };

function handle(method, params, fake) {
  if (method === 'thread/list' && listed && !(params && (params.ancestorThreadId || params.cwd))) {
    fake.reply({ data: Object.keys(recorded).map((t) => ({ ...fake.thread(t, recorded[t]), name: `Recorded ${t.slice(-1)}` })), nextCursor: null });
    return true;
  }
  const id = params && params.threadId;
  if (!id || !Object.prototype.hasOwnProperty.call(cwds, id)) return false;
  if (method === 'thread/resume') {
    if (params.cwd) cwds[id] = params.cwd;
    const t = { ...fake.thread(id, cwds[id]), turns: params.excludeTurns ? [] : TURNS };
    fake.threads.set(id, { ...t, turns: TURNS });
    fake.reply({ thread: t, cwd: cwds[id], model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'high', ...ASKING });
    return true;
  }
  if (method === 'thread/read') {
    fake.reply({ thread: { ...fake.thread(id, cwds[id]), turns: params.includeTurns ? TURNS : [] } });
    return true;
  }
  if (method === 'thread/settings/update') {
    if (process.env.FAKE_CODEX_NO_CWD_SETTINGS) { fake.fail('unknown variant `thread/settings/update`'); return true; }
    if (params.cwd) cwds[id] = params.cwd;
    fake.reply({});
    fake.send({ method: 'thread/settings/updated', params: { threadId: id, threadSettings: { ...(params.cwd ? { cwd: params.cwd } : {}), ...(params.model ? { model: params.model } : {}) } } });
    return true;
  }
  return false;
}

module.exports = { handle };
