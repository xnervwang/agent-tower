// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation is idle with a plan row waiting on something outside it and nothing of its own
 * to wake it (src/supervisors/notices.js), as Claude Code Plus gives it for every managed conversation: from the core,
 * for one no chat page shows, whose page would check it itself (chat/src/host/unwatched.js). Idle 30 minutes, then
 * again at 1, 2 and 4 hours after the first notice, the fourth one the last; none while background work runs, while an
 * alarm will wake it, while a chat page shows it, or while its engine does not say what background work it runs.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64eeeeee-0000-4000-8000-0000000000f1', M = '64eeeeee-0000-4000-8000-0000000000f2';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const MIN = 60000;
  const run = async (extra = {}, steps = [[31, 1]], nodes = [{ title: 'Wait for the nightly build', state: 'waiting', waitingOn: 'build', note: 'build 42' }]) => {
    let clock = 2.2e12;
    const dir = tmp('sup-unwatched');
    const plan = path.join(dir, `${M}.json`);
    fs.writeFileSync(plan, JSON.stringify({ nodes }));
    const row = Object.assign({ key: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: clock - MIN, work: [] }, extra);
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
    const sent = [];
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
      deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    const counts = [];
    try {
      table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: clock });
      await svc.pass(); clock += 61000; await svc.pass();
      for (const [minutes, passes] of steps) {
        clock += minutes * MIN;
        for (let i = 0; i < passes; i++) { await svc.pass(); clock += 61000; await svc.pass(); }
        counts.push(sent.filter(([k, t]) => k === SUP && /row 1/.test(t)).length);
      }
      return { counts, texts: sent.filter(([k, t]) => k === SUP && /row 1/.test(t)).map(([, t]) => t) };
    } finally { svc.dispose(); }
  };
  const once = await run();
  eq(once.counts, [1], 'idle 30 minutes with a row waiting on the build and nothing to wake it, its lead is told');
  eq([/- "Build" \(64eeeeee-0000-4000-8000-0000000000f2\) has been idle for \d+ minutes, since \d\d:\d\d UTC, and row 1 of its plan, "Wait for the nightly build", waits on the build: "build 42"\. It runs no background command/.test(once.texts[0] || ''),
    /For each of these: if a command can tell when the wait is over/.test(once.texts[0] || '')], [true, true],
  'in Claude Code Plus\'s words, with what to do about it');
  const all = await run({}, [[31, 1], [30, 1], [31, 1], [60, 1], [120, 1], [240, 1]]);
  eq(all.counts, [1, 1, 2, 3, 4, 4], 'told again 1, 2 and 4 hours after the first notice, then no more');
  eq([/still waits on the build with nothing of its own running for it; you were told 1 hour ago\./.test(all.texts[1] || ''), /This is the last notice about this row\./.test(all.texts[3] || '')], [true, true],
    'a reminder says when it was first told, and the fourth says it is the last');
  eq([(await run({ work: [{ key: 'b1', running: true }] })).counts, (await run({ alarm: true })).counts, (await run({ here: true })).counts, (await run({ shown: true })).counts,
    (await run({ work: undefined })).counts],
  [[0], [0], [0], [0], [0]], 'none while its background work runs, while an alarm will wake it, while a chat page shows it, or when its engine does not report its background work');
  eq((await run({}, [[31, 1]], [{ title: 'Ask the user', state: 'waiting', waitingOn: 'user' }])).counts, [0], 'a row waiting on the user is not one of these');
};
