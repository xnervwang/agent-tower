// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's whole run history (src/schedules/store.js): past the latest RUNS_KEPT records, each record that
 * ends up pushed out goes, as one line, into the task's month file under tasks/<id>.history/, by the UTC month it ended
 * in, and its own file goes, so the record files stay at RUNS_KEPT; a record still under way is not pushed out; a slot
 * whose record was pushed out still counts as run, for the scheduler not to run it again and for its next record to
 * take the next number; the history reads newest first, HISTORY_PAGE to a page, the month files a page needs and no
 * other once their counts are known, with each record once and lines that cannot be read left out; pages stay where
 * they are while new runs come; and a task's history goes with it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, RUNS_KEPT, HISTORY_PAGE } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN;
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const info = { build: 'b0123456789a', version: '9.9.9', installed: 1 };
  const page = (store, id, opts) => (typeof store.history === 'function' ? store.history(id, opts) : null);
  const historyDir = (store, id) => (store.paths.historyOf ? store.paths.historyOf(id) : path.join(store.tasks, `${id}.history`));
  const months = (store, id) => { try { return fs.readdirSync(historyDir(store, id)).sort(); } catch (_) { return []; } };
  const linesOf = (store, id, month) => { try { return fs.readFileSync(path.join(historyDir(store, id), month), 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
  const rec = (id, slot, over = {}) => Object.assign({ runId: `${id}-${slot}`, slot, catchUp: false, claimedAt: slot + 1000, dispatchedAt: slot + 2000, endedAt: slot + MIN,
    outcome: 'done', reason: null, conversationKey: null, summary: `run at ${new Date(slot).toISOString()}`, seen: true }, over);

  eq([RUNS_KEPT, HISTORY_PAGE], [200, 50], 'the latest 200 records keep a file each, and the history shows 50 runs to a page');

  /* ── Past the latest 200: month files, by the UTC month each record ended in ── */
  const id = 'a1b2c3d4e5f6';
  const store = createStore({ base: tmp('sched-hist'), info, now: () => Z('2026-01-06T00:00:00Z') });
  store.ready();
  const start = Z('2025-12-31T12:00:00Z');
  const slots = Array.from({ length: 260 }, (_, i) => start + i * 30 * MIN);
  for (const slot of slots) {
    /* The last record of 2025 ends in its last millisecond, the first of 2026 in its first. */
    const over = slot === Z('2025-12-31T23:30:00Z') ? { endedAt: Z('2025-12-31T23:59:59.999Z') } : slot === Z('2026-01-01T00:00:00Z') ? { endedAt: Z('2026-01-01T00:00:00Z'), conversationKey: 'codex:00000000-0000-4000-8000-000000000007', retired: true } : {};
    store.putRun(id, slot, 1, rec(id, slot, over));
  }
  const kept = store.runs(id);
  eq([kept.length, kept[0].slot, kept[kept.length - 1].slot], [200, slots[60], slots[259]], 'the latest 200 records keep their files');
  eq(months(store, id), ['2025-12.jsonl', '2026-01.jsonl'], 'the 60 before them are in the month files of the months they ended in, by UTC');
  eq([linesOf(store, id, '2025-12.jsonl').length, linesOf(store, id, '2026-01.jsonl').length], [24, 36], 'the 24 that ended in December 2025, the 36 that ended in January 2026');
  const first = linesOf(store, id, '2026-01.jsonl').map((l) => JSON.parse(l))[0];
  eq(first && [first.slot, first.n, first.runId, first.outcome, first.endedAt, first.conversationKey, first.engine, first.retired, 'seen' in first, 'writer' in first, 'format' in first],
    [Z('2026-01-01T00:00:00Z'), 1, `${id}-${Z('2026-01-01T00:00:00Z')}`, 'done', Z('2026-01-01T00:00:00Z'), 'codex:00000000-0000-4000-8000-000000000007', 'codex', true, false, false, false],
    'a line keeps what the history shows: the slot and number, the run, its result and times, the conversation it started and its agent');
  if (process.platform !== 'win32') {
    const modeOf = (p) => { try { return (fs.statSync(p).mode & 0o777).toString(8); } catch (_) { return 'none'; } };
    eq([modeOf(historyDir(store, id)), modeOf(path.join(historyDir(store, id), '2026-01.jsonl'))], ['700', '600'], 'the month files are the user\'s alone');
  }
  for (let i = 0; i < 10; i++) store.putRun(id, slots[259] + (i + 1) * 30 * MIN, 1, rec(id, slots[259] + (i + 1) * 30 * MIN));
  eq([fs.readdirSync(store.paths.runsOf(id)).length, linesOf(store, id, '2025-12.jsonl').length + linesOf(store, id, '2026-01.jsonl').length], [200, 70],
    'ten runs more: still 200 record files, and ten lines more');

  /* ── Reading it ── */
  const p1 = page(store, id, {});
  eq(p1 && [p1.total, p1.pages, p1.page, p1.size, p1.rows.length, p1.rows[0].slot, p1.rows[49].slot],
    [270, 6, 1, 50, 50, slots[259] + 10 * 30 * MIN, slots[259] + 10 * 30 * MIN - 49 * 30 * MIN], 'the first page has the 50 newest runs, newest first, of 270');
  const p5 = page(store, id, { page: 5 });
  const archived = slots.slice(0, 70).reverse();
  eq(p5 && [p5.rows.length, p5.rows.map((r) => r.slot).join()], [50, archived.slice(0, 50).join()], 'the fifth goes on from the newest month file, across the turn of the year');
  const p6 = page(store, id, { page: 6 });
  eq(p6 && [p6.rows.length, p6.rows.map((r) => r.slot).join(), p6.rows[19].slot], [20, archived.slice(50).join(), start], 'and the last ends at the first run');
  eq(page(store, id, { page: 99 }) && page(store, id, { page: 99 }).page, 6, 'a page past the last is the last');
  const jan1 = p5 ? p5.rows.find((r) => r.slot === Z('2026-01-01T00:00:00Z')) : null;
  eq(jan1 && [jan1.outcome, jan1.n, jan1.conversationKey, jan1.summary], ['done', 1, 'codex:00000000-0000-4000-8000-000000000007', `run at ${new Date(Z('2026-01-01T00:00:00Z')).toISOString()}`],
    'a run from a month file has its result, number, conversation and summary');

  /* ── A page stays where it is while new runs come ── */
  const before = page(store, id, { page: 3 });
  for (let i = 0; i < 3; i++) store.putRun(id, slots[259] + (11 + i) * 30 * MIN, 1, rec(id, slots[259] + (11 + i) * 30 * MIN));
  const after = page(store, id, { page: 3, anchor: before ? before.total : 0 });
  const fresh = page(store, id, {});
  eq([after && after.rows.map((r) => r.slot).join() === before.rows.map((r) => r.slot).join(), after && after.newer, after && after.total, fresh && fresh.rows[0].slot],
    [true, 3, 273, slots[259] + 13 * 30 * MIN], 'with the count it was read at, page 3 shows the same runs after three new ones; the first page read afresh has them');

  /* ── A record under way is not pushed out ── */
  const id2 = 'b1b2c3d4e5f6';
  for (const [slot, over] of [[1000, { outcome: 'dispatched', endedAt: 0 }], [2000, {}], [3000, {}], [4000, {}]]) store.putRun(id2, slot, 1, rec(id2, slot, over));
  store.prune(id2, 2);
  eq([store.runs(id2).map((r) => [r.slot, r.doc.outcome]), linesOf(store, id2, '1970-01.jsonl').map((l) => JSON.parse(l).slot)], [[[1000, 'dispatched'], [4000, 'done']], [2000, 3000]],
    'a record still dispatched keeps its file; the oldest ended ones go in its place');

  /* ── A pushed-out slot still counts as run ── */
  eq(store.runsOfSlot(id, start).map((r) => [r.slot, r.n, r.doc.outcome]), [[start, 1, 'done']], 'a slot whose record went to the month files still has it');
  store.putRun(id, start, 2, rec(id, start, { outcome: 'skipped', dispatchedAt: 0, endedAt: Z('2026-01-06T01:00:00Z') }));
  eq(store.runsOfSlot(id, start).map((r) => r.n), [1, 2], 'so its next record takes the next number');

  /* A one-time task whose run went, then 200 other records: resumed after a pause for its target, it is done, not run again. */
  {
    let t = Z('2026-11-30T23:50:00Z');
    const timers = new Map();
    let seq = 0;
    const clock = { now: () => t, timers: { setTimeout: (fn, ms) => { const k = ++seq; timers.set(k, { at: t + ms, fn }); return k; }, clearTimeout: (k) => { timers.delete(k); } } };
    const advance = async (ms) => {
      const end = t + ms;
      for (;;) {
        let next = null;
        for (const [k, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [k, x];
        if (!next) break;
        t = Math.max(t, next[1].at); timers.delete(next[0]); next[1].fn(); await flush();
      }
      t = end; await flush();
    };
    const base = tmp('sched-hist-once');
    const st = createStore({ base, info, now: clock.now });
    st.ready();
    fs.writeFileSync(path.join(st.root, 'enabled.json'), JSON.stringify({ format: 1, writer: {}, enabled: true, runInBackground: true }));
    const calls = [];
    const sched = createScheduler({ store: st, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => false, log: () => {}, emit: () => {}, dispatch: async (task, run) => { calls.push(run.slot); return { outcome: 'done', reason: 'ok', summary: 'Done.' }; } });
    const made = sched.create({ task: { name: 'Once', prompt: 'Look once.', schedule: { type: 'at', at: '2026-12-01T00:00' }, tz: 'UTC', whenClosed: false,
      target: { kind: 'conversation', key: 'claude:00000000-0000-4000-8000-000000000001', engine: 'claude', sessionId: '00000000-0000-4000-8000-000000000001', cwd: '/work/project' } } });
    sched.start();
    await advance(20 * MIN);
    const oid = made.id;
    const slot = Z('2026-12-01T00:00:00Z');
    eq([calls.length, (st.state(oid) || {}).status], [1, 'done'], 'a one-time task runs once at its time');
    for (let i = 1; i <= 200; i++) st.putRun(oid, slot + i * MIN, 1, rec(oid, slot + i * MIN, { endedAt: slot + i * MIN + 1000 }));
    eq([st.runs(oid).some((r) => r.slot === slot), st.runsOfSlot(oid, slot).length], [false, 1], 'its run\'s record went to the month files after 200 more, and its slot still has it');
    const s = Object.assign({}, st.state(oid), { status: 'paused', pausedReason: 'target-gone' });
    delete s.format; delete s.writer;
    st.putState(oid, s);
    sched.resume({ id: oid });
    await advance(10 * MIN);
    eq([calls.length, (st.state(oid) || {}).status], [1, 'done'], 'resumed after a pause for its target, it is done and its time is not run again');
    const h = sched.history({ id: oid, page: 5 });
    eq(h && [h.task && h.task.id, h.total, h.pages, h.page, h.rows.length, h.rows[0].slot, h.rows[0].summary, h.running], [oid, 201, 5, 5, 1, slot, 'Done.', false],
      'the scheduler\'s history request gives the task and a page of its runs: the last page has its first run, from the month files');
    eq([typeof sched.history({ id: 'ffffffffffff' }).refused, sched.history({ id: oid, page: 'x' }).page], ['string', 1], 'a task that is not there is refused; a page that is not a number is the first');
    sched.stop();
  }

  /* ── A page reads the month files it needs and no other ── */
  const id3 = 'c1c2c3d4e5f6';
  const st3 = createStore({ base: tmp('sched-hist-reads'), info, now: () => Z('2026-07-01T00:00:00Z') });
  st3.ready();
  const mStart = (m) => Date.UTC(2026, m, 1);
  for (let i = 0; i < RUNS_KEPT; i++) st3.putRun(id3, mStart(6) + i * HOUR, 1, rec(id3, mStart(6) + i * HOUR));
  fs.mkdirSync(historyDir(st3, id3), { recursive: true, mode: 0o700 });
  /* Six months of 120 runs each, January to June 2026, written as the store writes its lines. */
  for (let m = 0; m < 6; m++) {
    const lines = Array.from({ length: 120 }, (_, i) => { const slot = mStart(m) + i * 6 * HOUR; return JSON.stringify({ k: `${slot}-1`, f: 1, runId: `${id3}-${slot}`, slot, n: 1, dispatchedAt: slot + 2000, endedAt: slot + MIN, outcome: 'done', summary: `m${m} i${i}` }); });
    fs.writeFileSync(path.join(historyDir(st3, id3), `2026-${String(m + 1).padStart(2, '0')}.jsonl`), `${lines.join('\n')}\n`, { mode: 0o600 });
  }
  const opened = [];
  const real = fs.openSync;
  fs.openSync = function (p, ...rest) { if (String(p).includes('.history')) opened.push(path.basename(String(p))); return real.call(this, p, ...rest); };
  try {
    const all = page(st3, id3, {});
    eq(all && [all.total, all.pages], [920, 19], 'a history of 200 records and six month files of 120 counts 920 runs, 19 pages');
    opened.length = 0;
    page(st3, id3, { page: 2 });
    eq(opened, [], 'once counted, a page within the 200 newest reads no month file');
    opened.length = 0;
    const p = page(st3, id3, { page: 5 });
    eq([opened, p && p.rows[0].summary, p && p.rows[49].summary], [['2026-06.jsonl'], 'm5 i119', 'm5 i70'], 'page 5 reads June alone');
    opened.length = 0;
    const q = page(st3, id3, { page: 7 });
    eq([opened.sort(), q && q.rows[0].summary, q && q.rows[49].summary], [['2026-05.jsonl', '2026-06.jsonl'], 'm5 i19', 'm4 i90'], 'page 7, from the start of June back into May, reads May and June');
    opened.length = 0;
    const last = page(st3, id3, { page: 19 });
    eq([opened, last && last.rows.length, last && last.rows[19].summary], [['2026-01.jsonl'], 20, 'm0 i0'], 'the last page reads January alone');
    fs.appendFileSync(path.join(historyDir(st3, id3), '2026-06.jsonl'), `${JSON.stringify({ k: `${mStart(5) + 1}-1`, f: 1, slot: mStart(5) + 1, n: 1, endedAt: mStart(5) + MIN, outcome: 'done', summary: 'late' })}\n`);
    opened.length = 0;
    const grown = page(st3, id3, { page: 2 });
    eq([opened, grown && grown.total], [['2026-06.jsonl'], 921], 'a month file that grew is counted again, and only it');
  } finally { fs.openSync = real; }

  /* ── Each record once, and the lines that cannot be read left out ── */
  const id4 = 'd1d2c3d4e5f6';
  for (let i = 0; i < 6; i++) store.putRun(id4, Z('2026-03-01T00:00:00Z') + i * HOUR, 1, rec(id4, Z('2026-03-01T00:00:00Z') + i * HOUR));
  store.prune(id4, 2);
  const march = path.join(historyDir(store, id4), '2026-03.jsonl');
  const had = fs.readFileSync(march, 'utf8').split('\n').filter(Boolean);
  /* Two hosts pushed out the same record; a host stopped between writing a line and removing the record's file; a line
     was cut short, one is not JSON, one is blank. */
  fs.appendFileSync(march, `${had[1]}\nnot json\n{"k":"${Z('2026-03-01T09:00:00Z')}-1","slot":${Z('2026-03-01T09:00:00Z')}\n\n${JSON.stringify(Object.assign(JSON.parse(had[0]), { k: `${Z('2026-03-01T05:00:00Z')}-1`, slot: Z('2026-03-01T05:00:00Z'), runId: `${id4}-${Z('2026-03-01T05:00:00Z')}` }))}\n`);
  const h4 = page(store, id4, {});
  eq(h4 && h4.rows.map((r) => new Date(r.slot).toISOString().slice(11, 13)).join(), '05,04,03,02,01,00', 'each run once, newest first: the copies and the lines that cannot be read are left out');

  /* ── Deleting a task deletes its history ── */
  store.remove(id);
  eq([fs.existsSync(historyDir(store, id)), page(store, id, {}) && page(store, id, {}).total], [false, 0], 'removing a task removes its month files with its records');
};
