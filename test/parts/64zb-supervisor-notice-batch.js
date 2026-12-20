// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How often a lead supervisor is woken by its notices (src/supervisors/notices.js, notice-batch.js). Changes that come
 * within ten minutes of a notice go out together in one notice once the ten minutes are over. A notice of changes that
 * ask nothing of anyone, such as rows a conversation closed, is not sent on its own: those changes come with the next
 * notice. A conversation that starts to wait for the user is told at once, with what was gathered.
 */
const fs = require('fs');
const path = require('path');

const A = '64000000-0000-4000-8000-0000000000f1', B = '64000000-0000-4000-8000-0000000000f2', SUP = '64000000-0000-4000-8000-0000000000f3';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 1.81e12;
  const dir = tmp('sup-batch');
  const planA = path.join(dir, `${A}.json`), planB = path.join(dir, `${B}.json`);
  const sent = [];
  const a = { key: A, title: 'Build', activity: 'stopped', running: true, open: true, plan: planA, lastActiveAt: clock };
  const b = { key: B, title: 'Docs', activity: 'stopped', running: true, open: true, plan: planB, lastActiveAt: clock };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, a, b];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const notices = () => sent.filter(([k]) => k === SUP).map(([, t]) => t);
  const minutes = async (n) => { for (let i = 0; i < n * 20; i++) await step(3000); };
  try {
    fs.writeFileSync(planA, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'doing' }] }));
    fs.writeFileSync(planB, JSON.stringify({ nodes: [{ title: 'Write it', state: 'doing' }] }));
    table.setManaged(SUP, [A, B], { [A]: 'Build', [B]: 'Docs' }, { dir, title: 'Lead', now: clock });
    await step(0);
    await step(5000);

    /* A waits for an approval: told at once. */
    a.activity = 'waiting'; a.waitingFor = { kind: 'permission', tool: 'Bash', input: 'make' };
    await step(3000); await step(3000);
    eq([notices().length, /Build/.test(notices()[0] || '')], [1, true], 'a conversation that starts to wait for the user is told at once');

    /* Within the next ten minutes A's background work ends with no turn to look at it, and B closes a row. */
    a.activity = 'stopped'; delete a.waitingFor;
    a.work = [{ key: 'job:1', running: false, why: 'claude -p worker "Lint" stopped before it finished' }];
    await minutes(6);
    fs.writeFileSync(planB, JSON.stringify({ nodes: [{ title: 'Write it', state: 'done', closed: Math.floor(clock / 1000) * 1000 }] }));
    b.activity = 'working'; await step(3000);
    b.activity = 'stopped'; b.lastActiveAt = clock; await step(3000); await step(3000);
    const before = notices().length;
    await minutes(3);
    const within = notices().length;
    await minutes(2);
    const after = notices().slice(1);
    eq([before, within, after.length], [1, 1, 1], 'what changes within ten minutes of a notice goes out together, in one notice, once the ten minutes are over');
    eq([/no turn has run since/.test(after[0] || ''), /Lint/.test(after[0] || ''), /closed a top-level row/.test(after[0] || '')], [true, true, true],
      'and that notice has every change gathered meanwhile, the closed row with them');

    /* Only a closed row: no notice of its own. */
    fs.writeFileSync(planA, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'done', closed: Math.floor(clock / 1000) * 1000 }] }));
    a.activity = 'working'; await step(3000);
    a.activity = 'stopped'; a.lastActiveAt = clock; await step(3000);
    await minutes(15);
    eq(notices().length, 2, 'a notice of nothing but a closed row is not sent: it asks nothing of the supervisor or the user');
    /* The next wait brings it along at once. */
    b.activity = 'waiting'; b.waitingFor = { kind: 'question', text: 'Which branch?' };
    await step(3000); await step(3000);
    const last = notices()[2] || '';
    eq([notices().length, /Docs/.test(last), /Which branch/.test(last), /Ship it/.test(last)], [3, true, true, true],
      'a conversation that starts to wait is told at once, and the closed row kept back comes with it');
  } finally { svc.dispose(); }
};
