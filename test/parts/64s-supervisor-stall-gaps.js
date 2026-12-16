// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation has been stopped 20 minutes with plan rows in progress
 * (src/supervisors/notices.js), as Claude Code Plus gives it: one already stopped when its supervisor ticked it is timed
 * from when it stopped, as from its transcript's last write there, and is told once that is 20 minutes old. A notice the
 * lead did not take, as while it waits on its own approval card, is not counted as given: it goes again at the next
 * pass, as Claude Code Plus's inbox holds a notice until the lead's turn takes it, and so do the other changes the
 * same message held.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64f00000-0000-4000-8000-0000000000e1', M = '64f00000-0000-4000-8000-0000000000e2';
const STALL = /has been stopped for (\d+) minutes/;

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const setup = ({ stoppedFor, takes = () => true }) => {
    const box = { clock: 2.2e12 };
    const dir = tmp('sup-stall-gaps');
    const plan = path.join(dir, `${M}.json`);
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true },
      { key: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: box.clock - stoppedFor }];
    const sent = [], tried = [];
    const svc = service.create({ dir, pid: process.pid, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP,
      deliver: async (k, text) => {
        tried.push([k, text]);
        if (!takes()) return { outcome: 'notReceived', reason: 'it is waiting for the user' };
        sent.push([k, text]);
        return { outcome: 'submitted', reason: '' };
      },
      confirm: async () => true });
    const tick = () => table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: box.clock });
    return { box, rows, sent, tried, svc, tick };
  };
  const stalls = (list) => list.filter(([k, t]) => k === SUP && STALL.test(t)).map(([, t]) => Number(STALL.exec(t)[1]));

  {
    const { box, sent, svc, tick } = setup({ stoppedFor: 30 * 60000 });
    try {
      await svc.pass();
      tick();
      box.clock += 61000; await svc.pass();
      box.clock += 61000; await svc.pass();
      eq(stalls(sent), [31], 'a conversation stopped 30 minutes before its supervisor ticked it is told at once, timed from its stop');
    } finally { svc.dispose(); }
  }
  {
    const { box, sent, svc, tick } = setup({ stoppedFor: 5 * 60000 });
    try {
      await svc.pass();
      tick();
      box.clock += 61000; await svc.pass();
      box.clock += 10 * 60000; await svc.pass();
      eq(stalls(sent), [], 'one stopped 5 minutes before the tick is not told 16 minutes after its stop');
      box.clock += 5 * 60000; await svc.pass();
      eq(stalls(sent), [21], 'and is told once its stop, not the tick, is 20 minutes old');
    } finally { svc.dispose(); }
  }
  {
    let card = true;
    const { box, sent, tried, svc, tick } = setup({ stoppedFor: 30 * 60000, takes: () => !card });
    try {
      tick();
      await svc.pass();
      box.clock += 61000; await svc.pass();
      eq([stalls(tried).length > 0, stalls(sent)], [true, []], 'the lead waits on its own approval card and does not take the notice');
      card = false;
      box.clock += 61000; await svc.pass();
      eq(stalls(sent), [32], 'the notice goes again at the next pass and reaches it');
      box.clock += 61000; await svc.pass();
      box.clock += 61000; await svc.pass();
      eq(stalls(sent), [32], 'and is not told again for the same stop');
    } finally { svc.dispose(); }
  }
  {
    let card = false;
    const { box, rows, sent, svc, tick } = setup({ stoppedFor: 60000, takes: () => !card });
    try {
      tick();
      await svc.pass();
      card = true;
      Object.assign(rows[1], { activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } });
      box.clock += 61000; await svc.pass();
      box.clock += 3000; await svc.pass();
      card = false;
      box.clock += 61000; await svc.pass();
      eq(sent.filter(([k, t]) => k === SUP && /is waiting for the user/.test(t)).length, 1, 'another change in the message the lead did not take goes again too');
    } finally { svc.dispose(); }
  }
};
