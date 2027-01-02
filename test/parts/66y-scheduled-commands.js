// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's side of the scheduled tasks that run a command (src/scheduled-tasks/form.js, summary.js, window.js), with
 * the fake editor and a stand-in for the host's scheduler on the window's link: the form offers Type only while the host
 * has such tasks and the setting is on, keeps a task's type when it is changed, checks a command, its folder and its
 * time limit, and sends a command task's fields; the summary does not count again a failure a window was already told
 * of; the window writes agentTower.chat.scheduledCommands for the host, counts a command task among those that want the
 * entry that starts the host while VS Code is closed, sends Stop, opens a run's log, says what Delete does, and shows the
 * host's notice with Show Runs and Open Log.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const S = require(path.join(root, 'src', 'scheduled-tasks', 'summary.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';

  /* ── The form's fields ── */
  const draft = (x = {}) => Object.assign({ name: 'Nightly build', kind: 'command', line: 'make check', cwd: '/w/proj', timeout: '30', preset: 'daily', time: '02:00', tz: LA,
    catchUp: true, whenClosed: true, target: '' }, x);
  const here = ['/w/proj', '/w/other'];
  const isFolder = (f) => ['/w/proj', '/w/proj/sub', '/w/other', 'C:\\Work\\proj', 'C:\\Work\\proj\\Sub'].includes(f);
  const err = (x, opts = {}) => F.draftError(draft(x), Object.assign({ folders: here, isFolder, now: NOW, platform: 'linux' }, opts));
  eq([err({}), err({ cwd: '/w/proj/sub' })], ['', ''], 'a command in one of the folders offered, or a folder inside one, is a task');
  eq([err({ line: '  ' }), err({ line: 'x'.repeat(4001) }), err({ line: 'x'.repeat(4000) })],
    ['Write the command it runs.', 'The command is longer than 4,000 characters.', ''], 'a command is 1 to 4,000 characters');
  eq(err({ line: 'make\nmake check' }), '', 'several lines are one command here');
  eq([err({ cwd: 'proj' }), err({ cwd: '/elsewhere' }), err({ cwd: '/w/projx' }), err({ cwd: '/w/proj/gone' })],
    ['Choose the folder the command runs in.', 'Choose one of the folders offered, or a folder inside one: a command runs only in a folder VS Code trusts.',
      'Choose one of the folders offered, or a folder inside one: a command runs only in a folder VS Code trusts.', 'That folder does not exist.'],
    'its folder is absolute, in or inside a folder offered (not one that only starts with its name), and there');
  eq([err({ timeout: '0' }), err({ timeout: '1441' }), err({ timeout: '2.5' }), err({ timeout: '1440' })],
    ['The time limit is a whole number of minutes from 1 to 1,440.', 'The time limit is a whole number of minutes from 1 to 1,440.',
      'The time limit is a whole number of minutes from 1 to 1,440.', ''], 'its time limit is 1 to 1,440 whole minutes');
  const win = (x) => F.draftError(draft(Object.assign({ cwd: 'C:\\Work\\proj' }, x)), { folders: ['C:\\Work\\proj'], isFolder, now: NOW, platform: 'win32' });
  eq([win({}), win({ cwd: 'C:\\Work\\proj\\Sub' }), win({ line: 'a\r\nb' }), win({ cwd: '\\\\server\\share\\proj' })],
    ['', '', 'On Windows, put several commands in a .cmd file.', 'Choose a folder on a drive letter: cmd.exe cannot run in a network path.'],
    'on Windows a command is one line and runs on a drive letter');
  eq(F.draftError(draft({ cwd: 'c:\\work\\PROJ' }), { folders: ['C:\\Work\\proj'], isFolder: () => true, now: NOW, platform: 'win32' }), '',
    'on Windows a folder is the one offered whatever the case of its name');
  eq(err({ prompt: '' }), '', 'a command task needs no prompt');

  const made = F.taskOf(draft({ cwd: '/w/proj/sub/' }), null, { platform: 'linux' });
  eq(made, { kind: 'command', name: 'Nightly build', target: { kind: 'none' }, command: { line: 'make check', cwd: '/w/proj/sub', timeoutMinutes: 30 },
    schedule: { type: 'cron', cron: '0 2 * * *' }, tz: LA, catchUp: true, whenClosed: true, createdBy: { kind: 'user' } },
  'the task the fields make runs the command, wakes nobody and has no prompt');
  const kept = Object.assign({}, made, { id: 'aaaaaaaaaaa1', revision: 3, prompt: '', command: Object.assign({}, made.command, { origin: 'user' }) });
  eq(F.patchOf(kept, F.taskOf(draft({ cwd: '/w/proj/sub' }), null, { platform: 'linux' })), {}, 'unchanged fields send nothing');
  eq(F.patchOf(kept, F.taskOf(draft({ cwd: '/w/proj/sub', timeout: '45', name: 'Nightly' }), null, { platform: 'linux' })),
    { name: 'Nightly', command: { line: 'make check', cwd: '/w/proj/sub', timeoutMinutes: 45 } }, 'a changed time limit sends the whole command');

  const start = F.startOf(kept, { readerZone: LA, now: NOW, folder: '/w/other' });
  eq([start.kind, start.line, start.cwd, start.timeout], ['command', 'make check', '/w/proj/sub', 30], 'the form starts with the task\'s command');
  eq([F.startOf(null, { now: NOW, folder: '/w/other' }).kind, F.startOf(null, { now: NOW, folder: '/w/other' }).cwd, F.startOf(null, { now: NOW }).timeout], ['prompt', '/w/other', 30],
    'a new task sends a prompt to start with, a command running in this window\'s first folder for 30 minutes');
  eq(F.draftFrom({ kind: 'command', line: 'ls', cwd: '/w', timeout: '5', wake: 'none' }), Object.assign(F.draftFrom({}), { kind: 'command', line: 'ls', cwd: '/w', timeout: '5', wake: 'none' }),
    'the page\'s fields carry the type, the command, its folder, its time limit and its wake');
  eq(F.draftFrom({ kind: 'shell' }).kind, 'prompt', 'any other type is a prompt\'s');

  /* ── The form's page ── */
  const page = (m) => F.formHtml(Object.assign({ title: 'New Scheduled Task', editing: false, start: F.startOf(null, { now: NOW, folder: '/w/proj' }), choices: [], zones: [LA],
    preview: null, error: '', folders: [{ path: '/w/proj', here: true }, { path: '/w/other', here: false }], platform: 'linux', home: '/home/u' }, m));
  const off = page({});
  eq([/name="kind"/.test(off), /id="line"/.test(off)], [false, false], 'with commands off, or a host that has none, the form has no Type and no command');
  const on = page({ commandsOn: true });
  eq([/<input type="radio" name="kind" value="prompt" checked>/.test(on), /<input type="radio" name="kind" value="command">/.test(on), /data-kind="prompt"/.test(on)], [true, true, true],
    'with them on, Type offers both, a prompt chosen');
  eq([/<textarea id="line" name="line" rows="4" class="mono" maxlength="4000"/.test(on), on.includes(F.COMMAND_HINTS.shell), on.includes(F.COMMAND_HINTS.env.replace(/'/g, '&#39;')),
    /<option value="\/w\/proj" label="proj \(this window\)">/.test(on), /<option value="none" selected>Don&#39;t wake a conversation<\/option>/.test(on),
    /name="timeout" type="number" min="1" max="1440" value="30"/.test(on), on.includes('Time while the machine sleeps does not count.')],
  [true, true, true, true, true, true, true], 'a command takes several lines, says how it runs and where its environment comes from, offers the folders, a time limit and no wake');
  const onWin = page({ commandsOn: true, platform: 'win32', home: 'C:\\Users\\u' });
  eq([/<input id="line" name="line" type="text"/.test(onWin), onWin.includes(F.COMMAND_HINTS.shellWin)], [true, true], 'on Windows a command is one line in cmd.exe');
  const editing = page({ editing: true, title: 'Edit Scheduled Task', start: start, commandsOn: false });
  eq([/<input type="radio" name="kind" value="command" checked disabled title="A task keeps its type\. Make a new task to change it\.">/.test(editing),
    /data-kind="command"/.test(editing), /value="\/w\/proj\/sub"/.test(editing), />make check<\/textarea>/.test(editing)], [true, true, true, true],
  'a command task being changed keeps its type, greyed with why, and shows its command');
  const prompting = page({ editing: true, start: F.startOf({ name: 'T', prompt: 'p', schedule: { type: 'cron', cron: '0 9 * * *' }, tz: LA }, { now: NOW }), commandsOn: true });
  eq(/name="kind"/.test(prompting), false, 'a prompt task being changed has no Type');
  eq([/<label class="check">[^]*?Run while VS Code is closed/.test(on), /closed-why"[^>]*hidden/.test(page({ commandsOn: true, start: start, editing: true }))], [true, true],
    'a command task runs while VS Code is closed whatever an agent can do');
  eq(page({ start: Object.assign({}, start, { cwd: '/home/u/Documents/proj' }), editing: true, platform: 'darwin' }).includes('id="protected-why" hidden'), false,
    'on macOS the box says what macOS asks of a command\'s folder in Documents');

  /* The form posts and saves a command task. */
  {
    fake.fresh(root);
    const { vscode } = fake.create();
    let got = null;
    const panels = [];
    vscode.window.createWebviewPanel = () => { const p = { webview: { html: '', cspSource: 'x', posted: [], postMessage(m) { p.webview.posted.push(m); }, onDidReceiveMessage(fn) { p.got = fn; } }, reveal() {}, onDidDispose() {}, dispose() { p.gone = true; } }; panels.push(p); return p; };
    const forms = F.createForms({ vscode, client: { create: async (t) => { got = t; return { id: 'aaaaaaaaaaa9' }; }, update: async () => ({ revision: 2 }) }, now: () => NOW, readerZone: () => LA,
      folders: () => [{ path: '/w/proj', here: true }], commandsOn: () => true, isFolder: (f) => f === '/w/proj', platform: 'linux', home: '/home/u' });
    forms.open(null);
    const p = panels[0];
    eq(/name="kind" value="command"/.test(p.webview.html), true, 'the form opened while the host has commands offers Type');
    p.got({ type: 'preview', draft: draft({ cwd: '/w/proj/none' }) });
    await wait(10);
    eq(p.webview.posted.pop().fault, 'That folder does not exist.', 'what a command lacks comes back as its fields change');
    p.got({ type: 'save', draft: draft() });
    await wait(10);
    eq([got && got.kind, got && got.command, got && got.target, p.gone], ['command', { line: 'make check', cwd: '/w/proj', timeoutMinutes: 30 }, { kind: 'none' }, true],
      'Create sends the command task and closes the form');
    forms.dispose();
  }

  /* ── The summary ── */
  {
    const run = (n, extra = {}) => Object.assign({ runId: `r${n}`, slot: n, outcome: 'failed', reason: 'exit: 2', seen: false }, extra);
    const list = { tasks: [{ task: { id: 'aaaaaaaaaaa1', kind: 'command', name: 'Build', number: 4 }, state: { status: 'active' }, number: 4,
      lastRuns: [run(1, { told: true }), run(2), run(3, { outcome: 'done', reason: 'exit: 0' })], unseen: 3 }] };
    const s = S.summaryOf(list, new Set());
    eq([s.runs, s.unsuccessful, s.keys], [3, 1, ['run:r2']], 'a failure a window was already told of is counted among the runs, not again among those that did not succeed');
    const all = { tasks: [Object.assign({}, list.tasks[0], { lastRuns: [run(1, { told: true }), run(3, { outcome: 'done' })], unseen: 2 })] };
    eq(S.summaryOf(all, new Set()), null, 'with every failure told of there is nothing to tell');
  }

  /* ── The view and the history tab ── */
  {
    const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    const Hist = require(path.join(root, 'src', 'scheduled-tasks', 'history.js'));
    const Wd = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
    const H = 3600e3;
    const t = { id: 'aaaaaaaaaaa1', kind: 'command', revision: 1, name: 'Build', machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 2 * * *' }, target: { kind: 'none' }, prompt: '',
      command: { line: `make check && ${'x'.repeat(80)}`, cwd: '/w/proj', timeoutMinutes: 30, origin: 'user' }, whenClosed: true, catchUp: true, approval: { state: 'approved', revision: 1 } };
    const run = (n, outcome, reason, command, extra = {}) => Object.assign({ runId: `r${n}`, slot: NOW - n * H, outcome, reason, endedAt: NOW - n * H + 60e3, seen: true, command }, extra);
    const ctx = { now: NOW, folders: ['/w/proj'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, titleOf: () => ({ title: '', sourceId: '', sessionId: '' }), open: new Set(['aaaaaaaaaaa1']) };
    const rowOf = (lastRuns, extra = {}, list = {}) => V.model(Object.assign({ on: true, kinds: ['prompt', 'command'], commands: true,
      tasks: [Object.assign({ task: t, state: { status: 'active' }, number: 4, lastRuns, unseen: 0 }, extra)] }, list), ctx).groups[0].rows[0];
    const ran = rowOf([run(1, 'done', 'exit: 0', { exitCode: 0, activeMs: 12e3, log: '/x/r1.log', logGone: false }, { summary: 'ok' })]);
    eq([ran.command.preview.length, ran.command.preview.endsWith('…'), ran.command.title, ran.command.wakes, ran.last.text, ran.last.took, ran.log],
      [60, true, `${t.command.line}\nin /w/proj`, 'wakes nobody', 'Exit 0', '12 s', 'r1'],
      'a command task\'s row shows its command\'s first 60 characters, the whole of it and its folder on hover, that it wakes nobody, its exit code and how long it ran, and its log');
    const html = V.body(V.model({ on: true, kinds: ['prompt', 'command'], commands: true, tasks: [{ task: t, state: { status: 'active' }, number: 4, lastRuns: [run(1, 'done', 'exit: 0', { exitCode: 0, activeMs: 12e3, log: '/x/r1.log' }, { summary: 'line one\nline two' })], unseen: 0 }] }, ctx));
    eq([/class="cmd" title="make check/.test(html), /<span class="last ok">Exit 0<\/span><span class="sep">·<\/span><span class="took">12 s<\/span>/.test(html),
      /data-act="log" data-id="aaaaaaaaaaa1" data-run="r1"/.test(html), /class="open-log" data-log="r1" data-id="aaaaaaaaaaa1"/.test(html), /<div class="summary mono">line one\nline two<\/div>/.test(html),
      new RegExp(`data-act="pause"[^>]*title="${V.PAUSE_COMMAND}"`).test(html)], [true, true, true, true, true, true],
    'drawn with the terminal mark, Exit 0 · 12 s, Open Log on the row and the run, its output\'s end in a fixed font, and Pause saying it leaves a running command');
    const st = (r) => { const x = rowOf([r]); return [x.last.text, x.last.tone]; };
    eq([st(run(1, 'failed', 'exit: 2', { exitCode: 2, activeMs: 72e3 })), st(run(1, 'failed', 'not-found: exit code 127', { exitCode: 127 })), st(run(1, 'timeout', 'timeout: the command ran longer than 30 minutes and was stopped', { activeMs: 1800e3 })),
      st(run(1, 'failed', 'cannot-start: spawn /bin/sh ENOENT', { logGone: true })), st(run(1, 'failed', 'signal: SIGSEGV', { signal: 'SIGSEGV' })), st(run(1, 'failed', 'stopped: you stopped it', {})),
      st(run(1, 'failed', 'registry-failed: reg.exe was not found', {}))],
    [['Failed: exit code 2', 'bad'], ['Program not found: exit code 127', 'bad'], ['Timed out', 'bad'], ['Could not start', 'bad'], ['Ended by SIGSEGV', 'bad'], ['Stopped', 'warn'], ['Could not start', 'bad']],
    'how a command ended, in the words of each class');
    eq([Wd.outcomeOf(run(1, 'failed', 'exit: code 137, which may mean it was ended by a signal', { exitCode: 137 })).why, Wd.outcomeOf(run(1, 'failed', 'exit: code 137', { exitCode: 137 })).why],
      ['it may mean it was ended by a signal', ''], 'an exit code above 128 may mean a signal where the host says so, not on Windows');
    eq([Wd.outcomeOf(run(1, 'failed', 'registry-failed: reg.exe was not found', {})).why, Wd.statusOf({}, { status: 'paused', pausedReason: 'failures: registry-failed' }).text],
      ['your user and system environment could not be read from the registry (reg.exe was not found)', 'Paused: it failed three times in a row (your user and system environment could not be read from the registry)'],
      'an environment Windows\' registry could not give says so, on the run and on the pause');
    eq(Wd.outcomeOf(run(1, 'timeout', 'timeout: the command ran longer than 30 minutes and was stopped', { activeMs: 1800e3 })).why, 'the command ran longer than 30 minutes and was stopped',
      'a time limit reached is said once, with the minutes');
    const emptyOn = V.body(V.model({ on: true, kinds: ['prompt', 'command'], commands: true, tasks: [] }, ctx));
    const emptyOff = V.body(V.model({ on: true, kinds: ['prompt', 'command'], commands: false, tasks: [] }, ctx));
    eq([/a task sends a prompt to one of your conversations or runs a command\./.test(emptyOn), /a task sends a prompt to one of your conversations\./.test(emptyOff)], [true, true],
      'with no task yet, the view says a task can run a command while command tasks are on');
    eq(/<span class="wakes"><span class="sep">→<\/span><span class="target">wakes nobody<\/span><\/span>/.test(html), true, 'the arrow keeps to what it points at');
    eq([Wd.durationText(300), Wd.durationText(12e3), Wd.durationText(72e3), Wd.durationText(3780e3), Wd.durationText(0)], ['<1 s', '12 s', '1 min 12 s', '1 h 3 min', ''], 'how long a command ran, under a second said so');
    eq([Wd.unsuccessful(run(1, 'failed', 'stopped: you stopped it', {})), Wd.unsuccessful(run(1, 'failed', 'exit: 2', { exitCode: 2 }))], [false, true],
      'a command the user stopped did not fail; one that exited with 2 did');
    const busy = rowOf([run(1, 'running', '', { activeMs: 0 }, { outcome: 'dispatched' })], { running: true, runningSince: NOW - 12 * 60e3 });
    eq([busy.running && busy.running.text, busy.can.stop], ['Running for 12 min', true], 'while its command runs the row says for how long and has Stop');
    eq(rowOf([]).can.stop, false, 'and no Stop while none runs');
    const notes = rowOf([run(1, 'done', 'exit: 0', { exitCode: 0, activeMs: 1e3, leftBehind: true, fingerprint: { changed: true }, logGone: true })]).runs[0];
    eq([notes.logGone, notes.log, notes.notes], [true, false, ['Processes it started in the background were still running when it ended.', 'The files its command uses changed since the run before.']],
      'a run says its log was deleted, what it left running and that the files its command uses changed');
    const skips = rowOf([run(1, 'skipped', 'command-busy: the run before it is still running', { count: 120 }, { lastSlot: NOW - H + 119 * 60e3 })]).runs[0];
    eq([skips.text, skips.why, skips.notes, skips.took, skips.logGone], ['Skipped 120 times', 'the run before it was still running', ['From Sat, Dec 19, 19:00 UTC to Sat, Dec 19, 20:59 UTC.'], '', false],
      'skips while the run before still ran are one run that counts them, from the first to the last');
    const off = rowOf([], {}, { commands: false });
    eq([off.readOnly, off.can.run, off.can.remove], ['It runs a command, which runs only while agentTower.chat.scheduledCommands is on', false, true],
      'with command tasks off such a task is shown and can be deleted, not run');
    const pm = Hist.pageModel({ task: t, number: 4, rows: [run(1, 'done', 'exit: 0', { exitCode: 0, activeMs: 2e3, log: '/x/r1.log' })], total: 1, page: 1, pages: 1 }, { now: NOW });
    const ph = Hist.pageHtml(pm);
    eq([pm.runs, /Runs <code>make check &amp;&amp; x+<\/code>\./.test(ph), /class="open-log" data-log="r1"/.test(ph)], [t.command.line, true, true],
      'the history tab says the command it runs, and each run with a log has Open Log');
  }

  /* ── The window ── */
  const ct = (id, extra = {}) => Object.assign({ id, kind: 'command', revision: 1, name: 'Build', number: 4, machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '0 2 * * *' },
    target: { kind: 'none' }, prompt: '', command: { line: 'make check', cwd: '/w/proj', timeoutMinutes: 30, origin: 'user' }, whenClosed: true,
    createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1 } }, extra);
  const logDir = tmp('cmd-logs');
  const logFile = path.join(logDir, 'r1.log');
  fs.writeFileSync(logFile, 'building\n');
  const listOf = (extra = {}) => Object.assign({ on: true, kinds: ['prompt', 'command'], commands: true, tasks: [
    { task: ct('aaaaaaaaaaa1'), state: { status: 'active' }, number: 4, running: true, runningSince: NOW - 120e3,
      lastRuns: [{ runId: 'r1', slot: 1, outcome: 'failed', reason: 'exit: 2', seen: true, command: { log: logFile, logGone: false, exitCode: 2, tookMs: 1200 } },
        { runId: 'r0', slot: 0, outcome: 'done', reason: 'exit: 0', seen: true, command: { log: path.join(logDir, 'gone.log'), logGone: true } }], unseen: 0 }] }, extra);
  eq([W.entryNeeded(listOf()), W.entryNeeded(listOf({ commands: false })), W.entryNeeded(listOf({ tasks: [Object.assign({}, listOf().tasks[0], { task: ct('aaaaaaaaaaa1', { whenClosed: false }) })] }))],
    [true, false, false], 'a command task that runs while VS Code is closed wants the entry while command tasks are on');

  fake.fresh(root);
  const { vscode, control } = fake.create();
  const panels = [];
  vscode.window.createWebviewPanel = (type, title) => { const p = { type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} }; panels.push(p); return p; };
  const undo = fake.install(vscode);
  control.state.config['agentTower.chat.scheduledTasks'] = true;
  control.state.documents[logFile] = 'building\n';
  const asked = [];
  let actions = null, listNow = listOf();
  const link = (opts) => {
    actions = opts && opts.actions;
    return {
      running: async () => true,
      module: async (name, args) => {
        asked.push([name.replace(/^schedules\./, ''), args]);
        const op = name.replace(/^schedules\./, '');
        if (op === 'list') return JSON.parse(JSON.stringify(listNow));
        if (op === 'stopRun') return { stopping: 'r2' };
        return {};
      },
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
    };
  };
  const base = tmp('cmd-window');
  const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
  const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/proj'], rows: () => [], others: () => [],
    front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [] });
  await wait(30);
  eq(enabled.read(base).commands, true, 'the window writes for the host that command tasks are on, as they are by default');
  control.state.config['agentTower.chat.scheduledCommands'] = false;
  control.changeConfig(['agentTower.chat.scheduledCommands']);
  await wait(30);
  eq(enabled.read(base).commands, false, 'and that they are off once the user turns them off');
  control.state.config['agentTower.chat.scheduledCommands'] = true;
  control.changeConfig(['agentTower.chat.scheduledCommands']);
  await wait(30);
  eq(typeof (actions && actions.notice), 'function', 'the window takes the host\'s notice on its link');

  const view = { visible: true, posted: [], got: null, webview: { options: {}, html: '', cspSource: 'x', postMessage: (m) => { view.posted.push(m); return true; }, onDidReceiveMessage: (fn) => { view.got = fn; } },
    onDidChangeVisibility: () => {}, onDidDispose: () => {} };
  control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
  await wait(30);
  /* The view hands its messages on without waiting for them. */
  const send = async (m) => { view.got(m); await wait(30); };
  const html = view.webview.html + view.posted.map((p) => p.html || '').join('');
  eq([/data-act="stop" data-id="aaaaaaaaaaa1"/.test(html), /Running for 2 min/.test(html)], [true, true], 'the row of a command running now has Stop and says how long it has run');

  await send({ type: 'act', act: 'stop', id: 'aaaaaaaaaaa1' });
  eq(asked.filter((a) => a[0] === 'stopRun'), [['stopRun', { id: 'aaaaaaaaaaa1' }]], 'Stop asks the host to stop the run under way');

  await send({ type: 'openLog', id: 'aaaaaaaaaaa1', runId: 'r1' });
  const shown = control.state.commands.filter((c) => c[0] === 'showTextDocument');
  eq(shown.length === 1 && shown[0][1].uri.path, logFile, 'Open Log opens the file the run\'s output went to');
  await send({ type: 'openLog', id: 'aaaaaaaaaaa1', runId: 'r0' });
  eq(control.state.said.some((x) => x.message === 'The log of this run was deleted.'), true, 'a deleted log is said to be');

  control.answer('Delete the scheduled task #4 "Build"?', 'Cancel');
  await send({ type: 'act', act: 'remove', id: 'aaaaaaaaaaa1' });
  const dlg = control.state.said.filter((x) => x.message === 'Delete the scheduled task #4 "Build"?').pop();
  eq(dlg && dlg.kind, 'warning', 'Delete asks first');
  eq(asked.some((a) => a[0] === 'delete'), false, 'and deletes nothing when not chosen');
  /* The fake records the dialog's text without its detail: read the detail as Delete sends it. */
  const details = [];
  const wasWarn = vscode.window.showWarningMessage;
  vscode.window.showWarningMessage = async (msg, opts, ...b) => { if (opts && opts.modal) details.push(opts.detail); return undefined; };
  await send({ type: 'act', act: 'remove', id: 'aaaaaaaaaaa1' });
  listNow = listOf({ tasks: [Object.assign({}, listOf().tasks[0], { running: false })] });
  await w.refresh();
  await send({ type: 'act', act: 'remove', id: 'aaaaaaaaaaa1' });
  vscode.window.showWarningMessage = wasWarn;
  eq(details, [`${W.COMMAND_DELETE_TEXT} ${W.COMMAND_RUNNING_TEXT}`, W.COMMAND_DELETE_TEXT], 'Delete says that its runs and logs go, and that a command running now is stopped');

  /* The host's notice. */
  control.answer('Scheduled task #4 "Build" failed', 'Show Runs');
  const r1 = actions.notice({ taskId: 'aaaaaaaaaaa1', runId: 'r1', slot: 1, text: 'Scheduled task #4 "Build" failed: exit 2.', log: logFile });
  await wait(30);
  const note = control.state.said.filter((x) => /^Scheduled task #4 "Build" failed/.test(x.message)).pop();
  eq([r1, note && note.kind, note && note.buttons], [{ outcome: 'shown' }, 'warning', ['Show Runs', 'Open Log']], 'the notice is a warning with Show Runs and Open Log, and the host is told it was shown at once');
  eq(control.state.commands.some((c) => c[0] === 'agentTower.scheduledTasks.focus'), true, 'Show Runs shows the view');
  control.answer('Scheduled task #4 "Build" has not run', 'Open Log');
  const before = control.state.commands.filter((c) => c[0] === 'showTextDocument').length;
  actions.notice({ taskId: 'aaaaaaaaaaa1', runId: 'r1', slot: 1, text: 'Scheduled task #4 "Build" has not run 3 times in a row: the run before it is still running.', log: logFile });
  await wait(30);
  eq(control.state.commands.filter((c) => c[0] === 'showTextDocument').length, before + 1, 'Open Log of the notice opens the run\'s log');
  actions.notice({ taskId: 'aaaaaaaaaaa1', runId: 'r5', slot: 5, text: 'Scheduled task #4 "Build" failed: could not start.', log: '' });
  await wait(10);
  eq(control.state.said.filter((x) => /could not start/.test(x.message)).pop().buttons, ['Show Runs'], 'with no log the notice has no Open Log');
  eq(actions.notice({ taskId: 'aaaaaaaaaaa1', text: '' }), { outcome: 'notHere' }, 'a notice with nothing to say is left to another window');

  /* The form opened here offers Type while the host has command tasks. */
  await send({ type: 'act', act: 'new' });
  eq(/name="kind" value="command"/.test(panels[panels.length - 1].webview.html), true, 'New Task offers Type while the host has command tasks');
  w.forms.dispose();
  listNow = listOf({ kinds: ['prompt'] });
  await w.refresh();
  await send({ type: 'act', act: 'new' });
  eq(/name="kind"/.test(panels[panels.length - 1].webview.html), false, 'and not with a host that has none');

  w.dispose();

  /* New Task before the window has read the list: the form opens once it has, with Type. */
  {
    let answer = null;
    const slow = () => ({ running: async () => true, onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
      module: async (name) => (name === 'schedules.list' ? new Promise((r) => { answer = () => r(JSON.parse(JSON.stringify(listOf()))); }) : {}) });
    const w2 = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/proj'], rows: () => [], others: () => [],
      front: () => ({}), link: slow, base: tmp('cmd-window-early'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [] });
    const before = panels.length;
    const opening = w2.newTask();
    await wait(30);
    const early = panels.length;
    if (answer) answer();
    await opening;
    await wait(30);
    eq([early, panels.length, /name="kind" value="command"/.test((panels[panels.length - 1] || { webview: { html: '' } }).webview.html)], [before, before + 1, true],
      'New Task asked for before the list was read opens once it has, and offers Type');
    w2.dispose();
  }
  undo();
};
