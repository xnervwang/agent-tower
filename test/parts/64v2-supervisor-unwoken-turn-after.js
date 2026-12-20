// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose background work ended (src/supervisors/notices.js) and that ran a turn within UNWOKEN_GRACE_MS,
 * as when Agent Tower's own news of that work woke it: the lead is told neither that no turn has run since nor of that
 * turn, which the lead did not start with a message. One still in that turn when the grace ends is not told of either.
 * Without a turn meanwhile the lead is told the work's end went unseen once the grace has passed, and once only.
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
    const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: 1.8e12 - 1000 }), batchMs: 0,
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
    eq(before > 0, true, 'set up: the lead is told that the turn it started with a message ended with background work running');
    /* The work ends; Agent Tower's news of it wakes the conversation for a turn the lead did not start. */
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000);
    l.row.activity = 'working'; l.row.lastUserAt = l.now();
    await l.step(60000);
    l.row.activity = 'stopped'; l.row.endedAt = l.now() + 500; l.row.lastActiveAt = l.now() + 500;
    await l.step(3000); await l.step(3000); await l.step(61000); await l.step(5 * 61000);
    eq([l.count(), UNSEEN.test(l.told())], [before, false], 'a turn within the grace: the lead is told neither that no turn ran nor of that turn');
  }

  {
    const l = lead('sup-unwoken-in-turn');
    await toBackground(l);
    const before = l.count();
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000);
    /* Woken, it is still in its turn when the grace ends. */
    l.row.activity = 'working'; l.row.lastUserAt = l.now();
    await l.step(6 * 61000);
    eq([l.count(), UNSEEN.test(l.told())], [before, false], 'the lead hears nothing of a conversation still in a turn when the grace ends');
  }

  {
    const l = lead('sup-unwoken-still');
    await toBackground(l);
    const before = l.count();
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000); await l.step(61000);
    eq(l.count(), before, 'with no turn after its background work ended, the lead is not told within the grace');
    await l.step(4 * 61000); await l.step(3000);
    eq(UNSEEN.test(l.last()), true, 'and is told it has not seen how that work ended once the grace has passed');
    const told = l.count();
    /* The session table counts it running background work again for a moment, with no turn between. */
    l.row.activity = 'background'; await l.step(3000); await l.step(3000);
    l.row.activity = 'stopped'; await l.step(3000); await l.step(3000); await l.step(6 * 61000);
    eq(l.count(), told, 'with no turn since, the lead is not told of the same end again');
  }
};
