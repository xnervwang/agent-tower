// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's deliver() (src/agent-host/module-api.js) for a Claude Code conversation that another process
 * has open while no program of the conversation runs in this host (src/engines/claude/conversation.js wouldWait()). A
 * message from its page would wait for that process to release the conversation, so a message handed on from elsewhere
 * (a supervisor's message, a notice of work that stopped with an old process) is not received, and its sender reaches
 * that process another way (an inbox socket, src/supervisors/process-stop.js tellAbout). While the conversation's
 * program runs in this host, or the conversation waits only for a stale program to exit, the message is handed on as
 * usual. Ids and words are made up.
 */
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000c3';

module.exports = async ({ eq, root }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  let waits = { reason: 'elsewhere', where: 'a terminal' };
  const sent = [];
  const conv = { status: 'idle', runsUnasked: () => false, wouldWait: () => waits };
  const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv, clients: new Set() };
  const { api } = createModuleApi({
    records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', log: () => {},
    send: (key, text) => { sent.push([key, text]); },
    actions: { run: async () => ({ outcome: 'noWindow' }) },
  });
  const text = 'Agent Tower notice, not a message from the user: another process was also running this conversation and has been stopped.';
  const d1 = await api.deliver(rec.key, text);
  eq([d1.outcome, d1.reason, d1.waiting, sent], ['notReceived', 'it is open in a terminal, which has to let it go first', true, []],
    'while a terminal has the conversation open and no program of the conversation runs in this host, what the host hands on is not received, and nothing is sent');
  waits = { reason: 'stale' };
  const d2 = await api.deliver(rec.key, text);
  eq([d2.outcome, sent.length], ['submitted', 1], 'while the conversation waits only for a stale program to exit, what the host hands on is received as usual');
  waits = null;
  const d3 = await api.deliver(rec.key, text);
  eq([d3.outcome, sent.length], ['submitted', 2], 'and with nothing to wait for');
};
