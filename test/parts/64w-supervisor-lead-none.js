// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation left with no lead because its supervisors were gone (src/supervisors/leads.js plan, why "none"), as
 * Claude Code Plus keeps it: a place that has just started, which counts a supervisor it has not seen yet as not gone,
 * does not hand it to one that is not alive; an open supervisor that ticks it then leads it.
 */
const path = require('path');

const B = '64eeeeee-0000-4000-8000-0000000000b0', M = '64eeeeee-0000-4000-8000-0000000000d0';
const X = '64eeeeee-0000-4000-8000-000000000001', Y = '64eeeeee-0000-4000-8000-000000000002';

module.exports = async ({ eq, root }) => {
  const leads = require(path.join(root, 'src', 'supervisors', 'leads.js'));
  const t0 = 1e12;
  const sup = (manages, since) => ({ manages, since, names: {}, paths: {}, at: t0 });
  /* B, closed, has X with no lead; a new conversation Y it manages has no entry yet. */
  const table = { [B]: sup([X, Y], { [X]: t0, [Y]: t0 }) };
  const was = { [X]: { lead: '', term: 3, at: t0 + 5, why: 'none', was: B } };
  const fresh = { now: t0 + 10, gone: () => false, alive: (s) => s === M };
  const p1 = leads.plan(table, was, fresh);
  eq([p1.next[X].lead, p1.changes.some((c) => c.key === X)], ['', false],
    'a place that has just started leaves a conversation with no lead while its only supervisor is not alive');
  eq(p1.next[Y].lead, B, 'a conversation with no entry yet still gets the supervisor that manages it, alive or not');

  /* M, open, ticks X. */
  table[M] = sup([X], { [X]: t0 + 20 });
  const p2 = leads.plan(table, p1.next, fresh);
  eq([p2.next[X].lead, p2.next[X].why], [M, 'first'], 'an open supervisor that ticks it then leads it, though another managed it first');

  /* Once B is alive again, it leads X again by being first. */
  const back = leads.plan({ [B]: table[B] }, p1.next, { now: t0 + 30, gone: () => false, alive: () => true });
  eq(back.next[X].lead, B, 'a supervisor that is alive again takes up a conversation it was left with no lead');
};
