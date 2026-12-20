// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two notices a lead supervisor gets (src/supervisors/notices.js). The first lists the top-level rows a conversation
 * closed, whoever started the turn; they are looked for once the conversation has stopped, each row is named one time,
 * and since they ask nothing of the lead they come with its next notice rather than on their own. The second
 * names a claude --bg session or claude -p worker the conversation started that ended without finishing, as its row's
 * `work` says. It names each one time, in the line saying its background work ended and no turn ran since, and only
 * after UNWOKEN_GRACE_MS has passed with no turn of its own.
 */
const fs = require('fs');
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000e1', SUP = '64000000-0000-4000-8000-0000000000e2';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 1.8e12;
  const dir = tmp('sup-closed');
  const planFile = path.join(dir, `${M}.json`);
  const sent = [];
  /* What came last before a time: the turns of the conversation, each { at, why }. */
  const turns = [];
  const row = { key: M, title: 'Night build', activity: 'stopped', running: true, open: true, plan: planFile, lastActiveAt: clock };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
  /* With no batch (64zb-supervisor-notice-batch), so that the end of the background work is told when it is due. */
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, noticeBatchMs: 0,
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true,
    latestOf: (k, before) => { let m = null; for (const t of turns) if (k === M && t.at <= before) m = t; return m; } });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const notices = () => sent.filter(([k]) => k === SUP).map(([, t]) => t);
  /* A wait for the user, which is told at once, then the stop after it. */
  const waits = async () => {
    row.activity = 'waiting'; row.waitingFor = { kind: 'permission', tool: 'Bash' }; await step(3000); await step(3000);
    row.activity = 'stopped'; delete row.waitingFor; await step(3000); await step(61000);
  };
  try {
    fs.writeFileSync(planFile, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'doing' }, { title: 'Docs', state: 'todo' }] }));
    table.setManaged(SUP, [M], { [M]: 'Night build' }, { dir, title: 'Lead', now: clock });
    await step(0);
    await step(5000);
    /* A turn a task notification started closes row 1; one the user started closes row 2. */
    turns.push({ at: clock + 1000, why: 'it is a task notification' });
    row.activity = 'working'; await step(3000);
    const shipped = Math.floor((clock + 1000) / 1000) * 1000;
    fs.writeFileSync(planFile, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'done', closed: shipped }, { title: 'Docs', state: 'todo' }] }));
    row.activity = 'stopped'; await step(3000); await step(3000); await step(61000);
    eq(notices().filter((t) => /closed a top-level row/.test(t)).length, 0, 'a closed row alone sends no notice');
    await waits();
    const closed = notices().filter((t) => /closed a top-level row/.test(t));
    eq([closed.length, /1 "Ship it" \(done\)/.test(closed[0] || ''), /permission prompt for Bash/.test(closed[0] || '')], [1, true, true],
      'a row closed in a turn a task notification started is told to the lead with its next notice, here the wait that followed');
    turns.push({ at: clock + 1000, why: '' });
    row.activity = 'working'; await step(3000);
    fs.writeFileSync(planFile, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'done', closed: shipped },
      { title: 'Docs', state: 'done', closed: Math.floor((clock + 1000) / 1000) * 1000 }] }));
    row.activity = 'stopped'; await step(3000); await step(3000); await step(61000);
    await waits();
    const again = notices().filter((t) => /closed a top-level row/.test(t));
    eq([again.length, /2 "Docs" \(done\)/.test(again[1] || ''), /Ship it/.test(again[1] || '')], [2, true, false],
      'a row closed in a turn the user started is told too, and no row is told twice');

    row.work = [{ key: 'job:7', running: false, why: 'claude --bg session "Rebuild" stopped before it finished' }];
    await step(61000); await step(61000);
    const of = () => notices().filter((t) => /no turn has run since[^\n]*Of that work, its claude --bg session "Rebuild" stopped before it finished/.test(t));
    eq(of().length, 0, 'a claude --bg session that ended without finishing is not told while the conversation may still start a turn to look at it');
    await step(4 * 61000); await step(61000);
    eq(of().length, 1, 'and is told to the lead a single time once the grace has passed, as background work that ended with no turn since');
  } finally { svc.dispose(); }
};
