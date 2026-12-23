// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisor notices read a managed conversation's plan file only when it changed (src/supervisors/notices.js): a
 * pass over a plan whose inode, size and modification time are as the last pass saw them reads nothing, the rows a
 * stopped conversation closed and its questions come from one read of the file, a plan written anew is read at the
 * next pass, and a file no conversation in the list names any more is let go, so it is read again when one names it.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64f00000-0000-4000-8000-0000000000f1', M = '64f00000-0000-4000-8000-0000000000f2';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const box = { clock: 2.2e12 };
  const dir = tmp('sup-plan-cache');
  const plan = path.join(dir, `${M}.json`);
  const write = (nodes) => { const t = plan + '.tmp'; fs.writeFileSync(t, JSON.stringify({ nodes })); fs.renameSync(t, plan); };
  write([{ title: 'Port the lexer', state: 'doing' }]);
  const managed = { key: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: box.clock - 60000 };
  let rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, managed];
  const sent = [];
  const svc = service.create({ dir, pid: process.pid, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP,
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; },
    confirm: async () => true });
  const real = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function (file, ...rest) { if (file === plan) reads += 1; return real.call(this, file, ...rest); };
  const readsIn = async () => { const was = reads; box.clock += 61000; await svc.pass(); return reads - was; };
  try {
    table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: box.clock });
    eq(await readsIn(), 1, 'the first pass reads the plan once, for its rows and for what it closed');
    eq(await readsIn(), 0, 'a pass over the same plan reads nothing');
    write([{ title: 'Port the lexer', state: 'done', closed: new Date(box.clock).toISOString() },
      { title: 'Ship it', state: 'waiting', waitingOn: 'user', question: 'Ship the lexer now?' }]);
    eq(await readsIn(), 1, 'a plan written anew is read once at the next pass, for both its closed row and its question');
    eq(sent.some(([k, t]) => k === SUP && t.includes('Ship the lexer now?')), true, 'and the question in the new plan is told');
    eq(await readsIn(), 0, 'and not read again while it stays the same');
    rows = [rows[0]];
    await readsIn();
    rows = [rows[0], managed];
    eq(await readsIn() >= 1, true, 'a plan let go when its conversation left the list is read again when it comes back');
  } finally {
    fs.readFileSync = real;
    svc.dispose();
  }
};
