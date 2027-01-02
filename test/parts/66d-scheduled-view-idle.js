// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view says while the host says nothing runs (schedules.list on false;
 * src/scheduled-tasks/view.js model().off, banners()): a line over the list says that no task runs, and why, with the
 * reason the host gives (`blocked`, as uninstalled), or, with none, that another window turned the tasks off, as a
 * trusted window writes its own settings each time it reaches the host; nothing of it while the tasks run, while the
 * window's own background running is off (its own line says so), while no host answers, from a host that does not say
 * whether they run, or, with no reason given, in a window that is not trusted. And the window reads the list again when
 * background running is turned on in it (src/scheduled-tasks/window.js), so that the line goes with the answer of a host
 * that runs the tasks again rather than staying on the list read while it was off.
 */
const path = require('path');

module.exports = async ({ eq, root, wait, tmp }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2027, 0, 2, 10, 0);
  const UNINSTALLED = 'uninstalled: no editor keeps a copy of Agent Tower, and no window has reached this host';
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 4 * * *' },
    target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/ws' }, prompt: 'p', ...extra });
  const item = (t) => ({ task: t, state: { status: 'active' }, lastRuns: [], unseen: 0 });
  const tasks = [item(task('aaaaaaaaaab1', 'Morning triage')), item(task('aaaaaaaaaab2', 'Fresh look', { target: { kind: 'new', engine: 'codex', cwd: '/w/ws', settings: {} } }))];
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/ws'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: () => ({ title: 'Build desk', sourceId: 'claude-code', sessionId: 'x' }), open: new Set(), ...extra });
  const list = (extra = {}) => ({ tasks, kinds: ['prompt', 'command'], machine: 'm-here', ...extra });
  const html = (l, c) => V.body(V.model(l, ctx(c)));
  /* The lines over the list that say no task runs. */
  const said = (h) => (h.match(/<div class="banner[^"]*"><b>Scheduled tasks do not run\.<\/b>[\s\S]*?<\/div>/g) || []);
  const words = (h) => h.replace(/<[^>]+>/g, '');

  /* ── The host names why nothing runs ── */
  {
    const off = list({ on: false, newConversations: false, commands: false, blocked: UNINSTALLED });
    const m = V.model(off, ctx());
    eq(m.off, { blocked: UNINSTALLED }, 'the view keeps why the host runs nothing, as it gives it');
    const h = V.body(m);
    const lines = said(h);
    eq(lines.length, 1, 'a line over the list says that no task runs', h);
    eq(/^<div class="banner warn">/.test(lines[0] || ''), true, 'in the yellow of the other lines that say no task runs', lines);
    eq(/takes Agent Tower for uninstalled/.test(words(lines[0] || '')) && /no window had reached it/.test(words(lines[0] || '')) && /once it hears from this window/.test(words(lines[0] || '')),
      true, 'it says the host takes Agent Tower for uninstalled, as no window had reached it, and that it runs the tasks once it hears from this window', lines);
    eq(h.indexOf('Scheduled tasks do not run.') >= 0 && h.indexOf('Scheduled tasks do not run.') < h.indexOf('Morning triage') && /Fresh look/.test(h), true, 'over the tasks, which are listed still', h);
    eq(said(html(off, { trusted: false })).length, 1, 'a window that is not trusted says it too: the reason is the host\'s');
    const empty = V.body(V.model({ ...off, tasks: [] }, ctx()));
    eq(said(empty).length === 1 && empty.indexOf('Scheduled tasks do not run.') < empty.indexOf('No scheduled tasks yet.'), true, 'and so does the view with no task, over what it says a task does', empty);
    const other = said(html(list({ on: false, blocked: 'held: the disk is read-only' })));
    eq([other.length, /gives this reason: the disk is read-only\./.test(words(other[0] || ''))], [1, true], 'a reason of another kind is said in the host\'s words', other);
  }

  /* ── The windows turned the tasks off ── */
  {
    const off = list({ on: false, newConversations: false, commands: false });
    eq(V.model(off, ctx()).off, { switched: true }, 'with no reason given, in a trusted window, the view keeps that another window turned them off');
    const lines = said(html(off));
    eq(lines.length, 1, 'and a line over the list says that no task runs', lines);
    eq(/Another window turned them off/.test(words(lines[0] || '')) && /<code>agentTower\.chat\.scheduledTasks<\/code> or <code>agentTower\.chat\.runInBackground<\/code>/.test(lines[0] || '')
      && /reload this window/.test(words(lines[0] || '')), true, 'it says another window turned them off, names the two settings in the editor\'s font, and that reloading this window turns them on', lines);
    eq(said(html(off, { trusted: false })).length, 0, 'a window that is not trusted, which writes nothing, does not say another window turned them off');
  }

  /* ── No line ── */
  {
    eq([V.model(list({ on: true, newConversations: true, commands: true }), ctx()).off, said(html(list({ on: true, newConversations: true, commands: true }))).length], [null, 0], 'while the tasks run there is no such line');
    eq(said(html(list({}))).length, 0, 'nor from a host whose list does not say whether they run');
    const both = said(html(list({ on: false, blocked: UNINSTALLED }), { background: false }));
    eq([both.length, /Background running is off/.test(both[0] || '')], [1, true], 'with the window\'s own background running off, only its own line says that no task runs');
    const gone = html(list({ on: false, blocked: UNINSTALLED }), { host: { state: 'gone' } });
    eq([said(gone).length, /The background process is not running/.test(gone)], [0, true], 'while no host answers, the list read last does not say it, the line that no host runs does');
  }

  /* ── The window reads the list again when background running is turned on ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    try {
      control.state.config['agentTower.chat.scheduledTasks'] = true;
      control.state.config['agentTower.chat.runInBackground'] = true;
      const base = tmp('sched-idle');
      const asked = [], notes = new Set();
      /* A stand-in for the host's scheduler, which answers with the switches enabled.json has when asked. */
      const link = () => ({
        running: async () => true,
        module: async (name) => {
          asked.push(name);
          if (name !== 'schedules.list') return {};
          const e = enabled.read(base) || {};
          const on = e.enabled === true && e.runInBackground === true;
          return { tasks: JSON.parse(JSON.stringify(tasks)), on, newConversations: on && e.newConversations === true, commands: on && e.commands === true, kinds: ['prompt', 'command'], machine: 'm-here' };
        },
        onConnect: () => ({ dispose() {} }),
        onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
        dispose() {},
      });
      const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
      const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/ws'], rows: () => [], others: () => [],
        front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null });
      const settle = () => wait(30);
      await settle();
      const v = { visible: true, posted: [], webview: { options: {}, html: '', cspSource: 'x', postMessage: (p) => { v.posted.push(p); return true; }, onDidReceiveMessage() {} },
        onDidChangeVisibility() {}, onDidDispose() {} };
      control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(v);
      await settle();
      const latest = () => (v.posted.filter((p) => p && p.type === 'body').pop() || {}).html || v.webview.html;
      eq(said(latest()).length, 0, 'the view of a host that runs the tasks has no line that says none runs', latest());
      control.state.config['agentTower.chat.runInBackground'] = false;
      control.changeConfig(['agentTower.chat.runInBackground']);
      await settle();
      /* The host's pass finds the switch changed and tells the windows. */
      for (const fn of [...notes]) fn('schedules.changed', { id: '' });
      await settle();
      const offLines = said(latest());
      eq([offLines.length, /Background running is off/.test(offLines[0] || '')], [1, true], 'background running off in the window, its own line alone says no task runs', offLines);
      const lists = asked.filter((x) => x === 'schedules.list').length;
      control.state.config['agentTower.chat.runInBackground'] = true;
      control.changeConfig(['agentTower.chat.runInBackground']);
      await settle();
      eq(asked.filter((x) => x === 'schedules.list').length > lists, true, 'turned on again, the window reads the list again', asked);
      eq(said(latest()).length, 0, 'and the view says nothing of no task running, with the host\'s answer that they run', latest());
      w.dispose();
    } finally { undo(); }
  }
};
