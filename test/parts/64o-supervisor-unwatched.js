// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation is idle with a plan row waiting on something outside it and nothing of its own
 * to wake it (src/supervisors/notices.js), for every managed conversation: from the core,
 * for one no chat page shows, whose page would check it itself (chat/src/host/unwatched.js). Idle 30 minutes, then
 * again at 1, 2 and 4 hours after the first notice, the fourth one the last; none while background work runs, while an
 * alarm will wake it, while a chat page shows it, or while its engine does not say what background work it runs.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const SUP = '64eeeeee-0000-4000-8000-0000000000f1', M = '64eeeeee-0000-4000-8000-0000000000f2';

module.exports = async ({ eq, tmp, root, wait }) => {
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
    const svc = service.create({ dir, pid: process.pid, noticeBatchMs: 0, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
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
  'it names the conversation, how long it has been idle and what its row waits on');
  const all = await run({}, [[31, 1], [30, 1], [31, 1], [60, 1], [120, 1], [240, 1]]);
  eq(all.counts, [1, 1, 2, 3, 4, 4], 'told again 1, 2 and 4 hours after the first notice, then no more');
  eq([/still waits on the build with nothing of its own running for it; you were told 1 hour ago\./.test(all.texts[1] || ''), /This is the last notice about this row\./.test(all.texts[3] || '')], [true, true],
    'a reminder says when it was first told, and the fourth says it is the last');
  eq([(await run({ work: [{ key: 'b1', running: true }] })).counts, (await run({ alarm: true })).counts, (await run({ here: true })).counts, (await run({ shown: true })).counts,
    (await run({ work: undefined })).counts],
  [[0], [0], [0], [0], [0]], 'none while its background work runs, while an alarm will wake it, while a chat page shows it, or when its engine does not report its background work');
  eq((await run({}, [[31, 1]], [{ title: 'Ask the user', state: 'waiting', waitingOn: 'user' }])).counts, [0], 'a row waiting on the user is not one of these');

  /* ── Its background work, from its source to the supervisors ── */
  const L = require(path.join(root, 'src', 'session-list.js'));
  const work = [{ key: 'bg-1', running: true }, { key: 'job-2', running: false, why: 'claude -p job "tests" ended without finishing' },
    { key: '', running: true }, { key: 'x', running: 'yes' }, { key: 'job-3', running: true, why: 'not kept on one that runs' }];
  eq([L.sessionOf({ sessionId: 'a1', title: 'T', work }).work, 'work' in L.sessionOf({ sessionId: 'a1', title: 'T' })],
    [[{ key: 'bg-1', running: true }, { key: 'job-2', running: false, why: 'claude -p job "tests" ended without finishing' }, { key: 'job-3', running: true }], false],
    'a conversation\'s background work is kept as its source lists it, and is not there when the source lists none');
  {
    let made = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.supervisors.noticeBatchMinutes': 0 },
      views: (host, o) => { made = require(path.join(root, 'src', 'views.js')).create(host, o); return made; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const rows = () => [{ sessionId: 'Conv0001', title: 'Build', cwd: '/w', running: true, activity: 'stopped', lastActiveAt: 1000, work: work.slice(0, 1) }];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows', 'sessions'],
      listConversations: async () => rows(), listSessions: async () => ({ sessions: rows(), cursor: null }), onDidChangeSessions: () => ({ dispose() {} }),
      shows: () => false, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const svc = () => made && made._parts.supervisors().service();
    for (let i = 0; i < 250 && !(svc() && svc().sessions().length && svc().sessions()[0].work); i++) await wait(20);
    eq(svc().sessions().map((c) => c.work), [[{ key: 'bg-1', running: true }]], 'and reaches the session table the supervisors in a window read');
    listen.dispose();
    b.close();
  }
};
