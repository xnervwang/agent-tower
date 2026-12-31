// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new temporary conversation each time, on the host's side, on stand-ins of the module
 * API and a clock of the check's own: the temporary conversations' keeper (src/agent-host/schedule-temps.js), a run's
 * dispatch (schedule-dispatch.js), the core (src/schedules/scheduler.js) and the host's module (schedules.js). One
 * case for each rule:
 *   - the keeper registers the conversation in the session list's record as the schedule's temporary one at once;
 *   - while its run is under way, its turn runs or it waits for the user to approve or answer something, it is not
 *     counted down; once its turn has ended it is, deleteAfterMinutes from then, background work or not, and it is not
 *     deleted before that time, nor while a window shows it; then the host deletes it, with no window open, and its
 *     record goes;
 *   - a window that showed it makes it the user's (the record's `by` changes): the host leaves it, and learns whether
 *     the user kept it or it was deleted;
 *   - one the run sent nothing to is deleted at once;
 *   - a supervisor's, kept with `reopen`: its record says it is not closed while it counts down, a message or a turn
 *     after the countdown began starts it again from that turn's end, and once due it is deleted with no window open;
 *     close() closes it, from the end of its turn, and a closed one is not reopened;
 *   - deleting the task deletes those counting down at once, and one still in its turn once that turn ends;
 *   - what it keeps is on disk: a host started later goes on with it;
 *   - it holds the host while it has one to count down or delete;
 *   - the previous run's temporary conversation holds the next run back while its turn runs, and no more once it is
 *     counted down, deleted or kept;
 *   - a run of such a task registers its conversation, sends the prompt, names it and tells the keeper it was sent;
 *     one whose message did not go is deleted at once; Antigravity's is failed, with the reason, on an agy too old to
 *     delete it or one the host cannot name, and starts on one that can; the core keeps the mark on the target, for
 *     Antigravity too, and archives none of those conversations, also when the task is deleted;
 *   - schedules.list gives each run of such a task what became of its conversation, and schedules.history each run of
 *     its whole history: from the keeper, else, for one older than those it keeps, from the session list's record,
 *     whose absence says it was deleted.
 */
const fs = require('fs');
const path = require('path');

const MIN = 60e3;

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const T = H('schedule-temps.js');
  const S = require(path.join(root, 'src', 'session-store.js'));
  const { createStore, writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };

  let clock = Date.UTC(2026, 11, 21, 17, 0);
  const now = () => clock;
  const cwd = fs.realpathSync(tmp('sched-temp-cwd'));
  const project = S.projectOf([cwd]).key;

  function setup() {
    const base = tmp('sched-temp-base');
    const shared = path.join(tmp('sched-temp-shared'), S.STORE_DIR);
    const store = createStore({ base, now });
    const recs = new Map();
    const deleted = [];
    let windows = 0;
    const api = {
      record: (k) => recs.get(k) || null,
      windows: () => windows,
      sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
      deleteTemporary: async (engine, id) => { deleted.push([engine, id]); recs.delete(`${engine}:${id}`); return { outcome: 'done', reason: '' }; },
    };
    const make = (more = {}) => T.createScheduleTemps(Object.assign({ api, store, shared, now, graceMs: () => 10 * MIN, log: () => {}, passMs: 0, retryMs: MIN }, more));
    return { base, shared, store, recs, deleted, api, make, setWindows: (n) => { windows = n; } };
  }
  const task = { id: 'aaaaaaaaaad1', name: 'Throwaway', target: { kind: 'new', engine: 'claude', cwd, settings: {}, temporary: true } };
  const runOf = (slot) => ({ runId: `${task.id}-${slot}`, slot });
  const sessionRec = (s, sourceId, id) => S.recordIn(s.shared, project, sourceId, id);

  /* ── The keeper ── */
  {
    const s = setup();
    const t = s.make();
    const heard = [];
    t.onHolds((h) => heard.push(h));
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'stopped', attached: 0 });
    t.add(task, runOf(1), { key: 'claude:s1', id: 's1', engine: 'claude', cwd });
    const r0 = sessionRec(s, 'claude-code', 's1');
    eq([r0.found, r0.temp && r0.temp.by, r0.temp && r0.temp.closedAt, t.holds(), heard.slice(-1)[0]], [true, 'schedule', 0, true, true],
      'the conversation is registered at once as the schedule\'s temporary one, in the record of its folder\'s project, and holds the host');
    clock += MIN;
    await t.pass();
    eq([t.runState(task.id, `${task.id}-1`).state, sessionRec(s, 'claude-code', 's1').temp.closedAt], ['running', 0], 'while its run is under way it is not counted down, whatever its state reads');
    t.settled('claude:s1', { sent: true });
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'working', attached: 0 });
    await t.pass();
    eq([t.runState(task.id, `${task.id}-1`).state, t.blocks('claude:s1')], ['running', true], 'while its turn runs it is not counted down, and holds the next run back');
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'waiting', attached: 0 });
    clock += 60 * MIN;
    await t.pass();
    eq([t.runState(task.id, `${task.id}-1`).state, s.deleted, t.blocks('claude:s1')], ['running', [], true], 'while it waits for the user to approve or answer, it is neither counted down nor deleted');
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'background', attached: 0 });
    const ended = clock;
    await t.pass();
    const st = t.runState(task.id, `${task.id}-1`);
    const r1 = sessionRec(s, 'claude-code', 's1').temp;
    eq([st.state, st.deleteAt, r1.by, r1.closedAt, r1.deleteAt, t.blocks('claude:s1')], ['counting', ended + 10 * MIN, 'schedule', ended, ended + 10 * MIN, false],
      'once its turn has ended it is counted down from then, background work or not, in the keeper and in the record alike, and holds no run back');
    clock = ended + 10 * MIN - 1000;
    await t.pass();
    eq(s.deleted, [], 'it is not deleted before its time');
    clock = ended + 10 * MIN + 1000;
    s.setWindows(1);
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'stopped', attached: 1 });
    await t.pass();
    eq(s.deleted, [], 'nor while a window shows it');
    s.setWindows(0);
    s.recs.set('claude:s1', { key: 'claude:s1', state: 'stopped', attached: 0 });
    await t.pass();
    eq([s.deleted, sessionRec(s, 'claude-code', 's1').found, t.runState(task.id, `${task.id}-1`).state, t.holds(), heard.slice(-1)[0]], [[['claude', 's1']], false, 'deleted', false, false],
      'then the host deletes it, with no window open: its record goes, and it no longer holds the host');
    t.dispose();
  }

  /* ── One a window showed ── */
  {
    const s = setup();
    const t = s.make();
    const hostStore = () => S.createStore({ dir: s.shared, key: project, now });
    const windowWrite = (fn) => { const w = hostStore(); fn(w); w.flush(); w.dispose(); };
    for (const id of ['o1', 'o2']) {
      s.recs.set(`codex:${id}`, { key: `codex:${id}`, state: 'stopped', attached: 0 });
      t.add(task, runOf(id === 'o1' ? 11 : 12), { key: `codex:${id}`, id, engine: 'codex', cwd });
      t.settled(`codex:${id}`, { sent: true });
    }
    await t.pass();
    windowWrite((w) => w.setTemp([['codex', 'o1']], { by: 'user', addedAt: clock }));
    windowWrite((w) => w.setTemp([['codex', 'o2']], { by: 'user', addedAt: clock }));
    s.recs.set('codex:o1', { key: 'codex:o1', state: 'working', attached: 1 });
    await t.pass();
    eq([t.runState(task.id, `${task.id}-11`).state, t.blocks('codex:o1'), t.blocks('codex:o2')], ['opened', true, false], 'a window that showed it makes it the user\'s; while it runs it still holds the next run back');
    clock += 30 * MIN;
    s.recs.set('codex:o1', { key: 'codex:o1', state: 'stopped', attached: 0 });
    await t.pass();
    eq(s.deleted, [], 'the host leaves it to the windows, whatever the time');
    windowWrite((w) => w.setTemp([['codex', 'o1']], null));
    windowWrite((w) => w.forget([['codex', 'o2']]));
    await t.pass();
    eq([t.runState(task.id, `${task.id}-11`).state, t.runState(task.id, `${task.id}-12`).state, t.blocks('codex:o1'), t.holds()], ['kept', 'deleted', false, false],
      'it learns that the user kept one, which then holds nothing back, and that a window deleted the other');
    t.dispose();
  }

  /* ── One sent nothing; the task deleted; a host started later ── */
  {
    const s = setup();
    const t = s.make();
    s.recs.set('opencode:u1', { key: 'opencode:u1', state: 'stopped', attached: 0 });
    t.add(task, runOf(21), { key: 'opencode:u1', id: 'u1', engine: 'opencode', cwd });
    t.settled('opencode:u1', { sent: false });
    await t.pass();
    eq([s.deleted, t.runState(task.id, `${task.id}-21`).state], [[['opencode', 'u1']], 'deleted'], 'one the run sent nothing to is deleted at once');

    for (const [id, state] of [['c1', 'stopped'], ['c2', 'working']]) {
      s.recs.set(`opencode:${id}`, { key: `opencode:${id}`, state, attached: 0 });
      t.add(task, runOf(id === 'c1' ? 22 : 23), { key: `opencode:${id}`, id, engine: 'opencode', cwd });
      t.settled(`opencode:${id}`, { sent: true });
    }
    await t.pass();
    eq([t.runState(task.id, `${task.id}-22`).state, t.runState(task.id, `${task.id}-23`).state], ['counting', 'running'], 'of two, one counts down and one is in its turn');
    t.taskDeleted(task.id);
    await t.pass();
    eq(s.deleted.slice(1), [['opencode', 'c1']], 'deleting the task deletes the one counting down at once, and not the one in its turn');
    t.dispose();
    s.recs.set('opencode:c2', { key: 'opencode:c2', state: 'stopped', attached: 0 });
    const later = s.make();
    await later.pass();
    eq([s.deleted.slice(2), later.holds()], [[['opencode', 'c2']], false], 'a host started later reads what was kept on disk: once that turn has ended it is deleted at once, as its task is gone');
    later.dispose();
  }

  /* ── A supervisor's, kept with `reopen` (src/agent-host/host-supervisors.js) ── */
  {
    const s = setup();
    const t = s.make({ by: 'supervisorHost', reopen: true });
    const sup = { id: 'supervisors' };
    s.recs.set('claude:v1', { key: 'claude:v1', state: 'working', attached: 0, lastUserAt: clock });
    eq(t.add(sup, null, { key: 'claude:v1', id: 'v1', engine: 'claude', cwd }), true, 'a supervisor\'s temporary conversation is kept');
    t.settled('claude:v1', { sent: true });
    const by = () => { const r = sessionRec(s, 'claude-code', 'v1'); return r.found ? [r.temp && r.temp.by, r.temp && r.temp.closedAt] : null; };
    await t.pass();
    eq([by(), t.runState('supervisors', '')], [['supervisorHost', 0], { state: 'running', deleteAt: 0 }], 'registered as the host\'s, not counted down while its turn runs');
    s.recs.get('claude:v1').state = 'stopped';
    clock += MIN;
    await t.pass();
    const counting = t.runState('supervisors', '');
    eq([counting.state, counting.deleteAt - clock, by()], ['counting', 10 * MIN, ['supervisorHost', 0]],
      'once its turn has ended it counts down, and its record still says it is not closed, so that it takes the supervisor\'s messages');
    clock += 4 * MIN;
    Object.assign(s.recs.get('claude:v1'), { lastUserAt: clock });
    await t.pass();
    eq(t.runState('supervisors', '').state, 'counting', 'a message after the countdown began, whose turn is already over, starts the countdown again from now');
    eq(t.runState('supervisors', '').deleteAt - clock, 10 * MIN, 'from the end of that turn');
    clock += 2 * MIN;
    s.recs.get('claude:v1').state = 'working';
    await t.pass();
    eq(t.runState('supervisors', ''), { state: 'running', deleteAt: 0 }, 'a turn that runs again cancels the countdown');
    s.recs.get('claude:v1').state = 'stopped';
    await t.pass();
    clock += 10 * MIN + 1;
    s.recs.get('claude:v1').attached = 1;
    await t.pass();
    eq(s.deleted, [], 'not deleted while a window shows it');
    s.recs.get('claude:v1').attached = 0;
    await t.pass();
    eq([s.deleted, sessionRec(s, 'claude-code', 'v1').found, t.holds()], [[['claude', 'v1']], false, false],
      'once due with no page of it open, the host deletes it, with no window open, and its record goes');

    /* close(): the supervisor's --close of one with no tab. */
    s.recs.set('claude:v2', { key: 'claude:v2', state: 'working', attached: 0, lastUserAt: clock });
    t.add(sup, null, { key: 'claude:v2', id: 'v2', engine: 'claude', cwd });
    t.settled('claude:v2', { sent: true });
    eq(t.close('claude:v2'), { deleteAt: 0, inTurn: true }, 'closed in its turn, it counts down once that turn ends');
    s.recs.get('claude:v2').state = 'stopped';
    await t.pass();
    const r2 = sessionRec(s, 'claude-code', 'v2');
    eq([t.runState('supervisors', '') && 'kept', r2.temp && r2.temp.closedAt === clock, r2.temp && r2.temp.deleteAt - clock], ['kept', true, 10 * MIN],
      'then its record says it is closed, so that it takes no more messages, deleted the minutes after');
    clock += MIN;
    s.recs.get('claude:v2').lastUserAt = clock;
    await t.pass();
    eq(sessionRec(s, 'claude-code', 'v2').temp.closedAt > 0, true, 'and a closed one is not reopened');
    eq(t.close('claude:none'), null, 'one the host does not keep is not closed here');
    t.dispose();
  }

  /* ── A run's dispatch ── */
  const dispatchOf = H('schedule-dispatch.js');
  const words = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const { scheduledPrefix } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
  function fakeApi(engine, { deliver = 'submitted', previous = null } = {}) {
    const listeners = new Set();
    const said = { created: [], delivered: [], renamed: [], closed: [] };
    const recs = new Map();
    let n = 0;
    const emit = (key, ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    if (previous) recs.set(previous.key, { key: previous.key, engine, state: previous.state, status: 'idle' });
    const api = {
      windows: () => 0,
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      record: (k) => { const r = recs.get(k); return r ? Object.assign({}, r, { permission: { mode: 'default', rank: [1] } }) : null; },
      create: async (c, opts) => { const key = `${engine}:t${++n}`; said.created.push({ c, opts }); recs.set(key, { key, id: `t${n}`, engine, cwd: c, status: 'idle', state: 'stopped', channel: '' }); return { key, id: `t${n}`, engine }; },
      options: () => [],
      deliver: async (k, text) => {
        said.delivered.push({ key: k, text });
        if (deliver !== 'submitted') return { outcome: 'notReceived', reason: 'it did not take it' };
        setImmediate(() => { for (const ev of [{ type: 'turnStart' }, { type: 'userMessage', text }, { type: 'text', delta: 'PONG' }, { type: 'turnEnd', reason: 'endTurn' }]) emit(k, ev); });
        return { outcome: 'submitted' };
      },
      rename: async (k, title, by) => { said.renamed.push([k, title, by]); return { outcome: 'done' }; },
      close: (k) => { said.closed.push(k); recs.delete(k); return true; },
    };
    return { api, said };
  }
  const SLOT = Date.parse('2026-12-21T07:30:00Z');
  const tempTask = (engine) => ({ id: 'aaaaaaaaaad2', name: 'Throwaway', revision: 1, tz: 'America/Los_Angeles',
    target: { kind: 'new', engine, cwd, settings: { model: '', effort: '', permissionMode: '' }, temporary: true },
    permission: { recorded: '' }, trust: { trusted: true, realPath: cwd, at: 1 } });
  const keeper = (blocks = () => null) => { const log = []; return { log, add: (tk, run, made) => log.push(['add', made.key, made.id, made.engine, made.cwd]), settled: (k, o) => log.push(['settled', k, o.sent]), blocks }; };
  const dispatcher = (api, temps) => dispatchOf.create({ api, temps, settleMs: 0, pollMs: 10, trustOf: () => ({ state: 'trusted' }), archived: () => false, closedTemporary: () => false });
  const runFor = (more = {}) => Object.assign({ prompt: 'Reply with the single word PONG.', slot: SLOT, previousKey: '', onConversation: () => {} }, more);
  {
    const f = fakeApi('claude');
    const k = keeper();
    const r = await dispatcher(f.api, k)(tempTask('claude'), runFor());
    eq([r.outcome, r.conversationKey, k.log, String((f.said.delivered[0] || {}).text || '').startsWith(scheduledPrefix('Throwaway')), f.said.renamed],
      ['done', 'claude:t1', [['add', 'claude:t1', 't1', 'claude', cwd], ['settled', 'claude:t1', true]], true, [['claude:t1', 'Throwaway 2026-12-20', { by: 'user' }]]],
      'a run registers its new conversation as temporary before it sends, sends the prompt, names it the task\'s name and the day, and tells the keeper it was sent');
    const g = fakeApi('codex', { deliver: 'notReceived' });
    const k2 = keeper();
    const x = await dispatcher(g.api, k2)(tempTask('codex'), runFor());
    eq([x.outcome, k2.log.slice(-1)[0]], ['failed', ['settled', 'codex:t1', false]], 'one whose message did not go is told as sent nothing, for the keeper to delete it at once');
    const a = fakeApi('antigravity');
    const y = await dispatcher(a.api, keeper())(Object.assign(tempTask('antigravity'), {}), runFor());
    eq([y.outcome, String(y.reason || ''), a.said.created.length], ['skipped', 'no-window: Antigravity cannot start a conversation while no VS Code window is open', 0],
      'with no window, Antigravity is skipped before anything else');
    const OLD = 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later';
    const a2 = fakeApi('antigravity');
    a2.api.windows = () => 1;
    a2.api.deleteRefusal = async (engine) => (engine === 'antigravity' ? OLD : 'not this one');
    const y2 = await dispatcher(a2.api, keeper())(tempTask('antigravity'), runFor());
    eq([y2.outcome, String(y2.reason || ''), words.reasonText(y2.reason), a2.said.created.length],
      ['failed', `temporary-unsupported: ${OLD}`, `its agent cannot start temporary conversations (${OLD})`, 0],
      'with one, a temporary conversation of Antigravity on an agy too old to delete it fails the run with the reason, starting nothing');
    const a3 = fakeApi('antigravity');
    a3.api.windows = () => 1;
    const y3 = await dispatcher(a3.api, keeper())(tempTask('antigravity'), runFor());
    eq([y3.outcome, String(y3.reason || '').startsWith('temporary-unsupported: Antigravity CLI deletes conversations only from 1.5.19 on'), a3.said.created.length],
      ['failed', true, 0], 'so does one where the host cannot say which agy it runs');
    const a4 = fakeApi('antigravity');
    a4.api.windows = () => 1;
    a4.api.deleteRefusal = async () => '';
    const k4 = keeper();
    const y4 = await dispatcher(a4.api, k4)(tempTask('antigravity'), runFor());
    eq([y4.outcome, y4.conversationKey, k4.log], ['done', 'antigravity:t1', [['add', 'antigravity:t1', 't1', 'antigravity', cwd], ['settled', 'antigravity:t1', true]]],
      'on an agy that can delete it, the run starts its temporary conversation, registered with the keeper as any other');
    const busy = fakeApi('claude', { previous: { key: 'claude:old', state: 'background' } });
    const z = await dispatcher(busy.api, keeper((key) => (key === 'claude:old' ? false : null)))(tempTask('claude'), runFor({ previousKey: 'claude:old' }));
    eq(z.outcome, 'done', 'the previous run\'s temporary conversation counted down holds nothing back, though its record says background work runs');
    const held = fakeApi('claude', { previous: { key: 'claude:old', state: 'stopped' } });
    const w = await dispatcher(held.api, keeper((key) => (key === 'claude:old' ? true : null)))(tempTask('claude'), runFor({ previousKey: 'claude:old' }));
    eq([w.outcome, String(w.reason || '').split(':')[0], held.said.created.length], ['skipped', 'previous-running', 0], 'one the keeper says is still in its turn holds the run back');
  }

  /* ── The core ── */
  {
    const { createScheduler } = require(path.join(root, 'src', 'schedules', 'scheduler.js'));
    const base = tmp('sched-temp-core');
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true });
    const store = createStore({ base, now });
    const retired = [];
    const sch = createScheduler({ store, now, machine: 'm-here', machineLabel: 'here', log: () => {}, onRetire: (tk, keys) => retired.push([tk.id, keys]) });
    const mk = (engine) => sch.create({ task: { name: 'Throwaway', prompt: 'Look.', target: { kind: 'new', engine, cwd, settings: {}, temporary: true }, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' } }, { kind: 'user' });
    const kept = mk('antigravity');
    const made = mk('codex');
    eq([typeof kept.id, store.task(kept.id).target.temporary, typeof made.id, store.task(made.id).target.temporary], ['string', true, 'string', true],
      'the core keeps the mark on the target, also for Antigravity, whose program deletes from some version on: a run says whether the one there can');
    for (let i = 1; i <= 23; i++) store.putRun(made.id, i * 1000, 1, { runId: `${made.id}-${i * 1000}`, slot: i * 1000, catchUp: false, claimedAt: 1, dispatchedAt: 1, endedAt: 2, outcome: 'done', reason: null, conversationKey: `codex:r${i}`, summary: '', seen: true });
    sch.remove({ id: made.id });
    eq(retired, [], 'none of its conversations is handed to be archived, also when the task is deleted');
    sch.stop();
  }

  /* ── The host's module ── */
  {
    const schedules = H('schedules.js');
    const { dirs } = H('dirs.js');
    const { writeTrust } = H('trust.js');
    const base = tmp('sched-temp-module');
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true, deleteAfterMinutes: 25 });
    writeTrust({ base, folder: cwd, trusted: true, writer: {} });
    const handlers = new Map();
    const recs = new Map();
    const api = { handle: (n, fn) => { handlers.set(n, fn); return { dispose: () => handlers.delete(n) }; }, record: (k) => recs.get(k) || null, open: async () => {}, windows: () => 0, emit: () => {}, log: () => {},
      relist: async () => {}, sessions: () => [], hostKeyOf: (s, id) => `${s}:${id}`, sourceIdOf: (e) => e, options: () => [], models: async () => [], runsUnasked: () => null,
      windowAction: async () => ({ outcome: 'noWindow' }), deleteTemporary: async () => ({ outcome: 'done' }) };
    const call = (name, a) => Promise.resolve(handlers.get(name)(a, { pid: 1 }));
    const part = schedules.create({ base, dirs: dirs(base), info: {}, log: () => {}, archiveMs: 3600e3, now, tempPassMs: 0 })(api);
    try {
      eq(part.temps.graceMs(), 25 * MIN, 'the keeper counts down the minutes the windows wrote into enabled.json');
      const made = await call('schedules.create', { task: { name: 'Throwaway', prompt: 'Look.', target: { kind: 'new', engine: 'codex', cwd, settings: {}, temporary: true }, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' } });
      const store = createStore({ base, now });
      store.putRun(made.id, 1000, 1, { runId: `${made.id}-1000`, slot: 1000, catchUp: false, claimedAt: 1, dispatchedAt: 1, endedAt: 2, outcome: 'done', reason: null, conversationKey: 'codex:m1', summary: '', seen: true });
      recs.set('codex:m1', { key: 'codex:m1', state: 'stopped', attached: 0 });
      part.temps.add(store.task(made.id), { runId: `${made.id}-1000`, slot: 1000 }, { key: 'codex:m1', id: 'm1', engine: 'codex', cwd });
      part.temps.settled('codex:m1', { sent: true });
      await part.temps.pass();
      const listed = await call('schedules.list', {});
      const run = listed.tasks.find((x) => x.task.id === made.id).lastRuns[0];
      eq([run.temporary && run.temporary.state, run.temporary && run.temporary.deleteAt, part.holdsHost()], ['counting', clock + 25 * MIN, true],
        'schedules.list gives each run what became of its temporary conversation, and the module holds the host while one counts down');

      /* Two runs older than those the keeper has: one whose conversation the session list still has a record of (kept),
         one whose record went with it. */
      for (const [slot, id] of [[600, 'old2'], [500, 'old1']]) store.putRun(made.id, slot, 1, { runId: `${made.id}-${slot}`, slot, catchUp: false, claimedAt: 1, dispatchedAt: 1, endedAt: 2, outcome: 'done', reason: null, conversationKey: `codex:${id}`, summary: '', seen: true });
      const kept = S.createStore({ dir: path.join(require(path.join(root, 'src', 'files.js')).sharedHome(), S.STORE_DIR), key: T.projectOf(cwd), now });
      kept.setTemp([['codex', 'old2']], null);
      kept.flush();
      kept.dispose();
      const hist = await call('schedules.history', { id: made.id });
      eq((hist.rows || []).map((r) => [r.runId.slice(made.id.length + 1), (r.temporary && r.temporary.state) || '']), [['1000', 'counting'], ['600', ''], ['500', 'deleted']],
        'schedules.history gives each run what became of its temporary conversation: the keeper says it of the runs it keeps; an older one whose record the session list no longer has was deleted');
      await call('schedules.delete', { id: made.id });
      await part.temps.pass();
      eq([part.temps.runState(made.id, `${made.id}-1000`).state, part.holdsHost()], ['deleted', false], 'deleting the task deletes it at once');

      /* A one-time task the scheduler removes on its own, days after it ran (agentTower.chat.scheduledTasksRemoveOneTimeAfterDays):
         its temporary conversation goes at once too, and none is archived. */
      writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true, deleteAfterMinutes: 25, removeOneTimeAfterDays: 1 });
      const at = new Date(clock + 3600e3).toISOString().slice(0, 16);
      const one = await call('schedules.create', { task: { name: 'Throwaway once', prompt: 'Look.', target: { kind: 'new', engine: 'codex', cwd, settings: {}, temporary: true }, schedule: { type: 'at', at }, tz: 'UTC' } });
      store.putRun(one.id, 2000, 1, { runId: `${one.id}-2000`, slot: 2000, catchUp: false, claimedAt: 1, dispatchedAt: 1, endedAt: 2, outcome: 'done', reason: null, conversationKey: 'codex:m2', summary: '', seen: true });
      recs.set('codex:m2', { key: 'codex:m2', state: 'stopped', attached: 0 });
      part.temps.add(store.task(one.id), { runId: `${one.id}-2000`, slot: 2000 }, { key: 'codex:m2', id: 'm2', engine: 'codex', cwd });
      part.temps.settled('codex:m2', { sent: true });
      await part.temps.pass();
      const counting = part.temps.runState(one.id, `${one.id}-2000`);
      store.putState(one.id, Object.assign({}, store.state(one.id), { status: 'done', endedAt: clock - 2 * 24 * 3600e3 }));
      await part.scheduler.tick();
      await part.temps.pass();
      eq([counting && counting.state, !!store.task(one.id), (part.temps.runState(one.id, `${one.id}-2000`) || {}).state, part.holdsHost()], ['counting', false, 'deleted', false],
        'a one-time task the scheduler removes days after it ran has its temporary conversation deleted at once, as the user\'s Delete does');
    } finally { part.dispose(); }
  }
  await wait(1);
};
