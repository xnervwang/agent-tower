// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Approving a scheduled task in the Scheduled tasks view (src/scheduled-tasks/view.js, window.js, client.js): a task
 * that waits for the user's approval, as one a model asked for does, has Approve and Reject under it and no other way to
 * run; Approve shows the whole of what the task does in a modal dialog first and answers with the revision the dialog
 * showed, so one that changed meanwhile is not approved; Reject asks first too.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 2, name, machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '0 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, cwd: '/w/budget' }, prompt: 'Read the overnight build log.\nSay which tests failed.',
    createdBy: { kind: 'model', key: `claude:${id}-c` }, expiresAt: Date.UTC(2026, 11, 26, 20, 0), approval: { state: 'pending', revision: 2, at: 0 }, ...extra });
  const pending = { task: task('ccccccccccc1', 'Build log'), state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 };
  const active = { task: task('ccccccccccc2', 'Notes', { approval: { state: 'approved', revision: 2, at: 1 } }), state: { status: 'active' }, lastRuns: [], unseen: 0 };

  /* ── The view ── */
  {
    const m = V.model({ tasks: [pending, active], machine: 'm-here' }, { now: NOW, folders: ['/w/budget'], host: { state: 'ok' } });
    const rows = m.groups[0].rows;
    const byName = (n) => rows.find((r) => r.name === n);
    eq([byName('Build log').can.approve, byName('Build log').can.reject, byName('Build log').can.run, byName('Notes').can.approve], [true, true, false, false],
      'a task waiting for approval can be approved or rejected, and not run; an active one has neither');
    const html = V.body(m);
    eq([/<button class="primary" data-act="approve" data-id="ccccccccccc1">Approve…<\/button><button class="" data-act="reject" data-id="ccccccccccc1">Reject<\/button>/.test(html),
      /data-act="approve" data-id="ccccccccccc2"/.test(html)], [true, false], 'the view draws the two buttons under that task alone');
    const locked = V.model({ tasks: [pending], machine: 'm-here' }, { now: NOW, host: { state: 'gone' } });
    eq(locked.groups[0].rows[0].can.approve, false, 'not while no host answers');
  }

  /* ── The window ── */
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  try {
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const asked = [];
    let current = 2;
    const link = () => ({
      running: async () => true,
      module: async (name, args) => {
        asked.push([name.replace(/^schedules\./, ''), args]);
        if (name === 'schedules.list') return { tasks: [JSON.parse(JSON.stringify(pending))] };
        if (name === 'schedules.approve' || name === 'schedules.reject') return args.revision === current ? { state: { status: name.endsWith('approve') ? 'active' : 'cancelled' } } : { conflict: current };
        return {};
      },
      onConnect: () => ({ dispose() {} }),
      onModuleEvent: () => ({ dispose() {} }),
      dispose() {},
    });
    const dialogs = [];
    const info = vscode.window.showInformationMessage;
    vscode.window.showInformationMessage = (message, ...rest) => { const o = rest.find((x) => x && typeof x === 'object'); if (o && o.modal) dialogs.push([message, o.detail]); return info(message, ...rest); };
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'],
      rows: () => [{ sourceId: 'claude-code', sessionId: 'ccccccccccc1-c', title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' }], others: () => [],
      front: () => ({}), link, base: tmp('sched-approve'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3 });
    const view = { visible: true, badge: undefined, got: null, webview: { options: {}, html: '', cspSource: 'x', postMessage: () => true, onDidReceiveMessage: (fn) => { view.got = fn; } },
      onDidChangeVisibility: () => {}, onDidDispose: () => {} };
    await wait(30);
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    await wait(30);
    const decisions = () => asked.filter((a) => a[0] === 'approve' || a[0] === 'reject');

    await view.got({ type: 'act', act: 'approve', id: 'ccccccccccc1' });
    await wait(40);
    eq([decisions().length, dialogs.length], [0, 1], 'Approve asks first, and a dialog closed without its button approves nothing');
    eq(dialogs[0], ['Approve the scheduled task "Build log"?', ['Sends to: "Budget desk" (Claude Code)', `When: Weekdays at 09:00 (${LA})`, 'Expires: Sat, Dec 26, 12:00 PST',
      'Asked for by: the model of "Budget desk" (Claude Code), the conversation it sends to', '', 'Prompt:', 'Read the overnight build log.\nSay which tests failed.'].join('\n')],
    'the dialog shows the conversation by its title and agent, the times and when it expires in the words and the zone of the card over the message box, the conversation that asked for it and the whole prompt');
    control.answer('Approve the scheduled task', 'Approve');
    await view.got({ type: 'act', act: 'approve', id: 'ccccccccccc1' });
    await wait(40);
    eq(decisions(), [['approve', { id: 'ccccccccccc1', revision: 2 }]], 'approved, it is the revision the dialog showed that is approved');
    current = 3;
    await view.got({ type: 'act', act: 'approve', id: 'ccccccccccc1' });
    await wait(40);
    eq(control.state.said.some((x) => x.kind === 'warning' && x.message === '"Build log" was not approved: it changed after the list was read; look at it again.'), true,
      'a task that changed after the list was read is not approved, and the window says so');
    control.answer('Reject the scheduled task', 'Reject');
    current = 2;
    await view.got({ type: 'act', act: 'reject', id: 'ccccccccccc1' });
    await wait(40);
    eq([decisions().pop(), control.state.said.some((x) => x.message === 'Reject the scheduled task "Build log"?')], [['reject', { id: 'ccccccccccc1', revision: 2 }], true],
      'Reject asks first too, and answers with the revision');
    w.dispose();
  } finally { undo(); }
};
