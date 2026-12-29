// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a task's folder is one of this window's, and whether two tasks or conversations share a folder, as the
 * Scheduled tasks view and its form tell (src/scheduled-tasks/view.js, form.js, window.js): on Windows and macOS, whose
 * file systems ignore case by default, names that differ only in case are one folder. A conversation that recorded
 * C:\Work\Budget while VS Code names the window's folder c:\work\budget is in this window: its task's group is marked so
 * and sorts first, one group with the task of the other spelling, and the form lists the conversation under this
 * window's folder with the other one. On Linux case counts, as before. The platform is given to the functions, not
 * taken from the machine the check runs on.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const task = (id, name, cwd) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 9 * * *' },
    target: { kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, cwd }, prompt: 'p' });
  const item = (t) => ({ task: t, state: { status: 'paused', pausedReason: 'user' }, lastRuns: [], unseen: 0 });
  const ctx = (platform, folders, extra = {}) => ({ now: NOW, folders, machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, platform,
    titleOf: () => ({ title: '', sourceId: '', sessionId: '' }), open: new Set(), ...extra });
  const groupsOf = (m) => m.groups.map((g) => [g.name, g.here, g.rows.map((r) => r.name)]);

  /* ── The view ── */
  const winTasks = [item(task('aaaaaaaaaaa1', 'Aaa elsewhere', 'C:\\aaa')), item(task('aaaaaaaaaaa2', 'Recorded upper', 'C:\\Work\\Budget')),
    item(task('aaaaaaaaaaa3', 'From VS Code', 'c:\\work\\budget')), item(task('aaaaaaaaaaa4', 'Inside', 'C:\\WORK\\budget\\sub'))];
  const win = V.model({ tasks: winTasks }, ctx('win32', ['c:\\work\\budget']));
  eq(groupsOf(win), [['Budget', true, ['From VS Code', 'Recorded upper']], ['sub', true, ['Inside']], ['aaa', false, ['Aaa elsewhere']]],
    'on Windows a task whose conversation recorded C:\\Work\\Budget is in this window\'s folder c:\\work\\budget: one group with the task of the other spelling, named as the first task names it, marked this window and first; one in a folder inside it too');
  eq(win.groups[0].folder, 'C:\\Work\\Budget', 'the group\'s head shows the folder as its first task names it');
  const mac = V.model({ tasks: [item(task('bbbbbbbbbbb1', 'Aaa elsewhere', '/Users/me/aaa')), item(task('bbbbbbbbbbb2', 'Recorded lower', '/users/me/work')),
    item(task('bbbbbbbbbbb3', 'From VS Code', '/Users/me/Work'))] }, ctx('darwin', ['/Users/me/Work']));
  eq(groupsOf(mac), [['work', true, ['From VS Code', 'Recorded lower']], ['aaa', false, ['Aaa elsewhere']]],
    'on macOS too names that differ only in case are one folder, this window\'s');
  const lin = V.model({ tasks: [item(task('ccccccccccc1', 'Aaa elsewhere', '/home/me/aaa')), item(task('ccccccccccc2', 'Other case', '/home/me/Work')),
    item(task('ccccccccccc3', 'From VS Code', '/home/me/work'))] }, ctx('linux', ['/home/me/work']));
  eq(groupsOf(lin), [['work', true, ['From VS Code']], ['aaa', false, ['Aaa elsewhere']], ['Work', false, ['Other case']]],
    'on Linux a folder named in another case is another folder, not this window\'s');
  const key = (cwd, platform) => V.groupKeyOf(task('ddddddddddd1', 'K', cwd), platform);
  eq([key('C:\\Work\\Budget', 'win32') === key('c:\\work\\budget', 'win32'), key('/Users/me/Work', 'darwin') === key('/users/me/work', 'darwin'),
    key('/home/me/Work', 'linux') === key('/home/me/work', 'linux')], [true, true, false], 'a group\'s key, which the window keeps its fold by, is one for both spellings where case does not count');
  const folded = V.model({ tasks: winTasks }, ctx('win32', ['c:\\work\\budget'], { folded: new Set([key('C:\\WORK\\BUDGET', 'win32')]) }));
  eq(folded.groups.map((g) => g.folded), [true, false, false], 'so a fold kept for one spelling folds the group of both');
  const html = V.body(win);
  eq(/title="C:\\Work\\Budget"><svg [^>]*>.*?<\/svg><span class="gname">Budget<\/span><span class="here">this window<\/span><span class="count">2<\/span>/.test(html), true,
    'the page draws that group\'s head with its folder, this window\'s mark and both tasks counted');

  /* ── The form ── */
  const rows = [{ sourceId: 'claude-code', sessionId: 's1', title: 'Elsewhere', cwd: 'C:\\aaa', lastActiveAt: 30 },
    { sourceId: 'claude-code', sessionId: 's2', title: 'Recorded upper', cwd: 'C:\\Work\\Budget', lastActiveAt: 10 },
    { sourceId: 'claude-code', sessionId: 's3', title: 'From VS Code', cwd: 'c:\\work\\budget', lastActiveAt: 20 }];
  const engineOf = () => 'claude';
  const cw = F.choicesOf(rows, { folders: ['c:\\work\\budget'], engineOf, platform: 'win32' });
  eq(cw.map((c) => [c.title, c.here]), [['From VS Code', true], ['Recorded upper', true], ['Elsewhere', false]],
    'on Windows the form offers a conversation that recorded C:\\Work\\Budget as one of this window\'s, first');
  const optgroups = (choices, platform) => {
    const h = F.formHtml({ title: 'New Scheduled Task', editing: false, start: F.startOf(null, { readerZone: 'UTC', now: NOW }), choices, missing: null, zones: [], preview: null, error: '', platform });
    const select = h.slice(h.indexOf('<select name="target"'), h.indexOf('</select>', h.indexOf('<select name="target"')));
    return [...select.matchAll(/<optgroup label="([^"]*)">([\s\S]*?)<\/optgroup>/g)].map((m) => [m[1], [...m[2].matchAll(/>([^<]*)<\/option>/g)].map((x) => x[1])]);
  };
  eq(optgroups(cw, 'win32'), [['budget (this window)', ['From VS Code', 'Recorded upper']], ['aaa', ['Elsewhere']]],
    'and lists both under one folder, this window\'s');
  const cm = F.choicesOf(rows.map((r) => ({ ...r, cwd: r.cwd === 'C:\\aaa' ? '/Users/me/aaa' : r.cwd === 'C:\\Work\\Budget' ? '/users/me/work' : '/Users/me/Work' })),
    { folders: ['/Users/me/Work'], engineOf, platform: 'darwin' });
  eq([cm.map((c) => [c.title, c.here]), optgroups(cm, 'darwin')], [[['From VS Code', true], ['Recorded upper', true], ['Elsewhere', false]], [['Work (this window)', ['From VS Code', 'Recorded upper']], ['aaa', ['Elsewhere']]]],
    'on macOS too');
  const cl = F.choicesOf(rows.map((r) => ({ ...r, cwd: r.cwd === 'C:\\aaa' ? '/home/me/aaa' : r.cwd === 'C:\\Work\\Budget' ? '/home/me/Work' : '/home/me/work' })),
    { folders: ['/home/me/work'], engineOf, platform: 'linux' });
  eq([cl.map((c) => [c.title, c.here]), optgroups(cl, 'linux')], [[['From VS Code', true], ['Elsewhere', false], ['Recorded upper', false]], [['work (this window)', ['From VS Code']], ['aaa', ['Elsewhere']], ['Work', ['Recorded upper']]]],
    'on Linux the other case is another folder');

  /* ── The window keeps a fold by the same key ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  try {
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const link = () => ({ running: async () => true, module: async (name) => (name === 'schedules.list' ? JSON.parse(JSON.stringify({ tasks: winTasks })) : {}),
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
    const here = fake.memento();
    const w = W.create({ vscode, context: { globalState: fake.memento(), workspaceState: here }, say: () => {}, trusted: () => true, folders: () => ['c:\\work\\budget'],
      rows: () => [], others: () => [], front: () => ({}), link, base: require('os').tmpdir(), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3,
      autostart: null, platform: 'win32' });
    await wait(30);
    const first = w.model().groups[0];
    await w.act({ type: 'fold', key: first.key });
    await w.refresh();
    eq([first.name, first.here, w.model().groups[0].folded, here.get(W.FOLDED_KEY)], ['Budget', true, true, [first.key]],
      'a window on Windows folds that group by its key, and keeps the fold once it reads the list again');
    w.dispose();
  } finally {
    undo();
    fake.fresh(root);
  }
};
