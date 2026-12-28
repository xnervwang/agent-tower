// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new conversation each time, on the host's side, on stand-ins of the module API: a
 * run's dispatch (src/agent-host/schedule-dispatch.js), the host's module (src/agent-host/schedules.js) and the
 * permission reader's startsUnasked (src/schedules/permission.js). One case for each rule:
 *   - a run starts the conversation in the task's folder with its engine and run settings, opens no tab, hands its key
 *     before it sends, sends the prompt under the task's first line, ends done with the reply, and names the
 *     conversation the task's name and the day in the task's zone; one whose message was not taken is not named;
 *   - a mode or an effort the new conversation starts in otherwise is set; one it does not offer fails the run,
 *     settings-refused, the conversation let go with nothing sent;
 *   - the conversation the task's latest run started still running skips the run, previous-running; a folder not there
 *     skips it, folder-changed; neither starts a conversation;
 *   - a new conversation that runs every tool unasked is not sent to unless the user confirmed it for the task;
 *   - with no window, an agent the host cannot start a conversation of without one is skipped, no-window;
 *   - the module makes such a task only in a folder the windows trust, and one whose conversations run every tool
 *     unasked only with the user's confirmation, also when a change makes it so;
 *   - schedules.newChoices gives the agent's models and the efforts and modes a conversation of it offers, each mode
 *     saying whether it runs every tool unasked;
 *   - the conversations a deleted task started are archived through a window, the one that still runs once it ends,
 *     one no window lists once one does, none while no window is open;
 *   - resuming such a task paused because a conversation ran with more unasked takes the next one's mode.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const dispatchOf = H('schedule-dispatch.js');
  const schedules = H('schedules.js');
  const { dirs } = H('dirs.js');
  const { writeTrust } = H('trust.js');
  const P = require(path.join(root, 'src', 'schedules', 'permission.js'));
  const { createStore, writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };
  const { scheduledPrefix } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const SLOT = Date.parse('2026-12-21T07:30:00Z');

  /* ---------- permission.js startsUnasked ---------- */
  eq([P.startsUnasked('claude', 'bypassPermissions'), P.startsUnasked('claude', 'acceptEdits'), P.startsUnasked('claude', ''),
    P.startsUnasked('codex', 'full-access'), P.startsUnasked('codex', 'ask'), P.startsUnasked('codex', 'auto-review'),
    P.startsUnasked('opencode', 'build', { runsUnasked: () => true }), P.startsUnasked('opencode', 'build', { runsUnasked: () => false }), P.startsUnasked('antigravity', 'x')],
  [true, false, false, true, false, false, true, false, false],
  'a new conversation runs every tool unasked in Claude Code\'s bypassPermissions, Codex\'s Full access, and OpenCode\'s with its permission prompts off; in no other mode');

  /* ---------- a run's dispatch ---------- */
  /* The module API of a host whose create() makes conversation <engine>:n<k> in the folder asked, offering `options`
     (its mode and effort as given, else the first offered), with permission `permission(mode)`; deliver() answers as
     `deliver` says and plays a turn replying `reply`. */
  function fakeApi(engine, { windows = 0, options = null, permission = (m) => ({ mode: m || 'default', rank: [1] }), deliver = 'submitted', previous = null } = {}) {
    const listeners = new Set();
    const said = { created: [], set: [], delivered: [], renamed: [], closed: [], order: [] };
    const recs = new Map();
    let n = 0;
    const offered = options || [{ id: 'mode', name: 'Mode', values: ['default', 'acceptEdits', 'plan'] }, { id: 'effort', name: 'Effort', values: ['low', 'high'] }];
    const emit = (key, ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    if (previous) recs.set(previous.key, { key: previous.key, engine, state: previous.state, status: 'idle' });
    const api = {
      windows: () => windows,
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      record: (k) => { const r = recs.get(k); return r ? Object.assign({}, r, { permission: r.permission ? r.permission() : null }) : null; },
      create: async (cwd, opts) => {
        const key = `${engine}:n${++n}`;
        said.created.push({ cwd, opts });
        said.order.push('create');
        const asked = (o) => (o.id === 'mode' ? opts.permissionMode : o.id === 'effort' ? opts.effort : '');
        const vals = Object.fromEntries(offered.map((o) => [o.id, o.values.includes(asked(o)) ? asked(o) : o.values[0]]));
        recs.set(key, { key, id: `n${n}`, engine, cwd, status: 'idle', state: 'stopped', channel: '', vals, permission: () => permission(vals.mode) });
        return { key, id: `n${n}`, engine };
      },
      options: (k) => { const r = recs.get(k); return r ? offered.map((o) => ({ id: o.id, name: o.name, value: r.vals[o.id], values: o.values.map((v) => ({ value: v, name: v })) })) : []; },
      setOption: async (k, id, value) => { said.set.push([id, value]); recs.get(k).vals[id] = value; return { outcome: 'set' }; },
      deliver: async (k, text) => {
        said.delivered.push({ key: k, text });
        said.order.push('deliver');
        if (deliver !== 'submitted') return { outcome: 'notReceived', reason: 'it did not take it' };
        setImmediate(() => { for (const ev of [{ type: 'turnStart' }, { type: 'userMessage', text }, { type: 'text', delta: 'PONG' }, { type: 'turnEnd', reason: 'endTurn' }]) emit(k, ev); });
        return { outcome: 'submitted' };
      },
      rename: async (k, title, by) => { said.renamed.push([k, title, by]); return { outcome: 'done' }; },
      close: (k) => { said.closed.push(k); recs.delete(k); return true; },
      open: async () => { throw new Error('a run that starts a conversation opens none'); },
    };
    return { api, said };
  }
  const folder = tmp('sched-new-folder');
  const taskOf = (engine, settings = {}, more = {}) => ({ id: 'aaaaaaaaaaa2', name: 'Fresh start', revision: 1, tz: 'America/Los_Angeles',
    target: { kind: 'new', engine, cwd: folder, settings: Object.assign({ model: '', effort: '', permissionMode: '' }, settings) },
    permission: { recorded: '' }, trust: { trusted: true, realPath: fs.realpathSync(folder), at: 1 }, ...more });
  const dispatcher = (api, more = {}) => dispatchOf.create(Object.assign({ api, settleMs: 0, pollMs: 10, trustOf: () => ({ state: 'trusted' }), archived: () => false, closedTemporary: () => false }, more));
  const runOf = (more = {}) => { const handed = []; return Object.assign({ prompt: 'Reply with the single word PONG.', slot: SLOT, previousKey: '', onConversation: (k) => handed.push(k), handed }, more); };

  {
    const f = fakeApi('claude');
    const run = runOf();
    const r = await dispatcher(f.api)(taskOf('claude', { model: 'opus', effort: 'high', permissionMode: 'acceptEdits' }), run);
    eq([r.outcome, r.reason, r.conversationKey, r.summary], ['done', null, 'claude:n1', 'PONG'], 'a run starts a new conversation, sends the prompt and ends done with the reply');
    eq(f.said.created, [{ cwd: folder, opts: { engine: 'claude', model: 'opus', effort: 'high', permissionMode: 'acceptEdits' } }], 'it starts it in the task\'s folder with the task\'s engine, model, effort and mode');
    eq([run.handed, f.said.order], [['claude:n1'], ['create', 'deliver']], 'it hands the conversation\'s key to the core before it sends anything');
    eq([String((f.said.delivered[0] || {}).text || '').startsWith(scheduledPrefix('Fresh start')), f.said.set], [true, []], 'the prompt goes under the task\'s first line; nothing is set that it started in');
    eq(f.said.renamed, [['claude:n1', 'Fresh start 2026-12-20', { by: 'user' }]], 'and the conversation is named the task\'s name and the day of the run in the task\'s zone');
  }
  {
    const f = fakeApi('codex', { options: [{ id: 'mode', name: 'Mode', values: ['ask', 'auto-review', 'full-access'] }, { id: 'effort', name: 'Effort', values: ['medium', 'high'] }] });
    const g = await dispatcher(f.api)(taskOf('codex', { permissionMode: 'auto-review' }), runOf());
    eq([g.outcome, f.said.created[0].opts, f.said.set], ['done', { engine: 'codex', permissionMode: 'auto-review' }, []], 'a mode the engine takes when it starts the conversation is not set again');
    f.api.create = ((make) => async (cwd, opts) => make(cwd, Object.assign({}, opts, { permissionMode: '', effort: '' })))(f.api.create);
    const h = await dispatcher(f.api)(taskOf('codex', { permissionMode: 'auto-review', effort: 'high' }), runOf());
    eq([h.outcome, f.said.set], ['done', [['mode', 'auto-review'], ['effort', 'high']]], 'a mode or an effort it started in otherwise is set as its page\'s menu sets it');
    const before = f.said.delivered.length;
    const x = await dispatcher(f.api)(taskOf('codex', { effort: 'ultra' }), runOf());
    eq([x.outcome, String(x.reason || '').split(':')[0], x.conversationKey, f.said.delivered.length - before, f.said.closed], ['failed', 'settings-refused', 'codex:n3', 0, ['codex:n3']],
      'an effort the new conversation does not offer fails the run, the conversation let go with nothing sent');
  }
  {
    const f = fakeApi('claude', { previous: { key: 'claude:old', state: 'working' } });
    const r = await dispatcher(f.api)(taskOf('claude'), runOf({ previousKey: 'claude:old' }));
    eq([r.outcome, String(r.reason || '').split(':')[0], f.said.created.length], ['skipped', 'previous-running', 0], 'while the conversation the task\'s latest run started still runs, the run is skipped');
    const g = fakeApi('claude', { previous: { key: 'claude:old', state: 'stopped' } });
    eq((await dispatcher(g.api)(taskOf('claude'), runOf({ previousKey: 'claude:old' }))).outcome, 'done', 'once it has stopped, the next run goes on');
    const h = fakeApi('claude');
    const gone = await dispatcher(h.api)(taskOf('claude', {}, { target: { kind: 'new', engine: 'claude', cwd: path.join(folder, 'not-there'), settings: {} } }), runOf());
    eq([gone.outcome, String(gone.reason || '').split(':')[0], h.said.created.length], ['skipped', 'folder-changed', 0], 'a folder that is not there skips the run, starting nothing');
  }
  {
    const unasked = (m) => (m === 'bypassPermissions' ? { mode: 'bypassPermissions', rank: [4] } : { mode: m || 'default', rank: [1] });
    const opts = [{ id: 'mode', name: 'Mode', values: ['default', 'bypassPermissions'] }];
    const f = fakeApi('claude', { options: opts, permission: unasked });
    const r = await dispatcher(f.api)(taskOf('claude', { permissionMode: 'bypassPermissions' }), runOf());
    eq([r.outcome, String(r.reason || '').split(':')[0], f.said.delivered.length, f.said.closed], ['skipped', 'permission-widened', 0, ['claude:n1']],
      'a new conversation that runs every tool unasked is not sent to unless the user confirmed it for the task');
    const g = fakeApi('claude', { options: opts, permission: unasked });
    const recorded = [];
    const ok = await dispatcher(g.api, { onRecorded: (t, m) => recorded.push(m) })(taskOf('claude', { permissionMode: 'bypassPermissions' }, { permission: { recorded: '', unasked: true } }), runOf());
    eq([ok.outcome, g.said.delivered.length, recorded], ['done', 1, ['bypassPermissions']], 'confirmed, it is sent to, and the task keeps the mode it found');
  }
  {
    const f = fakeApi('antigravity');
    const r = await dispatcher(f.api)(taskOf('antigravity'), runOf());
    eq([r.outcome, String(r.reason || ''), f.said.created.length], ['skipped', 'no-window: Antigravity cannot start a conversation while no VS Code window is open', 0],
      'with no window, a run of an agent the host cannot start a conversation of without one is skipped, no-window');
    const g = fakeApi('antigravity', { windows: 1 });
    eq((await dispatcher(g.api)(taskOf('antigravity'), runOf())).outcome, 'done', 'with a window open it goes on');
  }
  {
    const f = fakeApi('claude', { deliver: 'notReceived' });
    const r = await dispatcher(f.api)(taskOf('claude'), runOf());
    eq([r.outcome, String(r.reason || '').split(':')[0], f.said.renamed], ['failed', 'not-received', []], 'a conversation that did not take the message is not named');
  }

  /* ---------- the host's module ---------- */
  function hostApi({ windows = 0 } = {}) {
    const handlers = new Map(), recs = new Map(), archived = [];
    let w = windows;
    let answer = (ids) => ids.map((sessionId) => ({ sessionId, outcome: 'archived', reason: '' }));
    const engine = (k) => k.slice(0, k.indexOf(':'));
    return {
      handlers, recs, archived, setWindows: (n) => { w = n; }, answerWith: (fn) => { answer = fn; },
      call: (name, a) => Promise.resolve(handlers.get(name)(a === undefined ? {} : a, { pid: 1 })),
      api: { handle: (n, fn) => { handlers.set(n, fn); return { dispose: () => handlers.delete(n) }; }, record: (k) => recs.get(k) || null,
        open: async () => {}, windows: () => w, emit: () => {}, log: () => {}, relist: async () => {},
        sessions: () => [...recs.values()].filter((r) => r.open).map((r) => ({ key: r.key, sourceId: engine(r.key) === 'claude' ? 'claude-code' : engine(r.key), sessionId: r.key.slice(r.key.indexOf(':') + 1), engine: engine(r.key), open: true })),
        hostKeyOf: (sourceId, id) => `${sourceId === 'claude-code' ? 'claude' : sourceId}:${id}`,
        sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
        options: (k) => (recs.get(k) ? recs.get(k).options : []),
        models: async (e) => (e === 'codex' ? [{ id: 'gpt-x', name: 'GPT X' }] : []),
        runsUnasked: () => null,
        windowAction: async (name, args) => { if (name !== 'archive') return { outcome: 'noWindow' }; archived.push(args); return answer(args.sessionIds); } },
    };
  }
  const newTask = (cwd, settings = {}, more = {}) => Object.assign({ name: 'Fresh start', prompt: 'Look at the queue.', target: { kind: 'new', engine: 'codex', cwd, settings: Object.assign({ model: '', effort: '', permissionMode: 'ask' }, settings) },
    schedule: { type: 'every', minutes: 60 }, tz: 'UTC' }, more);
  {
    const base = tmp('sched-new-module');
    const d = dirs(base);
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true });
    const f = hostApi();
    const part = schedules.create({ base, dirs: d, info: {}, log: () => {}, archiveMs: 3600e3 })(f.api);
    try {
      const trusted = tmp('sched-new-trusted'), untrusted = tmp('sched-new-untrusted');
      writeTrust({ base, folder: trusted, trusted: true, writer: {} });
      writeTrust({ base, folder: untrusted, trusted: false, writer: {} });
      const word = (r) => String((r && r.refused) || '').split(':')[0];
      eq(word(await f.call('schedules.create', { task: newTask(untrusted) })), 'untrusted', 'a task that starts a new conversation is not made in a folder the windows do not trust');
      eq(word(await f.call('schedules.create', { task: newTask(tmp('sched-new-unknown')) })), 'untrusted', 'nor in one they have not said they trust');
      const made = await f.call('schedules.create', { task: newTask(trusted) });
      const kept = JSON.parse(fs.readFileSync(path.join(base, 'schedules', 'tasks', `${made.id}.json`), 'utf8'));
      eq([typeof made.id, kept.trust && kept.trust.trusted, kept.trust && kept.trust.realPath], ['string', true, fs.realpathSync(trusted)], 'in a trusted one it is made, keeping the folder\'s real path');
      eq(word(await f.call('schedules.create', { task: newTask(trusted, { permissionMode: 'full-access' }) })), 'unasked-unconfirmed',
        'one whose conversations would run every tool unasked is refused without the user\'s confirmation');
      const sure = await f.call('schedules.create', { task: newTask(trusted, { permissionMode: 'full-access' }, { permission: { recorded: '', unasked: true } }) });
      eq(typeof sure.id, 'string', 'with it, it is made');
      eq(word(await f.call('schedules.update', { id: made.id, revision: 1, patch: { target: newTask(trusted, { permissionMode: 'full-access' }).target } })), 'unasked-unconfirmed',
        'and a change to such a mode is refused without it too');

      /* What the form is offered. */
      f.recs.set('codex:open1', { key: 'codex:open1', open: true, options: [{ id: 'effort', name: 'Effort', value: 'medium', values: [{ value: 'medium', name: 'medium' }, { value: 'high', name: 'high' }] },
        { id: 'mode', name: 'Mode', value: 'ask', values: [{ value: 'ask', name: 'Ask for approval' }, { value: 'full-access', name: 'Full access' }, { value: 'custom', name: 'Custom', disabledBy: 'requirements' }] }] });
      eq(await f.call('schedules.newChoices', { engine: 'codex' }), { models: [{ id: 'gpt-x', name: 'GPT X' }], efforts: [{ value: 'medium', name: 'medium' }, { value: 'high', name: 'high' }],
        modes: [{ value: 'ask', name: 'Ask for approval', unasked: false }, { value: 'full-access', name: 'Full access', unasked: true }], defaultUnasked: false },
      'the form is offered the agent\'s models, and the efforts and modes a conversation of it offers, each mode saying whether it runs every tool unasked');
      eq(await f.call('schedules.newChoices', { engine: 'claude' }), { models: [], efforts: [], modes: [], defaultUnasked: false }, 'with no conversation of the agent open, no effort or mode is offered');
      f.recs.set('claude:open2', { key: 'claude:open2', open: true, options: [{ id: 'mode', name: 'Permission mode', value: 'default',
        values: [{ value: 'default', name: 'Ask before edits' }, { value: 'bypassPermissions', name: 'Bypass permissions' }] }] });
      eq((await f.call('schedules.newChoices', { engine: 'claude' })).modes, [{ value: 'default', name: 'Ask before edits', unasked: false }, { value: 'bypassPermissions', name: 'Bypass permissions', unasked: true }],
        'a Claude Code conversation\'s Bypass permissions is offered as any of its modes, saying that it runs every tool unasked');

      /* The conversations a deleted task started. */
      const store = createStore({ base });
      const runRec = (slot, key) => ({ runId: `${made.id}-${slot}`, slot, catchUp: false, claimedAt: slot, dispatchedAt: slot, endedAt: slot + 1, outcome: 'done', reason: null, conversationKey: key, summary: '', seen: true });
      store.putRun(made.id, 1000, 1, runRec(1000, 'codex:a1'));
      store.putRun(made.id, 2000, 1, runRec(2000, 'codex:a2'));
      store.putRun(made.id, 3000, 1, runRec(3000, 'codex:a3'));
      f.recs.set('codex:a2', { key: 'codex:a2', state: 'working' });
      eq((await f.call('schedules.delete', { id: made.id })).deleted, true, 'the task is deleted');
      await part.archive();
      eq([store.archiveDue(), f.archived], [[{ id: made.id, keys: ['codex:a1', 'codex:a2', 'codex:a3'] }], []], 'with no window open, the conversations it started wait to be archived');
      f.setWindows(1);
      f.answerWith((ids) => ids.map((sessionId) => ({ sessionId, outcome: sessionId === 'a3' ? 'notListed' : 'archived', reason: '' })));
      await part.archive();
      eq([f.archived, store.archiveDue()], [[{ sourceId: 'codex', sessionIds: ['a1', 'a3'] }], [{ id: made.id, keys: ['codex:a2', 'codex:a3'] }]],
        'with one, they are archived as the session list\'s Archive does it; the one that still runs waits, and so does one no window lists');
      f.recs.set('codex:a2', { key: 'codex:a2', state: 'stopped' });
      f.answerWith((ids) => ids.map((sessionId) => ({ sessionId, outcome: 'archived', reason: '' })));
      await part.archive();
      eq([f.archived.length, f.archived[1], store.archiveDue()], [2, { sourceId: 'codex', sessionIds: ['a2', 'a3'] }, []], 'once it has ended and a window lists the other, both are archived and the list is gone');

      /* Resuming a task paused because a conversation ran with more unasked. */
      const kept2 = store.task(sure.id);
      store.putTask(Object.assign({}, kept2, { permission: { recorded: 'approval=on-request sandbox=workspaceWrite reviewer=user', unasked: true } }));
      store.putState(sure.id, Object.assign({}, store.state(sure.id), { status: 'paused', pausedReason: 'permission-widened' }));
      const res = await f.call('schedules.resume', { id: sure.id });
      eq([res.state && res.state.status, store.task(sure.id).permission], ['active', { recorded: '', unasked: true }], 'resumed, it takes the mode its next conversation finds');
    } finally { part.dispose(); }
  }
  await until(() => true);
};
