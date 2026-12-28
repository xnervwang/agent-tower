// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row in a supervisor's own plan that waits on a managed conversation or names it is no reason to tell the supervisor
 * that the conversation finished a turn (src/supervisors/notices.js): only the first turn to end after the supervisor's
 * latest message reached it is reported; a later turn, such as one the end of its background work started, is not, and
 * the first turn after the next message is reported again. A question in the conversation's plan is known by its row,
 * so new words for it are not a new question.
 */
const fs = require('fs');
const path = require('path');

const A = 'abcdef12-0000-4000-8000-0000000000a1', SUP = '99999999-0000-4000-8000-0000000000c3';

module.exports = async ({ eq, tmp, root }) => {
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 1.9e12;
  const dir = tmp('waited-on');
  const supPlan = path.join(dir, `${SUP}.json`), plan = path.join(dir, `${A}.json`);
  fs.writeFileSync(supPlan, JSON.stringify({ nodes: [{ title: 'Wait for "Port the parser"', state: 'waiting', waitingOn: 'session', awaits: { session: A } },
    { title: `Check ${A.slice(0, 8)}`, state: 'doing' }] }));
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }] }));
  const row = { key: A, title: 'Port the parser', activity: 'stopped', running: true, open: true, plan, lastActiveAt: clock, endedAt: 0 };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true, plan: supPlan }, row];
  let by = '';
  const sent = [];
  /* With no batch (64zb-supervisor-notice-batch), so that each turn's end is told when it comes. */
  const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => by, batchMs: 0,
    send: async (k, text) => { sent.push(text); return true; } });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const turn = async () => {
    row.activity = 'working'; await step(3000);
    row.activity = 'stopped'; row.lastActiveAt = clock; row.endedAt = clock;
    await step(3000); await step(3000); await step(61000);
  };
  const turns = () => sent.filter((t) => /finished its turn/.test(t)).length;
  table.setManaged(SUP, [A], { [A]: 'Port the parser' }, { dir, title: 'Lead', now: clock });
  await step(0); await step(3000);
  await turn();
  eq(turns(), 0, 'a turn its supervisor\'s plan waits on is not reported while the supervisor has sent no message');
  by = { s: SUP, at: clock };
  await turn();
  eq(turns(), 1, 'the first turn to end after the supervisor\'s message reached it is reported');
  await turn();
  eq(turns(), 1, 'a later turn, such as one the end of its background work started, is not');
  by = { s: SUP, at: clock };
  await turn();
  eq(turns(), 2, 'the first turn after the next message is reported again');

  /* A question known by its row. */
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }, { title: 'Names', state: 'waiting', waitingOn: 'user', question: 'Keep the old names?' }] }));
  await step(61000);
  eq(sent.filter((t) => /has a question for the user/.test(t)).length, 1, 'set up: the lead is given the question');
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }, { title: 'Names', state: 'waiting', waitingOn: 'user', question: 'Keep the old token names?' }] }));
  await step(61000); await step(61000);
  eq([sent.filter((t) => /has a question for the user/.test(t)).length, sent.filter((t) => /no longer asks/.test(t)).length], [1, 0],
    'new words for the same row are not a new question, and do not withdraw the old one');
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port', state: 'doing' }, { title: 'Names', state: 'done' }] }));
  await step(61000);
  const withdrawn = () => sent.filter((t) => /no longer asks the user this question, which you were told of: "Keep the old names\?"/.test(t));
  eq(withdrawn().length, 0, 'once the row no longer asks, that alone sends no notice: it asks nothing of the lead or the user');
  by = { s: SUP, at: clock };
  await turn();
  eq([withdrawn().length, /finished its turn/.test(withdrawn()[0] || '')], [1, true],
    'the lead is told so in the next notice, with the question in the words it was first sent');
};
