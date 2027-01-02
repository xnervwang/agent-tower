// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Running the scheduled tasks while VS Code is closed is a toggle button in the Scheduled tasks view's top row, beside
 * New Task and Pause All (src/scheduled-tasks/view.js closedToggle): a few words in VS Code's display language, "Run
 * While Closed" or "关闭时也运行", drawn pressed (aria-pressed) while the user allows it. Its hover text says how the
 * system starts the background process on each system, and that on macOS and Windows tasks then run only once the
 * user has logged in. Pressed, a click is Only While Open (onlyOpen); not pressed, it allows it (allowClosed). A line of
 * its own under the row says only why the system's entry failed, with Try Again; there is no line otherwise. Pressed,
 * a check mark comes before its words. In a view too narrow for the row, the button shows an icon in place of its words,
 * the codicon server-process, which is not a clock as Show All Runs' icon is. Both come from the codicon font, which the
 * page loads from the package. The window keeps the user's answer and makes the entry as it says, over autostart.js's
 * table in memory (fake()); the editor is test/fake-vscode.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const ctx = (o = {}) => ({ now: NOW, folders: [], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, platform: 'linux', lang: 'en', ...o });
  const list = { tasks: [] };

  /* ── The button ── */
  const on = V.model(list, ctx({ consent: true, entry: { state: 'installed', needed: true, consent: true } })).closed;
  const off = V.model(list, ctx({ consent: false, entry: { state: 'absent', needed: true, consent: false } })).closed;
  const unasked = V.model(list, ctx({ consent: null, entry: null })).closed;
  eq([on.pressed, on.act, on.label], [true, 'onlyOpen', 'Run While Closed'], 'allowed, the button is pressed, and a click runs the tasks only while VS Code is open');
  eq([off.pressed, off.act, off.label], [false, 'allowClosed', 'Run While Closed'], 'refused, it is not pressed, and a click allows it');
  eq([unasked.pressed, unasked.act], [false, 'allowClosed'], 'not answered yet, it is not pressed either, and is there with no task that wants it');
  eq(V.model(list, ctx({ consent: true, lang: 'zh-cn' })).closed.label, '关闭时也运行', 'in Simplified Chinese its words are Chinese');
  eq(['linux', 'darwin', 'win32'].map((platform) => V.model(list, ctx({ consent: true, platform })).closed.title),
    ['Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that. On now.',
      'Runs scheduled tasks even while VS Code is closed: the system starts the background process when you log in and every minute after that. On now.',
      'Runs scheduled tasks even while VS Code is closed: Windows starts the background process when you sign in and every 5 minutes after that. On now.'],
    'its hover text says how the system starts the background process, on each system, and that it is on');
  eq([V.model(list, ctx({ consent: false })).closed.title, V.model(list, ctx({ consent: null })).closed.title],
    ['Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that. Off now: tasks run only while VS Code is open.',
      'Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that. Off now: tasks run only while VS Code is open.'],
    'and, off, that tasks run only while VS Code is open');
  eq(['linux', 'darwin', 'win32'].map((platform) => V.model(list, ctx({ consent: true, platform, lang: 'zh-cn' })).closed.title),
    ['VS Code 关着时也运行定时任务：系统在开机时启动后台进程，之后每分钟再拉起一次。现在开着。',
      'VS Code 关着时也运行定时任务：系统在你登录时启动后台进程，之后每分钟再拉起一次。现在开着。',
      'VS Code 关着时也运行定时任务：Windows 在你登录时启动后台进程，之后每 5 分钟再拉起一次。现在开着。'],
    'in Simplified Chinese the hover text is Chinese too');
  eq(V.model(list, ctx({ consent: false, lang: 'zh-cn' })).closed.title, 'VS Code 关着时也运行定时任务：系统在开机时启动后台进程，之后每分钟再拉起一次。现在关着：定时任务只在 VS Code 开着时运行。',
    'and says when it is off');

  /* ── Where it is drawn ── */
  const top = (html) => (/<div class="top">([\s\S]*?)<\/div>/.exec(html) || [])[1] || '';
  const pressed = top(V.body(V.model(list, ctx({ consent: true, entry: { state: 'installed', needed: true, consent: true } }))));
  const buttons = [...pressed.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ attrs: m[1], inner: m[2] }));
  eq(buttons.map((b) => (/data-act="([^"]+)"/.exec(b.attrs) || [])[1]), ['new', 'pauseAll', 'resumeAll', 'onlyOpen'], 'the button is in the top row, after New Task, Pause All and Resume All');
  const t = buttons[3] || { attrs: '', inner: '' };
  eq([/aria-pressed="true"/.test(t.attrs), /class="toggle"/.test(t.attrs), /aria-label="Run While Closed"/.test(t.attrs), /title="Runs scheduled tasks even while VS Code is closed/.test(t.attrs)],
    [true, true, true, true], 'pressed, with its words as its accessible name and its hover text');
  eq([/<i class="codicon codicon-server-process ico" aria-hidden="true"><\/i>/.test(t.inner), /<span class="label">Run While Closed<\/span>/.test(t.inner), /<svg/.test(t.inner)], [true, true, false],
    'it holds its words and, one of them shown at a time, the codicon server-process: no clock of its own, which Show All Runs\' clock would look like');
  eq(/^<i class="codicon codicon-check mark" aria-hidden="true"><\/i>/.test(t.inner), true, 'pressed, a codicon check mark comes before its words and its icon');
  eq(/aria-pressed="false"/.test(top(V.body(V.model(list, ctx({ consent: false }))))), true, 'not pressed while refused');
  eq([/codicon-check/.test(top(V.body(V.model(list, ctx({ consent: false }))))), /codicon-check/.test(top(V.body(V.model(list, ctx({ consent: null })))))], [false, false],
    'not pressed, it has no check mark');
  eq(/data-act="allowClosed"[^>]*disabled|disabled[^>]*data-act="allowClosed"/.test(top(V.body(V.model(list, ctx({ consent: false, trusted: false }))))), true,
    'greyed out in a workspace that is not trusted');
  const banners = (html) => html.match(/<div class="banner[^"]*">/g) || [];
  eq([banners(V.body(V.model(list, ctx({ consent: true, entry: { state: 'installed', needed: true, consent: true } })))).length,
    banners(V.body(V.model(list, ctx({ consent: false, entry: { state: 'absent', needed: true, consent: false } })))).length,
    banners(V.body(V.model(list, ctx({ consent: null, entry: { state: 'absent', needed: true, consent: null } })))).length],
  [0, 0, 0], 'on, off or not answered, no line is drawn about it');
  const failed = { state: 'failed', needed: true, consent: true, reason: 'denied: You (someone) are not allowed to use this program (crontab)' };
  const fm = V.model(list, ctx({ consent: true, entry: failed }));
  eq([fm.entry && fm.entry.tone, fm.entry && fm.entry.act, fm.closed.pressed],
    ['bad', 'entryRetry', true], 'an entry that could not be written has a line of its own, with Try Again; the button stays as the user set it');
  const fh = V.body(fm);
  eq(/^<div class="top">[\s\S]*?<\/div><div class="banner bad">Tasks run only while VS Code is open: the entry that starts the background process could not be written \(You \(someone\) are not allowed to use this program \(crontab\)\)\. <button data-act="entryRetry">Try Again<\/button><\/div>/.test(fh),
    true, 'the line is the one right under the top row');
  const STARTS = 'Runs scheduled tasks even while VS Code is closed: the system starts the background process at boot and every minute after that.';
  const BROKEN = 'Allowed, but not working now: tasks run only while VS Code is open, for the reason on the line under this row.';
  const off2 = V.model(list, ctx({ consent: true, entry: { state: 'failed', needed: true, consent: true, reason: 'disabled: the entry is off in Login Items' } })).closed;
  eq([fm.closed.title, off2.title, off2.pressed], [`${STARTS} ${BROKEN}`, `${STARTS} ${BROKEN}`, true],
    'while that line shows, the pressed button\'s hover text says it is allowed but not working, not that it is on');
  eq(V.model(list, ctx({ consent: true, entry: failed, lang: 'zh-cn' })).closed.title,
    'VS Code 关着时也运行定时任务：系统在开机时启动后台进程，之后每分钟再拉起一次。已允许，但现在没有生效：定时任务只在 VS Code 开着时运行，原因见这一行下面那条。', 'and so in Simplified Chinese');
  eq(V.model(list, ctx({ consent: true, entry: { state: 'failed', needed: false, consent: true, reason: 'denied: no' } })).closed.title, `${STARTS} On now.`,
    'with no task that wants the entry, no line shows and the hover text says it is on');
  eq(V.model(list, ctx({ consent: true, entry: { state: 'failed', needed: false, consent: true, reason: 'denied: no' } })).entry, null, 'with no task that wants the entry, a failure is not shown');
  eq([V.entryLine({ state: 'installed', needed: true, consent: true }, 'linux'), V.entryLine({ state: 'absent', needed: true, consent: false }, 'linux'),
    V.entryLine({ state: 'absent', needed: true, consent: null }, 'linux')], [null, null, null], 'entryLine gives a line only for a failure');

  /* ── A narrow view ── */
  const css = V.STYLE;
  const query = /@container \(max-width: ([\d.]+)em\)\s*\{([^}]*\}[^}]*\})/.exec(css);
  eq(!!query && /\.toggle \.label\{display:none\}/.test(query[2]) && /\.toggle \.ico\{display:inline-block\}/.test(query[2]), true,
    'below a width the row no longer fits in, the button shows its icon in place of its words');
  eq(/\.toggle \.ico\{display:none/.test(css) && /\.toggle\[aria-pressed="true"\]\{[^}]*--vscode-inputOption-activeBackground/.test(css), true,
    'wide, it shows its words; pressed, it takes VS Code\'s colours of a toggle that is on');

  /* ── The codicon font ── */
  const page = V.shell('', 'n', 'vscode-resource:', 'vscode-resource:/ext/node_modules/@vscode/codicons/dist/codicon.css');
  eq([/<link rel="stylesheet" href="vscode-resource:\/ext\/node_modules\/@vscode\/codicons\/dist\/codicon\.css">/.test(page), /font-src vscode-resource:;/.test(page), /style-src vscode-resource: 'unsafe-inline'/.test(page)],
    [true, true, true], 'the page loads the codicons\' style sheet, and the policy lets it load their font');
  eq([V.CODICONS, require('fs').readFileSync(path.join(root, 'build', 'pack.sh'), 'utf8').includes('node_modules/@vscode/codicons/dist/codicon.css node_modules/@vscode/codicons/dist/codicon.ttf')],
    [path.join(root, 'node_modules', '@vscode', 'codicons', 'dist'), true], 'from the folder the package ships them in');
  {
    const fv = require(path.join(root, 'test', 'fake-vscode.js'));
    fv.fresh(root);
    const made = fv.create();
    const html = [];
    const webview = { options: {}, cspSource: 'vscode-resource:', asWebviewUri: (u) => ({ toString: () => `vscode-resource:${u.path}` }), postMessage: (m) => { html.push(m.html); return true; }, onDidReceiveMessage: () => ({ dispose() {} }) };
    Object.defineProperty(webview, 'html', { set: (v) => html.push(v), get: () => html[0] || '' });
    const v = V.create({ vscode: made.vscode, model: () => V.model(list, ctx({ consent: true })), onMessage: () => {} });
    made.control.state.webviews[V.VIEW].resolveWebviewView({ visible: true, webview, onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) });
    eq([(webview.options.localResourceRoots || []).map((u) => u.path), html[0].includes(`<link rel="stylesheet" href="vscode-resource:${V.CODICONS.split(path.sep).join('/')}/codicon.css">`)],
      [[V.CODICONS.split(path.sep).join('/')], true], 'the view lets its page read that folder alone, and links the style sheet in it');
    v.dispose();
  }

  /* ── The window: a click is the user's answer ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const settle = () => wait(40);
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  control.state.config['agentTower.chat.scheduledTasks'] = true;
  const base = tmp('closed-toggle');
  const memo = fake.memento();
  const task = { task: { format: 1, id: 'aaaaaaaaaaa1', revision: 1, name: 'Triage', machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, whenClosed: true,
    approval: { state: 'approved', revision: 1, at: 1 }, target: { kind: 'conversation', key: 'claude:a-c', engine: 'claude', sessionId: 'a-c', cwd: '/w/budget' }, prompt: 'p' },
  state: { status: 'active' }, lastRuns: [], unseen: 0, readOnly: null };
  const link = () => ({ running: async () => true, module: async (name) => (name === 'schedules.list' ? { tasks: [task], on: true, machine: 'm-here' } : name === 'schedules.entry' ? { state: 'installed' } : {}),
    onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
  const table = A.fake({ d: dirs(base) });
  control.answer('Scheduled tasks can run while VS Code is closed', W.ALLOW);
  const w = W.create({ vscode, context: { globalState: memo, extensionPath: '/x/exts/xnervwang.agent-tower-9.9.9' }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'],
    rows: () => [], others: () => [], front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: { reconcile: (o) => A.reconcile(o), backend: table }, platform: 'linux' });
  try {
    await until(async () => (await table.state()).state === 'installed', 3000);
    await settle();
    eq([memo.get(W.CONSENT_KEY), w.model().closed.pressed, w.model().entry], [true, true, null], 'the first such task asks as before; allowed, the button is pressed and there is no line');
    await w.act({ type: 'act', act: 'onlyOpen' });
    await settle();
    eq([memo.get(W.CONSENT_KEY), enabled.read(base).autostart, (await table.state()).state, w.model().closed.pressed, w.model().closed.act],
      [false, false, 'absent', false, 'allowClosed'], 'clicked while pressed: the answer is no, for the host too, the entry goes, and the button is no longer pressed');
    await w.act({ type: 'act', act: 'allowClosed' });
    await settle();
    eq([memo.get(W.CONSENT_KEY), enabled.read(base).autostart, (await table.state()).state, w.model().closed.pressed], [true, true, 'installed', true],
      'clicked again: allowed, the entry is written, and it is pressed');
    eq(control.state.said.filter((m) => m.message === W.ASK_TEXT).length, 1, 'and nothing is asked again');
  } finally { w.dispose(); undo(); }
};
