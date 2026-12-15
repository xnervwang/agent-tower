// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which supervisor leads, by whether the lead is open (src/supervisors/service.js): a conversation whose agent goes on
 * in the conversation host counts as open though no window shows it (src/host.js openAnywhere; the host's session
 * table and a window's both give it `open`), so a lead whose tab was closed keeps its leads while its agent lives; one
 * that is not open any more gives them up after 10 minutes to a supervisor that is, and one archived gives them up at
 * once, open or not, as in Claude Code Plus.
 */
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000a1';
const SUP = '64000000-0000-4000-8000-0000000000b1', OBS = '64000000-0000-4000-8000-0000000000c1';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const sent = [];
  let intro = '';
  const run = async (supRow, minutes = 11, later = null) => {
    let clock = 1e12;
    sent.length = 0;
    const dir = tmp('sup-liveness');
    const rows = [Object.assign({ key: SUP, title: 'Day', activity: 'stopped', running: true }, supRow),
      { key: OBS, title: 'Night', activity: 'stopped', running: true, open: true, shown: true },
      { key: M, title: 'Build', activity: 'stopped', running: true, open: true, shown: true }];
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true,
      deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    try {
      table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Day', now: clock });
      await svc.pass();
      table.setManaged(OBS, [M], { [M]: 'Build' }, { dir, title: 'Night', now: clock + 1 });
      await svc.pass();
      const first = table.state(dir).leads[M].lead;
      if (later) Object.assign(rows[0], later);
      clock += minutes * 60000;
      await svc.pass();
      intro = table.state(dir).leads[M].intro || '';
      return [first, table.state(dir).leads[M].lead];
    } finally { svc.dispose(); }
  };
  eq(await run({ open: true, shown: false }), [SUP, SUP], 'a lead whose tab is closed but whose agent goes on in the conversation host keeps its lead');
  eq(await run({ open: false, shown: false }), [SUP, OBS], 'one that is not open any more gives it up after 10 minutes to a supervisor that is');
  eq(await run({ open: false, shown: false }, 9), [SUP, SUP], 'but not before');
  eq(await run({ open: true, shown: true }, 0.1, { archived: true }), [SUP, OBS], 'an archived lead gives it up at once, though it is still open');
  const relay = require(path.join(root, 'src', 'supervisors', 'relay.js'));
  eq([intro, relay.introWhy(intro)], ['archived', 'was archived'], 'and the new lead\'s first message to it says the lead before was archived');
};
