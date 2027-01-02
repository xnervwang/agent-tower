// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How often a lead supervisor is woken by its notices (src/supervisors/notices.js, notice-batch.js). Changes that come
 * within a batch's length of a notice go out together in one notice once that length is over; the first change after a
 * quiet batch's length goes out at once. Rows a conversation closed go out by that rule too, on their own when nothing
 * else changed. A notice of nothing but questions no longer asked is not sent: those come with the next notice. A
 * conversation that starts to wait for the user is told at once, with what was gathered. A batch's length is the one a window wrote beside the table
 * (agentTower.supervisors.noticeBatchMinutes), ten minutes while none is written, read again once it changes; 0 sends
 * each change at the next pass.
 */
const fs = require('fs');
const path = require('path');

const A = '64000000-0000-4000-8000-0000000000f1', B = '64000000-0000-4000-8000-0000000000f2', SUP = '64000000-0000-4000-8000-0000000000f3';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const noticeBatch = require(path.join(root, 'src', 'supervisors', 'notice-batch.js'));

  /* ── When a notice goes out ── */
  {
    const { due } = noticeBatch, M = 60000;
    eq([due([{ what: 'done' }], { at: 15 * M, reachedAt: 10 * M, batchMs: 10 * M }), due([{ what: 'done' }], { at: 20 * M, reachedAt: 10 * M, batchMs: 10 * M })],
      [false, true], 'a change that waits for a batch goes out once a batch\'s length has passed since the last notice that reached the supervisor');
    eq(due([{ what: 'done' }], { at: 1.81e12, reachedAt: 0 }), true, 'and at once when no notice reached it before');
    eq([due([{ what: 'waiting' }], { at: 11 * M, reachedAt: 10 * M }), due([{ what: 'question' }, { what: 'done' }], { at: 11 * M, reachedAt: 10 * M })], [true, true],
      'a conversation that starts to wait for the user, or a new question for the user, goes out at once and takes the gathered changes along');
    eq([due([{ what: 'closed' }], { at: 15 * M, reachedAt: 10 * M, batchMs: 10 * M }), due([{ what: 'closed' }], { at: 20 * M, reachedAt: 10 * M, batchMs: 10 * M }),
      due([{ what: 'closed' }, { what: 'answered' }], { at: 99 * M, reachedAt: 0 })], [false, true, true],
    'closed rows go out by the batch rule like the other changes, on their own too');
    eq([due([{ what: 'answered' }], { at: 99 * M, reachedAt: 0 }), due([{ what: 'answered' }, { what: 'waiting' }], { at: 11 * M, reachedAt: 10 * M })], [false, true],
      'withdrawn questions never go out on their own, only with another notice');
    eq(due([{ what: 'unwoken' }], { at: 11 * M, reachedAt: 10 * M, batchMs: 0 }), true, 'with a length of 0 a change goes out at once');
    eq([-1, 61, 2.5, '5', null, 0, 60, 7].map(noticeBatch.minutesOf), [10, 10, 10, 10, 10, 0, 60, 7], 'the setting counts as whole minutes from 0 to 60, and as 10 otherwise');
    const d = tmp('sup-batch-file');
    eq(noticeBatch.batchOf({}, d), noticeBatch.BATCH_MS, 'with no length written beside the table a batch is ten minutes long');
    eq([noticeBatch.write(d, 3), noticeBatch.write(d, 3), noticeBatch.batchOf({}, d), noticeBatch.batchOf({ batchMs: 0 }, d)], [true, false, 3 * M, 0],
      'the length a window wrote is read, written again only when it changes, and a test\'s own length comes first');
    eq([noticeBatch.write(d, 99), JSON.parse(fs.readFileSync(path.join(d, noticeBatch.FILE), 'utf8')).minutes], [true, 10], 'a value out of range is written as the default');
  }

  /* ── The setting itself ── */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const p = pkg.contributes.configuration.properties['agentTower.supervisors.noticeBatchMinutes'] || {};
    const key = String(p.markdownDescription || '').replace(/^%|%$/g, '');
    const en = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'));
    const zh = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.zh-cn.json'), 'utf8'));
    eq([p.type, p.default, p.minimum, p.maximum, p.scope], ['integer', noticeBatch.DEFAULT_MINUTES, 0, noticeBatch.MAX_MINUTES, 'application'],
      'agentTower.supervisors.noticeBatchMinutes is a whole number of minutes, 10 by default, 0 to 60, set for every window alike');
    eq([!!en[key], !!zh[key]], [true, true], 'and its description is in English and in Chinese');
  }

  /* ── A supervisor's notices ── */
  let clock = 1.81e12;
  const dir = tmp('sup-batch');
  const planA = path.join(dir, `${A}.json`), planB = path.join(dir, `${B}.json`);
  const sent = [];
  const a = { key: A, title: 'Build', activity: 'stopped', running: true, open: true, plan: planA, lastActiveAt: clock };
  const b = { key: B, title: 'Docs', activity: 'stopped', running: true, open: true, plan: planB, lastActiveAt: clock };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, a, b];
  /* The refusal records of the message limit between A and B (src/messages.js limitNotices), a change with no grace of
     its own before it counts. */
  let refusals = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, limits: () => refusals,
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const notices = () => sent.filter(([k]) => k === SUP).map(([, t]) => t);
  const minutes = async (n) => { for (let i = 0; i < n * 20; i++) await step(3000); };
  const refuse = () => { refusals = [{ id: [A, B].sort().join(' '), a: A, b: B, at: clock, n: 30, until: clock + 600000, from: A, titles: { [A]: 'Build', [B]: 'Docs' } }]; };
  const LIMIT = /have sent each other 30 messages/;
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
    eq([/has run no turn since/.test(after[0] || ''), /Lint/.test(after[0] || ''), /closed a top-level row/.test(after[0] || '')], [true, true, true],
      'and that notice has every change gathered meanwhile, the closed row with them');

    /* Only a closed row: it waits for the rest of the ten minutes, then goes out on its own. */
    fs.writeFileSync(planA, JSON.stringify({ nodes: [{ title: 'Ship it', state: 'done', closed: Math.floor(clock / 1000) * 1000 }] }));
    a.activity = 'working'; await step(3000);
    a.activity = 'stopped'; a.lastActiveAt = clock; await step(3000);
    await minutes(5);
    const early = notices().length;
    await minutes(10);
    const third = notices()[2] || '';
    eq([early, notices().length, /closed a top-level row/.test(third), /Ship it/.test(third)], [2, 3, true, true],
      'a notice of nothing but a closed row goes out once ten minutes have passed since the last notice, as the other changes do');

    /* After more than ten quiet minutes, A and B reach their message limit: told at once, without the row told before. */
    await minutes(5);
    refuse(); await step(3000);
    const quiet = notices()[3] || '';
    eq([notices().length, LIMIT.test(quiet), /Ship it/.test(quiet)], [4, true, false],
      'the first change after ten quiet minutes goes out at once, and a closed row already told is not told again');

    /* Two minutes later a new refusal waits for the rest of the ten minutes. */
    await minutes(2);
    refuse(); await step(3000);
    await minutes(6);
    const held = notices().length;
    await minutes(3);
    eq([held, notices().length, LIMIT.test(notices()[4] || '')], [4, 5, true], 'a change within ten minutes of that notice waits until the ten minutes are over');

    /* A new refusal is held; a minute later B waits for an answer, which takes it along at once. */
    await minutes(1);
    refuse(); await step(3000);
    await minutes(1);
    b.activity = 'waiting'; b.waitingFor = { kind: 'question', text: 'Which branch?' };
    await step(3000); await step(3000);
    const sixth = notices()[5] || '';
    eq([notices().length, /Docs/.test(sixth), /Which branch/.test(sixth), LIMIT.test(sixth)], [6, true, true, true],
      'a conversation that starts to wait is told at once, and the change held before it goes in the same notice');
    await minutes(12);
    eq(notices().length, 6, 'and that change does not come again when the ten minutes are over');

    /* A window writes a length of 2 minutes beside the table, then 0. */
    b.activity = 'stopped'; delete b.waitingFor;
    await minutes(1);
    noticeBatch.write(dir, 2);
    refuse(); await step(3000);
    const seventh = notices().length;
    await minutes(0.5);
    refuse(); await step(3000);
    await minutes(1);
    const short = notices().length;
    await minutes(1);
    eq([seventh, short, notices().length, LIMIT.test(notices()[7] || '')], [7, 7, 8, true],
      'a batch is as long as the minutes a window wrote beside the table, read again once they change');
    noticeBatch.write(dir, 0);
    await minutes(2);
    refuse(); await step(3000);
    const ninth = notices().length;
    await minutes(1);
    refuse(); await step(3000);
    eq([ninth, notices().length], [9, 10], 'with 0 written there, each change goes out at the next pass, a minute apart at the most often');
  } finally { svc.dispose(); }
};
