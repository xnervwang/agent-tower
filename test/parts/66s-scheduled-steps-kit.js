// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks steps of the chat window test (test/vscode/chat/lib/scheduled-kit.js and the
 * lib/scheduled-*.js that use it) rely on outside a window, so that a step does not first fail in a window for a name
 * that changed:
 *
 * - every class, id and attribute the steps look for in the view's page, the form's and the history tab's is one that
 *   src/scheduled-tasks/view.js, form.js and history.js draw, over a list with a task in each state, each kind of box
 *   above it, a form, and a page of runs, one with none and one with no host; those of the
 *   chat page's folded line are chat/media/line-msg.js's, and those of the session list's page src/page/
 *   session-list-page.js's; VS Code's own (its notifications, dialogs, palette, panes, the panel's tabs and the activity
 *   bar's entries and counts) are left out; and
 *   scheduled-new takes its picture of the form scrolled back to its heading, with fields the form draws in sight;
 * - the steps look for the view in the bottom panel's tab package.json puts it in alone, by the tab's title, and take its
 *   pictures there, none of the side bar, each with VS Code's notification toasts hidden first (toastsAway()); only a
 *   step that reads the Conversations list in the side bar (lib/session-list.js) takes pictures of the side bar, of that list,
 *   and only a step that reads the count on Agent Tower's activity bar entry takes pictures of the activity bar;
 * - windowFor() gives a step's window the stand-in crontab of the run's root, or none on a test machine's own crontab,
 *   and agentTower.chat.scheduledTasks on unless the step says otherwise, or leaves it out of the settings when the step
 *   gives it as undefined, as scheduled-view does to read the default before it first turns the setting off;
 * - what storeOf().put() writes is what the conversation host's store (src/schedules/store.js) reads, with the host's
 *   modes, and runs() and drop() read and take away its records;
 * - problems(), on a stand-in of a page, says which words are cut, what reaches past the page's edge and which shown
 *   children overlap, and nothing for a clean page;
 * - quit() ends a window's VS Code through its Quit command and then closes the DevTools connection alone, never the
 *   window's close(), which on Windows ends VS Code's whole process tree and the conversation host with it; and
 *   scheduled-summary, whose host is to run a task with no window open, leaves its first window that way;
 * - blockHost() makes the copy that a window's start of a host makes first fail, until release(), which leaves alone a
 *   folder that is there by then; and scheduled-view uses it before its window starts, reads the view with no host,
 *   and takes it away before a conversation starts one, never only noting that it could not see that state;
 * - run.js gives the steps ownWindow(), which keeps each such window's conversation host to its own home.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const LIB = path.join(root, 'test', 'vscode', 'chat', 'lib');
  const K = require(path.join(LIB, 'scheduled-kit.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));

  /* ── The names the steps look for ── */
  {
    const NOW = Date.UTC(2026, 11, 20, 12, 0);
    const task = (id, extra = {}) => ({ format: 1, id, revision: 1, name: `Task ${id}`, machine: 'm-here', tz: 'Asia/Tokyo', schedule: { type: 'cron', cron: '3 9 * * 1-5' },
      target: { kind: 'conversation', key: 'opencode:s1', engine: 'opencode', sessionId: 's1', cwd: '/w/ws', title: 'Conversation' }, prompt: 'Look at the build.',
      createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: 1 }, ...extra });
    const list = { machine: 'm-here', tasks: [
      { task: task('a00000000001'), state: { status: 'active' }, unseen: 1, next: [{ slot: NOW + 3600e3, at: NOW + 3600e3 }],
        lastRuns: [{ runId: 'a-1', outcome: 'done', summary: 'All green.', seen: false, dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3 }] },
      { task: task('b00000000002'), state: { status: 'paused', pausedReason: 'user' }, unseen: 0, lastRuns: [] },
      { task: task('c00000000003', { createdBy: { kind: 'model', key: 'opencode:s1' }, approval: { state: 'pending', revision: 1, at: 0 } }), state: { status: 'pending' }, unseen: 0, lastRuns: [] },
      { task: task('d00000000004', { target: { kind: 'conversation', key: 'opencode:s2', engine: 'opencode', sessionId: 's2', cwd: '/w/aaa', title: 'Elsewhere' } }),
        state: { status: 'done' }, unseen: 1, lastRuns: [{ runId: 'd-1', outcome: 'failed', reason: 'turn-failed: broke', seen: false, dispatchedAt: NOW - 60e3, endedAt: NOW - 50e3 }] },
      { task: task('e00000000005', { machine: 'm-other', machineLabel: 'other-box' }), state: { status: 'active' }, unseen: 0, lastRuns: [] },
    ] };
    const ctx = { now: NOW, folders: ['/w/ws'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, open: new Set(['a00000000001', 'b00000000002', 'd00000000004']),
      platform: 'linux', titleOf: () => ({ title: 'Conversation', sourceId: 'opencode', sessionId: 's1' }) };
    const pages = [
      V.body(V.model(list, { ...ctx, entry: { needed: true, consent: true, state: 'installed' } })),
      V.body(V.model(list, { ...ctx, background: false, entry: { needed: true, consent: false, state: 'absent' } })),
      V.body(V.model(list, { ...ctx, host: { state: 'stopped' }, entry: { needed: true, consent: null, state: 'absent' } })),
      V.body(V.model(null, { ...ctx, host: { state: 'gone' } })),
      V.body(V.model({ machine: 'm-here', tasks: [] }, ctx)),
      V.shell('', 'nonce', 'csp'),
      /* The line under the top row of an entry that failed, and a one-time task that ran, which says when it goes. */
      V.body(V.model(list, { ...ctx, consent: true, entry: { needed: true, consent: true, state: 'failed', reason: 'denied: no' } })),
      V.body(V.model({ machine: 'm-here', removeOneTimeAfterDays: 3, tasks: [{ task: task('g00000000008', { schedule: { type: 'at', at: '2026-12-01T09:00' } }),
        state: { status: 'done', endedAt: NOW - 60e3 }, removeAt: NOW + 3 * 86400e3, unseen: 0, lastRuns: [] }] }, ctx)),
      /* A task with its number before its name. */
      V.body(V.model({ machine: 'm-here', tasks: [{ task: task('n00000000009'), state: { status: 'active' }, number: 3, unseen: 0, lastRuns: [] }] }, ctx)),
    ];
    const start = F.startOf(null, { readerZone: 'UTC', now: NOW });
    const choice = { key: 'opencode\ns1', sourceId: 'opencode', sessionId: 's1', engine: 'opencode', title: 'Conversation', cwd: '/w/ws', agent: 'OpenCode', here: true };
    const preview = F.previewOf({ ...start, preset: 'weekdays', time: '09:03', tz: 'Asia/Tokyo' }, { now: NOW, readerZone: 'UTC' });
    pages.push(F.formShell(F.formHtml({ title: 'New Scheduled Task', editing: false, start, choices: [choice], missing: null, zones: ['UTC'], preview, error: '' }), 'nonce', 'csp'));
    /* A task that starts a new conversation, with a run that started one, and the form with that choice made. */
    const fresh = { machine: 'm-here', newConversations: true, tasks: [{ task: task('f00000000007', { target: { kind: 'new', engine: 'opencode', cwd: '/w/ws', settings: {} } }),
      state: { status: 'active' }, unseen: 0, lastRuns: [{ runId: 'f-1', outcome: 'done', summary: 'Fresh.', seen: true, dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3, conversationKey: 'opencode:s9' }] }] };
    pages.push(V.body(V.model(fresh, { ...ctx, open: new Set(['f00000000007']) })));
    /* One whose new conversations are temporary, with a run whose conversation counts down and one whose was deleted. */
    const temp = { machine: 'm-here', newConversations: true, tasks: [{ task: task('f00000000008', { target: { kind: 'new', engine: 'opencode', cwd: '/w/ws', settings: {}, temporary: true } }),
      state: { status: 'active' }, unseen: 0, lastRuns: [
        { runId: 'g-2', outcome: 'done', summary: 'Quick.', seen: true, dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3, conversationKey: 'opencode:s11', temporary: { state: 'counting', deleteAt: NOW + 30e3 } },
        { runId: 'g-1', outcome: 'done', summary: 'Older.', seen: true, dispatchedAt: NOW - 9e6, endedAt: NOW - 8e6, conversationKey: 'opencode:s10', temporary: { state: 'deleted', deleteAt: 0 } }] }] };
    pages.push(V.body(V.model(temp, { ...ctx, open: new Set(['f00000000008']) })));
    pages.push(F.formShell(F.formHtml({ title: 'New Scheduled Task', editing: false, start: { ...start, target: F.NEW, folder: '/w/ws', engine: 'opencode' }, choices: [choice], missing: null,
      zones: ['UTC'], preview, error: '', newOn: true, folders: [{ path: '/w/ws', here: true }] }), 'nonce', 'csp'));
    /* The history tab's page: a page of runs with its pager under them too, one with no runs, and one while no host answers. */
    const H = require(path.join(root, 'src', 'scheduled-tasks', 'history.js'));
    const runs = Array.from({ length: 12 }, (_, i) => ({ runId: `a-${i}`, slot: NOW - i * 60e3, n: 1, outcome: 'done', summary: 'All green.', dispatchedAt: NOW - i * 60e3, endedAt: NOW - i * 60e3 + 1000, seen: true }));
    for (const answer of [{ task: task('a00000000001'), rows: runs, total: 120, anchor: 120, newer: 0, page: 2, pages: 3, size: 50 },
      { task: task('a00000000001'), rows: [], total: 0, anchor: 0, newer: 0, page: 1, pages: 1, size: 50 }, { gone: true }]) {
      pages.push(H.shell(H.pageHtml(H.pageModel(answer, { now: NOW, name: 'Task', number: 3 })), 'nonce', 'csp'));
    }
    /* One that runs a command, its run with a log, and the form with Type and the command's fields. */
    const cmdTask = task('f00000000009', { kind: 'command', target: { kind: 'none' }, prompt: '', command: { line: 'make check', cwd: '/w/ws', timeoutMinutes: 30, origin: 'user' } });
    const cmdList = { machine: 'm-here', commands: true, kinds: ['prompt', 'command'], tasks: [{ task: cmdTask, state: { status: 'active' }, unseen: 0,
      lastRuns: [{ runId: 'c-1', outcome: 'done', reason: null, summary: 'ok', seen: true, dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3, command: { exitCode: 0, activeMs: 1200, log: '/w/c-1.log', logGone: false } }] }] };
    pages.push(V.body(V.model(cmdList, { ...ctx, open: new Set(['f00000000009']) })));
    pages.push(F.formShell(F.formHtml({ title: 'New Scheduled Task', editing: false, start: { ...start, kind: 'command', line: 'make check', cwd: '/w/ws', timeout: 30 }, choices: [choice], missing: null,
      zones: ['UTC'], preview, error: '', commandsOn: true, folders: [{ path: '/w/ws', here: true }] }), 'nonce', 'csp'));
    pages.push(H.shell(H.pageHtml(H.pageModel({ task: cmdTask, rows: cmdList.tasks[0].lastRuns, total: 1, anchor: 1, newer: 0, page: 1, pages: 1, size: 50 }, { now: NOW, name: 'Task', number: 4 })), 'nonce', 'csp'));
    const html = pages.join('\n');
    const classes = new Set([...html.matchAll(/\bclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
    const lineMsg = fs.readFileSync(path.join(root, 'chat', 'media', 'line-msg.js'), 'utf8');
    /* The session list's page, for a step that reads it: its classes are written as el('div', 'sl-a sl-b'). */
    const slPage = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    /* The card a chat page draws over its message box for a task waiting for approval, in the chat page's #dock, and its
       cards in the Agent map's Scheduled tasks section (map-). */
    const askCard = fs.readFileSync(path.join(root, 'chat', 'media', 'scheduled-tasks.js'), 'utf8');
    const drawn = (text, c) => text.includes(`'${c}`) || text.includes(` ${c}`);
    /* A conversation's request card on the chat page, which a step answers, and the box of a message opened under its
       folded line, which a step measures (scheduled-command-wake-held.js). */
    const chatPage = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
    const onCard = (sel) => /^#log \.permission\b/.test(sel) || sel === '.user-box';

    /* The steps that use the kit; scheduled-map.js reads the chat page's Agent map and approval card, which neither page
       here draws, and has checks of its own (chat/test/ui/scheduled-tasks-page.test.js). */
    const sources = fs.readdirSync(LIB).filter((n) => /^scheduled-.*\.js$/.test(n)).map((n) => fs.readFileSync(path.join(LIB, n), 'utf8'))
      .filter((s) => /require\(['"]\.\/scheduled-kit(?:\.js)?['"]\)/.test(s));
    const CALL = /\b(?:querySelector(?:All)?|locator|\$|fill|click|selectOption|setChecked|waitForSelector)\(\s*(['`])((?:(?!\1)[^\n])+)\1/g;
    const selectors = new Set([...sources.flatMap((s) => [...s.matchAll(CALL)].map((m) => m[2])), K.VIEW_PAGE,
      ...Object.values(K.VIEW_LOOK).flat(), ...Object.values(K.FORM_LOOK).flat()]);
    /* VS Code's own parts, which neither view.js nor form.js draws. */
    const WORKBENCH = /monaco|notification|quick-input|pane-header|composite-bar|workbench|dialog|label-name|activitybar|action-item|action-label|badge-content|^\.title$|\$\{s\}/;
    const missing = [];
    for (const sel of selectors) {
      if (WORKBENCH.test(sel)) continue;
      const bare = sel.replace(/\$\{[^}]*\}/g, '');
      for (const m of bare.matchAll(/\.([A-Za-z][\w-]*)/g)) {
        const c = m[1];
        if (onCard(sel) ? !drawn(chatPage, c) : c.startsWith('line-') ? !drawn(lineMsg, c) : c.startsWith('sl-') ? !drawn(slPage, c) : c.startsWith('task-ask') || c.startsWith('map-') ? !drawn(askCard, c) : !classes.has(c)) missing.push(`${sel}: .${c}`);
      }
      for (const m of bare.matchAll(/#([A-Za-z][\w-]*)/g)) if (!['log', 'dock'].includes(m[1]) && !html.includes(`id="${m[1]}"`)) missing.push(`${sel}: #${m[1]}`);
      for (const m of bare.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)) {
        const dataset = m[1].startsWith('data-') ? `dataset.${m[1].slice(5).replace(/-([a-z])/g, (_, x) => x.toUpperCase())}` : '';
        if (onCard(sel) ? !(dataset && chatPage.includes(dataset)) : !(m[2] ? html.includes(`${m[1]}="${m[2]}"`) : html.includes(`${m[1]}="`))) missing.push(`${sel}: [${m[1]}${m[2] ? `=${m[2]}` : ''}]`);
      }
    }
    eq(missing, [], 'every class, id and attribute the steps look for in the view\'s page, the form\'s, the history tab\'s, the folded line, the approval card, a conversation\'s request card, an opened message\'s box and the session list\'s page is one that they draw');
    eq(selectors.size > 30, true, `and the steps look for many of them (${selectors.size} selectors read)`);

    /* scheduled-new's picture of the form: the form brought back to its heading after the last fill, with fields the
       form draws in sight. */
    const newStep = fs.readFileSync(path.join(LIB, 'scheduled-new.js'), 'utf8');
    const pic = newStep.indexOf("shot('scheduled-new-00-form'");
    const listed = /\[((?:'[\w-]+'(?:, )?)+)\]\.filter\(\(id\) => !inView\(id\)\)/.exec(newStep);
    const ids = listed ? listed[1].split(', ').map((s) => s.slice(1, -1)) : [];
    eq([ids, ids.every((id) => html.includes(`id="${id}"`)), pic > 0 && newStep.lastIndexOf('k.fill(', pic) < newStep.indexOf('scrollIntoView') && newStep.indexOf('scrollIntoView') < pic],
      [['name', 'target', 'folder', 'engine'], true, true],
      'scheduled-new brings the form back to its heading after filling it and before its picture, with the name, the conversation, the folder and the agent in sight, all of which the form draws');
  }

  /* ── windowFor ── */
  {
    const seen = [];
    const t = { root: '/run-root', ownWindow: (name, o) => { seen.push([name, o]); return { name, base: `/run-root/home-${name}/.agent-tower` }; } };
    const plain = K.windowFor(t, 'sched-a');
    const real = K.windowFor(t, 'sched-b', { realEntry: true, settings: { 'agentTower.chat.scheduledTasks': false } });
    eq([plain.table, seen[0][1].env.AGENT_TOWER_AUTOSTART_TABLE, seen[0][1].settings['agentTower.chat.scheduledTasks']],
      [path.join('/run-root', 'crontab-sched-a'), path.join('/run-root', 'crontab-sched-a'), true],
    'a step\'s window has the stand-in crontab of the run\'s root, and the scheduled tasks on');
    eq([real.table, seen[1][1].env.AGENT_TOWER_AUTOSTART_TABLE, seen[1][1].settings['agentTower.chat.scheduledTasks']], ['', '', false],
      'one on the machine\'s own crontab has none, and a step may start with the setting off');
    K.windowFor(t, 'sched-c', { settings: { 'agentTower.chat.scheduledTasks': undefined, 'agentTower.chat.runInBackground': true } });
    eq([Object.keys(seen[2][1].settings), seen[2][1].settings['agentTower.chat.runInBackground']], [['agentTower.chat.runInBackground'], true],
      'and a setting given as undefined is left out of the window\'s user settings, as for a user who never set it, the others kept');
  }

  /* ── Where the steps find the view ── */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const nls = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'));
    const container = Object.keys(pkg.contributes.views).find((c) => pkg.contributes.views[c].some((v) => v.id === K.VIEW));
    const box = (pkg.contributes.viewsContainers.panel || []).find((c) => c.id === container) || {};
    const title = /^%(.+)%$/.test(box.title || '') ? nls[box.title.slice(1, -1)] : box.title;
    eq([container, K.CONTAINER, pkg.contributes.views[container].map((v) => v.id), title, K.PANEL],
      ['agentTowerScheduledTasks', 'agentTowerScheduledTasks', [K.VIEW], 'Scheduled tasks', '#workbench\\.parts\\.panel'],
    'the steps look for the Scheduled tasks view in the bottom panel\'s container package.json puts it in alone, and take pictures of it there');
    /* hasTab() goes by the tab's label, the container's title, as the panel's tabs show it; a tab's aria-label can add a
       key or a badge after it. */
    const tabsOf = (labels) => { const said = []; return { said, w: { call: async (body) => { said.push(body); return true; }, page: { evaluate: async () => labels } } }; };
    const ctx = { name: 'probe', until: async (fn) => fn(), sleep: async () => {}, check: () => true };
    const withIt = tabsOf(['Problems', 'Conversations', 'Supervisor', `${title} (1)`]);
    const without = tabsOf(['Problems', 'Conversations', 'Supervisor']);
    eq([await K.kit(withIt.w, ctx, {}).hasTab(), await K.kit(without.w, ctx, {}).hasTab(), /executeCommand\("agentTower\.conversations\.focus"/.test(withIt.said[0] || '')],
      [true, false, true], 'hasTab() finds the Scheduled tasks tab by its title among the bottom panel\'s tabs, which it shows first');
    /* A container's own command, workbench.view.extension.<id>, hides a panel container already in front: the kit shows
       each container it reads by a view's focus command, which only shows it. */
    eq(/exec\(\s*[`'"]workbench\.view\.extension\./.test(fs.readFileSync(path.join(LIB, 'scheduled-kit.js'), 'utf8')), false,
      'and the kit shows the containers it reads by a view\'s focus command, never by the container\'s own, which hides a panel container in front');
    /* The steps that use the kit; the chat page's scheduled-map reads the Agent map in its own window and takes its own pictures. */
    const steps = fs.readdirSync(LIB).filter((n) => /^scheduled-.*\.js$/.test(n) && n !== 'scheduled-kit.js' && /require\(['"]\.\/scheduled-kit['"]\)/.test(fs.readFileSync(path.join(LIB, n), 'utf8')));
    const parts = steps.flatMap((n) => {
      const src = fs.readFileSync(path.join(LIB, n), 'utf8');
      const list = /require\(['"]\.\/session-list['"]\)/.test(src);
      /* A step that reads the count on Agent Tower's activity bar entry. */
      const bar = /\.activitybar \.action-item/.test(src);
      return [...src.matchAll(/\bshot\('([\w-]+)', \{[^}]*?\bpart: (\w+)/g)].map((m) => [m[1], m[2], list, bar]);
    });
    eq([parts.length >= 10, parts.filter(([, p, list, bar]) => !['PANEL', 'EDITOR', 'NOTICES'].includes(p) && !(list && p === 'SIDEBAR') && !(bar && p === 'ACTIVITYBAR')).map(([n, p]) => [n, p])], [true, []],
      'and every picture a step takes is of the bottom panel, the editor area or the notifications, of the side bar by a step that reads the Conversations list there, or of the activity bar by a step that reads its count');
    /* VS Code's notification toasts show over the bottom right of the window, over the bottom panel: every picture of
       the panel hides them first, as toastsAway() does, which keeps them in the list. */
    const unshaded = steps.flatMap((n) => {
      const text = fs.readFileSync(path.join(LIB, n), 'utf8');
      return [...text.matchAll(/\bshot\('([\w-]+)', \{[^}]*?\bpart: (PANEL)\b/g)]
        .filter((m) => !/await k\.toastsAway\(\);/.test(text.slice(Math.max(0, text.lastIndexOf('\n', text.lastIndexOf('await shot(', m.index) - 1) - 400), m.index)))
        .map((m) => m[1]);
    });
    eq(unshaded, [], 'and each picture of the panel is taken with the notification toasts hidden first');
    const said = [];
    const kt = K.kit({ page: {}, call: async (body) => { said.push(body); return true; } }, { name: 'probe', until: async (fn) => fn(), sleep: async () => {}, check: () => true }, {});
    await kt.toastsAway();
    eq([said.length, /executeCommand\("notifications\.hideToasts"/.test(said[0] || '')], [1, true], 'toastsAway() runs VS Code\'s Hide Notification Toasts');
  }

  /* ── storeOf ── */
  {
    const base = path.join(tmp('kit-store'), '.agent-tower');
    const s = K.storeOf(base);
    eq([s.enabled(), s.tasks()], [null, []], 'before anything is written, no switch and no task');
    const id = 'f00000000006';
    const task = { id, revision: 1, name: 'Put there', machine: 'm-here', target: { kind: 'conversation', key: 'opencode:s1', engine: 'opencode', sessionId: 's1', cwd: '/w/ws' },
      prompt: 'p', schedule: { type: 'cron', cron: '0 9 * * *' }, tz: 'UTC', createdBy: { kind: 'model', key: 'opencode:s1' }, approval: { state: 'pending', revision: 1, at: 0 } };
    s.put(task, { status: 'paused', pausedReason: 'user', nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    const host = require(path.join(root, 'src', 'schedules', 'store.js')).createStore({ base });
    const read = host.task(id);
    eq([host.ids(), read && read.name, read && read.format, !!(read && read.writer && read.writer.machine), (host.state(id) || {}).status, s.named('Put there') && s.named('Put there').id],
      [[id], 'Put there', 1, true, 'paused', id], 'what put() writes, the host\'s store reads: the task with its format and writer, and its state');
    if (process.platform !== 'win32') {
      const mode = (p) => fs.statSync(p).mode & 0o777;
      eq([mode(path.join(base, 'schedules', 'tasks')), mode(path.join(base, 'schedules', 'tasks', `${id}.json`))], [0o700, 0o600], 'with the host\'s modes, 0700 folders and 0600 files');
    }
    const runs = path.join(base, 'schedules', 'tasks', `${id}.runs`);
    fs.mkdirSync(runs);
    for (const [slot, n, outcome] of [[200, 1, 'failed'], [100, 2, 'skipped'], [100, 1, 'done']]) fs.writeFileSync(path.join(runs, `${slot}-${n}.json`), JSON.stringify({ format: 1, slot, outcome }));
    eq(s.runs(id).map((r) => r.outcome), ['done', 'skipped', 'failed'], 'runs() reads a task\'s records, oldest slot first and each slot\'s in order');
    s.drop(id);
    eq([s.tasks(), fs.existsSync(runs)], [[], false], 'and drop() takes the task, its state and its records away');
  }

  /* ── problems ── */
  {
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
    const el = (text, r, { sw = 0, cw = 0, kids = [], hidden = false } = {}) => ({ textContent: text, tagName: 'SPAN', scrollWidth: sw, clientWidth: cw, children: kids,
      getBoundingClientRect: () => r, getClientRects: () => (hidden ? [] : [r]), hidden });
    const page = (width, wide, bySel) => {
      global.document = { documentElement: { clientWidth: width, scrollWidth: wide }, querySelectorAll: (sel) => bySel[sel] || [] };
      global.getComputedStyle = (e) => ({ visibility: e.hidden ? 'hidden' : 'visible' });
    };
    const spec = { cut: ['.name'], inside: ['.next'], apart: ['.l1'] };
    try {
      page(200, 200, {
        '.name': [el('A name too long', rect(0, 0, 80, 16), { sw: 120, cw: 80 }), el('Short', rect(0, 20, 80, 16), { sw: 40, cw: 80 }), el('Gone', rect(0, 0, 0, 0), { sw: 99, cw: 10, hidden: true })],
        '.next': [el('Mon, 09:03', rect(150, 0, 80, 16)), el('Tue, 09:03', rect(0, 20, 80, 16))],
        '.l1': [el('', rect(0, 0, 200, 20), { kids: [el('left', rect(0, 0, 60, 20)), el('over', rect(50, 0, 60, 20)), el('next', rect(110, 0, 40, 20)), el('hid', rect(0, 0, 60, 20), { hidden: true })] })],
      });
      const got = K.problems(spec);
      eq([got.length, got.some((l) => l.startsWith('.name "A name too long" is cut')), got.some((l) => l.startsWith('.next "Mon, 09:03" reaches past the page\'s edge')),
        got.some((l) => /in \.l1, "left" and "over" overlap by 10 by 20px/.test(l))], [3, true, true, true],
      'problems() says which words are cut, what reaches past the page\'s edge and which shown children overlap, and leaves hidden ones and neighbours that only touch alone');
      page(200, 260, {});
      eq(K.problems(spec), ['the page is 260px wide in a view 200px wide'], 'and a page wider than its view');
      page(200, 200, { '.name': [el('Fits', rect(0, 0, 80, 16), { sw: 40, cw: 80 })], '.l1': [el('', rect(0, 0, 200, 20), { kids: [el('a', rect(0, 0, 50, 20)), el('b', rect(50, 0, 50, 20))] })] });
      eq(K.problems(spec), [], 'and nothing for a clean page');
    } finally {
      delete global.document;
      delete global.getComputedStyle;
    }
  }

  /* ── quit ── */
  {
    const windowOf = (ends) => {
      const w = { said: [], closed: 0, browserClosed: 0, proc: { exitCode: null, signalCode: null } };
      w.call = async (body) => { w.said.push(body); if (ends) setTimeout(() => { w.proc.exitCode = 0; }, 20); return true; };
      w.browser = { close: async () => { w.browserClosed += 1; } };
      w.close = async () => { w.closed += 1; };
      return w;
    };
    const polls = async (fn, ms) => {
      const end = Date.now() + Math.min(ms, 2000);
      for (;;) {
        const v = await fn();
        if (v || Date.now() > end) return v || null;
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    const a = windowOf(true);
    eq([await K.quit(a, polls), a.said.length === 1 && /executeCommand\("workbench\.action\.quit"\)/.test(a.said[0]), a.browserClosed, a.closed], [true, true, 1, 0],
      'quit() runs VS Code\'s Quit command, waits for its process to end and closes the DevTools connection alone, not the window\'s close()');
    const b = windowOf(false);
    eq([await K.quit(b, async () => null), b.browserClosed, b.closed], [false, 1, 0], 'and says false when the process does not end, still without close()');
    const summary = fs.readFileSync(path.join(LIB, 'scheduled-summary.js'), 'utf8');
    const first = summary.slice(summary.indexOf('// S1.'), summary.indexOf('// S2.'));
    eq([first.length > 0, /\bquit\(w, until\)/.test(first), /\bw\.close\(\)/.test(first)], [true, true, false],
      'scheduled-summary leaves its first window with quit(), so that the host goes on with no window open on Windows too');
  }

  /* ── blockHost ── */
  {
    const base = path.join(tmp('kit-block'), '.agent-tower');
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const { install } = require(path.join(root, 'src', 'agent-host', 'install.js'));
    const hostDir = dirs(base).host;
    const b = K.blockHost(base);
    let refused = '';
    try { install({ hostDir, version: '0.0.0' }); } catch (e) { refused = String((e && e.code) || e); }
    eq([b.ok, b.at, fs.statSync(hostDir).isFile(), refused !== ''], [true, hostDir, true, true],
      'blockHost() puts a file where the folder of the host\'s copies goes, and the copy that a window\'s start of a host makes first fails there');
    eq([b.release(), fs.existsSync(hostDir)], [true, false], 'release() takes the file away');
    const copy = install({ hostDir, version: '0.0.0' });
    eq(fs.existsSync(copy.main), true, 'after which the copy is made, and a host can start from it');
    eq([b.release(), fs.statSync(hostDir).isDirectory()], [false, true], 'and a later release() leaves the folder there alone');
    const again = K.blockHost(base);
    eq([again.ok, again.why !== '', again.release(), fs.statSync(hostDir).isDirectory()], [false, true, false, true],
      'blockHost() where the folder is already says so, and its release() leaves the folder');
    const view = fs.readFileSync(path.join(LIB, 'scheduled-view.js'), 'utf8');
    const at = (s) => view.indexOf(s);
    eq([at('blockHost(prof.base)') > 0 && at('blockHost(prof.base)') < at('prof.start()'),
      at('prof.start()') < at("shot('scheduled-view-00-no-host'") && at("shot('scheduled-view-00-no-host'") < at('blocked.release()'),
      at('blocked.release()') < at('k.conversation()'), /not checked|console\.log\(/.test(view)], [true, true, true, false],
    'scheduled-view keeps any host from starting before its window starts, reads the view with no host, takes the file away before a conversation starts one, and never only notes that it could not see the view with no host');
    /* The default: its window never sets the switch, and it reads the view's place, the side bar and the commands so
       before it first turns the switch off. */
    const off = at('k.setting(SETTING, false)');
    eq([/const SETTING = 'agentTower\.chat\.scheduledTasks';/.test(view), /windowFor\(T, 'sched-view', \{ settings: \{ \[SETTING\]: undefined \} \}\)/.test(view),
      [at('k.panes()'), at('k.sidePanes()'), at("k.palette('Scheduled Task')"), at('store.enabled()')].every((i) => i > at('prof.start()') && i < off)],
    [true, true, true],
    'scheduled-view starts with agentTower.chat.scheduledTasks left out of its settings, and finds the view, the side bar without it, the commands and enabled.json before it turns the setting off');
  }

  /* ── ownWindow in run.js ── */
  {
    const run = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'run.js'), 'utf8');
    const at = run.indexOf('const ownWindow = (name');
    const body = at > 0 ? run.slice(at, run.indexOf('\n  };\n', at)) : '';
    eq([at > 0, /delete qEnv\.AGENT_TOWER_HOST_HOME;/.test(body), /'agentTower\.chat\.runInBackground': true/.test(body), /home-\$\{name\}/.test(body), /\bownWindow,/.test(run.slice(run.indexOf('const stepContext = {')))],
      [true, true, true, true, true], 'run.js gives the steps ownWindow(): a home of its own for each name, its conversations in the host, no AGENT_TOWER_HOST_HOME of the run\'s');
  }
};
