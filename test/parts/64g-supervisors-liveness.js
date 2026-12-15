// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which supervisor leads, as the conversation host's session table gives it (src/supervisors/service.js): the host
 * keeps a conversation open after its tab closes, and a row says whether a window shows it (`shown`). A lead supervisor
 * no window has shown for 10 minutes gives up its leads, as in Claude Code Plus, though the host still has it open; a
 * row without `shown`, as a window gives it, counts as shown while it is open.
 */
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000a1';
const SUP = '64000000-0000-4000-8000-0000000000b1', OBS = '64000000-0000-4000-8000-0000000000c1';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const run = async (supRow) => {
    let clock = 1e12;
    const dir = tmp('sup-liveness');
    const rows = [Object.assign({ key: SUP, title: 'Day', activity: 'stopped', running: true }, supRow),
      { key: OBS, title: 'Night', activity: 'stopped', running: true, open: true, shown: true },
      { key: M, title: 'Build', activity: 'stopped', running: true, open: true, shown: true }];
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true,
      deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true });
    try {
      table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Day', now: clock });
      await svc.pass();
      table.setManaged(OBS, [M], { [M]: 'Build' }, { dir, title: 'Night', now: clock + 1 });
      await svc.pass();
      const first = table.state(dir).leads[M].lead;
      clock += 11 * 60000;
      await svc.pass();
      return [first, table.state(dir).leads[M].lead];
    } finally { svc.dispose(); }
  };
  eq(await run({ open: true, shown: false }), [SUP, OBS],
    'a lead the host keeps open but no window has shown for 10 minutes gives its lead to a supervisor a window shows');
  eq(await run({ open: true, shown: true }), [SUP, SUP], 'one a window shows keeps it');
  eq(await run({ open: true }), [SUP, SUP], 'a window\'s row, open and with no `shown`, keeps it');
};
