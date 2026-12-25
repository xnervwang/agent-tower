// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A one-time task that has run (done, whatever the run's outcome) or was missed is removed by the scheduler, in the
 * conversation host, as many days after that as agentTower.chat.scheduledTasksRemoveOneTimeAfterDays says (3 unless
 * set; 0 keeps them), which the windows write to enabled.json (removeOneTimeAfterDays): the same remove() as the user's
 * Delete, so its state and its run records go and the windows are told, and the conversation it sent to or started is
 * left as it is. A repeating task is never removed so, nor a one-time task still to run, waiting for approval, paused,
 * expired or rejected, nor anything while scheduled tasks are off. schedules.list gives each such task's removeAt; the
 * view writes how long it has left, in VS Code's language. On the core's own clock, as 98t-schedules-core.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const time = S('time.js');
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
  const once = (over = {}) => Object.assign({ name: 'Once', prompt: 'Look at the queue.', target: target(1), schedule: { type: 'at', at: '2026-12-01T00:30' }, tz: 'UTC' }, over);
  const every = (over = {}) => Object.assign({ name: 'Every', prompt: 'Look again.', target: target(2), schedule: { type: 'cron', cron: '*/5 * * * *' }, tz: 'UTC' }, over);

  function make(opts = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-remove'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    const sw = (o = {}) => writeJson(path.join(store.root, 'enabled.json'), Object.assign({ format: 1, writer: {}, enabled: true }, opts.enabled || {}, o));
    sw();
    const removed = [], emitted = [], retired = [], calls = [];
    const remove = store.remove;
    store.remove = (id) => { removed.push(id); return remove(id); };
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => false, log: () => {}, emit: (id) => emitted.push(id), onRetire: (task, keys) => retired.push({ id: task.id, keys }),
      dispatch: async (task, run) => { calls.push(run.slot); return opts.answer || { outcome: 'done', ...(run.onConversation ? { conversationKey: 'claude:started-1' } : {}) }; } });
    sched.start();
    return { clock, store, sched, sw, removed, emitted, retired, calls };
  }
  const there = (m, id) => !!m.store.task(id);
  const filesOf = (m, id) => ['json', 'state.json'].filter((x) => fs.existsSync(path.join(m.store.tasks, `${id}.${x}`)))
    .concat(fs.existsSync(path.join(m.store.tasks, `${id}.runs`)) ? ['runs'] : []);
  const itemOf = (m, id) => m.sched.list({}).tasks.find((x) => x.task.id === id) || null;

  /* ---------- done: removed three days after its run ended ---------- */
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    const s = m.store.state(id);
    const ended = Number(s && s.endedAt);
    eq([s && s.status, ended >= Z('2026-12-01T00:30:00Z') && ended <= m.clock.now(), m.calls.length], ['done', true, 1], 'a one-time task that ran is done, and its state keeps when it ended');
    eq([itemOf(m, id).removeAt, m.sched.list({}).removeOneTimeAfterDays], [ended + 3 * DAY, 3], 'schedules.list gives when it is removed, three days on, and the days it goes by');
    await m.clock.advance(ended + 3 * DAY - MIN - m.clock.now());
    eq([there(m, id), m.removed], [true, []], 'a minute before those three days are up it is still there');
    m.emitted.length = 0;
    await m.clock.advance(2 * MIN);
    eq([there(m, id), filesOf(m, id), m.removed, m.emitted.includes(id), !!itemOf(m, id)], [false, [], [id], true, false],
      'once they are up the scheduler removes it as the user\'s Delete does: its definition, its state and its run records go, and the windows are told');
    eq([m.retired, m.calls.length], [[], 1], 'the conversation it sent to is left as it is, and nothing is sent again');
    m.sched.stop();
  }

  /* ---------- outcomes that count as having run, and a missed one ---------- */
  for (const outcome of ['failed', 'timeout']) {
    const m = make({ answer: { outcome, reason: outcome === 'failed' ? 'turn-failed: it broke' : undefined } });
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    eq(m.store.state(id).status, 'done', `a one-time task whose run ended ${outcome} is done`);
    await m.clock.advance(3 * DAY + MIN);
    eq(there(m, id), false, `and is removed three days after, as any run that went`);
    m.sched.stop();
  }
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    m.sw({ enabled: false });
    await m.clock.advance(31 * MIN);
    const s = m.store.state(id);
    eq([s.status, Number(s.endedAt) > 0], ['missed', true], 'a one-time task whose time came while scheduled tasks were off is missed, and its state keeps when');
    await m.clock.advance(4 * DAY);
    eq(there(m, id), true, 'while scheduled tasks are off nothing is removed');
    eq(itemOf(m, id).removeAt, undefined, 'and schedules.list gives no time it would be removed at');
    m.sw();
    await m.clock.advance(MIN);
    eq([there(m, id), m.removed], [false, [id]], 'once they are on again, a missed task past its days is removed');
    m.sched.stop();
  }

  /* ---------- what is never removed so ---------- */
  {
    const m = make();
    await flush();
    const rep = m.sched.create({ task: every() }).id;
    const later = m.sched.create({ task: once({ name: 'Later', target: target(3), schedule: { type: 'at', at: '2026-12-08T09:00' } }) }).id;
    const paused = m.sched.create({ task: once({ name: 'Paused', target: target(4), schedule: { type: 'at', at: '2026-12-01T00:20' } }) }).id;
    const expiring = m.sched.create({ task: once({ name: 'Expiring', target: target(5), schedule: { type: 'at', at: '2026-12-03T00:00' }, expiresAt: START + DAY }) }).id;
    const pending = 'abcdefabcdef';
    m.store.putTask({ id: pending, revision: 1, name: 'Asked for', machine: 'test-machine', machineLabel: 'test', target: target(6), prompt: 'p', schedule: { type: 'at', at: '2026-12-01T01:00' },
      tz: 'UTC', catchUp: true, whenClosed: false, expiresAt: null, maxRunMinutes: 120, permission: { recorded: '' }, createdBy: { kind: 'model', key: target(6).key },
      approval: { state: 'pending', revision: 1, at: 0 }, trust: null, createdAt: START, updatedAt: START });
    m.store.putState(pending, { status: 'pending', pausedReason: 'approval-needed', nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    m.sched.pause({ id: paused });
    await m.clock.advance(4 * DAY);
    eq([there(m, later), m.store.state(later).status], [true, 'active'], 'a one-time task still to run four days on is left');
    await m.clock.advance(6 * DAY);
    eq([m.store.state(later).status, there(m, later)], ['done', true], 'it runs at its time, and its days start only then');
    eq([there(m, rep), m.store.runs(rep).length > 100], [true, true], 'a repeating task is never removed, however often it ran');
    eq([there(m, pending), m.store.state(pending).status], [true, 'pending'], 'a one-time task that waits for approval is left, its time long past');
    eq([there(m, paused), m.store.state(paused).status], [true, 'paused'], 'one the user paused is left');
    eq([there(m, expiring), m.store.state(expiring).status], [true, 'expired'], 'one that expired before its time is left');
    eq(m.removed, [], 'nothing was removed');
    eq([itemOf(m, rep).removeAt, itemOf(m, pending).removeAt, itemOf(m, later).removeAt > 0], [undefined, undefined, true], 'only the one that ran has a time it is removed at');
    m.sched.stop();
  }

  /* ---------- the days the windows write ---------- */
  {
    const m = make({ enabled: { removeOneTimeAfterDays: 1 } });
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    const ended = m.store.state(id).endedAt;
    eq(itemOf(m, id).removeAt, ended + DAY, 'with 1 day set, it is removed a day after');
    await m.clock.advance(DAY + MIN);
    eq(there(m, id), false, 'and goes then');
    m.sched.stop();
  }
  {
    const m = make({ enabled: { removeOneTimeAfterDays: 0 } });
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(10 * DAY);
    eq([there(m, id), itemOf(m, id).removeAt], [true, undefined], 'with 0 set, one-time tasks stay');
    m.sched.stop();
  }
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    const ended = m.store.state(id).endedAt;
    await m.clock.advance(2 * DAY);
    m.sw({ removeOneTimeAfterDays: 7 });
    await m.clock.advance(2 * DAY);
    eq([there(m, id), itemOf(m, id).removeAt], [true, ended + 7 * DAY], 'the days changed to 7 two days on: it is still there after four, now due at seven');
    await m.clock.advance(ended + 7 * DAY + MIN - m.clock.now());
    eq(there(m, id), false, 'and goes once seven are up');
    m.sched.stop();
  }
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    m.sw({ removeOneTimeAfterDays: 'soon' });
    await m.clock.advance(MIN);
    eq(itemOf(m, id).removeAt, m.store.state(id).endedAt + 3 * DAY, 'a value that is not a whole number of days counts as 3');
    m.sched.stop();
  }

  /* ---------- a task that starts a new conversation, and a state an earlier build wrote ---------- */
  {
    const m = make({ enabled: { newConversations: true } });
    await flush();
    const id = m.sched.create({ task: once({ target: { kind: 'new', engine: 'claude', cwd: '/work/project' } }) }).id;
    await m.clock.advance(31 * MIN);
    eq([m.store.state(id).status, m.store.runs(id).map((r) => r.doc.conversationKey)], ['done', ['claude:started-1']], 'a one-time task that started a conversation is done');
    await m.clock.advance(3 * DAY + MIN);
    eq([there(m, id), m.retired], [false, []], 'removed so, the conversation it started is not archived: it stays as it is');
    m.sched.stop();
  }
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    const s = m.store.state(id);
    const at = s.lastRun.at;
    delete s.endedAt; delete s.format; delete s.writer;
    m.store.putState(id, s);
    await m.clock.advance(MIN);
    eq(m.store.state(id).endedAt, at, 'a done state with no time it ended, as an earlier build wrote it, is given its last run\'s');
    await m.clock.advance(at + 3 * DAY + MIN - m.clock.now());
    eq(there(m, id), false, 'and is removed three days after that');
    m.sched.stop();
  }

  /* ---------- a run again from the user ends nothing early ---------- */
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    m.sched.update({ id, revision: 1, patch: { schedule: { type: 'at', at: '2026-12-02T00:00' } } });
    eq([m.store.state(id).status, m.store.state(id).endedAt, itemOf(m, id).removeAt], ['active', undefined, undefined], 'given a time still to come, it is active again, with no end and no removal');
    await m.clock.advance(DAY);
    /* It runs at its new slot plus the task's own offset (0 to 44 s, from its id), and its run ends at that instant. */
    const ranAt = Z('2026-12-02T00:00:00Z') + time.offsetOf(id);
    const ended = m.store.state(id).endedAt;
    eq([m.store.state(id).status, ended, itemOf(m, id).removeAt], ['done', ranAt, ranAt + 3 * DAY], 'it runs then, and its days start from that end');
    m.sched.stop();
  }

  /* ---------- the files the windows write, and the view ---------- */
  {
    const E = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
    const base = tmp('sched-remove-enabled');
    E.write(true, { base, now: START, removeOneTimeAfterDays: 5 });
    eq([E.read(base).removeOneTimeAfterDays, createStore({ base }).enabled().removeOneTimeAfterDays], [5, 5], 'a window writes the days it has set, and the host reads them');
    E.write(true, { base, now: START });
    eq(createStore({ base }).enabled().removeOneTimeAfterDays, 3, 'none written, 3');
    eq(createStore({ base: tmp('sched-remove-none') }).enabled().removeOneTimeAfterDays, 3, 'no file, 3');
  }
  {
    const KEY = 'agentTower.chat.scheduledTasksRemoveOneTimeAfterDays';
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const props = Object.assign({}, ...[].concat(pkg.contributes.configuration).map((c) => c.properties || {}));
    const p = props[KEY] || {};
    const desc = String(p.markdownDescription || '');
    const nls = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'))[desc.replace(/^%|%$/g, '')] || '';
    eq([p.type, p.default, p.minimum, p.scope, /^%.+%$/.test(desc)], ['integer', 3, 0, 'application', true], 'the setting is a whole number of days, 3 unless set, 0 or more, for the machine');
    eq([/one-time/i.test(nls('package.nls.json')), /only/i.test(nls('package.nls.json')), /一次性/.test(nls('package.nls.zh-cn.json'))], [true, true, true],
      'its description, in English and in Simplified Chinese, says it applies to one-time tasks only');
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const Win = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const E = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    control.state.config[KEY] = 2;
    const base = tmp('sched-remove-window');
    const link = () => ({ running: async () => true, module: async (name) => (name === 'schedules.list' ? { tasks: [], on: true, machine: 'm-here' } : {}),
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
    const w = Win.create({ vscode, context: { globalState: fake.memento(), extensionPath: '/x/exts/a' }, say: () => {}, trusted: () => true, folders: () => [], rows: () => [],
      others: () => [], front: () => ({}), link, base, now: () => START, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, platform: 'linux' });
    try {
      eq((E.read(base) || {}).removeOneTimeAfterDays, 2, 'a window writes the days set in the setting to enabled.json');
      control.state.config[KEY] = 9;
      control.changeConfig([KEY]);
      eq((E.read(base) || {}).removeOneTimeAfterDays, 9, 'and writes them again when the setting changes');
    } finally { w.dispose(); undo(); }
  }
  {
    const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
    const at = START + 3 * DAY;
    eq([W.removalText(at, START, 'en'), W.removalText(at, at - 5 * HOUR, 'en'), W.removalText(at, at - 20 * MIN, 'en'), W.removalText(at, at - 10e3, 'en'), W.removalText(at, at + MIN, 'en'),
      W.removalText(at, at - DAY, 'en'), W.removalText(at, at - DAY + 5 * MIN, 'en'), W.removalText(at, at - 23 * HOUR, 'en')],
    ['Removed automatically in 3 days', 'Removed automatically in 5 hours', 'Removed automatically in 20 minutes', 'Removed automatically within a minute',
      'Removed automatically within a minute', 'Removed automatically in 1 day', 'Removed automatically in 1 day', 'Removed automatically in 23 hours'],
    'how long a one-time task has left, in English; hours that round to a whole day are a day');
    eq([W.removalText(at, START, 'zh-cn'), W.removalText(at, at - 5 * HOUR, 'zh-cn'), W.removalText(at, at - 20 * MIN, 'zh-cn'), W.removalText(at, at - 10e3, 'zh-cn')],
      ['3 天后自动移除', '5 小时后自动移除', '20 分钟后自动移除', '1 分钟内自动移除'], 'and in Simplified Chinese');
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(31 * MIN);
    const list = m.sched.list({});
    const ctx = (lang) => ({ now: m.clock.now(), folders: ['/work/project'], machine: 'test-machine', trusted: true, background: true, host: { state: 'ok' }, lang,
      titleOf: () => ({ title: 'Queue', sourceId: 'claude-code', sessionId: sid(1) }) });
    const row = (lang) => V.model(list, ctx(lang)).groups[0].rows[0];
    eq([row('en').status.text, row('en').removal.text, row('zh-cn').removal.text], ['Ran once; finished', 'Removed automatically in 3 days', '3 天后自动移除'],
      'the view\'s row of a one-time task that ran says how long it stays');
    eq(/One-time tasks stay 3 days after they ran or were missed/.test(row('en').removal.title) && /agentTower\.chat\.scheduledTasksRemoveOneTimeAfterDays/.test(row('en').removal.title), true,
      'and its hover text says why, naming the setting');
    eq(/<span class="removal" title="[^"]+">Removed automatically in 3 days<\/span>/.test(V.body(V.model(list, ctx('en')))), true, 'the row draws it');
    const old = V.model({ ...list, tasks: list.tasks.map((x) => ({ ...x, removeAt: undefined })) }, ctx('en')).groups[0].rows[0];
    eq(old.removal, null, 'from a host that gives no time it removes a task at, nothing is said');
    m.sched.stop();
  }
};
