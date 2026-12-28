// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host's deliver() (src/agent-host/module-api.js) answers for a Claude Code conversation that
 * goes on in a program an earlier host left, whose runner still holds its input and no host here reaches
 * (src/engines/claude/conversation.js wouldWait() 'left'): that program takes nothing from here and does not end by
 * itself, so what a supervisor, another conversation or a scheduled task hands on is not received, and the answer says
 * where the conversation goes on, why nothing reaches it and what the user can do; nothing is sent, and nothing waits
 * to go later. The same holds through a window that shows it, which is not asked. Once nothing waits, a message goes
 * as usual. Ids and words are made up.
 */
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000d4';

module.exports = async ({ eq, root }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const where = 'Claude Code process 4242, which an earlier Agent Tower background process left running';
  let waits = { reason: 'left', where, pids: [4242] };
  const sent = [];
  const asked = [];
  const conv = { status: 'idle', runsUnasked: () => false, wouldWait: () => waits };
  const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv, clients: new Set() };
  const { api } = createModuleApi({
    records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'idle', log: () => {},
    send: (key, text) => { sent.push([key, text]); },
    actions: { run: async (name) => { asked.push(name); return { outcome: 'noWindow' }; } },
  });
  const text = 'A word from the supervisor: carry on with the review.';
  const d1 = await api.deliver(rec.key, text);
  eq([d1.outcome, d1.waiting, sent], ['notReceived', true, []],
    'a conversation that goes on in a program an earlier host left, which no host here reaches, does not receive what the host hands on, and nothing is sent');
  eq([/Claude Code process 4242/.test(d1.reason), /cannot (be )?reach|no .*reach/i.test(d1.reason), /does not end by itself/.test(d1.reason), /Switch now|Stop/.test(d1.reason)], [true, true, true, true],
    'the answer names the process, says nothing here reaches it and it does not end by itself, and says how the user stops it');
  rec.clients.add({ id: 'window-1' });
  const d2 = await api.deliver(rec.key, text);
  eq([d2.outcome, asked, sent], ['notReceived', [], []], 'with a window showing it, the window is not asked either');
  rec.clients.clear();
  waits = null;
  const d3 = await api.deliver(rec.key, text);
  eq([d3.outcome, sent.length], ['submitted', 1], 'once nothing waits, what the host hands on is received as usual');
};
