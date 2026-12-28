// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What wires the scheduled tasks to the rest, every entry over autostart.js's table in memory (fake()), never the
 * crontab:
 *   - each engine's reading of a conversation's permission mode, and which change of it is wider
 *     (src/schedules/permission.js);
 *   - the host's module (src/agent-host/schedules.js): a task made from a window keeps its conversation's mode and its
 *     folder's real path; resuming one paused for a wider mode takes the mode it is in now; the entry that starts the
 *     host with VS Code closed is made when the module starts and after the requests, there while a task wants it and
 *     the user allowed it, failed with its reason in schedules.list; a host no window reached runs nothing once no
 *     editor keeps a copy of Agent Tower, and holdsHost() is false;
 *   - the window (src/scheduled-tasks/window.js): the first task that runs with VS Code closed asks once; refused, the
 *     task stays and the view's toggle button Run While Closed is not pressed, a click on it writing the entry later;
 *     the window makes the entry with its extensions folder and asks the host to make it again; one that could not be
 *     written is said, with why;
 *   - the summary's lines about what the launcher could not do (summary.js launcherNews).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const P = require(path.join(root, 'src', 'schedules', 'permission.js'));
  const autostart = H('autostart.js');
  const launcher = H('launcher.js');
  const { dirs } = H('dirs.js');
  const schedules = H('schedules.js');
  const { writeTrust } = H('trust.js');
  const { writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* ---------- the permission modes ---------- */
  {
    const conv = (o) => o;
    eq(P.read('claude', conv({ permissionMode: () => 'acceptEdits' })), { mode: 'acceptEdits', rank: [2] }, 'Claude Code: its mode as the conversation reports it');
    eq(P.read('claude', conv({ permissionMode: () => '' })), null, 'Claude Code: none before its program has said');
    eq(P.read('codex', conv({ policy: () => ({ approvalPolicy: 'on-request', sandbox: { type: 'workspaceWrite' }, approvalsReviewer: 'user' }) })),
      { mode: 'approval=on-request sandbox=workspaceWrite reviewer=user', rank: [1, 1, 0] }, 'Codex: its approval policy, sandbox and reviewer');
    eq(P.read('codex', conv({ policy: () => ({ approvalPolicy: { granular: {} }, sandbox: null, profile: ':read-only' }) })).mode, 'approval=granular sandbox=readOnly reviewer=user',
      'Codex: a granular policy, and the sandbox its permission profile names');
    eq([P.read('opencode', conv({}), { runsUnasked: () => false }).mode, P.read('opencode', conv({ runsUnasked: () => true })).mode], ['asks', 'unasked'], 'OpenCode: whether its prompts are on');
    eq(P.read('other', conv({})), null, 'an engine with no reader gives none');
    const agy = (mode) => conv({ options: () => [{ id: 'effort', value: 'high' }, { id: 'mode', value: mode }] });
    eq([P.read('antigravity', agy('accept-edits'), { runsUnasked: () => false }), P.read('antigravity', agy('auto'), { runsUnasked: () => true }), P.read('antigravity', agy('default'))],
      [{ mode: 'mode=accept-edits skip=0', rank: [2, 0] }, { mode: 'mode=auto skip=1', rank: [3, 1] }, { mode: 'mode=default skip=0', rank: [1, 0] }],
      'Antigravity: its mode option as agy reports it, and whether agy starts with --dangerously-skip-permissions (none known counts as not)');
    eq([P.read('antigravity', agy('agent')), P.read('antigravity', conv({ options: () => [] })), P.read('antigravity', conv({}))], [null, null, null],
      'Antigravity: none for a mode agy does not name here, or no mode option');
    eq([P.wider('antigravity', 'mode=accept-edits skip=0', 'mode=default skip=0'), P.wider('antigravity', 'mode=auto skip=0', 'mode=accept-edits skip=0'),
      P.wider('antigravity', 'mode=plan skip=0', 'mode=default skip=0'), P.wider('antigravity', 'mode=default skip=1', 'mode=auto skip=0'), P.wider('antigravity', 'mode=default skip=0', 'mode=auto skip=0')],
    [true, true, false, true, false], 'Antigravity: accept-edits and auto are wider than default, plan is not, skipping permissions is wider in any mode, narrower is not');
    eq([P.wider('antigravity', 'mode=auto skip=0', ''), P.wider('antigravity', 'mode=default skip=1', '')], [false, true],
      'Antigravity: with no mode kept, only skipping permissions runs every tool without asking (auto still asks before irreversible actions)');
    eq([P.startsUnasked('antigravity', 'auto', { runsUnasked: () => false }), P.startsUnasked('antigravity', 'default', { runsUnasked: () => true }), P.startsUnasked('antigravity', 'auto')],
      [false, true, false], 'Antigravity: a new conversation runs every tool unasked only when agy skips permissions');
    eq([P.skipsPermissions(['--dangerously-skip-permissions']), P.skipsPermissions(['--mode', 'auto', '--dangerously-skip-permissions=true']), P.skipsPermissions(['--dangerously-skip-permissions=false']),
      P.skipsPermissions(['--mode', 'auto']), P.skipsPermissions(undefined)], [true, true, false, false, false], 'agy\'s arguments skip permissions with the flag, unless it is set to false');
    eq([P.wider('claude', 'bypassPermissions', 'default'), P.wider('claude', 'acceptEdits', 'default'), P.wider('claude', 'plan', 'default'), P.wider('claude', 'default', 'acceptEdits')],
      [true, true, false, false], 'Claude Code: bypass and accept-edits are wider than default; plan is not; narrower is not');
    const cx = (a, s, r = 'user') => `approval=${a} sandbox=${s} reviewer=${r}`;
    eq([P.wider('codex', cx('never', 'workspaceWrite'), cx('on-request', 'workspaceWrite')), P.wider('codex', cx('on-request', 'dangerFullAccess'), cx('on-request', 'workspaceWrite')),
      P.wider('codex', cx('on-request', 'workspaceWrite', 'auto_review'), cx('on-request', 'workspaceWrite')), P.wider('codex', cx('untrusted', 'readOnly'), cx('on-request', 'workspaceWrite'))],
    [true, true, true, false], 'Codex: approvals never asked, full access, or an automatic reviewer are each wider');
    eq([P.wider('opencode', 'unasked', 'asks'), P.wider('opencode', 'asks', 'unasked')], [true, false], 'OpenCode: prompts turned off is wider');
    eq([P.wider('claude', 'acceptEdits', ''), P.wider('claude', 'bypassPermissions', ''), P.wider('codex', cx('never', 'dangerFullAccess'), ''), P.wider('codex', cx('never', 'workspaceWrite'), '')],
      [false, true, true, false], 'with no mode kept, only one that runs every tool without asking is wider');
  }

  /* ---------- the host's module ---------- */
  const fakeApi = (o = {}) => {
    const handlers = new Map(), recs = new Map(), opened = [];
    let windows = o.windows || 0;
    return {
      handlers, recs, opened, setWindows: (n) => { windows = n; },
      call: (name, a) => Promise.resolve(handlers.get(name)(a === undefined ? {} : a, { pid: 1 })),
      api: { handle: (n, fn) => { handlers.set(n, fn); return { dispose: () => handlers.delete(n) }; }, record: (k) => recs.get(k) || null,
        open: async (id) => { opened.push(id); }, windows: () => windows, emit: () => {}, log: () => {}, sessions: () => [], relist: async () => {} },
    };
  };
  const counting = (backend) => {
    const calls = [];
    return { calls, reconcile: (o) => { calls.push({ wanted: o.wanted, dirs: o.extensionDirs || [] }); return autostart.reconcile(o); }, backend };
  };
  const SID = '00000000-0000-4000-8000-000000000101';
  const taskOf = (cwd, extra = {}) => ({ name: 'Morning triage', prompt: 'Look at the queue.', target: { kind: 'conversation', key: `claude:${SID}`, engine: 'claude', sessionId: SID, cwd },
    schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: 'America/Los_Angeles', ...extra });
  {
    const base = tmp('wiring-host');
    const d = dirs(base);
    const sw = path.join(base, 'schedules', 'enabled.json');
    writeJson(sw, { format: 1, writer: {}, enabled: true });
    const f = fakeApi({ windows: 1 });
    f.recs.set(`claude:${SID}`, { key: `claude:${SID}`, permission: { mode: 'default', rank: [1] } });
    const table = autostart.fake({ d });
    const as = counting(table);
    const part = schedules.create({ base, dirs: d, info: {}, log: () => {}, autostart: as })(f.api);
    try {
      await until(() => as.calls.length > 0);
      eq(as.calls[0], { wanted: false, dirs: [] }, 'the module makes the entry be as the tasks want it when it starts: with none, not there');
      const cwd = tmp('wiring-cwd');
      writeTrust({ base, folder: cwd, trusted: true, writer: {} });
      const made = await f.call('schedules.create', { task: taskOf(cwd) });
      const t = JSON.parse(fs.readFileSync(path.join(base, 'schedules', 'tasks', `${made.id}.json`), 'utf8'));
      eq([t.permission.recorded, t.trust && t.trust.realPath, t.trust && t.trust.trusted], ['default', fs.realpathSync(cwd), true],
        'a task made from a window keeps its conversation\'s permission mode and its folder\'s real path, trusted');
      let e = await f.call('schedules.entry');
      eq([e.state, e.needed, e.wanted, e.consent, (await table.state()).state], ['absent', true, false, null, 'absent'],
        'a task that runs with VS Code closed wants the entry, but the user has not answered: none is written');
      writeJson(sw, { format: 1, writer: {}, enabled: true, autostart: true });
      e = await f.call('schedules.entry');
      eq([e.state, e.wanted, (await table.state()).state, fs.existsSync(launcher.pathOf(d))], ['installed', true, 'installed', true], 'allowed, the entry and its launcher are written');
      eq((await f.call('schedules.list')).autostart.state, 'installed', 'and schedules.list says so');
      const n = as.calls.length;
      await f.call('schedules.pause', { id: made.id });
      await until(async () => (await table.state()).state === 'absent');
      eq([as.calls.length > n, (await table.state()).state], [true, 'absent'], 'pausing the only task that wanted it removes the entry');
      await f.call('schedules.resume', { id: made.id });
      await until(async () => (await table.state()).state === 'installed');
      eq((await table.state()).state, 'installed', 'resuming it writes it again');

      /* Resumed after its mode grew wider: the mode it is in now. */
      const statePath = path.join(base, 'schedules', 'tasks', `${made.id}.state.json`);
      const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      writeJson(statePath, Object.assign(st, { status: 'paused', pausedReason: 'permission-widened' }));
      f.recs.set(`claude:${SID}`, { key: `claude:${SID}`, permission: { mode: 'acceptEdits', rank: [2] } });
      const r = await f.call('schedules.resume', { id: made.id });
      const t2 = JSON.parse(fs.readFileSync(path.join(base, 'schedules', 'tasks', `${made.id}.json`), 'utf8'));
      eq([r.state && r.state.status, t2.permission.recorded, t2.revision, t2.approval.state, t2.approval.revision], ['active', 'acceptEdits', 2, 'approved', 2],
        'a task paused for a wider mode, resumed by the user, keeps the mode its conversation is in now as a new revision the user approved');

      await f.call('schedules.delete', { id: made.id });
      await until(async () => (await table.state()).state === 'absent' && !fs.existsSync(launcher.pathOf(d)));
      eq([(await table.state()).state, fs.existsSync(launcher.pathOf(d))], ['absent', false], 'deleting the last task removes the entry and its launcher');
    } finally { part.dispose(); }

    /* An entry that cannot be written. */
    const base2 = tmp('wiring-host-fail');
    const d2 = dirs(base2);
    writeJson(path.join(base2, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, autostart: true });
    const f2 = fakeApi({ windows: 1 });
    const denied = 'denied: You (someone) are not allowed to use this program (crontab)';
    const part2 = schedules.create({ base: base2, dirs: d2, info: {}, log: () => {}, autostart: counting(autostart.fake({ d: d2, fail: { write: denied } })) })(f2.api);
    try {
      await f2.call('schedules.create', { task: taskOf(tmp('wiring-cwd2')) });
      const e = await f2.call('schedules.entry');
      const l = await f2.call('schedules.list');
      eq([e.state, e.reason, l.autostart.state, l.autostart.reason], ['failed', denied, 'failed', denied], 'an entry that cannot be written: schedules.list says why, for the view');
      eq(l.tasks.length, 1, 'and the task is there all the same');
    } finally { part2.dispose(); }
  }

  /* ---------- the Node the launcher starts the host with, across a pause ---------- */
  {
    /* The user allowed the entry in a window, which noted the Node it picked (window.js reconcile, the Node a launcher
       may not find on its own PATH), then paused the only task that runs with VS Code closed and resumed it in that
       same window: the host takes the entry away and makes it again, and the window does not make it again. */
    const base = tmp('wiring-host-node');
    const d = dirs(base);
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, autostart: true });
    const f = fakeApi({ windows: 1 });
    f.recs.set(`claude:${SID}`, { key: `claude:${SID}`, permission: { mode: 'default', rank: [1] } });
    const table = autostart.fake({ d });
    const part = schedules.create({ base, dirs: d, info: {}, log: () => {}, autostart: counting(table) })(f.api);
    const noted = () => { try { return fs.readFileSync(launcher.nodeFileOf(d), 'utf8'); } catch (_) { return null; } };
    const cycle = async (id) => {
      await f.call('schedules.pause', { id });
      await until(async () => (await table.state()).state === 'absent' && !fs.existsSync(launcher.pathOf(d)));
      const paused = noted();
      await f.call('schedules.resume', { id });
      await until(async () => (await table.state()).state === 'installed');
      return paused;
    };
    try {
      const cwd = tmp('wiring-host-node-cwd');
      writeTrust({ base, folder: cwd, trusted: true, writer: {} });
      const made = await f.call('schedules.create', { task: taskOf(cwd) });
      await until(async () => (await table.state()).state === 'installed');
      const program = path.join(tmp('wiring-host-node-app'), 'Code Helper (Plugin)');
      fs.writeFileSync(program, '#!/bin/sh\n', { mode: 0o755 });
      const windowNode = { command: program, env: { ELECTRON_RUN_AS_NODE: '1' } };
      await autostart.reconcile({ wanted: true, backend: table, d, node: windowNode });
      const paused = await cycle(made.id);
      eq([paused, noted()], [launcher.nodeText(windowNode), launcher.nodeText(windowNode)],
        'the Node the window noted stays while the entry is away for the pause, and is there for the launcher once the host made the entry again');
      fs.unlinkSync(launcher.nodeFileOf(d));
      await cycle(made.id);
      eq(noted(), launcher.nodeText({ command: process.execPath, env: {} }),
        'with no Node noted (as a build that took it away with the entry left it), the host that makes the entry again notes the Node it runs on itself, so that the launcher does not end in no-node');
    } finally { part.dispose(); }
  }

  /* ---------- a host the launcher started, after Agent Tower was uninstalled ---------- */
  {
    const base = tmp('wiring-gone');
    const d = dirs(base);
    const home = tmp('wiring-gone-home');
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true });
    const f = fakeApi({ windows: 0 });
    const said = [];
    const part = schedules.create({ base, dirs: d, info: {}, log: (l) => said.push(l), uninstalled: { home, env: {} } })(f.api);
    try {
      const made = await f.call('schedules.create', { task: taskOf(tmp('wiring-gone-cwd')) });
      await part.scheduler.tick();
      const l = await f.call('schedules.list');
      eq([part.holdsHost(), String(l.blocked || '').split(':')[0], String((await f.call('schedules.runNow', { id: made.id })).refused || '').split(':').slice(0, 2).join(':')],
        [false, 'uninstalled', 'off: uninstalled'], 'no editor keeps a copy and no window reached the host: it holds nothing and runs nothing');
      eq(said.filter((l) => l.startsWith('scheduled tasks: nothing runs: uninstalled')).length, 1, 'and the host\'s log says so once');
      const ext = path.join(home, '.vscode', 'extensions', `${launcher.extensionId()}-9.9.9`);
      fs.mkdirSync(ext, { recursive: true });
      await part.scheduler.tick();
      eq([part.holdsHost(), (await f.call('schedules.list')).blocked], [true, undefined], 'with a copy installed again it runs its tasks');
      fs.rmdirSync(ext);
      f.setWindows(1);
      await part.scheduler.tick();
      f.setWindows(0);
      await part.scheduler.tick();
      eq(part.holdsHost(), true, 'once a window has reached the host, the windows say where Agent Tower runs from, and the check is not made');
    } finally { part.dispose(); }
  }

  /* ---------- the window ---------- */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
  const S = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
  const settle = () => wait(40);
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const hostTask = (id) => ({ task: { format: 1, id, revision: 1, name: 'Triage', machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, whenClosed: true,
    approval: { state: 'approved', revision: 1, at: 1 }, target: { kind: 'conversation', key: 'claude:a-c', engine: 'claude', sessionId: 'a-c', cwd: '/w/budget' }, prompt: 'p' },
  state: { status: 'active' }, lastRuns: [], unseen: 0, readOnly: null });
  const standIn = () => {
    const s = { tasks: [], asked: [], notes: new Set(),
      link: () => ({ running: async () => true,
        module: async (name, args) => { s.asked.push(name); const op = name.replace(/^schedules\./, ''); if (op === 'list') return { tasks: JSON.parse(JSON.stringify(s.tasks)), on: true, machine: 'm-here' }; if (op === 'entry') return { state: 'installed' }; void args; return {}; },
        onConnect: () => ({ dispose() {} }), onModuleEvent: (fn) => { s.notes.add(fn); return { dispose: () => s.notes.delete(fn) }; }, dispose() {} }),
      note: () => { for (const fn of [...s.notes]) fn('schedules.changed', { id: '' }); } };
    return s;
  };
  const start = (o = {}) => {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const base = tmp('wiring-window');
    const memo = fake.memento();
    const sch = standIn();
    const table = autostart.fake({ d: dirs(base), ...(o.fail ? { fail: o.fail } : {}) });
    const as = counting(table);
    const w = W.create({ vscode, context: { globalState: memo, extensionPath: '/x/exts/xnervwang.agent-tower-9.9.9' }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'],
      rows: () => [], others: () => [], front: () => ({}), link: sch.link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: as, platform: 'linux' });
    return { vscode, control, undo, base, memo, sch, table, as, w };
  };
  {
    const x = start();
    try {
      await settle();
      eq([x.as.calls.length > 0, x.as.calls[0] && x.as.calls[0].wanted, x.as.calls[0] && x.as.calls[0].dirs], [true, false, ['/x/exts']],
        'the window makes the entry be as the list wants it once it reaches the host, naming the extensions folder it runs from');
      eq(fs.existsSync(launcher.pathOf(dirs(x.base))), false, 'no launcher is written while no entry is wanted');
      eq(x.control.state.said.some((m) => m.message === W.ASK_TEXT), false, 'with no task that runs with VS Code closed, nothing is asked');
      /* The first such task. */
      x.control.answer('Scheduled tasks can run while VS Code is closed', W.ONLY_OPEN);
      x.sch.tasks.push(hostTask('aaaaaaaaaaa1'));
      x.sch.note();
      await until(() => x.memo.get(W.CONSENT_KEY) === false, 3000);
      await settle();
      const asks = x.control.state.said.filter((m) => m.message === W.ASK_TEXT);
      eq([asks.length, asks[0] && asks[0].buttons], [1, [W.ALLOW, W.ONLY_OPEN]], 'the first task that runs with VS Code closed asks once whether Agent Tower may write the entry');
      eq([x.memo.get(W.CONSENT_KEY), enabled.read(x.base).autostart, (await x.table.state()).state], [false, false, 'absent'], 'refused: the answer is kept, for the host too, and no entry is written');
      const m = x.w.model();
      eq([m.groups.length, m.entry, m.closed.pressed, m.closed.act], [1, null, false, 'allowClosed'],
        'the task stays; the view draws no line about it, and its button Run While Closed is not pressed, a click allowing it');
      x.sch.note();
      await settle();
      eq(x.control.state.said.filter((m2) => m2.message === W.ASK_TEXT).length, 1, 'it is not asked again');
      const before = x.sch.asked.filter((n) => n === 'schedules.entry').length;
      await x.w.act({ type: 'act', act: 'allowClosed' });
      await settle();
      eq([x.memo.get(W.CONSENT_KEY), enabled.read(x.base).autostart, (await x.table.state()).state], [true, true, 'installed'], 'allowed later from the view, the entry is written');
      eq(x.sch.asked.filter((n) => n === 'schedules.entry').length > before, true, 'and the host is asked to make its own reading of it again');
      eq(fs.readFileSync(launcher.dirsFileOf(dirs(x.base)), 'utf8').split('\n').filter(Boolean), ['/x/exts'], 'the launcher\'s list of extensions folders has the window\'s');
      eq([x.w.model().entry, x.w.model().closed.pressed, x.w.model().closed.act, x.w.model().closed.title],
        [null, true, 'onlyOpen', 'Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that. On now.'],
        'the button is pressed, its hover text saying when the system starts the host, and a click goes back to running tasks only while VS Code is open');
      await x.w.act({ type: 'act', act: 'onlyOpen' });
      await settle();
      eq([x.memo.get(W.CONSENT_KEY), enabled.read(x.base).autostart, (await x.table.state()).state], [false, false, 'absent'], 'taken back from the view, the answer is kept as no, for the host too, and the entry is removed');
      eq([x.w.model().entry, x.w.model().closed.pressed, x.w.model().closed.act, x.control.state.said.filter((m2) => m2.message === W.ASK_TEXT).length], [null, false, 'allowClosed', 1],
        'the button is no longer pressed, a click allowing it again, and nothing is asked');
    } finally { x.w.dispose(); x.undo(); }
  }
  {
    const off = 'disabled: the LaunchAgent io.example.autostart.0123 is turned off (System Settings > General > Login Items); Agent Tower leaves it so';
    const x = start({ fail: { write: off } });
    try {
      x.memo.update(W.CONSENT_KEY, true);
      x.sch.tasks.push(hostTask('aaaaaaaaaaa3'));
      await settle();
      x.sch.note();
      await until(() => x.w.entry() && x.w.entry().state === 'failed', 3000);
      const e = x.w.model().entry;
      eq([e && e.tone, e && e.act, e && e.text],
        ['bad', 'entryRetry', 'Tasks run only while VS Code is open: the LaunchAgent io.example.autostart.0123 is turned off (System Settings > General > Login Items); Agent Tower leaves it so.'],
        'an entry the user turned off in the system: the view says it is off, not that it could not be written');
    } finally { x.w.dispose(); x.undo(); }
  }
  {
    const denied = 'denied: You (someone) are not allowed to use this program (crontab)';
    const x = start({ fail: { write: denied } });
    try {
      x.memo.update(W.CONSENT_KEY, true);
      x.sch.tasks.push(hostTask('aaaaaaaaaaa2'));
      await settle();
      x.sch.note();
      await until(() => x.w.entry() && x.w.entry().state === 'failed', 3000);
      const e = x.w.model().entry;
      eq([e && e.tone, e && e.act, /could not be written \(You \(someone\) are not allowed to use this program \(crontab\)\)/.test((e && e.text) || '')], ['bad', 'entryRetry', true],
        'an entry that cannot be written: the view says tasks run only while VS Code is open, and why, with a button to try again');
    } finally { x.w.dispose(); x.undo(); }
  }

  /* ---------- what the launcher could not do ---------- */
  {
    const file = path.join(tmp('wiring-launcher'), 'launcher.log');
    fs.writeFileSync(file, ['2026-12-19T09:00:00Z\tstarted\tpid=10 via=boot main=/m node=/n', '2026-12-19T10:00:00Z\tno-node\tno Node of 20 or later',
      '2026-12-19T11:00:00Z\tstarted\tpid=11 via=minute main=/m node=/n', 'garbage', '2026-12-19T12:00:00Z\tremove-failed\tdenied: no'].join('\n') + '\n');
    const all = S.launcherNews(file, 0);
    eq([all.started, all.problems.map((p) => p.word), all.latest], [2, ['no-node', 'remove-failed'], Date.parse('2026-12-19T12:00:00Z')], 'the launcher\'s log: its starts and its problems');
    eq(S.launcherNews(file, Date.parse('2026-12-19T10:30:00Z')).problems.map((p) => p.word), ['remove-failed'], 'only what came after the last look');
    eq(S.launcherText(all, 'linux'), 'While VS Code was closed, the launcher that starts the background process found no Node to start it with, and could not remove its crontab lines (denied: no), so scheduled tasks may not have run.',
      'in one sentence');
    const x = start();
    try {
      fs.mkdirSync(path.dirname(launcher.logOf(dirs(x.base))), { recursive: true });
      fs.copyFileSync(file, launcher.logOf(dirs(x.base)));
      x.w.dispose(); x.undo();
    } catch (_) { /* below */ }
    /* A window that opens after them tells them, once. */
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const memo = fake.memento();
    const sch = standIn();
    const w = W.create({ vscode, context: { globalState: memo, extensionPath: '/x/exts/a' }, say: () => {}, trusted: () => true, folders: () => [], rows: () => [], others: () => [], front: () => ({}),
      link: sch.link, base: x.base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null });
    try {
      await settle();
      const told = control.state.said.filter((m) => /the launcher that starts the background process/.test(m.message));
      eq([told.length, memo.get(W.LAUNCHER_SEEN_KEY)], [1, Date.parse('2026-12-19T12:00:00Z')], 'a window that opens after the launcher\'s problems tells them once, and keeps when it looked');
    } finally { w.dispose(); undo(); }
  }
};
