// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose background work ended while its lead's notices were held for GAP_MS (src/supervisors/notices.js),
 * and that ran a turn before the next notice went out, as when Agent Tower's own news of that work woke it: the lead is
 * told the turn ended, not that no turn has run since the work ended. One still in that turn when the notice goes out is
 * told of once the turn ends. Without a turn meanwhile it is still told the work's end went unseen.
 */
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000e1', SUP = '64000000-0000-4000-8000-0000000000e2';
const UNSEEN = /has not seen how that work ended/;

module.exports = async ({ eq, tmp, root }) => {
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  /* Notices of one managed conversation; `told()` is everything the lead got, `last()` the latest notice. */
  const lead = (name) => {
    let clock = 1.8e12;
    const dir = tmp(name);
    const sent = [];
    const row = { key: M, title: 'Night build', activity: 'working', running: true, open: true, lastActiveAt: clock, endedAt: 0 };
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
    const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: 1.8e12 - 1000 }),
      send: async (k, text) => { sent.push([k, text, clock]); return true; } });
    table.setManaged(SUP, [M], { [M]: 'Night build' }, { dir, title: 'Lead', now: clock });
    return {
      row, step: async (ms) => { clock += ms; await svc.pass(); }, now: () => clock,
      told: () => sent.filter(([k]) => k === SUP).map(([, t]) => t).join('\n'), count: () => sent.length, last: () => (sent.length ? sent[sent.length - 1][1] : ''),
    };
  };
  /* The turn ends with background work left running, and the lead is told: its notices are held for GAP_MS after that. */
  const toBackground = async (l) => {
    await l.step(0); await l.step(3000);
    l.row.activity = 'background'; l.row.endedAt = l.now() + 1000;
    await l.step(3000); await l.step(3000);
  };

  {
    const l = lead('sup-unwoken-turn-after');
    await toBackground(l);
    const before = l.count();
    eq(before > 0, true, 'set up: the lead is told the turn ended with background work running');
    /* The work ends; the passes count the conversation idle while the lead's notices are held. */
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000);
    eq(l.count(), before, 'set up: no notice goes out yet, the last one being less than a minute old');
    /* Agent Tower's news of the work wakes it for a turn the lead did not start. */
    l.row.activity = 'working'; l.row.lastUserAt = l.now();
    await l.step(3000);
    l.row.activity = 'stopped'; l.row.endedAt = l.now() + 500; l.row.lastActiveAt = l.now() + 500;
    await l.step(3000); await l.step(3000); await l.step(61000);
    eq([l.count() > before, UNSEEN.test(l.last()), /finished its turn/.test(l.last())], [true, false, true],
      'the lead\'s next notice says the conversation finished its turn, not that no turn has run since its background work ended');
  }

  {
    const l = lead('sup-unwoken-in-turn');
    await toBackground(l);
    const before = l.count();
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000);
    /* Woken, it is still in its turn when the held notice comes due. */
    l.row.activity = 'working'; l.row.lastUserAt = l.now();
    await l.step(61000);
    eq(UNSEEN.test(l.told()), false, 'a conversation in a turn when the held notice comes due is not said to have run none');
    l.row.activity = 'stopped'; l.row.endedAt = l.now() + 500; l.row.lastActiveAt = l.now() + 500;
    await l.step(3000); await l.step(3000); await l.step(61000);
    eq([l.count() > before, UNSEEN.test(l.told()), /finished its turn/.test(l.last())], [true, false, true], 'and once that turn ends the lead is told it finished its turn');
  }

  {
    const l = lead('sup-unwoken-still');
    await toBackground(l);
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000); await l.step(61000);
    eq(UNSEEN.test(l.last()), true, 'with no turn after its background work ended, the lead is still told it has not seen how that work ended');
  }
};
