// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The activity bar's count of what needs the user takes in the scheduled tasks that wait for the user's approval
 * (src/session-list-view.js approvals, src/views.js): the session list's view adds them to the conversations that need
 * the user, and its hover says how many tasks wait, also on the never-shown view that carries the count before the list's
 * view is made. Through the views, a task that waits is counted once the window has read the list, and no longer once it
 * is approved. Ids and titles are made up.
 */
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const V = require(path.join(root, 'src', 'session-list-view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);

  /* ── The view, with a stand-in list ── */
  {
    const { vscode } = fake.create();
    const changed = new fake.EventEmitter();
    const counted = { sections: [], counts: { all: 5, needs: 2 }, sources: [] };
    const list = { model: () => counted, counts: () => counted.counts, onDidChange: changed.event, schedule: () => {} };
    let waiting = 1;
    const counter = { badge: undefined };
    const lv = new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext'), counter, approvals: () => waiting });
    changed.fire();
    eq(counter.badge, { value: 3, tooltip: '2 conversations need you; 1 scheduled task waits for your approval' },
      'the count adds the tasks that wait for approval to the conversations that need the user, and its hover names both');
    counted.counts = { all: 5, needs: 0 };
    waiting = 2;
    lv.post();
    eq(counter.badge, { value: 2, tooltip: '2 scheduled tasks wait for your approval' }, 'with no conversation that needs the user, the tasks alone');
    waiting = 0;
    lv.post();
    eq(counter.badge, undefined, 'and with neither, no count');
  }

  /* ── Through the views ── */
  {
    const target = { kind: 'conversation', key: 'claude:c-1', engine: 'claude', sessionId: 'c-1', cwd: '/w', title: 'Kept title' };
    const waits = () => ({ task: { format: 1, id: 'd00000000001', revision: 1, number: 2, name: 'Nightly', machine: 'm-here', tz: 'UTC', schedule: { type: 'every', minutes: 30 },
      target, prompt: 'p', createdBy: { kind: 'model', key: 'claude:c-1', title: 'Asker' }, approval: { state: 'pending', revision: 1, at: 0 } }, number: 2,
    state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 });
    const notes = new Set();
    const s = { tasks: [waits()],
      link: () => ({
        running: async () => true,
        module: async (name) => (name === 'schedules.list' ? { tasks: JSON.parse(JSON.stringify(s.tasks)), on: true, machine: 'm-here' } : {}),
        onConnect: () => ({ dispose() {} }),
        onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
        dispose() {},
      }),
    };
    const b = boot(root, tmp, { config: { 'agentTower.chat.scheduledTasks': true },
      viewOptions: { scheduledTasks: { link: s.link, machine: 'm-here', autostart: null, pollMs: 3600e3, now: () => NOW } } });
    const until = async (test, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = test(); if (v || Date.now() > end) return v; await wait(20); } };
    await until(() => b.control.state.webviews['agentTower.sessions']);
    const view = { visible: true, badge: undefined, webview: { options: {}, html: '', cspSource: 'x', asWebviewUri: (u) => `webview:${u.path}`,
      postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) };
    b.control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
    const got = await until(() => (view.badge && view.badge.value === 1 ? view.badge : null));
    eq(got, { value: 1, tooltip: '1 scheduled task waits for your approval' }, 'the activity bar counts the task that waits for approval once the window has read the list');
    s.tasks[0].task.approval = { state: 'approved', revision: 1, at: NOW };
    s.tasks[0].state = { status: 'active', pausedReason: null };
    for (const fn of [...notes]) fn('schedules.changed', { id: 'd00000000001' });
    eq(await until(() => view.badge === undefined, 3000), true, 'approved, it is no longer counted');
    b.close();
  }
  fake.fresh(root);
};
