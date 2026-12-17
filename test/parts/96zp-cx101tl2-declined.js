// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command whose request the user answered with Deny ends with a result marked declined (`outcome` 'declined',
 * src/engines/codex/conversation.js respondPermission and emit), so that the page marks the call Declined, as the
 * Claude Code panel marks a call it denied. A command declined without an answer from the user (by automatic review),
 * or one the user allowed, has no such mark. The test gives Codex's notifications to the conversation one at a time.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { createConversation } = require(path.join(root, 'src', 'engines', 'codex', 'conversation.js'));
  const server = { exited: false, pid: 1, request: async () => ({}) };
  const conv = createConversation({ server, thread: { id: 'th', cwd: '/w' }, model: 'gpt-test', now: () => 1797000000000 });
  const results = [];
  conv.on((ev) => { if (ev.type === 'toolResult') results.push(ev); });
  const turnId = 't1';
  const n = (method, params) => conv._onNotification(method, { threadId: 'th', turnId, ...params });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const cmd = (id) => ({ type: 'commandExecution', id, command: "/bin/bash -lc 'touch made.txt'", cwd: '/w', status: 'inProgress', commandActions: [],
    aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' });
  const run = async (id, answer, status) => {
    n('item/started', { item: cmd(id) });
    if (answer) {
      const asked = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: 'th', turnId, itemId: id, command: "/bin/bash -lc 'touch made.txt'", cwd: '/w' }, `r-${id}`, null);
      conv.respondPermission(`r-${id}`, answer);
      await asked;
    }
    n('item/completed', { item: { ...cmd(id), status, aggregatedOutput: '' } });
    return results.find((r) => r.id === id) || null;
  };
  try {
    const denied = await run('c-deny', 'deny', 'declined');
    eq([!!denied, denied && denied.outcome, denied && denied.isError], [true, 'declined', true], 'a command the user denied ends with a result marked declined');
    const choice = await run('c-decline', 'decline', 'declined');
    eq(choice && choice.outcome, 'declined', 'and so does one denied through Codex\'s own Deny choice');
    const auto = await run('c-auto', null, 'declined');
    eq([!!auto, auto && auto.outcome], [true, undefined], 'one declined without an answer from the user has no such mark');
    const allowed = await run('c-allow', 'allowOnce', 'completed');
    eq([!!allowed, allowed && allowed.outcome], [true, undefined], 'nor does one the user allowed');
  } finally {
    conv.dispose();
  }
};
