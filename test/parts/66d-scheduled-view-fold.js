// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each folder's group in the Scheduled tasks view folds (src/scheduled-tasks/view.js, window.js). Its head is a button
 * with the arrow before the folder's name: a click hides the group's tasks and a second shows them again. Folded, the
 * head says how many tasks the group has and, in a count drawn as a task's count of unseen results is, how many things
 * in it wait to be looked at: run results nobody has seen, a task the scheduler paused by itself that has none, a task
 * waiting for approval; no count when nothing does. Open, the head is as before. Every group starts open, this
 * window's and the others', and the group of the tasks with no folder folds too. The window keeps which groups are
 * folded in its workspace state, by folder, so that a reload draws them folded from the start; another window keeps
 * its own; a folder with no task left loses its fold. The runs of a task in a folded group are not marked seen, as
 * nobody sees them; Show Runs of a notification and the summary's button open the group of the tasks they show.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const task = (id, name, cwd, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'America/Los_Angeles', schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, ...(cwd ? { cwd } : {}) }, prompt: 'p', ...extra });
  const run = (id, n, outcome, seen = true) => ({ runId: `${id}-${n}`, slot: n, outcome, dispatchedAt: NOW - n * H, endedAt: NOW - n * H + 1000, seen });
  const item = (t, state = {}, lastRuns = [], unseen = 0) => ({ task: t, state: { status: 'active', ...state }, lastRuns, unseen });
  const listOf = () => ({ tasks: [
    item(task('aaaaaaaaaaa1', 'Triage', '/w/budget'), {}, [run('aaaaaaaaaaa1', 1, 'failed', false), run('aaaaaaaaaaa1', 2, 'done', false)], 2),
    item(task('aaaaaaaaaaa2', 'Notes', '/w/budget')),
    item(task('aaaaaaaaaaa7', 'Stopped itself', '/w/budget'), { status: 'paused', pausedReason: 'failures: credentials' }, [run('aaaaaaaaaaa7', 1, 'failed', false)], 1),
    item(task('aaaaaaaaaaa3', 'Waits', '/w/other'), { status: 'pending' }),
    item(task('aaaaaaaaaaa4', 'Paused itself', '/w/other'), { status: 'paused', pausedReason: 'failures: credentials' }),
    item(task('aaaaaaaaaaa5', 'Quiet', '/w/quiet')),
    item(task('aaaaaaaaaaa8', 'Waits elsewhere', '/w/quiet', { machine: 'm-there', machineLabel: 'devbox' }), { status: 'pending' }),
    item(task('aaaaaaaaaaa6', 'No folder', '')),
  ] });
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: (t) => ({ title: '', sourceId: 'claude-code', sessionId: t.sessionId }), open: new Set(), ...extra });
  const KEYS = [path.resolve('/w/budget'), '', path.resolve('/w/other'), path.resolve('/w/quiet')];

  /* ── What the view draws ── */
  const open = V.model(listOf(), ctx());
  eq(open.groups.map((g) => [g.key, g.here, g.folded]), [[KEYS[0], true, false], ['', false, false], [KEYS[2], false, false], [KEYS[3], false, false]],
    'every group starts open: this window\'s folder, the other folders and the tasks with no folder');
  const folded = V.model(listOf(), ctx({ folded: new Set(KEYS) }));
  eq(folded.groups.map((g) => [g.name, g.folded, g.rows.length]), [['budget', true, 3], ['No folder', true, 1], ['other', true, 2], ['quiet', true, 2]],
    'a group the window keeps folded is folded, and still has its tasks, which its head counts');
  eq(folded.groups.map((g) => (g.look ? [g.look.count, g.look.title] : null)), [
    [3, '3 to look at: 3 run results not seen yet'],
    [0, ''],
    [2, '2 to look at: 1 task waiting for your approval, 1 task the scheduler paused'],
    [0, ''],
  ], 'what to look at: the unseen results, a task the scheduler paused that has none, a task waiting for approval; not one of another machine, which this window cannot approve');
  eq([folded.unseen, folded.attention, folded.active], [open.unseen, open.attention, open.active], 'folding leaves the view\'s own counts as they were');

  const openHtml = V.body(open);
  const head = (html, key) => { const m = new RegExp(`<button class="ghead" data-fold="${key.replace(/[\\/.]/g, (c) => `\\${c}`)}"[^>]*>[\\s\\S]*?</button>`).exec(html); return m ? m[0] : ''; };
  const group = (html, key) => { const at = html.indexOf(`data-fold="${key}"`); if (at < 0) return ''; const from = html.lastIndexOf('<div class="group', at); const to = html.indexOf('<div class="group', at); return html.slice(from, to < 0 ? undefined : to); };
  const bh = head(openHtml, KEYS[0]);
  eq([/aria-expanded="true"/.test(bh), /title="\/w\/budget"/.test(bh), /<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"\/><\/svg><span class="gname">budget<\/span><span class="here">this window<\/span><span class="count">3<\/span><\/button>$/.test(bh)],
    [true, true, true], 'open, the head is a button with the arrow before the folder\'s name, its path on hover, this window\'s marked, and its count as before');
  eq([/<li class="task[^"]*" data-task="aaaaaaaaaaa1">/.test(group(openHtml, KEYS[0])), /<span class="new"/.test(bh)], [true, false], 'its tasks under it, and no count of what to look at');
  const foldedHtml = V.body(folded);
  const fb = head(foldedHtml, KEYS[0]);
  eq([/aria-expanded="false"/.test(fb), /<span class="count">3 tasks<\/span><span class="new" title="3 to look at: 3 run results not seen yet">3<\/span><\/button>$/.test(fb),
    /data-task=/.test(group(foldedHtml, KEYS[0])), /<ul>/.test(group(foldedHtml, KEYS[0]))], [true, true, false, false],
  'folded, the head says how many tasks and how many to look at, and the group has no task under it');
  eq([/<span class="count">2 tasks<\/span><\/button>$/.test(head(foldedHtml, KEYS[3])), /<span class="new"/.test(head(foldedHtml, KEYS[3]))], [true, false],
    'a folded group with nothing to look at says only how many tasks');
  const nf = head(foldedHtml, '');
  eq([/aria-expanded="false"/.test(nf), /title="Tasks whose conversation has no folder"/.test(nf), /<span class="gname">No folder<\/span><span class="count">1 task<\/span><\/button>$/.test(nf)], [true, true, true],
    'the group of the tasks with no folder folds too');
  eq(/class="group folded"/.test(group(foldedHtml, KEYS[2])) && !/class="group folded"/.test(group(openHtml, KEYS[2])), true, 'a folded group is marked so');

  /* ── The page's script ── */
  {
    const html = V.shell('<p></p>', 'n0nce', 'vscode-resource:');
    /* The view's own script, after the page kit's (chat/media/kit.js). */
    const script = [...html.matchAll(/<script nonce="n0nce">([\s\S]*?)<\/script>/g)].map((x) => x[1]).find((s) => s.includes('acquireVsCodeApi'));
    const sent = [], handlers = {};
    const document = { getElementById: () => ({ innerHTML: '' }), querySelector: () => null, querySelectorAll: () => [], addEventListener: (k, fn) => { handlers[k] = fn; } };
    const window = { addEventListener: (k, fn) => { handlers[`w:${k}`] = fn; } };
    new Function('acquireVsCodeApi', 'document', 'window', script)(() => ({ postMessage: (x) => sent.push(x) }), document, window);
    const press = (dataset) => handlers.click({ target: { closest: (q) => (q === 'button' ? { dataset, disabled: false } : null) }, preventDefault() {} });
    press({ fold: '/w/budget' });
    press({ fold: '' });
    eq(sent, [{ type: 'fold', key: '/w/budget' }, { type: 'fold', key: '' }], 'a click on a group\'s head asks the window to fold or open that folder\'s group, the one with no folder too');
    eq(/const FOCUS_KEYS = \[\['data-fold'\], /.test(script), true, 'a head that has the keyboard\'s focus has it again in the next body drawn');
  }

  /* ── The window ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  try {
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const scheduler = (tasks) => {
      const s = { tasks, asked: [], actions: null,
        link: (o) => {
          s.actions = (o && o.actions) || null;
          return {
            running: async () => true,
            module: async (name, args) => {
              s.asked.push([name, args]);
              const op = name.replace(/^schedules\./, '');
              if (op === 'list') return JSON.parse(JSON.stringify({ tasks: s.tasks }));
              if (op === 'markSeen') { for (const t of s.tasks) for (const r of t.lastRuns) if (args.runIds.includes(r.runId)) r.seen = true; for (const t of s.tasks) t.unseen = t.lastRuns.filter((r) => !r.seen).length; return {}; }
              return {};
            },
            onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
          };
        },
        seen: () => s.asked.filter((a) => a[0] === 'schedules.markSeen').map((a) => [a[1].id, a[1].runIds]),
      };
      return s;
    };
    const fakeView = () => {
      const v = { visible: true, posted: [], got: null,
        webview: { options: {}, html: '', cspSource: 'x', postMessage: (m) => { v.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { v.got = fn; } },
        onDidChangeVisibility: () => {}, onDidDispose: () => {} };
      v.drawn = () => (v.posted.length ? v.posted[v.posted.length - 1].html : v.webview.html);
      return v;
    };
    const FOLDED_KEY = 'agentTower.scheduledTasks.folded';
    const make = (sch, workspaceState) => W.create({ vscode, context: { globalState: fake.memento(), ...(workspaceState ? { workspaceState } : {}) }, say: () => {}, trusted: () => true,
      folders: () => ['/w/budget'], rows: () => [], others: () => [], front: () => ({}), link: sch.link, base: require('os').tmpdir(), now: () => NOW, machine: 'm-here',
      stopped: () => false, pollMs: 3600e3, autostart: null });
    const groupOf = (w, key) => w.model().groups.find((g) => g.key === key) || null;
    const settle = () => wait(30);

    const here = fake.memento();
    const sch = scheduler(listOf().tasks);
    const w = make(sch, here);
    await settle();
    const view = fakeView();
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    await settle();
    eq(w.model().groups.map((g) => g.folded), [false, false, false, false], 'a window that has folded nothing draws every group open');

    await view.got({ type: 'fold', key: KEYS[0] });
    await settle();
    eq([groupOf(w, KEYS[0]).folded, here.get(FOLDED_KEY), /data-fold="\/w\/budget" aria-expanded="false"/.test(view.drawn())], [true, [KEYS[0]], true],
      'a click on a head folds that group, which the window keeps in its workspace state by folder, and draws it folded');
    await view.got({ type: 'toggle', id: 'aaaaaaaaaaa1' });
    await settle();
    eq(sch.seen(), [], 'a task whose arrow is open in a folded group has its runs not marked seen: nobody sees them');
    await view.got({ type: 'fold', key: KEYS[0] });
    await settle();
    eq([groupOf(w, KEYS[0]).folded, here.get(FOLDED_KEY), sch.seen()], [false, undefined, [['aaaaaaaaaaa1', ['aaaaaaaaaaa1-1', 'aaaaaaaaaaa1-2']]]],
      'a second click opens it again, which leaves nothing kept, and the runs it now shows are marked seen');

    await view.got({ type: 'fold', key: KEYS[2] });
    await view.got({ type: 'fold', key: '' });
    await settle();
    eq(here.get(FOLDED_KEY), ['', KEYS[2]], 'each folder\'s group is kept on its own, the one with no folder too');
    w.dispose();

    /* A reload: the window starts again with the same workspace state. */
    const again = make(scheduler(listOf().tasks), here);
    await settle();
    const view2 = fakeView();
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view2);
    await settle();
    eq([again.model().groups.map((g) => [g.key, g.folded]), /data-fold="\/w\/other" aria-expanded="false"/.test(view2.webview.html), /data-fold="" aria-expanded="false"/.test(view2.webview.html)],
      [[[KEYS[0], false], ['', true], [KEYS[2], true], [KEYS[3], false]], true, true], 'after a reload the groups folded before are folded from the first drawing');
    again.dispose();

    /* Another window keeps its own. */
    const other = make(scheduler(listOf().tasks), fake.memento());
    await settle();
    eq(other.model().groups.map((g) => g.folded), [false, false, false, false], 'another window, with a workspace state of its own, draws them open');
    other.dispose();

    /* A folder with no task left loses its fold. */
    const fewer = scheduler(listOf().tasks.filter((x) => x.task.target.cwd !== '/w/other'));
    const w3 = make(fewer, here);
    await settle();
    eq(here.get(FOLDED_KEY), [''], 'once its folder has no task, a group\'s fold goes with it: a task made there later is shown');
    w3.dispose();

    /* Show Runs of a notification opens the group of its task. */
    const shown = fake.memento();
    await shown.update(FOLDED_KEY, [KEYS[0], KEYS[3]]);
    const sch4 = scheduler(listOf().tasks);
    const w4 = make(sch4, shown);
    await settle();
    control.answer('did not run', 'Show Runs');
    eq(sch4.actions && sch4.actions.notice({ taskId: 'aaaaaaaaaaa1', runId: 'aaaaaaaaaaa1-1', text: '#1 "Triage" did not run.' }), { outcome: 'shown' }, 'the host asks for a notice');
    await settle();
    await settle();
    eq([groupOf(w4, KEYS[0]).folded, groupOf(w4, KEYS[3]).folded, shown.get(FOLDED_KEY)], [false, true, [KEYS[3]]],
      'its Show Runs opens the group of that task, the others left as they were');
    w4.dispose();

    /* So does the summary's button, for the tasks it names. */
    const told = fake.memento();
    await told.update(FOLDED_KEY, [KEYS[0]]);
    control.answer('While you were away', 'Show Scheduled Tasks');
    const w5 = make(scheduler(listOf().tasks), told);
    await settle();
    await settle();
    eq([groupOf(w5, KEYS[0]).folded, told.get(FOLDED_KEY)], [false, undefined], 'the summary\'s Show Scheduled Tasks opens the groups of the tasks it shows');
    w5.dispose();

    /* With no workspace state the folds last as long as the window. */
    const bare = make(scheduler(listOf().tasks), null);
    await settle();
    bare.view.paint();
    await bare.act({ type: 'fold', key: KEYS[3] });
    eq(groupOf(bare, KEYS[3]).folded, true, 'a window given no workspace state still folds a group');
    bare.dispose();
  } finally {
    undo();
    fake.fresh(root);
  }
};
