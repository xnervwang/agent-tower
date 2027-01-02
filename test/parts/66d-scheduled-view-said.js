// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view says on a row and around the list, where a reader could take it the wrong way
 * (src/scheduled-tasks/view.js, window.js): a row's next time is named as the next one; a command waiting for approval
 * again because its script changed names the changed file once, in its state, not again in its last run's reason; the
 * view's badge counts what a folded group's count counts, so that a group never counts more than the view; an entry that
 * could not be written says in words what is in the way, the system's own words in its hover; the empty view says what a
 * task can do in this window and that tasks run while VS Code is closed only while Run While Closed is on and working;
 * a task with results not seen is marked by its count alone, its name in the colour of every other name.
 */
const path = require('path');

module.exports = async ({ eq, root, wait, tmp }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 4 * * *' },
    target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/ws' }, prompt: 'p', catchUp: true, whenClosed: true, ...extra });
  const item = (t, state = {}, lastRuns = [], unseen = 0) => ({ task: t, state: { status: 'active', ...state }, lastRuns, unseen });
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/ws'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: () => ({ title: 'Build desk', sourceId: 'claude-code', sessionId: 'x' }), open: new Set(), ...extra });

  /* ── A row's next time ── */
  {
    const h = V.body(V.model({ tasks: [item(task('aaaaaaaaaaa1', 'Exit watch'), { nextDueAt: Date.UTC(2026, 11, 20, 4, 0) })] }, ctx()));
    const l2 = (h.match(/<div class="l2">([\s\S]*?)<\/div>/) || [])[1] || '';
    eq(/<span class="next-at">next <span class="next" title="Next run, in UTC">Sun, Dec 20, 04:00 UTC<\/span><\/span>$/.test(l2), true,
      'the time after the conversation says it is the next run, the word and the time kept on one line', l2);
  }

  /* ── A command whose script changed since it was approved ── */
  {
    const FILE = '/home/someone/work/a-folder-with-a-long-name/ws/check.sh';
    const why = `script-changed: ${FILE} changed`;
    const t = task('aaaaaaaaaaa2', 'Build check', { kind: 'command', command: { line: './check.sh --since 1d', cwd: '/w/ws', origin: 'model' },
      target: { kind: 'conversation', key: 'claude:aaaaaaaaaaa2-conv', engine: 'claude', sessionId: 'aaaaaaaaaaa2-conv', cwd: '/w/ws' }, wake: { when: 'always' },
      createdBy: { kind: 'model', key: 'claude:aaaaaaaaaaa2-conv' } });
    const skipped = { runId: 'r1', slot: 1, outcome: 'skipped', reason: why, dispatchedAt: NOW - H, endedAt: NOW - H, seen: true, command: { count: 1 } };
    const list = { commands: true, kinds: ['prompt', 'command'], tasks: [item(t, { status: 'pending', pausedReason: why }, [skipped])] };
    const m = V.model(list, ctx());
    const r = m.groups[0].rows[0];
    const h = V.body(m);
    const times = h.split(FILE).length - 1;
    eq([r.status.text, r.last.text, r.last.why], [`Waiting for your approval: ${FILE} changed`, 'Skipped', `its script or a file it uses changed since you approved it (${FILE} changed)`],
      'the state names the file that changed, and the run it skipped keeps its reason');
    eq([times, /<span class="last warn" title="its script or a file it uses changed since you approved it/.test(h), /<span class="why">/.test(h)], [2, true, false],
      'the row writes the file once, in its state; the skipped run\'s reason is in its hover, not again on the line (the second time is that hover)', h);
    /* Skipped for another reason, the reason stays on the line. */
    const busy = { ...skipped, reason: 'command-busy' };
    const h2 = V.body(V.model({ ...list, tasks: [item(t, { status: 'pending', pausedReason: why }, [busy])] }, ctx()));
    eq(/<span class="why">the run before it was still running<\/span>/.test(h2), true, 'a run skipped for another reason says it on the line');
  }

  /* ── The view's badge and a folded group's count ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    try {
      const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
      control.state.config['agentTower.chat.scheduledTasks'] = true;
      const run = (n, outcome, seen) => ({ runId: `r${n}`, slot: n, outcome, dispatchedAt: NOW - n * H, endedAt: NOW - n * H + 1000, seen });
      const tasks = [
        item(task('aaaaaaaaaaa3', 'Here first', { target: { kind: 'conversation', key: 'claude:c3', engine: 'claude', sessionId: 'c3', cwd: '/w/alpha' } }), {}, [run(1, 'done', false), run(2, 'done', false)], 2),
        item(task('aaaaaaaaaaa4', 'Here second', { target: { kind: 'conversation', key: 'claude:c4', engine: 'claude', sessionId: 'c4', cwd: '/w/alpha' } }), {}, [run(3, 'done', false)], 1),
        item(task('aaaaaaaaaaa5', 'Paused itself', { target: { kind: 'conversation', key: 'claude:c5', engine: 'claude', sessionId: 'c5', cwd: '/w/alpha' } }),
          { status: 'paused', pausedReason: 'failures: credentials' }, [], 0),
      ];
      const link = () => ({ running: async () => true, module: async (name) => (name === 'schedules.list' ? { tasks: JSON.parse(JSON.stringify(tasks)) } : {}),
        onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
      const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/ws'], rows: () => [], others: () => [],
        front: () => ({}), link, base: tmp('sched-said'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null });
      const v = { visible: true, badge: undefined, webview: { options: {}, html: '', cspSource: 'x', postMessage: () => true, onDidReceiveMessage: () => {} },
        onDidChangeVisibility: () => {}, onDidDispose: () => {} };
      await wait(30);
      control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(v);
      await wait(30);
      const group = V.model({ tasks }, ctx({ folded: new Set([V.groupKeyOf(tasks[0].task)]) })).groups.find((g) => g.name === 'alpha');
      eq([group.look.count, v.badge && v.badge.value], [4, 4], 'the view counts the task the scheduler paused, as the folded group\'s count does', { look: group.look, badge: v.badge });
      eq(/1 task the scheduler paused/.test((v.badge && v.badge.tooltip) || ''), true, 'and its hover text names it', v.badge);
      w.dispose();
    } finally { undo(); }
  }

  /* ── An entry that could not be written ── */
  {
    const AT = '/home/someone/.agent-tower/bin/start-host';
    const line = (reason) => V.entryLine({ state: 'failed', needed: true, consent: true, reason }, 'linux');
    const dir = line(`launcher: EISDIR: illegal operation on a directory, rename '${AT}.8497.eba7586f.tmp' -> '${AT}'`);
    eq([dir.text, dir.title], [`Tasks run only while VS Code is open: the entry that starts the background process could not be written, because a folder is in the way at ${AT}.`,
      `EISDIR: illegal operation on a directory, rename '${AT}.8497.eba7586f.tmp' -> '${AT}'`], 'a folder in the way is said in words, with the system\'s words in its hover', dir);
    eq(line(`launcher: EACCES: permission denied, open '${AT}.1.tmp'`).text,
      `Tasks run only while VS Code is open: the entry that starts the background process could not be written, because you are not allowed to write ${AT}.1.tmp.`, 'so is a file you may not write');
    const folder = tmp('sched-said-in-the-way');
    eq(line(`launcher: EPERM: operation not permitted, rename '${folder}.1.tmp' -> '${folder}'`).text,
      `Tasks run only while VS Code is open: the entry that starts the background process could not be written, because a folder is in the way at ${folder}.`,
      'a folder where the file goes is said so when Windows gives EPERM for it');
    eq(line('launcher: ENOSPC: no space left on device, write').text,
      'Tasks run only while VS Code is open: the entry that starts the background process could not be written, because the disk is full.', 'and a full disk');
    const html = V.body(V.model({ tasks: [] }, ctx({ entry: { state: 'failed', needed: true, consent: true, reason: `launcher: EISDIR: illegal operation on a directory, rename 'a' -> '${AT}'` }, consent: true })));
    eq(/<div class="banner bad" title="EISDIR: illegal operation on a directory, rename &#39;a&#39; -&gt; &#39;\/home\/someone\/\.agent-tower\/bin\/start-host&#39;">Tasks run only while VS Code is open: [^<]*because a folder is in the way at \/home\/someone\/\.agent-tower\/bin\/start-host\. <button data-act="entryRetry">Try Again<\/button><\/div>/.test(html),
      true, 'the line under the top row says it, the system\'s words in its hover', html);
    eq(line('crontab-failed: You (someone) are not allowed to use this program (crontab)').title || '', '', 'a reason with no code of the system is said as it is, with no hover of its own');
  }

  /* ── The empty view ── */
  {
    const empty = (list, extra) => (V.body(V.model({ tasks: [], ...list }, ctx(extra))).match(/<p class="empty">([^<]*)<\/p>/) || [])[1];
    eq(empty({}, {}), 'No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations.',
      'with the other kinds off, a task sends a prompt; Run While Closed not pressed, nothing is said of VS Code closed');
    eq(empty({ newConversations: true, commands: true, kinds: ['prompt', 'command'] }, {}),
      'No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations, starts a new conversation with it, or runs a command.',
      'with new conversations and commands on, it names what each kind does');
    eq(empty({ newConversations: true }, { consent: true }),
      'No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations or starts a new conversation with it. Tasks run also while no VS Code window is open.',
      'with Run While Closed pressed, tasks run while VS Code is closed');
    eq(empty({}, { consent: true, entry: { state: 'failed', needed: true, consent: true, reason: 'crontab-failed: no crontab' } }),
      'No scheduled tasks yet. At the times you choose, a task sends a prompt to one of your conversations.', 'not while the entry it needs is not working');
  }

  /* ── A task with results not seen ── */
  eq(/\.unseen \.name\{[^}]*color/.test(V.STYLE), false, 'a task\'s name keeps the colour of every other name; its count says it has results not seen');
};
