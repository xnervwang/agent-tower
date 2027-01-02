// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a scheduled task shows for its conversation follows the conversation's renames. One function names it
 * (view.js conversationName): the title the lists give the conversation by its session id, else the title the task
 * keeps, else its id. When the session list changes, the window draws the view, the chat pages, the approval dialog,
 * the history tabs and an open form's list again at once with the new name, and has the host keep it as the task's
 * title (schedules.retitle), once for each new title and only from a trusted window; a title the window finds already
 * different when it reads the list (a rename made while no window was open) is kept the same way. The host keeps the
 * title with no new revision, so a form opened before saves as it would have; it changes no task that is read-only
 * here, or whose target is no existing conversation.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const settle = () => wait(30);

  /* ── One name ── */
  const name = typeof V.conversationName === 'function' ? V.conversationName : null;
  eq(name && [name({ title: 'Kept' }, 'Listed'), name({ title: 'Kept' }, ''), name({ sessionId: '0123456789ab' }, ''), name({}, '')],
    ['Listed', 'Kept', 'Conversation 01234567', 'No conversation'], 'a conversation is named as the lists name it, else by the title the task keeps, else by its id');

  /* ── The host keeps a new title ── */
  {
    const store = S('store.js').createStore({ base: tmp('sched-retitle'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => NOW });
    store.ready();
    const sched = S('scheduler.js').createScheduler({ store, now: () => NOW, timers: { setTimeout: () => 0, clearTimeout: () => {} }, machine: 'm-here', machineLabel: 'here',
      alive: () => true, log: () => {}, emit: () => {} });
    const target = { kind: 'conversation', key: 'claude:00000000-0000-4000-8000-000000000001', engine: 'claude', sessionId: '00000000-0000-4000-8000-000000000001', cwd: '/w', title: 'Old name' };
    const made = sched.create({ task: { name: 'Triage', prompt: 'Look.', target, schedule: { type: 'every', minutes: 30 }, tz: 'UTC' } });
    const retitle = typeof sched.retitle === 'function' ? sched.retitle : () => ({ refused: 'none' });
    eq([retitle({ id: made.id, title: '  New   name ' }), store.task(made.id).target.title, store.task(made.id).revision], [{ title: 'New name' }, 'New name', 1],
      'the host keeps the conversation\'s new title as the task\'s, with no new revision');
    eq(sched.update({ id: made.id, revision: 1, patch: { prompt: 'Look again.' } }).revision, 2, 'so a form opened before the rename saves its change as it would have');
    eq([typeof retitle({ id: made.id, title: ' ' }).refused, typeof retitle({ id: 'ffffffffffff', title: 'x' }).refused], ['string', 'string'], 'an empty title, or a task not there, is refused');
    const other = sched.create({ task: { name: 'New each time', prompt: 'Look.', target: { kind: 'new', engine: 'codex', cwd: '/w', settings: {} }, schedule: { type: 'every', minutes: 30 }, tz: 'UTC' } });
    eq(typeof retitle({ id: other.id, title: 'x' }).refused, 'string', 'a task whose target is no existing conversation keeps no title');
    const away = Object.assign({}, store.task(made.id), { id: 'abcabcabc0f1', machine: 'm-other' });
    delete away.format; delete away.writer;
    store.putTask(away);
    eq([typeof retitle({ id: 'abcabcabc0f1', title: 'x' }).refused, store.task('abcabcabc0f1').target.title], ['string', 'New name'], 'nor does a task this host leaves alone');
  }

  /* ── The window ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const panels = [];
  vscode.window.createWebviewPanel = (type, title) => {
    const p = { type, title, posted: [], got: null, webview: { html: '', cspSource: 'x', postMessage: (m) => { p.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { p.got = fn; } },
      reveal() {}, onDidDispose() {}, dispose() {} };
    panels.push(p);
    return p;
  };
  const undo = fake.install(vscode);
  try {
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const sid = 'c0nv-0001';
    const task = (over = {}) => ({ format: 1, id: 'aaaaaaaaaaa1', revision: 1, name: 'Triage', machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' },
      target: { kind: 'conversation', key: `claude:${sid}`, engine: 'claude', sessionId: sid, cwd: '/w/budget', title: 'Stale name' }, prompt: 'p',
      createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: 1 }, ...over });
    const pending = { ...task({ id: 'aaaaaaaaaaa2', name: 'Asked', createdBy: { kind: 'model', key: `claude:${sid}` }, approval: { state: 'pending', revision: 1, at: 0 } }) };
    let tasks = [{ task: task(), state: { status: 'active' }, lastRuns: [], unseen: 0 }, { task: pending, state: { status: 'pending' }, lastRuns: [], unseen: 0 }];
    const asked = [];
    const link = () => ({ running: async () => true, onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
      module: async (op, args) => {
        asked.push([op, args]);
        if (op === 'schedules.list') return { tasks: JSON.parse(JSON.stringify(tasks)), machine: 'm-here', on: true };
        if (op === 'schedules.retitle') { for (const t of tasks) if (t.task.id === args.id) t.task.target.title = args.title; return { title: args.title }; }
        if (op === 'schedules.history') return { task: tasks[0].task, running: false, rows: [], total: 0, anchor: 0, newer: 0, page: 1, pages: 1, size: 50 };
        return {};
      } });
    let title = 'Budget desk';
    const rows = () => [{ sourceId: 'claude-code', sessionId: sid, title, cwd: '/w/budget', label: 'Claude Code' }];
    const heard = new Set();
    let trusted = true;
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => trusted, folders: () => ['/w/budget'], rows, others: () => [],
      onRowsChange: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; },
      front: () => ({ sourceId: 'claude-code', sessionId: sid }), link, base: tmp('sched-rename-win'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null });
    await w.refresh();
    await settle();
    const retitles = () => asked.filter((a) => a[0] === 'schedules.retitle').map((a) => [a[1].id, a[1].title]);
    eq(retitles(), [['aaaaaaaaaaa1', 'Budget desk'], ['aaaaaaaaaaa2', 'Budget desk']],
      'a title the task keeps that is not the one the list gives now, as after a rename while no window was open, is kept anew once the list is read');
    const row = () => w.model().groups.flatMap((g) => g.rows).find((r) => r.id === 'aaaaaaaaaaa1');
    eq(row().target.title, 'Budget desk', 'the view names the conversation as the list does');

    /* Open what names it: the view, a chat page, the history tab, the form. */
    const view = { visible: true, badge: undefined, posted: [], got: null, shown: null,
      webview: { options: {}, html: '', cspSource: 'x', postMessage: (m) => { view.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { view.got = fn; } },
      onDidChangeVisibility: (fn) => { view.shown = fn; }, onDidDispose: () => {} };
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    let told = 0;
    w.page.onDidChange(() => { told++; });
    await view.got({ type: 'act', act: 'history', id: 'aaaaaaaaaaa1' });
    await view.got({ type: 'act', act: 'edit', id: 'aaaaaaaaaaa1' });
    await settle();
    const hist = panels.find((p) => p.type === 'agentTower.scheduledTaskHistory');
    const form = panels.find((p) => p.type === 'agentTower.scheduledTaskForm');
    const lastHtml = (p) => (p.posted.filter((m) => m && m.type === 'body').pop() || { html: p.webview.html }).html;
    eq([!!hist && /Sends to &quot;Budget desk&quot;\./.test(lastHtml(hist)), !!form && /Budget desk/.test(form.webview.html)], [true, true], 'the history tab and the form name the conversation as the list does');

    /* The rename. */
    title = 'Budget desk, renamed';
    const lists = asked.filter((a) => a[0] === 'schedules.list').length;
    for (const fn of [...heard]) fn();
    await settle();
    const html = view.webview.html + view.posted.map((m) => m.html || '').join('');
    eq([row().target.title, /Budget desk, renamed/.test(html), asked.filter((a) => a[0] === 'schedules.list').length - lists >= 0], ['Budget desk, renamed', true, true],
      'the session list says it changed: the view draws the new name at once, before any list is read again');
    eq([told > 0, w.page.of(`claude:${sid}`).asks.map((a) => a.target)], [true, ['Budget desk, renamed']], 'the chat pages are told, and the card of the task waiting for approval says it sends to the new name');
    eq([/Sends to &quot;Budget desk, renamed&quot;\./.test(lastHtml(hist)), (form.posted.filter((m) => m && m.type === 'titles').pop() || { titles: {} }).titles[`claude-code\n${sid}`]],
      [true, 'Budget desk, renamed — Claude Code'], 'the history tab and the open form show the new name');
    eq(retitles().slice(2), [['aaaaaaaaaaa1', 'Budget desk, renamed'], ['aaaaaaaaaaa2', 'Budget desk, renamed']], 'and the host keeps it as the tasks\' title');
    for (const fn of [...heard]) fn();
    await settle();
    eq(retitles().length, 4, 'a change of the list that leaves the name as it is asks nothing');
    trusted = false;
    title = 'Untrusted rename';
    for (const fn of [...heard]) fn();
    await settle();
    eq([retitles().length, row().target.title], [4, 'Untrusted rename'], 'a window that is not trusted shows the new name and has nothing kept');
    trusted = true;

    /* Approval names it too. */
    const shown = vscode.window.showInformationMessage;
    let detail = '';
    vscode.window.showInformationMessage = (message, opts, ...rest) => { if (/Approve the scheduled task/.test(String(message)) && opts && opts.detail) detail = opts.detail; return shown(message, opts, ...rest); };
    await view.got({ type: 'act', act: 'approve', id: 'aaaaaaaaaaa2' });
    vscode.window.showInformationMessage = shown;
    eq(/^Sends to: "Untrusted rename" \(Claude Code\)$/m.test(detail), true, 'the approval dialog names the conversation as the list does');
    w.dispose();
  } finally { undo(); fake.fresh(root); }
};
