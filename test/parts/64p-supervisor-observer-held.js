// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor that only observes a conversation is not given its questions, which go to its lead; when it is told of
 * the conversation for another reason, as when a turn ends that a message of its own started (one it sent while it led
 * the conversation, known here from the record of its arrival), the notice says which of them its lead was given
 * (src/supervisors/notices.js). A plan row of the observer's waiting on the conversation is no reason to tell it.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64eeeeee-0000-4000-8000-000000000101', OBS = '64eeeeee-0000-4000-8000-000000000102', M = '64eeeeee-0000-4000-8000-000000000103';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 2.3e12;
  const dir = tmp('sup-observer-held');
  const plan = path.join(dir, `${M}.json`), obsPlan = path.join(dir, `${OBS}.json`);
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
  fs.writeFileSync(obsPlan, JSON.stringify({ nodes: [{ title: 'Wait for the lexer port', state: 'waiting', waitingOn: 'session', awaits: { session: M } }] }));
  const rows = [{ key: SUP, title: 'Day', activity: 'stopped', running: true, open: true },
    { key: OBS, title: 'Night', activity: 'stopped', running: true, open: true, plan: obsPlan },
    { key: M, title: 'Lexer', activity: 'working', running: true, open: true, plan, lastActiveAt: clock }];
  const sent = [];
  let arrived = null;
  const svc = service.create({ dir, pid: process.pid, noticeBatchMs: 0, now: () => clock, sessions: () => rows, actsFor: () => true,
    arrivedFrom: (k) => (k === M ? arrived : null),
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  try {
    table.setManaged(SUP, [M], { [M]: 'Lexer' }, { dir, title: 'Day', now: clock });
    await step(1000);
    table.setManaged(OBS, [M], { [M]: 'Lexer' }, { dir, title: 'Night', now: clock });
    await step(1000);
    eq(table.state(dir).leads[M].lead, SUP, 'the first supervisor leads it');
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' },
      { title: 'Keep the old tokens?', state: 'waiting', waitingOn: 'user', question: 'Keep the old token names?' }] }));
    await step(61000);
    await step(3000);
    eq(sent.some(([k, t]) => k === SUP && /Question for the user: Keep the old token names\?/.test(t)), true, 'its lead is given the question');
    rows[2].activity = 'stopped';
    rows[2].lastActiveAt = clock;
    await step(61000);
    await step(3000);
    await step(61000);
    eq(sent.some(([k, t]) => k === OBS && /finished its turn/.test(t)), false, 'the observer is not told of a turn its plan waits on');
    rows[2].activity = 'working';
    arrived = { s: OBS, at: clock };
    await step(3000);
    rows[2].activity = 'stopped';
    rows[2].lastActiveAt = clock;
    await step(3000);
    await step(3000);
    await step(61000);
    const toObs = sent.filter(([k]) => k === OBS).map(([, t]) => t);
    eq(toObs.some((t) => /finished its turn/.test(t)), true, 'the observer is told of the turn its own message started');
    eq(toObs.some((t) => /Already given to the supervisor "Day" \(64eeeeee-0000-4000-8000-000000000101\), which asks the user: Keep the old token names\?/.test(t)), true,
      'and that the question went to its lead');
    eq(toObs.some((t) => /Question for the user:/.test(t)), false, 'without being given the question itself');
  } finally { svc.dispose(); }
};
