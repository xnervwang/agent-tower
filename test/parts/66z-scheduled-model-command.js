// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's side of a model's command task: what its approval shows from the host's command view
 * (src/scheduled-tasks/approval.js), in the dialog's text and on a chat page's card (page.js askOf), with an invisible
 * character shown as its escape; the user's command shown as the line a shell runs; the row's state while it waits for
 * approval again; the warning of a conversation that runs every tool without asking; and the form's word under a
 * model's command.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const P = (f) => require(path.join(__dirname, '..', '..', 'src', 'scheduled-tasks', f));
  const A = P('approval.js');
  const G = P('page.js');
  const V = P('view.js');
  const Wd = P('words.js');
  const F = P('form.js');
  const NOW = Date.UTC(2026, 11, 28, 20, 0);
  const task = { id: 'c1c1c1c1c1c1', number: 3, name: 'Nightly check', revision: 2, kind: 'command', machine: 'm', command: { line: './check.sh --since 1d', cwd: '/w/project', timeoutMinutes: 30, origin: 'model' },
    target: { kind: 'conversation', key: 'codex:c-1', engine: 'codex', sessionId: 'c-1', cwd: '/w/project', title: 'Build triage' }, wake: { when: 'failure' }, prompt: 'Look.',
    schedule: { type: 'every', minutes: 60 }, tz: 'UTC', approval: { state: 'pending', revision: 2, at: 0 }, permission: { recorded: 'auto' }, createdBy: { kind: 'model', key: 'codex:c-1' } };
  const view = { id: task.id, revision: 2, origin: 'model', hash: 'h', key: 'k', again: false, argv: ['/usr/bin/bash', '/w/project/check.sh', '--since', '1d'],
    program: { interpreter: '/usr/bin/bash', interpArgs: [], script: '/w/project/check.sh', pathFrom: 'login-shell' },
    files: [{ real: '/w/project/check.sh', size: 1234, mtime: NOW, sha: '0123456789ab', exempt: false }, { real: '/usr/bin/bash', size: 1, mtime: NOW, sha: '', exempt: true }],
    script: '#!/usr/bin/env bash\necho "a\u202eb"\n', changes: [] };

  /* ── What the approval shows ── */
  const f = A.factsOf(task, view, { platform: 'linux' });
  eq([f.ready, f.shell, f.runs, f.files, f.quiet, f.hidden, f.script.includes('\\u202e')],
    [true, false, view.argv, ['/w/project/check.sh: 1,234 bytes, changed 2026-12-28 20:00 UTC, SHA-256 0123456789ab…', '/usr/bin/bash: a file of the system, kept by its path'],
      'A run that succeeds wakes nobody; you see it only in the Scheduled tasks view.', true, true],
    'what runs, each part as given; each file with its size, change time and hash, or as the system\'s; what its condition leaves untold; a character one cannot see as its escape');
  eq(f.notes, [A.NOTES.loginPath, A.NOTES.limits, A.NOTES.env, A.NOTES.hidden], 'whose PATH found the program, what the approval does not hold, the environment, and the escapes');
  /* A Windows script ends its lines with CR LF, which the approval shows as line ends, not as escapes; a CR alone is one. */
  const crlf = A.factsOf(task, Object.assign({}, view, { script: '@echo off\r\necho checked %~1\r\n' }), { platform: 'win32' });
  eq([crlf.script, crlf.hidden, A.visibleOf('a\rb').text], ['@echo off\necho checked %~1\n', false, 'a\\u000db'], 'a script\'s CR LF line ends show as line ends; a CR alone as its escape');
  /* A Windows path shows its backslashes as they are; a double quote inside a part is escaped. */
  const win = A.dialogLines(Object.assign({}, f, { runs: ['C:\\Windows\\System32\\cmd.exe', 'say "hi"'] }));
  eq([win[1], win[2]], ['  1. "C:\\Windows\\System32\\cmd.exe"', '  2. "say \\"hi\\""'], 'each part in quotes, its backslashes as they are');
  const lines = A.dialogLines(f);
  eq([lines[0], lines[1], lines.includes('In: /w/project'), lines.includes('Time limit: 30 minutes'), lines.includes('Its files:')],
    ['Runs, each part as given, through no shell:', '  1. "/usr/bin/bash"', true, true, true], 'the dialog lists them as the card does');
  eq([A.factsOf(task, null).ready, A.factsOf(task, Object.assign({}, view, { revision: 1 })).ready, A.factsOf(task, { id: task.id, revision: 2, error: 'command-script: x' }).error],
    [false, false, 'command-script: x'], 'not read, or read for another revision, it is not ready; the host\'s refusal is said');
  const again = A.factsOf(Object.assign({}, task, { approval: { state: 'pending', revision: 2, again: true } }), Object.assign({}, view, { again: true, changes: ['/w/project/check.sh changed', { real: '/w/project/check.sh', lines: [['-', 'old'], ['+', 'new']] }] }));
  eq([again.again, again.changes], [true, ['/w/project/check.sh changed', '/w/project/check.sh:', '- old', '+ new']], 'waiting again, what changed since the user approved it');
  const user = A.factsOf(Object.assign({}, task, { command: { line: 'make check && echo ok', cwd: '/w/project', timeoutMinutes: 30, origin: 'user' } }), { id: task.id, revision: 2, origin: 'user', hash: 'h' });
  eq([user.ready, user.shell, user.runs, A.dialogLines(user)[0]], [true, true, ['make check && echo ok'], 'Runs in a shell:'], 'the user\'s command, as a shell runs it');

  /* ── The card ── */
  const list = { on: true, commands: true, kinds: ['prompt', 'command'], machine: 'm', tasks: [{ task, state: { status: 'pending', pausedReason: 'approval-needed' }, number: 3, lastRuns: [], unseen: 0, readOnly: null, next: [] }] };
  const page = (views) => G.pageOf(list, 'codex:c-1', { on: true, now: NOW, machine: 'm', titleOf: () => ({ title: 'Build triage' }), readerZone: 'UTC', views, platform: 'linux' });
  eq([page(() => view).asks[0].command.ready, page(() => view).asks[0].command.runs, page(() => null).asks[0].command.ready], [true, view.argv, false], 'its card has what the view says once read');

  /* ── The row, the warning, the form ── */
  eq(Wd.statusOf(task, { status: 'pending', pausedReason: 'script-changed: /w/project/check.sh changed' }).text, 'Waiting for your approval: /w/project/check.sh changed', 'waiting again, its row says which file changed');
  eq([V.unaskedWarning(Object.assign({}, task, { permission: { recorded: 'x', unasked: true } })), V.unaskedWarning(Object.assign({}, task, { permission: { recorded: '', unasked: true }, target: { kind: 'new', engine: 'codex', cwd: '/w' } }))],
    [V.WAKE_UNASKED_APPROVE, V.WAKE_NEW_UNASKED_APPROVE], 'the approval of a command whose result wakes a conversation, or new ones, that run every tool without asking warns of it');
  const start = F.startOf(task, { readerZone: 'UTC', now: NOW });
  const html = F.formHtml({ title: 'Edit', editing: true, start, choices: [], missing: null, zones: ['UTC'], preview: null, error: '', commandsOn: true, wakeOn: true, folders: [{ path: '/w/project', here: true }], platform: 'linux', home: '/h' });
  eq(html.includes('A model wrote this command, and it runs only with the files you approved.'), true, 'the form says under a model\'s command what changing it does');
};
