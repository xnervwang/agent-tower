// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Modal dialogs whose words can be long (src/long-dialog.js): VS Code shows them in the system's own dialog by default,
 * which on macOS and Linux grows with its text and does not scroll, so a long text puts the buttons off the screen.
 * Such a dialog keeps to a few lines and says what is left; Show Details opens the whole text in a read-only document
 * and the same question is asked again, its buttons, Cancel and Escape meaning what they meant. Here the helper itself,
 * and the Scheduled tasks view's approval (src/scheduled-tasks/window.js): of a task with a prompt of 500 lines of 200
 * characters, of a command task with a long command, and of a model's command, the first time and again after its
 * script changed, whose first lines are what its approval is decided on. Its other dialogs name the task alone, whose name the host
 * keeps to 200 characters (src/schedules/scheduler.js), with words of their own that do not change.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const L = require(path.join(root, 'src', 'long-dialog.js'));
  const { probe, lines, problems, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const long = lines(500, 200, 'Step');

  /* ── fit() and short() ── */
  {
    const f = L.fit(`Sends to: a\nWhen: b\n\nPrompt:\n${long}`);
    eq([f.cut, problems({ message: '', detail: f.text }), /… and \d+ more lines$/.test(f.text), f.text.startsWith('Sends to: a\nWhen: b\n\nPrompt:\nStep 1: ')], [true, [], true, true],
      'a long text keeps its first lines, within the rows and characters, and ends with how many lines are left');
    const said = Number(/… and (\d+) more lines$/.exec(f.text)[1]);
    const shown = f.text.split('\n').filter((l) => /^Step \d+: /.test(l) && !l.endsWith('…')).length;
    eq(said + shown + (f.text.split('\n').some((l) => /^Step \d+: .*…$/.test(l)) ? 1 : 0), 500, 'the lines it says are left are those it does not show whole');
    eq(L.fit('one\ntwo'), { text: 'one\ntwo', cut: false, left: 0 }, 'a short text is left as it is');
    const facts = Array.from({ length: 15 }, (_, i) => `Fact ${i + 1}`);
    const headed = L.fit([...facts, '', 'Its files:', '  one', '  two', '  three'].join('\n'));
    eq([headed.cut, headed.left, headed.text.split('\n').slice(-2)], [true, 5, ['Fact 15', '… and 5 more lines']],
      'a heading the cut leaves with none of its lines under it is left out with them, and so is the blank line before it');
    const wide = L.fit('确认'.repeat(1000));
    eq([wide.cut, L.width(wide.text) <= L.DETAIL_WIDTH + 30], [true, true], 'a wide character counts as two');
    eq([L.short('x'.repeat(400)).text.length, L.short('x'.repeat(400)).cut, L.short('Delete it?').text], [L.MESSAGE_WIDTH, true, 'Delete it?'], 'a long message is cut with an ellipsis');
  }

  /* ── ask() ── */
  {
    const { vscode } = fake.create();
    const p = probe(vscode);
    try {
      p.script('Go');
      eq([await L.ask(vscode, { message: 'Go on?', detail: 'Two lines.\nOf it.', buttons: ['Go'] }), p.calls], ['Go', [{ kind: 'warning', message: 'Go on?', detail: 'Two lines.\nOf it.', buttons: ['Go'] }]],
        'a dialog that fits is shown as it is, without Show Details');
      p.calls.length = 0;
      p.script(L.MORE, 'Go');
      const picked = await L.ask(vscode, { message: 'Go on?', detail: long, buttons: ['Go'] });
      longAsked(eq, p, { label: 'a long detail', whole: [long] });
      eq([picked, p.calls[0].buttons], ['Go', ['Go', L.MORE]], 'then its own button answers as before');
      p.calls.length = 0;
      p.script(L.MORE);
      eq([await L.ask(vscode, { message: 'Go on?', detail: long, buttons: ['Go'] }), p.calls.length], [undefined, 2], 'and Cancel or Escape on the dialog asked again cancels');
      p.calls.length = 0;
      p.script(L.MORE, 'OK');
      eq([await L.ask(vscode, { kind: 'info', message: 'Read this', detail: long }), p.calls.map((c) => [c.kind, c.buttons])], [undefined, [['info', [L.MORE, 'OK']], ['info', [L.MORE, 'OK']]]],
        'one with no button of its own keeps OK, which answers as it did');
      p.calls.length = 0;
      const title = `Delete ${'a very long name '.repeat(30)}?`;
      p.script(L.MORE, 'Delete');
      eq(await L.ask(vscode, { message: title, detail: 'It goes.', buttons: ['Delete'] }), 'Delete', 'a long message alone is cut too');
      longAsked(eq, p, { label: 'a long message', whole: [title.trim(), 'It goes.'] });
    } finally { p.restore(); }
  }

  /* ── The Scheduled tasks view ── */
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  const p = probe(vscode);
  try {
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const NOW = Date.UTC(2026, 11, 19, 20, 0);
    const name = `Upload probe ${'and its long name '.repeat(20)}`.trim().slice(0, 200);
    const task = (id, extra = {}) => ({ format: 1, id, revision: 2, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 9 * * 1-5' },
      target: { kind: 'conversation', key: `claude:${id}-c`, engine: 'claude', sessionId: `${id}-c`, cwd: '/w/budget' }, prompt: long,
      createdBy: { kind: 'model', key: `claude:${id}-c` }, expiresAt: Date.UTC(2026, 11, 26, 20, 0), approval: { state: 'pending', revision: 2, at: 0 }, ...extra });
    const line = `node ${Array.from({ length: 400 }, (_, i) => `--part-${i}=value-${i}`).join(' ')}`;
    /* A model's command whose result wakes a conversation that runs every tool without asking, with a long path, first
       waiting for its approval and then for it again after its script changed. */
    const folder = '/w/budget/tools/a-rather-long-folder-name-for-the-check';
    const script = `${folder}/check.sh`;
    const modelCommand = (id, again) => task(id, { kind: 'command', command: { origin: 'model', line: './check.sh --since 1d', cwd: folder, timeoutMinutes: 30 }, wake: { when: 'always' },
      permission: { recorded: 'x', unasked: true }, approval: { state: 'pending', revision: 2, at: 0, ...(again ? { again: true, askedAt: 5 } : {}) } });
    const modelView = (id, again) => ({ id, revision: 2, origin: 'model', hash: `h-${id}`, key: `k-${id}`, again, argv: ['/usr/bin/dash', script, '--since', '1d'],
      program: { interpreter: '/usr/bin/dash', interpArgs: [], script, pathFrom: 'login-shell' },
      files: [{ real: script, size: 60, mtime: NOW, sha: '0123456789ab', exempt: false }, { real: '/usr/bin/dash', size: 1, mtime: NOW, sha: '', exempt: true }],
      script: '#!/bin/sh\necho "checked $1 $2"\necho "and the logs"\n',
      changes: again ? [`${script} changed`, { real: script, lines: [[' ', '#!/bin/sh'], [' ', 'echo "checked $1 $2"'], ['+', 'echo "and the logs"']] }] : [] });
    const items = [
      { task: task('ddddddddddd1'), state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 },
      { task: task('ddddddddddd2', { kind: 'command', command: { origin: 'user', line, cwd: '/w/budget', timeoutMinutes: 30 }, wake: { when: 'failure' } }),
        state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 },
      { task: task('ddddddddddd3', { approval: { state: 'approved', revision: 2, at: 1 } }), state: { status: 'active' }, lastRuns: [], unseen: 0 },
      { task: modelCommand('ddddddddddd4', false), state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 },
      { task: modelCommand('ddddddddddd5', true), state: { status: 'pending', pausedReason: `script-changed: ${script} changed` }, lastRuns: [], unseen: 0 },
      { task: task('ddddddddddd6', { schedule: { type: 'at', at: '2026-12-21T09:00' } }), state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 },
    ];
    const views = new Map([['ddddddddddd4', modelView('ddddddddddd4', false)], ['ddddddddddd5', modelView('ddddddddddd5', true)]]);
    const asked = [];
    const link = () => ({
      running: async () => true,
      module: async (n, args) => {
        asked.push([n.replace(/^schedules\./, ''), args]);
        if (n === 'schedules.list') return { tasks: JSON.parse(JSON.stringify(items)) };
        if (n === 'schedules.commandView') return views.get(args.id) || { id: args.id, revision: 2, hash: 'h-1' };
        if (n === 'schedules.approve' || n === 'schedules.reject' || n === 'schedules.delete') return { state: { status: 'active' } };
        return {};
      },
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
    });
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'],
      rows: () => [{ sourceId: 'claude-code', sessionId: 'ddddddddddd1-c', title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code' }], others: () => [],
      front: () => ({}), link, base: tmp('sched-long'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3 });
    const view = { visible: true, badge: undefined, got: null, webview: { options: {}, html: '', cspSource: 'x', postMessage: () => true, onDidReceiveMessage: (fn) => { view.got = fn; } },
      onDidChangeVisibility: () => {}, onDidDispose: () => {} };
    await wait(30);
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    await wait(30);
    const sent = (what) => asked.filter((a) => a[0] === what);
    const act = async (a, id, ...answers) => { p.calls.length = 0; p.script(...answers); await view.got({ type: 'act', act: a, id }); await wait(60); };

    await act('approve', 'ddddddddddd1', L.MORE, 'Approve');
    longAsked(eq, p, { label: 'Approve of a task with a long prompt', whole: [long, name, 'Sends to: "Budget desk" (Claude Code)'] });
    eq([p.calls[0].detail.split('\n').slice(0, 2), sent('approve')], [['Sends to: "Budget desk" (Claude Code)', 'When: Weekdays at 09:00 (UTC)'], [['approve', { id: 'ddddddddddd1', revision: 2 }]]],
      'Approve: its first lines are the task\'s facts, and Approve on the dialog asked again approves the revision shown');
    await act('approve', 'ddddddddddd1', L.MORE);
    eq([p.calls.length, sent('approve').length], [2, 1], 'Approve: Show Details then Cancel approves nothing');
    await act('approve', 'ddddddddddd6');
    eq(p.calls[0] && p.calls[0].detail.split('\n')[1], 'When: Once, Mon, Dec 21, 09:00 UTC',
      'Approve of a task that runs once: When names the zone in its time, and not again in brackets after it');

    await act('approve', 'ddddddddddd2', L.MORE, 'Approve');
    longAsked(eq, p, { label: 'Approve of a command task with a long command', whole: [line] });
    eq([p.calls[0].buttons, sent('approve').pop()], [['Approve', L.MORE], ['approve', { id: 'ddddddddddd2', revision: 2, command: 'h-1' }]],
      'Approve of a command: Approve on the dialog asked again approves the command it showed');

    /* What the dialog of a model's command shows before its cut: the lines over "… and N more lines". */
    const shown = (call) => { const l = call ? call.detail.split('\n') : []; const at = l.findIndex((x) => /^… and \d+ more lines?$/.test(x)); return at < 0 ? l : l.slice(0, at); };
    await act('approve', 'ddddddddddd4');
    const first = shown(p.calls[0]);
    eq([problems(p.calls[0] || { message: '', detail: '' }), first[0], first.includes('Runs, each part as given, through no shell:'), first.some((l) => l.startsWith('Its result goes to: ')),
      first.some((l) => l.startsWith('When: ')), /:$/.test(first[first.length - 1] || '')],
    [[], V.WAKE_UNASKED_APPROVE, true, true, true, false],
    'Approve of a model\'s command: what it shows before its cut is the warning, what runs, where its result goes and when, and no heading over nothing');
    await act('approve', 'ddddddddddd5');
    const again = shown(p.calls[0]);
    eq([!!p.calls[0] && p.calls[0].buttons.includes('Show Changes'), again[0], again[2], again.includes('  + echo "and the logs"'), /:$/.test(again[again.length - 1] || '')],
      [true, V.WAKE_UNASKED_APPROVE, 'Changed since you approved it:', true, false],
      'Approve of it again after its script changed: what changed comes right after the warning, before the cut');
    eq(sent('approve').filter((a) => ['ddddddddddd4', 'ddddddddddd5'].includes(a[1].id)), [], 'and Cancel approves neither');

    await act('reject', 'ddddddddddd1', 'Reject');
    eq([p.calls.length, p.calls[0].buttons, sent('reject')], [1, ['Reject'], [['reject', { id: 'ddddddddddd1', revision: 2 }]]],
      'Reject of a task with a name of 200 characters asks as before, without Show Details');
    w.dispose();
  } finally { p.restore(); undo(); }
};
