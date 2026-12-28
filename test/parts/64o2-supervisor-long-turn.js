// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a managed conversation has been working in one turn for a long time while its plan stays the same
 * (src/supervisors/notices.js `long`), to its lead: once the turn has worked 30 minutes with its plan's rows, their
 * states and its status as they were, then again at 1, 2 and 4 hours after the first notice while the same turn works
 * on with the plan unchanged, the fourth one the last. A change of the plan starts the count again from that change; a
 * new modification time with the same plan does not. The schedule ends with the turn, and a wait for the user ends the
 * stretch of work. It goes out by the batch rule, and one held for the batch is dropped once the turn has ended. What
 * the lead was told is kept where a restart reads it again and where windows of older builds, which write back only
 * the record's fields they know, keep it. None for a conversation with no plan.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64e2eeee-0000-4000-8000-0000000000f1', M = '64e2eeee-0000-4000-8000-0000000000f2', N = '64e2eeee-0000-4000-8000-0000000000f3';
const MIN = 60000;
const LONG = /has been working for \d+ minutes in one turn|is still working in the same turn/;
const NODES = [{ title: 'Port the parser', state: 'doing' }, { title: 'Run the tests', state: 'todo' }];
const clockOf = (ms) => new Date(ms).toISOString().slice(11, 16) + ' UTC';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));

  /* A lead (SUP) of M and, with `others`, of N; M stopped at the first passes, so that the turn it starts next is seen
     to start. `batch` is the length of a batch; 0 sends each change at the next pass. */
  const setup = async ({ batch = 0, planned = true, workingFirst = false } = {}) => {
    const box = { clock: 2.3e12 };
    const dir = tmp('sup-long-turn');
    const plan = path.join(dir, `${M}.json`);
    /* Written to another file and moved into place, as a plan is written. */
    const write = (nodes = NODES, status = { doing: 'Port the parser' }) => { fs.writeFileSync(plan + '.tmp', JSON.stringify({ nodes, brief: { status } })); fs.renameSync(plan + '.tmp', plan); };
    if (planned) write();
    const row = { key: M, title: 'Build', activity: workingFirst ? 'working' : 'stopped', running: true, open: true, plan, lastActiveAt: box.clock - MIN };
    const other = { key: N, title: 'Docs', activity: 'stopped', running: true, open: true, plan: path.join(dir, `${N}.json`), lastActiveAt: box.clock - MIN };
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row, other];
    const sent = [];
    const make = () => service.create({ dir, pid: process.pid, now: () => box.clock, sessions: () => rows, actsFor: (k) => k === SUP, noticeBatchMs: batch,
      deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    let svc = make();
    table.setManaged(SUP, [M, N], { [M]: 'Build', [N]: 'Docs' }, { dir, title: 'Lead', now: box.clock });
    const pass = async (ms = 0) => { box.clock += ms; await svc.pass(); };
    await pass(0); await pass(61000);
    const s = {
      box, dir, plan, row, other, write, pass,
      /* The time moves on `minutes`, with a pass then and one a minute later. */
      after: async (minutes) => { await pass(minutes * MIN); await pass(61000); },
      longs: () => sent.filter(([k, t]) => k === SUP && LONG.test(t)).map(([, t]) => t),
      texts: () => sent.filter(([k]) => k === SUP).map(([, t]) => t),
      restart: () => { svc.dispose(); svc = make(); },
      dispose: () => svc.dispose(),
    };
    return s;
  };
  /* M starts a turn: seen working at the next pass; returns when. */
  const start = async (s) => { s.row.activity = 'working'; await s.pass(3000); return s.box.clock; };
  const stop = async (s) => { s.row.activity = 'stopped'; s.row.lastActiveAt = s.box.clock; await s.pass(3000); await s.pass(3000); };

  /* ── When it is told, and again ── */
  {
    const s = await setup();
    try {
      const from = await start(s);
      await s.after(28);
      const early = s.longs().length;
      await s.after(2);
      const first = s.longs()[0] || '';
      eq([early, s.longs().length], [0, 1], 'a turn that has worked 30 minutes with its plan unchanged is told to the lead, and not before');
      eq([new RegExp(`- "Build" \\(${M}\\) has been working for 3[12] minutes in one turn, since ${clockOf(from)}, and its plan has not changed since ${clockOf(from)}`).test(first),
        /Look at its latest reply to see whether it is stuck\./.test(first), /Now: working; doing: Port the parser/.test(first)], [true, true, true],
      'it names the conversation, since when its turn has run, since when its plan is the same, and what the lead might do');
    } finally { s.dispose(); }
  }
  {
    const s = await setup();
    try {
      await start(s);
      const counts = [];
      for (const m of [31, 30, 31, 60, 120, 240]) { await s.after(m); counts.push(s.longs().length); }
      const all = s.longs();
      eq(counts, [1, 1, 2, 3, 4, 4], 'told again 1, 2 and 4 hours after the first notice while the same turn works with the plan unchanged, then no more');
      eq([/is still working in the same turn, since \d\d:\d\d UTC, and its plan still has not changed since \d\d:\d\d UTC; you were told 1 hour ago\./.test(all[1] || ''),
        /you were told 2 hours ago\./.test(all[2] || ''), /you were told 4 hours ago\. This is the last notice about this turn\./.test(all[3] || ''),
        all.slice(0, 3).some((t) => /This is the last notice/.test(t))], [true, true, true, false],
      'a reminder says when the lead was first told, and the fourth says it is the last');
    } finally { s.dispose(); }
  }

  /* ── What counts as a change of the plan ── */
  {
    const s = await setup();
    try {
      await start(s);
      await s.after(20);
      s.write([{ title: 'Port the parser', state: 'done' }, { title: 'Run the tests', state: 'doing' }]);
      await s.pass(0);
      const changed = s.box.clock;
      await s.after(20);
      const before = s.longs().length;
      await s.after(11);
      eq([before, s.longs().length, new RegExp(`its plan has not changed since ${clockOf(changed)}`).test(s.longs()[0] || '')], [0, 1, true],
        'a row moving to another state starts the count again from that change');
    } finally { s.dispose(); }
  }
  {
    const s = await setup();
    try {
      await start(s);
      await s.after(20);
      s.write(NODES, { doing: 'Port the parser', progress: 'the lexer is done' });
      await s.pass(0);
      await s.after(11);
      const before = s.longs().length;
      await s.after(20);
      eq([before, s.longs().length], [0, 1], 'so does new status text');
    } finally { s.dispose(); }
  }
  {
    const s = await setup();
    try {
      const from = await start(s);
      await s.after(20);
      s.write();
      const later = new Date(s.box.clock);
      fs.utimesSync(s.plan, later, later);
      await s.after(11);
      eq([s.longs().length, new RegExp(`its plan has not changed since ${clockOf(from)}`).test(s.longs()[0] || '')], [1, true],
        'the plan written again the same, with a new modification time, is not a change');
    } finally { s.dispose(); }
  }

  /* ── When the schedule ends ── */
  {
    const s = await setup();
    try {
      await start(s);
      await s.after(31);
      await stop(s);
      await s.after(2);
      await start(s);
      await s.after(28);
      const between = s.longs().length;
      await s.after(2);
      const all = s.longs();
      eq([between, all.length, /has been working for \d+ minutes in one turn/.test(all[1] || '')], [1, 2, true],
        'once the turn ends its schedule ends: the next turn is counted afresh and told as a first notice');
    } finally { s.dispose(); }
  }
  {
    const s = await setup();
    try {
      await start(s);
      await s.after(20);
      s.row.activity = 'waiting'; s.row.waitingFor = { kind: 'permission', tool: 'Bash', input: 'make' };
      await s.pass(3000); await s.pass(3000);
      s.row.activity = 'working'; delete s.row.waitingFor;
      await s.pass(3000);
      await s.after(20);
      const before = s.longs().length;
      await s.after(11);
      eq([before, s.longs().length], [0, 1], 'a wait for the user ends the stretch of work, which counts again once the conversation works on');
    } finally { s.dispose(); }
  }
  {
    const s = await setup({ workingFirst: true });
    try {
      const seen = s.box.clock - 61000;
      await s.after(31);
      eq([s.longs().length, new RegExp(`since ${clockOf(seen)}`).test(s.longs()[0] || '')], [1, true],
        'a turn already working when this place first saw it, with no record of it, is counted from that first pass');
    } finally { s.dispose(); }
  }

  /* ── The batch rule ── */
  {
    const s = await setup({ batch: 10 * MIN });
    try {
      await start(s);
      await s.after(25);
      s.other.activity = 'waiting'; s.other.waitingFor = { kind: 'question', text: 'Which branch?' };
      await s.pass(3000); await s.pass(3000);
      const waited = s.texts().length;
      await s.after(6);
      const held = s.longs().length;
      await s.after(4);
      eq([waited, held, s.longs().length], [1, 0, 1], 'it waits for the rest of the batch after the last notice that reached the lead, and then goes out');
    } finally { s.dispose(); }
  }
  {
    const s = await setup({ batch: 10 * MIN });
    try {
      await start(s);
      await s.after(25);
      s.other.activity = 'waiting'; s.other.waitingFor = { kind: 'question', text: 'Which branch?' };
      await s.pass(3000); await s.pass(3000);
      await s.after(6);
      await stop(s);
      await s.after(10);
      eq(s.longs().length, 0, 'one held for the batch is not sent once the turn has ended');
    } finally { s.dispose(); }
  }

  /* ── What was told, across a restart and windows of older builds ── */
  {
    const s = await setup();
    try {
      await start(s);
      await s.after(31);
      s.restart();
      await s.after(31);
      const afterRestart = s.longs().length;
      await s.after(30);
      eq([afterRestart, s.longs().length, /you were told 1 hour ago/.test(s.longs()[1] || '')], [1, 2, true],
        'after a restart the turn is not told afresh, and the reminder comes an hour after the first notice');
    } finally { s.dispose(); }
  }
  {
    const s = await setup();
    const toldFile = path.join(s.dir, notices.NOTICES_DIR, keys.fileNameOf(SUP) + '.json');
    const moreFile = path.join(s.dir, notices.NOTICES_MORE_DIR, keys.fileNameOf(SUP) + '.json');
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch (_) { return {}; } };
    let writes = 0;
    const stamp = (f) => { const at = new Date(Date.now() - 3600000 + 1000 * ++writes); fs.utimesSync(f, at, at); };
    /* 1.1.0 reads the fields it knows of the first file and writes them back (its notices.js toldOf and saveTold). */
    const writeOld = () => {
      const d = read(toldFile);
      fs.writeFileSync(toldFile, JSON.stringify({ asked: obj(d.asked), stalled: obj(d.stalled), closed: obj(d.closed), ended: obj(d.ended), unwatched: obj(d.unwatched) }) + '\n');
      stamp(toldFile);
    };
    /* 2.0.0 to 2.5.1 read the same of the first file with limits, reported and unwoken, and write the second file with
       only asked, limits, reported and unwoken. */
    const write2 = () => {
      const d = read(toldFile), more = read(moreFile);
      const t = { asked: obj(d.asked), stalled: obj(d.stalled), closed: obj(d.closed), ended: obj(d.ended), unwatched: obj(d.unwatched),
        limits: obj(d.limits), reported: obj(d.reported), unwoken: obj(d.unwoken) };
      fs.mkdirSync(path.dirname(moreFile), { recursive: true });
      fs.writeFileSync(moreFile, JSON.stringify({ asked: obj(more.asked), limits: t.limits, reported: t.reported, unwoken: t.unwoken }) + '\n');
      fs.writeFileSync(toldFile, JSON.stringify(t) + '\n');
      stamp(moreFile); stamp(toldFile);
    };
    try {
      await start(s);
      await s.after(31);
      writeOld();
      await s.after(31);
      const afterOld = s.longs().length;
      await s.after(30);
      const reminded = s.longs().length;
      write2();
      await s.after(61);
      eq([afterOld, reminded, s.longs().length, /you were told 2 hours ago/.test(s.longs()[2] || '')], [1, 2, 3, true],
        'after a window of 1.1.0 or of 2.x writes the record back, the turn is not told afresh and the reminders keep their times');
    } finally { s.dispose(); }
  }

  /* ── A conversation with no plan ── */
  {
    const s = await setup({ planned: false });
    try {
      await start(s);
      await s.after(31);
      eq(s.longs().length, 0, 'none for a conversation with no plan, whose plan cannot be seen not to change');
    } finally { s.dispose(); }
  }
};
