// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's deliver() (src/agent-host/module-api.js) for a Claude Code conversation a window shows: what
 * a supervisor or another conversation sends goes through that window, whose chat page keeps it in its message box
 * while Claude Code does not trust the folder there (chat/src/host/engine-source.js deliver), and the host sends
 * nothing to the program itself; with no window that takes it, the host sends it as before. A conversation no window
 * shows is sent to straight away.
 */
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000a1';

module.exports = async ({ eq, root }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const sent = [], asked = [];
  let answer = { outcome: 'drafted', reason: 'Claude Code does not trust its folder yet, so no session starts until the user answers in its chat page' };
  const conv = { status: 'idle', runsUnasked: () => false };
  const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv, clients: new Set(['page']) };
  const { api } = createModuleApi({
    records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', log: () => {},
    send: (key, text) => { sent.push([key, text]); },
    actions: { run: async (name, args) => { asked.push([name, args.sessionId]); return answer; } },
  });
  const text = 'From the supervisor "Lead": run the tests.';
  const d1 = await api.deliver(rec.key, text);
  eq([d1.outcome, asked, sent], ['drafted', [['deliver', CL]], []],
    'a Claude Code conversation a window shows gets the message through that window, which keeps it in the message box while the folder is not trusted, and the host sends nothing');
  asked.length = 0;
  answer = { outcome: 'submitted', reason: '' };
  const d2 = await api.deliver(rec.key, text);
  eq([d2.outcome, asked.length, sent], ['submitted', 1, []], 'once trusted, the window hands it on itself');
  asked.length = 0;
  answer = { outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' };
  const d3 = await api.deliver(rec.key, text);
  eq([d3.outcome, asked.length, sent], ['submitted', 1, [[rec.key, text]]], 'with no window that takes it, the host sends it');
  asked.length = 0; sent.length = 0;
  rec.clients.clear();
  const d4 = await api.deliver(rec.key, text);
  eq([d4.outcome, asked.length, sent.length], ['submitted', 0, 1], 'a conversation no window shows is sent to straight away');
};
