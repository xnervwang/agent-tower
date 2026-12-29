// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that one of Agent Tower's scheduled tasks will wake counts as having an alarm of its own
 * (src/schedules/wakes.js, which the supervisors' tables in a window and in the conversation host use): a task of this
 * machine, active, approved at its revision and not expired, sending to that conversation, while the windows' switch
 * is on. Its supervisor is then not told that it stopped 20 minutes ago with rows in progress (src/supervisors/
 * notices.js), as with a scheduled prompt or a wake-up of its own.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64eeeeee-0000-4000-8000-0000000000f1', M = '64eeeeee-0000-4000-8000-0000000000f2', OTHER = '64eeeeee-0000-4000-8000-0000000000f3';

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const { createWakes } = S('wakes.js');
  const base = tmp('sched-wakes');
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => clock });
  store.ready();
  const switchOn = (enabled, runInBackground = true) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled, runInBackground });
  switchOn(true);
  const sched = createScheduler({ store, now: () => clock, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true, log: () => {},
    timers: { setTimeout: () => 0, clearTimeout: () => {} } });
  const target = (id, engine = 'claude') => ({ kind: 'conversation', key: `${engine}:${id}`, engine, sessionId: id, cwd: '/work/project' });
  const make = (over, by) => sched.create({ task: Object.assign({ name: 'T', prompt: 'p', target: target(M), schedule: { type: 'every', minutes: 30 }, tz: 'UTC' }, over) }, by).id;
  const wakesNow = () => createWakes({ base, machine: 'test-machine', now: () => clock, cacheMs: 0 });

  const active = make({});
  eq([...wakesNow().keys()], [`claude:${M}`], 'an active, approved task of this machine wakes the conversation it sends to');
  const w = wakesNow();
  eq([w.has('claude-code', M), w.has('claude-code', OTHER), w.has('codex', M)], [true, false, false], 'named by the session list\'s source id and session id');
  sched.pause({ id: active });
  eq(wakesNow().keys().size, 0, 'a paused one wakes nothing');
  sched.resume({ id: active });
  make({ target: target(OTHER) }, { kind: 'model', key: `claude:${OTHER}` });
  eq([...wakesNow().keys()], [`claude:${M}`], 'nor does one that waits for the user\'s approval');
  const later = make({ target: target('ses_0000000000000000000000aa', 'opencode'), expiresAt: clock + 60e3 });
  eq(wakesNow().has('opencode', 'ses_0000000000000000000000aa'), true, 'a task for an OpenCode conversation wakes it, under either of OpenCode\'s source ids');
  clock += 2 * 60e3;
  eq([wakesNow().has('opencode', 'ses_0000000000000000000000aa'), !!later], [false, true], 'and stops waking it once it has expired');
  const elsewhere = make({ target: target('00000000-0000-4000-8000-0000000000aa') });
  store.putTask(Object.assign({}, store.task(elsewhere), { machine: 'another-machine' }));
  eq(wakesNow().has('claude-code', '00000000-0000-4000-8000-0000000000aa'), false, 'nor does a task of another machine, which this one does not run');
  switchOn(false);
  eq(wakesNow().keys().size, 0, 'with scheduled tasks off, none wakes anything');
  switchOn(true, false);
  eq(wakesNow().keys().size, 0, 'nor with background running off');
  switchOn(true);
  const rows = [{ key: SUP, sourceId: 'claude-code', sessionId: SUP }, { key: M, sourceId: 'claude-code', sessionId: M }];
  const marked = wakesNow().mark(rows);
  eq([marked[0] === rows[0], marked[0].alarm, marked[1].alarm, rows[1].alarm], [true, undefined, true, undefined], 'mark() sets alarm on the rows a task wakes, leaving the others and the rows given as they are');

  /* ── The supervisor's notice ── */
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const run = async (wakes) => {
    let t = 2.2e12;
    const dir = tmp('sup-sched-stall');
    const plan = path.join(dir, `${M}.json`);
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
    const rowsOf = () => wakes.mark([{ key: SUP, sourceId: 'claude-code', sessionId: SUP, title: 'Lead', activity: 'stopped', running: true, open: true },
      { key: M, sourceId: 'claude-code', sessionId: M, title: 'Build', activity: 'stopped', running: true, open: true, plan, lastActiveAt: t - 30 * 60000 }]);
    const sent = [];
    const svc = service.create({ dir, pid: process.pid, now: () => t, sessions: rowsOf, actsFor: (k) => k === SUP,
      deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
    try {
      table.setManaged(SUP, [M], { [M]: 'Build' }, { dir, title: 'Lead', now: t });
      await svc.pass(); t += 61000; await svc.pass();
      return sent.filter(([k, text]) => k === SUP && /has been stopped for \d+ minutes/.test(text)).length;
    } finally { svc.dispose(); }
  };
  eq(await run({ mark: (r) => r }), 1, 'a stopped conversation with rows in progress and no task for it is told to its supervisor');
  eq(await run(wakesNow()), 0, 'one a scheduled task will wake is not');
  sched.stop();

  /* ── The supervisor skill ── */
  const skill = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const copies = ['chat/claude-plugin/agent-work-plan/skills/supervisor/SKILL.md', 'chat/codex-plugin/agent-work-plan/skills/supervisor/SKILL.md', 'chat/opencode-plugin/skills/supervisor/SKILL.md'];
  eq(copies.map((c) => /## Scheduled tasks\n\n[^\n]*the task wakes it[^\n]*\n\n[^\n]*you can request a scheduled task yourself\.[^\n]*Set `to` to the key of a conversation you lead, or `new_in`[^\n]*waits for the user's approval[^\n]*/.test(skill(c))), [true, true, true],
    'each agent\'s supervisor skill says a scheduled task wakes its conversation, and that a supervisor may ask for one for a conversation it leads or a new one, which waits for the user\'s approval');
  const codex = skill(copies[1]);
  eq([/background process keeps a conversation with a wake-up open/.test(codex), /only while a VS Code window with Agent Tower shows the conversation, also when Agent Tower's background process runs\nit: with its tabs closed it is not sent/.test(codex)],
    [false, true], 'Codex\'s says a wake-up goes out only while a window shows the conversation, as src/engines/codex/wakeup.js sends it');
};
