// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks of a window (src/scheduled-tasks/window.js, summary.js) with the fake editor and a stand-in for
 * the host's scheduler on the window's link: nothing happens while agentTower.chat.scheduledTasks is off; turned on, the
 * setting goes to enabled.json and the view lists the tasks; the summary of what ran while nobody looked comes once,
 * for runs that did not succeed or a pause the scheduler made, and its button opens those tasks, whose runs are then
 * marked seen; the view's buttons and the commands send their requests; the list is read again when the host says a
 * task changed and when the window reaches a host; a host that is gone, or stopped by the user, is said so; Restricted
 * Mode writes and changes nothing.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const S = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const LA = 'America/Los_Angeles';
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, cwd: '/w/budget' }, prompt: 'p', ...extra });
  const run = (id, n, outcome, seen = false) => ({ runId: `${id}-${n}`, slot: n, outcome, dispatchedAt: NOW - n * H, endedAt: NOW - n * H + 1000, seen });

  /* ── The summary ── */
  {
    const list = { tasks: [
      { task: task('aaaaaaaaaaa1', 'Triage'), state: { status: 'active' }, lastRuns: [run('aaaaaaaaaaa1', 1, 'done'), run('aaaaaaaaaaa1', 2, 'failed'), run('aaaaaaaaaaa1', 3, 'unknown')], unseen: 3 },
      { task: task('aaaaaaaaaaa2', 'Notes'), state: { status: 'active' }, lastRuns: [run('aaaaaaaaaaa2', 1, 'done'), run('aaaaaaaaaaa2', 2, 'skipped', true)], unseen: 1 },
      { task: task('aaaaaaaaaaa3', 'Report'), state: { status: 'paused', pausedReason: 'failures: credentials' }, lastRuns: [], unseen: 0 },
      { task: task('aaaaaaaaaaa4', 'Mine'), state: { status: 'paused', pausedReason: 'user' }, lastRuns: [], unseen: 0 },
    ] };
    const s = S.summaryOf(list, new Set());
    eq([s.runs, s.unsuccessful, s.paused, s.ids, s.keys], [4, 2, ['"Report"'], ['aaaaaaaaaaa1', 'aaaaaaaaaaa3'],
      ['run:aaaaaaaaaaa1-2', 'run:aaaaaaaaaaa1-3', 'paused:aaaaaaaaaaa3:failures: credentials']],
    'it counts the unseen runs and those that did not succeed, and the tasks the scheduler paused, not one the user paused');
    eq(S.textOf(s), 'While you were away, scheduled tasks ran 4 times and 2 did not succeed ("Triage"). "Report" paused itself.', 'in one sentence, naming the task whose runs did not succeed');
    /* Up to three tasks are named; more are only counted. */
    const bad = (id, name) => ({ task: task(id, name), state: { status: 'active' }, lastRuns: [run(id, 1, 'failed')], unseen: 1 });
    const three = S.summaryOf({ tasks: [bad('bbbbbbbbbbb1', 'A'), bad('bbbbbbbbbbb2', 'B'), { ...bad('bbbbbbbbbbb3', 'C'), number: 3 }] }, new Set());
    const four = S.summaryOf({ tasks: [bad('bbbbbbbbbbb1', 'A'), bad('bbbbbbbbbbb2', 'B'), bad('bbbbbbbbbbb3', 'C'), bad('bbbbbbbbbbb4', 'D')] }, new Set());
    eq([S.textOf(three), S.textOf(four)], ['While you were away, scheduled tasks ran 3 times and 3 did not succeed ("A", "B", #3 "C").',
      'While you were away, scheduled tasks ran 4 times and 4 did not succeed.'], 'each of up to three tasks named as its title names it, more only counted');
    eq(S.summaryOf(list, new Set(s.keys)), null, 'what was told once is not told again');
    eq(S.summaryOf({ tasks: [list.tasks[1]] }, new Set()), null, 'nor is anything told while every unseen run succeeded');
    eq(S.textOf({ runs: 0, unsuccessful: 0, paused: ['A', 'B'] }), '2 tasks paused themselves.', 'pauses alone');
    const memo = fake.memento();
    await S.remember(memo, Array.from({ length: S.TOLD_MAX + 5 }, (_, i) => `run:x-${i}`));
    eq([S.toldOf(memo).size, S.toldOf(memo).has('run:x-4'), S.toldOf(memo).has(`run:x-${S.TOLD_MAX + 4}`)], [S.TOLD_MAX, false, true], 'only the latest are kept');
  }

  /* ── The window ── */
  const freshStart = () => {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const panels = [];
    vscode.window.createWebviewPanel = (type, title) => { const p = { type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} }; panels.push(p); return p; };
    const undo = fake.install(vscode);
    return { vscode, control, panels, undo };
  };
  /* The stand-in scheduler on a window's link. */
  const scheduler = (tasks) => {
    const asked = [], notes = new Set(), connects = new Set();
    const s = { tasks, asked, gone: false, disposed: 0, made: 0, resumed: 2,
      link: () => {
        s.made++;
        return {
          running: async () => !s.gone,
          module: async (name, args) => {
            asked.push([name, args]);
            if (s.gone) throw Object.assign(new Error('gone'), { code: 'ENOENT' });
            const op = name.replace(/^schedules\./, '');
            if (op === 'list') return { tasks: JSON.parse(JSON.stringify(s.tasks)) };
            if (op === 'pauseAll') return { paused: 2 };
            if (op === 'resumeAll') return { resumed: s.resumed };
            if (op === 'runNow') return { refused: 'approval-needed' };
            if (op === 'markSeen') { for (const t of s.tasks) for (const r of t.lastRuns) if (args.runIds.includes(r.runId)) r.seen = true; for (const t of s.tasks) t.unseen = t.lastRuns.filter((r) => !r.seen).length; return {}; }
            return { ok: op };
          },
          onConnect: (fn) => { connects.add(fn); return { dispose: () => connects.delete(fn) }; },
          onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
          dispose: () => { s.disposed++; },
        };
      },
      note: (id) => { for (const fn of [...notes]) fn('schedules.changed', { id }); },
      connect: () => { for (const fn of [...connects]) fn(); },
      ops: () => asked.map((a) => a[0].replace(/^schedules\./, '')),
    };
    return s;
  };
  const tasksNow = () => [
    { task: task('aaaaaaaaaaa1', 'Triage'), state: { status: 'active', nextDueAt: Date.UTC(2026, 11, 21, 17, 3) }, lastRuns: [run('aaaaaaaaaaa1', 1, 'failed'), run('aaaaaaaaaaa1', 2, 'done', true)], unseen: 1 },
    { task: task('aaaaaaaaaaa2', 'Notes'), state: { status: 'active' }, lastRuns: [], unseen: 0 },
  ];
  const settle = () => wait(30);
  const fakeView = () => {
    const v = { visible: true, badge: undefined, posted: [], got: null, shown: null,
      webview: { options: {}, html: '', cspSource: 'x', postMessage: (m) => { v.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { v.got = fn; } },
      onDidChangeVisibility: (fn) => { v.shown = fn; }, onDidDispose: () => {} };
    return v;
  };

  /* Off, as the user turns it off (package.json has it on by default): nothing is asked or written. */
  {
    const { vscode, control, undo } = freshStart();
    control.state.config['agentTower.chat.scheduledTasks'] = false;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const sch = scheduler(tasksNow());
    const base = tmp('sched-off');
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
      front: () => ({}), link: sch.link, base, now: () => NOW, machine: 'm-here', stopped: () => false, autostart: null });
    await settle();
    await w.newTask();
    eq([sch.made, fs.existsSync(path.join(base, 'schedules')), control.state.said.map((x) => x.message)], [0, false, ['Scheduled tasks are off. Turn on agentTower.chat.scheduledTasks to use them.']],
      'with the setting off no link is made, no file written, and the commands say it is off');
    w.dispose();
    undo();
  }

  /* On. */
  const { vscode, control, panels, undo } = freshStart();
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
  control.state.config['agentTower.chat.scheduledTasks'] = true;
  const sch = scheduler(tasksNow());
  const base = tmp('sched-on');
  const memo = fake.memento();
  let trusted = true, stopped = false;
  const rows = [{ sourceId: 'claude-code', sessionId: 'aaaaaaaaaaa1-c', title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' }];
  const deps = { vscode, context: { globalState: memo }, say: () => {}, trusted: () => trusted, folders: () => ['/w/budget'], rows: () => rows, others: () => [],
    front: () => ({ sourceId: 'claude-code', sessionId: 'aaaaaaaaaaa1-c' }), link: sch.link, base, now: () => NOW, machine: 'm-here', stopped: () => stopped, pollMs: 3600e3,
    /* The entry that starts the host with VS Code closed is checked in 98tw-schedules-wiring.js, with a stand-in table. */
    autostart: null };
  control.answer('While you were away', 'Show Scheduled Tasks');
  const w = W.create(deps);
  await settle();
  eq([enabled.read(base), sch.made, [...new Set(sch.ops())]], [{ enabled: true, runInBackground: true, newConversations: true, commands: true, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3 }, 1, ['list', 'retitle']],
    'turned on, the setting is written for the host, with tasks that start a new conversation on as they are by default and the minutes a temporary one is kept, and the list is read, on one link; the title the list gives a task\'s conversation, which the task does not keep, is kept');
  const said = control.state.said.filter((x) => /While you were away/.test(x.message));
  eq(said.map((x) => [x.message, x.buttons]), [['While you were away, scheduled tasks ran 1 time and 1 did not succeed ("Triage").', ['Show Scheduled Tasks']]],
    'the summary of the run that failed comes once the list is read');
  await settle();
  eq(control.state.commands.some((c) => c[0] === 'agentTower.scheduledTasks.focus'), true, 'its button shows the view');
  const view = fakeView();
  control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
  await settle();
  eq([/Triage/.test(view.webview.html), /<a href="#" class="target" data-open="aaaaaaaaaaa1" title="Go to the conversation">Budget desk<\/a>/.test(view.webview.html)], [true, true],
    'the view lists the tasks with their conversations as the lists name them');
  const markAsked = sch.asked.filter((a) => a[0] === 'schedules.markSeen');
  eq(markAsked, [['schedules.markSeen', { id: 'aaaaaaaaaaa1', runIds: ['aaaaaaaaaaa1-1'] }]], 'the task the summary named is open in the view, and its unseen run is marked seen once shown');
  await settle();
  eq(view.badge, undefined, 'with nothing unseen left the view has no count');

  /* A second window with the same memory says nothing more. */
  {
    const w2 = W.create({ ...deps, link: scheduler(tasksNow()).link });
    await settle();
    eq(control.state.said.filter((x) => /While you were away/.test(x.message)).length, 1, 'another window does not tell it again');
    w2.dispose();
  }

  /* ── The buttons ── */
  const before = sch.asked.length;
  await view.got({ type: 'act', act: 'pause', id: 'aaaaaaaaaaa1' });
  await view.got({ type: 'act', act: 'resume', id: 'aaaaaaaaaaa1' });
  await view.got({ type: 'act', act: 'run', id: 'aaaaaaaaaaa1' });
  control.answer('Delete the scheduled task "Notes"?', 'Delete');
  await view.got({ type: 'act', act: 'remove', id: 'aaaaaaaaaaa2' });
  await settle();
  eq(sch.asked.slice(before).map((a) => [a[0].replace('schedules.', ''), a[1] && a[1].id]).filter((a) => a[0] !== 'list'),
    [['pause', 'aaaaaaaaaaa1'], ['resume', 'aaaaaaaaaaa1'], ['runNow', 'aaaaaaaaaaa1'], ['delete', 'aaaaaaaaaaa2']], 'Pause, Resume, Run now and Delete send their requests');
  eq([control.state.said.some((x) => x.kind === 'warning' && x.message === '"Triage" was not run: it waits for your approval.'),
    control.state.said.some((x) => x.message === 'Delete the scheduled task "Notes"?')], [true, true], 'a refusal says why; Delete asks first');
  await view.got({ type: 'open', id: 'aaaaaaaaaaa1' });
  eq(control.state.commands.filter((c) => c[0] === 'agentTower.openConversation').pop(), ['agentTower.openConversation', { sourceId: 'claude-code', sessionId: 'aaaaaaaaaaa1-c', title: 'Budget desk' }],
    'its conversation\'s title opens it');
  await view.got({ type: 'act', act: 'edit', id: 'aaaaaaaaaaa1' });
  await view.got({ type: 'act', act: 'new' });
  eq(panels.map((p) => p.title), ['Edit "Triage"', 'New Scheduled Task'], 'Edit and New Task open the form');
  const r = await w.pauseAll();
  eq([r, control.state.said.some((x) => x.message === 'Paused 2 scheduled tasks. Resume All at the top of the Scheduled tasks view runs them again.')], [{ paused: 2 }, true],
    'Pause All Scheduled Tasks pauses them, says how many and that Resume All runs them again');
  const rr = await w.resumeAll();
  eq([rr, control.state.said.some((x) => x.message === 'Resumed 2 scheduled tasks.')], [{ resumed: 2 }, true], 'Resume All resumes the tasks Pause All paused and says how many');
  await view.got({ type: 'act', act: 'resumeAll' });
  await settle();
  eq(sch.ops().filter((o) => o === 'resumeAll').length, 2, 'the view\'s Resume All asks the host the same');
  sch.resumed = 0;
  await w.resumeAll();
  eq(control.state.said.some((x) => x.message === 'No task the last Pause All paused is still paused.'), true, 'with none left to resume, it says so');

  /* ── Read again ── */
  let lists = sch.ops().filter((o) => o === 'list').length;
  sch.tasks[1].task.name = 'Notes renamed';
  sch.note('aaaaaaaaaaa2');
  await settle();
  eq([sch.ops().filter((o) => o === 'list').length > lists, /Notes renamed/.test(view.webview.html + view.posted.map((p) => p.html).join(''))], [true, true],
    'the host\'s word that a task changed reads the list again');
  fs.rmSync(path.join(base, 'schedules', 'enabled.json'));
  lists = sch.ops().filter((o) => o === 'list').length;
  sch.connect();
  await settle();
  eq([enabled.read(base).enabled, sch.ops().filter((o) => o === 'list').length > lists], [true, true], 'reaching a host writes the setting again and reads the list');

  /* ── Background running ── */
  control.state.config['agentTower.chat.runInBackground'] = false;
  control.changeConfig(['agentTower.chat.runInBackground']);
  await settle();
  eq([enabled.read(base), /Scheduled tasks do not run\./.test(view.webview.html + view.posted.map((p) => p.html).join(''))], [{ enabled: true, runInBackground: false, newConversations: true, commands: true, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3 }, true],
    'background running turned off is written for the host, and the view says no task runs');
  control.state.config['agentTower.chat.runInBackground'] = true;
  control.changeConfig(['agentTower.chat.runInBackground']);
  await settle();
  eq(enabled.read(base), { enabled: true, runInBackground: true, newConversations: true, commands: true, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3 }, 'and turned on again');

  /* ── No host ── */
  sch.gone = true;
  await w.refresh();
  eq(w.model().host.state, 'gone', 'with no host answering the view says so');
  stopped = true;
  await w.refresh();
  eq([w.model().host.state, w.model().groups.length], ['stopped', 1], 'and that the user stopped it, the last list still shown');
  sch.gone = false; stopped = false;
  await w.refresh();

  /* ── Restricted Mode ── */
  trusted = false;
  const n = sch.asked.length;
  await view.got({ type: 'act', act: 'pause', id: 'aaaaaaaaaaa1' });
  fs.rmSync(path.join(base, 'schedules', 'enabled.json'));
  sch.connect();
  await settle();
  eq([sch.asked.slice(n).some((a) => a[0] === 'schedules.pause'), fs.existsSync(path.join(base, 'schedules', 'enabled.json'))], [false, false],
    'an untrusted window changes no task and writes no file');
  trusted = true;

  /* ── A host that starts after the window ── */
  {
    const late = scheduler(tasksNow());
    late.gone = true;
    const memo2 = fake.memento();
    const w3 = W.create({ ...deps, context: { globalState: memo2 }, link: late.link, pollMs: 20 });
    await settle();
    const before3 = control.state.said.filter((x) => /While you were away/.test(x.message)).length;
    late.gone = false;
    await wait(80);
    eq([w3.model().host.state, control.state.said.filter((x) => /While you were away/.test(x.message)).length - before3], ['ok', 1],
      'with the view hidden the window still reaches a host that starts later, and the summary comes then');
    const n3 = late.ops().length;
    await wait(80);
    eq(late.ops().length, n3, 'after that, with the view hidden, it reads nothing more until told');
    w3.dispose();
  }

  /* ── Off again ── */
  control.state.config['agentTower.chat.scheduledTasks'] = false;
  control.changeConfig(['agentTower.chat.scheduledTasks']);
  await settle();
  eq([enabled.read(base), sch.disposed >= 1], [{ enabled: false, runInBackground: true, newConversations: true, commands: true, deleteAfterMinutes: 10, removeOneTimeAfterDays: 3 }, true], 'turned off, the setting is written and the link let go');
  w.dispose();
  undo();
  fake.fresh(root);
};
