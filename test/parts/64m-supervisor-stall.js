// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation has been stopped 20 minutes with plan rows in progress
 * (src/supervisors/notices.js), as Claude Code Plus gives it: one already stopped when this place first saw it, as after
 * a reload, counts from when it was last active; none while something of its own will wake it (`alarm`, a scheduled
 * prompt or an alarm its window reports, chat/src/host/engine-source.js toConversation, src/attention.js).
 */
const fs = require('fs');
const path = require('path');

const SUP = '64eeeeee-0000-4000-8000-0000000000e1', M = '64eeeeee-0000-4000-8000-0000000000e2';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const run = async (alarm) => {
    let clock = 2.2e12;
    const dir = tmp('sup-stall');
    const plan = path.join(dir, `${M}.json`);
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true },
      { key: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: clock - 30 * 60000, alarm }];
    const sent = [];
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
      deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    try {
      table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: clock });
      await svc.pass(); clock += 61000; await svc.pass();
      return sent.filter(([k, t]) => k === SUP && /has been stopped for \d+ minutes/.test(t)).length;
    } finally { svc.dispose(); }
  };
  eq(await run(false), 1, 'a conversation stopped before this place first saw it is told once its last activity is 20 minutes old');
  eq(await run(true), 0, 'none while a scheduled prompt or an alarm of its own will wake it');

  const { toConversation } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  eq([toConversation({ sessionId: 'a', activity: 'stopped', scheduled: [{ id: 1 }] }).alarm, toConversation({ sessionId: 'a', activity: 'stopped', waits: 2 }).alarm,
    toConversation({ sessionId: 'a', activity: 'stopped' }).alarm], [true, true, undefined], 'a chat page reports a conversation with a scheduled prompt or a wait as having an alarm');
};
