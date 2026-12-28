// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model's delete of a task its conversation did not make, in a window (src/scheduled-tasks/window.js), with the fake
 * editor and a stand-in for the host on the window's link: the window takes the host's window action scheduleAsk
 * (src/agent-host/window-actions.js NAMES) on its link, and shows one notification at once, answering "shown" without
 * waiting for the user. It names the conversation that asked by the title this window's lists give it, and the task by
 * its number and name, and says what Delete and Keep do. Delete removes the task as the view's Delete does, with no
 * dialog after it; Keep asks the host to put it back (schedules.keep); closed, the notification leaves the task paused.
 * A window that is not trusted leaves it to another. Ids and titles are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const ID = 'aaaaaaaaaaa1';
  const target = { kind: 'conversation', key: `claude:${ID}-c`, engine: 'claude', sessionId: `${ID}-c`, cwd: '/w/budget', title: 'Kept title' };
  const item = { task: { format: 1, id: ID, revision: 1, number: 3, name: 'Triage', machine: 'm-here', tz: 'UTC', schedule: { type: 'every', minutes: 30 }, target, prompt: 'p',
    createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: NOW } }, number: 3, state: { status: 'paused', pausedReason: 'model' }, lastRuns: [], unseen: 0 };
  const settle = () => wait(30);

  const windowActions = require(path.join(root, 'src', 'agent-host', 'window-actions.js'));
  eq(windowActions.NAMES.includes('scheduleAsk'), true, 'scheduleAsk is a window action the host may ask for');

  /* The stand-in host on the window's link: what the window takes, and what it is asked. */
  const host = () => {
    const s = { asked: [], opts: null,
      link: (opts) => {
        s.opts = opts || null;
        return {
          running: async () => true,
          module: async (name, args) => {
            s.asked.push([name, args]);
            const op = name.replace(/^schedules\./, '');
            if (op === 'list') return { tasks: [JSON.parse(JSON.stringify(item))] };
            if (op === 'keep') return { state: { status: 'active', pausedReason: null } };
            if (op === 'delete') return { deleted: true };
            return {};
          },
          onConnect: () => ({ dispose() {} }),
          onModuleEvent: () => ({ dispose() {} }),
          dispose: () => {},
        };
      },
      ops: () => s.asked.map((a) => a[0].replace(/^schedules\./, '')).filter((op) => op !== 'list' && op !== 'retitle'),
    };
    return s;
  };
  const open = (o = {}) => {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const h = host();
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => o.trusted !== false, folders: () => ['/w/budget'],
      rows: () => [{ sourceId: 'claude-code', sessionId: `${ID}-c`, title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' }], others: () => [],
      front: () => ({}), link: h.link, base: tmp('sched-stop-ask'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null });
    return { vscode, control, undo, h, w };
  };
  const asks = (over = {}) => Object.assign({ id: ID, number: 3, name: 'Triage', key: target.key, title: 'Host title', from: 'active', target }, over);
  const shown = (control) => control.state.said.filter((x) => /asked to delete the scheduled task/.test(String(x.message)));

  /* Keep. */
  {
    const { control, undo, h, w } = open();
    await settle();
    const act = h.opts && h.opts.actions && h.opts.actions.scheduleAsk;
    eq(typeof act, 'function', 'the window takes scheduleAsk on its link to the host');
    let picked = null;
    control.answer('asked to delete the scheduled task', () => new Promise((r) => { picked = r; }));
    const r = act ? await act(asks()) : null;
    eq(r, { outcome: 'shown', reason: '' }, 'it answers that it showed it at once, while the notification waits for the user');
    const said = shown(control);
    eq(said.map((x) => [x.kind, x.message, x.buttons]), [['warning', 'The conversation "Budget desk" asked to delete the scheduled task #3 "Triage". It did not make that task, so the task is '
      + 'paused until you choose. Delete removes it; its conversation stays as it is. Keep lets it run on its schedule again.', ['Delete', 'Keep']]],
    'one notification names the conversation by the title the lists give it and the task by its number and name, and says what Delete and Keep do');
    eq(h.ops(), [], 'nothing is asked of the host before the user picks');
    if (picked) picked('Keep');
    await settle();
    eq(h.asked.filter((a) => a[0] === 'schedules.keep'), [['schedules.keep', { id: ID }]], 'Keep asks the host to keep the task');
    eq(control.state.said.filter((x) => /was not/.test(String(x.message))), [], 'and nothing says it failed');
    w.dispose();
    undo();
  }

  /* Delete, with no dialog after it. */
  {
    const { control, undo, h, w } = open();
    await settle();
    control.answer('asked to delete the scheduled task', 'Delete');
    const r = await h.opts.actions.scheduleAsk(asks({ from: 'pending', target: Object.assign({}, target, { sessionId: `${ID}-x`, key: `claude:${ID}-x` }), key: `claude:${ID}-x` }));
    await settle();
    eq(r.outcome, 'shown', 'shown again');
    const said = shown(control);
    eq([said.length, /^The conversation "Host title" asked/.test(said[0] && said[0].message), /Keep puts it back to wait for your approval\.$/.test(said[0] && said[0].message)], [1, true, true],
      'a conversation this window does not list goes by the title the host gave, and Keep of one that waited for approval says it waits again');
    eq(h.asked.filter((a) => a[0] === 'schedules.delete'), [['schedules.delete', { id: ID }]], 'Delete removes the task as the view\'s Delete does');
    eq(control.state.said.filter((x) => /^Delete the scheduled task/.test(String(x.message))), [], 'without asking again');
    w.dispose();
    undo();
  }

  /* Closed: the task stays paused. */
  {
    const { control, undo, h, w } = open();
    await settle();
    await h.opts.actions.scheduleAsk(asks());
    await settle();
    eq([shown(control).length, h.ops()], [1, []], 'a notification closed without a pick asks nothing of the host: the task stays paused');
    w.dispose();
    undo();
  }

  /* Not trusted: another window shows it. */
  {
    const { control, undo, h, w } = open({ trusted: false });
    await settle();
    const r = await h.opts.actions.scheduleAsk(asks());
    eq([r.outcome, shown(control).length], ['notHere', 0], 'a window that is not trusted leaves it to another');
    w.dispose();
    undo();
  }
};
