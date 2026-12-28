// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each scheduled task's number (src/schedules/scheduler.js, the task's `number`): the least positive whole number no task
 * holds, given by the conversation host when it makes the task, and free again once the task is deleted, by the user or
 * as a one-time task some days after it ran; tasks a build before numbers left without one numbered in order of when
 * they were made, those that have one kept as they are; two tasks of one number, the earlier keeping it; a task another
 * machine runs left as it is; the task's own id, revision and change time untouched. The number in schedules.list, in
 * the models' list (src/agent-host/schedule-requests.js and shared/plugin/hooks/scheduling.js describe), on the view's
 * rows (src/scheduled-tasks/view.js), and in the titles and messages that name a task (words.js labelOf). On the core's
 * own clock, as 98t-schedules-core.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const START = Z('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

  function fakeClock(start) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: {
        setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; },
        clearTimeout: (id) => { timers.delete(id); },
      },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at);
          timers.delete(next[0]);
          next[1].fn();
          await flush();
        }
        t = end;
        await flush();
      },
    };
  }

  const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const target = (n = 1) => ({ kind: 'conversation', key: `claude:${sid(n)}`, engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1), schedule: { type: 'every', minutes: 10 }, tz: 'UTC' }, over);

  /* A scheduler on a store of its own, the switch on; `before(store)` writes files before it starts. */
  function make({ base, before, machine = 'test-machine', start = true } = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: base || tmp('sched-numbers'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    if (before) before(store);
    const emitted = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine, machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => false, log: () => {}, emit: (id) => emitted.push(id), dispatch: async () => ({ outcome: 'done' }) });
    if (start) sched.start();
    return { clock, store, sched, emitted };
  }
  const numberOf = (m, id) => (m.store.task(id) || {}).number;
  const itemOf = (m, id) => m.sched.list({}).tasks.find((x) => x.task.id === id) || null;

  /* A task file as a build before numbers wrote it: no `number`. */
  const oldTask = (id, createdAt, over = {}) => Object.assign({ format: 1, writer: {}, id, revision: 1, name: `Old ${id.slice(-2)}`, machine: 'test-machine', machineLabel: 'test',
    target: target(1), prompt: 'Look.', schedule: { type: 'every', minutes: 10, from: createdAt }, tz: 'UTC', catchUp: true, expiresAt: null, whenClosed: true,
    permission: { recorded: '' }, maxRunMinutes: 120, createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: createdAt },
    trust: null, createdAt, updatedAt: createdAt }, over);
  /* Its state, with its next run still to come, so that a pass finds nothing to change in it. */
  const oldState = () => ({ format: 1, writer: {}, status: 'active', pausedReason: null, nextDueAt: START + HOUR, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });

  /* ---------- new tasks take the least number no task holds ---------- */
  {
    const m = make();
    const ids = ['A', 'B', 'C'].map((n) => m.sched.create({ task: spec({ name: n }) }).id);
    eq(ids.map((id) => /^[0-9a-f]{12}$/.test(id)), [true, true, true], 'a task\'s id is still twelve hexadecimal digits');
    eq(ids.map((id) => numberOf(m, id)), [1, 2, 3], 'three new tasks are numbered 1, 2 and 3');
    eq(ids.map((id) => itemOf(m, id).number), [1, 2, 3], 'schedules.list gives each its number');
    eq(m.store.ids().sort(), [...ids].sort(), 'the files stay named by the ids');
    eq(m.sched.remove({ id: ids[1] }), { deleted: true }, 'number 2 is deleted');
    const d = m.sched.create({ task: spec({ name: 'D' }) }).id;
    eq([numberOf(m, d), d === ids[1]], [2, false], 'the next new task takes number 2 again, with an id of its own');
    const e = m.sched.create({ task: spec({ name: 'E' }) }).id;
    eq(numberOf(m, e), 4, 'and the one after it 4');
    const all = m.store.ids().map((id) => numberOf(m, id));
    eq(new Set(all).size, all.length, 'no two tasks hold one number');
    m.sched.stop();
  }

  /* ---------- a one-time task removed days after it ran frees its number ---------- */
  {
    const m = make();
    const once = m.sched.create({ task: spec({ name: 'Once', schedule: { type: 'at', at: '2026-12-01T00:30' } }) }).id;
    const every = m.sched.create({ task: spec({ name: 'Every', target: target(2) }) }).id;
    eq([numberOf(m, once), numberOf(m, every)], [1, 2], 'a one-time task and a repeating one are 1 and 2');
    await m.clock.advance(HOUR);
    eq(m.store.state(once).status, 'done', 'the one-time task ran');
    await m.clock.advance(3 * DAY + HOUR);
    eq(m.store.task(once), null, 'and is removed three days after it');
    const next = m.sched.create({ task: spec({ name: 'Next', target: target(3) }) }).id;
    eq(numberOf(m, next), 1, 'its number 1 goes to the next new task');
    m.sched.stop();
  }

  /* ---------- tasks a build before numbers left ---------- */
  {
    const ids = ['aaaaaaaaaa01', 'aaaaaaaaaa02', 'aaaaaaaaaa03', 'aaaaaaaaaa04', 'aaaaaaaaaa05'];
    const was = {};
    const m = make({ start: false, before: (store) => {
      /* Made in the order 03, 01 and 05 at once (05 after 01 by id), 02, with 04 numbered 2 already. */
      writeJson(path.join(store.tasks, `${ids[2]}.json`), oldTask(ids[2], START - 5 * DAY));
      writeJson(path.join(store.tasks, `${ids[0]}.json`), oldTask(ids[0], START - 4 * DAY));
      writeJson(path.join(store.tasks, `${ids[4]}.json`), oldTask(ids[4], START - 4 * DAY));
      writeJson(path.join(store.tasks, `${ids[1]}.json`), oldTask(ids[1], START - 3 * DAY));
      writeJson(path.join(store.tasks, `${ids[3]}.json`), oldTask(ids[3], START - 6 * DAY, { number: 2 }));
      for (const id of ids) { writeJson(path.join(store.tasks, `${id}.state.json`), oldState()); was[id] = store.task(id); }
    } });
    eq(m.sched.list({}).tasks.map((x) => x.task.id).sort(), ids, 'tasks without a number are read and listed');
    m.sched.start();
    eq(ids.map((id) => numberOf(m, id)), [3, 5, 1, 2, 4], 'once the host starts, they are numbered in the order they were made, from 1, the number already held kept');
    eq(ids.map((id) => { const t = m.store.task(id); return [t.id, t.revision, t.updatedAt, t.createdAt, JSON.stringify(t.approval)]; }),
      ids.map((id) => [id, 1, was[id].updatedAt, was[id].createdAt, JSON.stringify(was[id].approval)]), 'their ids, revisions, change times and approvals stay as they were');
    eq([...new Set(m.emitted)].sort(), ids.filter((id) => id !== ids[3]), 'the windows are told of each task numbered, and of no other');
    eq(m.sched.update({ id: ids[0], revision: 1, patch: { prompt: 'Look again.' } }).revision, 2, 'a numbered task is changed as before');
    eq(numberOf(m, ids[0]), 3, 'and keeps its number');
    /* A build before numbers writes a task back whole, as it read it: one it made since has no number. */
    writeJson(path.join(m.store.tasks, 'aaaaaaaaaa06.json'), oldTask('aaaaaaaaaa06', START));
    await m.clock.advance(31e3);
    eq(numberOf(m, 'aaaaaaaaaa06'), 6, 'a task an earlier build makes meanwhile is numbered on the next pass');
    m.sched.stop();
  }

  /* ---------- two tasks of one number ---------- */
  {
    const m = make({ start: false, before: (store) => {
      writeJson(path.join(store.tasks, 'bbbbbbbbbb01.json'), oldTask('bbbbbbbbbb01', START - 2 * DAY, { number: 1 }));
      writeJson(path.join(store.tasks, 'bbbbbbbbbb02.json'), oldTask('bbbbbbbbbb02', START - DAY, { number: 1 }));
      writeJson(path.join(store.tasks, 'bbbbbbbbbb03.json'), oldTask('bbbbbbbbbb03', START - DAY, { number: 3 }));
      /* Made at one time: the lesser id is the earlier. */
      writeJson(path.join(store.tasks, 'bbbbbbbbbb05.json'), oldTask('bbbbbbbbbb05', START - HOUR, { number: 3 }));
      writeJson(path.join(store.tasks, 'bbbbbbbbbb04.json'), oldTask('bbbbbbbbbb04', START - DAY, { number: 3 }));
    } });
    m.sched.start();
    eq(['01', '02', '03', '04', '05'].map((n) => numberOf(m, `bbbbbbbbbb${n}`)), [1, 2, 3, 4, 5],
      'of two tasks of one number the one made first keeps it, by id when they were made at once, and the other takes the least number free');
    m.sched.stop();
  }

  /* ---------- another machine's tasks ---------- */
  {
    const m = make({ start: false, before: (store) => {
      writeJson(path.join(store.tasks, 'cccccccccc01.json'), oldTask('cccccccccc01', START - 3 * DAY, { machine: 'other-machine' }));
      writeJson(path.join(store.tasks, 'cccccccccc02.json'), oldTask('cccccccccc02', START - 2 * DAY, { machine: 'other-machine', number: 1 }));
      writeJson(path.join(store.tasks, 'cccccccccc03.json'), oldTask('cccccccccc03', START - DAY, { number: 1 }));
      writeJson(path.join(store.tasks, 'cccccccccc04.json'), oldTask('cccccccccc04', START - 4 * DAY, { number: 4 }));
      writeJson(path.join(store.tasks, 'cccccccccc05.json'), oldTask('cccccccccc05', START - HOUR, { machine: 'other-machine', number: 4 }));
    } });
    const before = fs.readFileSync(path.join(m.store.tasks, 'cccccccccc01.json'), 'utf8');
    m.sched.start();
    eq(fs.readFileSync(path.join(m.store.tasks, 'cccccccccc01.json'), 'utf8'), before, 'a task another machine runs is not numbered here');
    eq(numberOf(m, 'cccccccccc03'), 2, 'one of this machine\'s that another machine\'s earlier task shares a number with takes the least free');
    eq([numberOf(m, 'cccccccccc04'), numberOf(m, 'cccccccccc05')], [4, 4], 'a later task of another machine that shares this machine\'s number is left as it is');
    eq(['01', '02', '03', '04', '05'].map((n) => itemOf(m, `cccccccccc${n}`).number), [0, 1, 2, 4, 0],
      'schedules.list gives no number for a task that holds none, nor for the later of two of one number');
    const made = m.sched.create({ task: spec({ name: 'New' }) }).id;
    eq(numberOf(m, made), 3, 'a new task takes the least number neither machine\'s tasks hold');
    m.sched.stop();
  }

  /* ---------- the models' list ---------- */
  {
    const { shownTask, listedTasks } = require(path.join(root, 'src', 'agent-host', 'schedule-requests.js'));
    const m = make();
    const key = target(1).key;
    const own = m.sched.create({ task: spec({ name: 'Mine' }) }).id;
    const r = m.sched.list({}, { kind: 'model', key });
    const got = { outcome: 'listed', tasks: r.tasks.map((x) => shownTask(x, key)) };
    eq(got.tasks.map((t) => [t.id, t.number]), [[own, 1]], 'the models\' list gives each task its number');
    const H = require(path.join(root, 'shared', 'plugin', 'hooks', 'scheduling.js'));
    const text = H.describe(got, 'list');
    eq(text.split('\n')[1].startsWith(`- #1 Mine (id ${own}, revision 1); `), true, 'and its line starts with the number, before the name and the id');
    const others = ['B', 'C', 'D'].map((n) => m.sched.create({ task: spec({ name: n }) }).id);
    eq(m.sched.remove({ id: others[0] }), { deleted: true }, 'with number 2 deleted');
    const again = m.sched.create({ task: spec({ name: 'E' }) }).id;
    const order = listedTasks(m.sched.list({}).tasks, key).map((x) => [x.name, x.number]);
    eq(order.slice(0, 4), [['Mine', 1], ['E', 2], ['C', 3], ['D', 4]], 'the models\' list goes in the order of the numbers, whatever the ids');
    eq(listedTasks([{ task: { id: 'b', name: 'none' }, state: {}, number: 0 }, { task: { id: 'a', name: 'two' }, state: {}, number: 2 }], key).map((x) => x.name), ['two', 'none'],
      'a task that holds no number comes after those that do');
    void again;
    const plain = H.describe({ outcome: 'listed', tasks: [{ name: 'Old', id: 'abcdef012345', revision: 1, status: 'active', approval: 'approved', schedule: 'every 30 minutes', tz: 'UTC' }] }, 'list');
    eq(plain.split('\n')[1].startsWith('- Old (id abcdef012345, revision 1); '), true, 'a task of a host that gives no number is listed as before');
    for (const agent of ['claude', 'codex', 'opencode', 'antigravity']) {
      const copy = path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks', 'scheduling.js');
      if (fs.existsSync(copy)) eq(fs.readFileSync(copy, 'utf8'), fs.readFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'scheduling.js'), 'utf8'), `the ${agent} plugin's copy of scheduling.js is the source`);
    }
    m.sched.stop();
  }

  /* ---------- the view and the words that name a task ---------- */
  {
    const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
    const NOW = Date.UTC(2026, 11, 19, 20, 0);
    const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'every', minutes: 30, from: NOW },
      target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/budget' }, prompt: 'p', ...extra });
    const list = { machine: 'm-here', tasks: [
      { task: task('dddddddddd01', 'Morning triage'), state: { status: 'active' }, lastRuns: [], unseen: 0, number: 3 },
      { task: task('dddddddddd02', 'No number yet'), state: { status: 'active' }, lastRuns: [], unseen: 0, number: 0 },
    ] };
    const m = V.model(list, { now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, open: new Set() });
    const rows = m.groups.flatMap((g) => g.rows);
    eq(rows.map((r) => [r.id, r.number]), [['dddddddddd01', 3], ['dddddddddd02', 0]], 'a row has its task\'s number, 0 for none');
    const html = V.body(m);
    const li = (id) => html.slice(html.indexOf(`data-task="${id}"`), html.indexOf('</li>', html.indexOf(`data-task="${id}"`)));
    eq(/<span class="num"[^>]*>#3<\/span><span class="name"[^>]*>Morning triage<\/span>/.test(li('dddddddddd01')), true, 'the row shows #3 right before the name');
    eq(li('dddddddddd02').includes('class="num"'), false, 'a row with no number shows none');
    eq(/\.num\{[^}]*flex:0 0 auto/.test(V.STYLE), true, 'the number does not give way in a narrow view, the name does');
    eq([W.labelOf('Morning triage', 3), W.labelOf('Morning triage', 0), W.labelOf('', 2), W.labelOf('x', -1)],
      ['#3 "Morning triage"', '"Morning triage"', '#2 "Untitled task"', '"x"'], 'a title or a message names a task by its number and its name');
    const Hp = require(path.join(root, 'src', 'scheduled-tasks', 'history.js'));
    eq(Hp.titleOf('Morning triage', 3), 'Runs of #3 "Morning triage"', 'the history tab is titled with the number');
    eq(/<h1><span class="num">#3<\/span> Morning triage<\/h1>/.test(Hp.pageHtml(Hp.pageModel(null, { name: 'Morning triage', number: 3 }))), true, 'and its heading shows it');
    const Sm = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
    const paused = Sm.summaryOf({ tasks: [{ task: task('dddddddddd01', 'Morning triage'), state: { status: 'paused', pausedReason: 'failures: timeout' }, lastRuns: [], number: 3 }] });
    eq(Sm.textOf(paused), '#3 "Morning triage" paused itself.', 'the summary a window shows names a task that paused itself by its number');
  }
};
