// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notification of a scheduled task that waits for the user's approval (src/scheduled-tasks/window.js), with the fake
 * editor and a stand-in for the host on the window's link. A task a model asked for, a task's new revision that waits
 * again, and a model's command whose files changed since its approval each bring one notification, in the window that
 * has the focus, whose button opens the Scheduled tasks view on that task: its group open, its arrow open, and the page
 * told to scroll to it until it says it did. The same wait is told once on this machine: not again when the list is
 * read again, nor in another window, nor in a window that gets the focus later; a window without the focus tells it once
 * it gets the focus, unless one has told it since. A wait whose conversation the focused window shows in front, where
 * its card is, as its source says (shownInFront), is not told; one whose conversation was in front before its tab
 * closed is. The view's badge and the window's approvals count those that wait, which an approval takes
 * away. Ids and titles are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const settle = () => wait(30);
  const ID = 'aaaaaaaaaaa1', ID2 = 'aaaaaaaaaaa2', ID3 = 'aaaaaaaaaaa3';
  const target = (id) => ({ kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, cwd: '/w/budget', title: 'Kept title' });
  const by = (id) => ({ kind: 'model', key: `claude:${id}-c`, title: 'Asker kept' });
  const pending = (id, number, name, extra = {}) => ({ task: { format: 1, id, revision: 1, number, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'every', minutes: 30 },
    target: target(id), prompt: 'p', createdBy: by(id), approval: { state: 'pending', revision: 1, at: 0 }, ...extra }, number,
  state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 });
  const approved = (item) => {
    const x = JSON.parse(JSON.stringify(item));
    x.task.approval = { state: 'approved', revision: x.task.revision, at: NOW };
    x.state = { status: 'active', pausedReason: null };
    return x;
  };

  /* The stand-in host on the window's link. */
  const host = (tasks) => {
    const s = { tasks, asked: [], notes: new Set(),
      link: () => ({
        running: async () => true,
        module: async (name, args) => {
          s.asked.push([name, args]);
          const op = name.replace(/^schedules\./, '');
          if (op === 'list') return { tasks: JSON.parse(JSON.stringify(s.tasks)) };
          if (op === 'approve') { s.tasks = s.tasks.map((x) => (x.task.id === args.id ? approved(x) : x)); return { state: { status: 'active' } }; }
          return {};
        },
        onConnect: () => ({ dispose() {} }),
        onModuleEvent: (fn) => { s.notes.add(fn); return { dispose: () => s.notes.delete(fn) }; },
        dispose: () => {},
      }),
      note: (id) => { for (const fn of [...s.notes]) fn('schedules.changed', { id }); },
    };
    return s;
  };
  const rows = [{ sourceId: 'claude-code', sessionId: `${ID}-c`, title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' }];
  /* A window, focused or not, with the memory windows share (the editor's global state). */
  const start = (h, memo, o = {}) => {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const focus = new fake.EventEmitter();
    vscode.window.state = { focused: o.focused !== false };
    vscode.window.onDidChangeWindowState = focus.event;
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    if (o.pick) control.answer('asked for the scheduled task', o.pick);
    const w = W.create({ vscode, context: { globalState: memo, workspaceState: fake.memento() }, say: () => {}, trusted: () => o.trusted !== false, folders: () => ['/w/budget'],
      rows: () => rows, others: () => [], front: () => o.front || o.lastFront || ({}),
      shownInFront: (sourceId, sessionId) => !!o.front && o.front.sourceId === sourceId && o.front.sessionId === sessionId,
      link: h.link, base: tmp('sched-approval-notice'), now: () => NOW, machine: 'm-here',
      stopped: () => false, pollMs: 3600e3, autostart: null });
    const setFocus = (on) => { vscode.window.state = { focused: on }; focus.fire({ focused: on }); };
    return { vscode, control, undo, w, setFocus };
  };
  /* The notifications of waits, told by their button. */
  const notices = (control) => control.state.said.filter((x) => (x.buttons || []).some((b) => b === 'Show Task' || b === 'Show Tasks'));
  const fakeView = () => {
    const v = { visible: true, badge: undefined, posted: [], got: null,
      webview: { options: {}, html: '', cspSource: 'x', postMessage: (m) => { v.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { v.got = fn; } },
      onDidChangeVisibility: () => {}, onDidDispose: () => {} };
    v.html = () => (v.posted.length ? v.posted[v.posted.length - 1].html : v.webview.html);
    return v;
  };

  /* ── A task a model asked for ── */
  {
    const memo = fake.memento();
    const h = host([pending(ID, 3, 'Triage')]);
    const { control, undo, w } = start(h, memo, { pick: 'Show Task' });
    await settle();
    const said = notices(control);
    eq(said.map((x) => [x.kind, x.message, x.buttons]), [['info', 'The conversation "Budget desk" asked for the scheduled task #3 "Triage". It does not run until you approve it.', ['Show Task']]],
      'the focused window tells once that the task a model asked for waits for the user\'s approval, naming the conversation as the lists do');
    await settle();
    eq(control.state.commands.some((c) => c[0] === 'agentTower.scheduledTasks.focus'), true, 'its button shows the Scheduled tasks view');
    const view = fakeView();
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    await settle();
    const li = (html) => (String(html).match(new RegExp(`<li class="task[^"]*" data-task="${ID}"[^>]*>`)) || [''])[0];
    const mark = /data-reveal="([^"]+)"/.exec(li(view.html()));
    eq([!!mark, /class="twist open"/.test(view.html())], [true, true], 'the view opens on that task, its arrow open, and asks the page to scroll to it');
    eq([view.badge && view.badge.value, view.badge && view.badge.tooltip], [1, '1 task waiting for your approval'], 'the view\'s badge counts it');
    eq(w.approvals ? w.approvals.count() : null, 1, 'and so does the window\'s count of the tasks that wait for approval');
    if (mark) await view.got({ type: 'revealed', token: mark[1] });
    await settle();
    eq(/data-reveal=/.test(view.html()), false, 'once the page has scrolled to it, it is not asked again');

    /* Read again, and another window: nothing more. */
    h.note(ID);
    await settle();
    await w.refresh();
    eq(notices(control).length, 1, 'reading the list again does not tell it again');
    const other = start(host([pending(ID, 3, 'Triage')]), memo);
    await settle();
    eq(notices(other.control).length, 0, 'nor does another window');
    other.w.dispose();
    other.undo();

    /* Approved: it goes from the counts. */
    let heard = 0;
    if (w.approvals) w.approvals.onDidChange(() => { heard++; });
    control.answer('Approve the scheduled task', 'Approve');
    await view.got({ type: 'act', act: 'approve', id: ID });
    await settle();
    eq([w.approvals ? w.approvals.count() : null, heard > 0, view.badge], [0, true, undefined], 'approved, it is no longer counted, and those who follow the count hear of it');
    w.dispose();
    undo();
  }

  /* ── A window without the focus; one with it ── */
  {
    const memo = fake.memento();
    const h = host([pending(ID, 3, 'Triage')]);
    const a = start(h, memo, { focused: false });
    await settle();
    eq(notices(a.control).length, 0, 'a window without the focus says nothing');
    a.setFocus(true);
    await settle();
    eq(notices(a.control).length, 1, 'once it gets the focus, it tells');
    const b = start(h, memo, { focused: false });
    await settle();
    b.setFocus(true);
    await settle();
    eq(notices(b.control).length, 0, 'a window that gets the focus after another told it says nothing');
    a.w.dispose(); a.undo();
    b.w.dispose(); b.undo();
  }

  /* ── New revisions, files changed, several at once ── */
  {
    const memo = fake.memento();
    const h = host([pending(ID, 3, 'Triage')]);
    const { control, undo, w } = start(h, memo);
    await settle();
    const changed = pending(ID, 3, 'Triage', { revision: 2, approval: { state: 'pending', revision: 2, at: 0 } });
    h.tasks = [changed];
    h.note(ID);
    await settle();
    eq(notices(control).slice(1).map((x) => [x.message, x.buttons]), [['The scheduled task #3 "Triage" changed, and the change waits for your approval.', ['Show Task']]],
      'a new revision that waits is told again');
    h.tasks = [approved(changed)];
    h.note(ID);
    await settle();
    const again = pending(ID, 3, 'Triage', { revision: 2, kind: 'command', command: { line: 'sh x.sh', cwd: '/w/budget', origin: 'model' }, approval: { state: 'pending', revision: 2, at: 0, again: true, askedAt: NOW } });
    again.state = { status: 'pending', pausedReason: 'script-changed: x.sh changed' };
    h.tasks = [again];
    h.note(ID);
    await settle();
    eq(notices(control).slice(2).map((x) => x.message), ['The files of the scheduled task #3 "Triage" changed since you approved it. It waits for your approval again.'],
      'a model\'s command whose files changed since its approval is told, at the same revision');
    h.tasks = [approved(again)];
    h.note(ID);
    await settle();
    const twice = JSON.parse(JSON.stringify(again));
    twice.task.approval.askedAt = NOW + 60e3;
    h.tasks = [twice];
    h.note(ID);
    await settle();
    eq(notices(control).length, 4, 'and its files changing again after the next approval are told again');
    h.tasks = [twice, pending(ID2, 4, 'Notes'), pending(ID3, 5, 'Report')];
    h.note(ID2);
    await settle();
    eq(notices(control).slice(4).map((x) => [x.message, x.buttons]), [['2 scheduled tasks wait for your approval.', ['Show Tasks']]], 'several at once are told together');
    w.dispose();
    undo();
  }

  /* ── In front ── */
  {
    const memo = fake.memento();
    const h = host([pending(ID, 3, 'Triage')]);
    const a = start(h, memo, { front: { sourceId: 'claude-code', sessionId: `${ID}-c` } });
    await settle();
    eq(notices(a.control).length, 0, 'a wait whose conversation is in front of the user, with its card, is not told');
    a.w.dispose(); a.undo();
    const b = start(h, memo);
    await settle();
    eq(notices(b.control).length, 0, 'nor later in another window: the user saw it');
    b.w.dispose(); b.undo();
    /* The conversation the window last had in front, whose tab has since closed: what the work plan view follows
       (front()) still names it, and its source says it is not in front. */
    const c = start(host([pending(ID, 3, 'Triage')]), fake.memento(), { lastFront: { sourceId: 'claude-code', sessionId: `${ID}-c` } });
    await settle();
    eq(notices(c.control).length, 1, 'a conversation that was in front before its tab closed is not in front: the wait is told');
    c.w.dispose(); c.undo();
  }

  /* ── Not trusted ── */
  {
    const h = host([pending(ID, 3, 'Triage')]);
    const a = start(h, fake.memento(), { trusted: false });
    await settle();
    eq([notices(a.control).length, a.w.approvals ? a.w.approvals.count() : null], [0, 1], 'a window that is not trusted, where nothing is approved, tells nothing, though it counts the task');
    a.w.dispose(); a.undo();
  }
  fake.fresh(root);
};
