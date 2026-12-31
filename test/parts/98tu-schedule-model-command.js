// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command a model asks a scheduled task to run: its one shape, the program its script runs in and the fingerprint of
 * its files (src/schedules/model-command.js), and the core of the scheduled tasks (src/schedules/scheduler.js) with
 * such a task: made by a model, waiting for approval, held to a model's limits and to the commands switch, never waking
 * nobody; approved only with the hash of the command the window showed and the files the host found; waiting for
 * approval again once its files changed, before a run or during one, its result then waking nobody; changed by the
 * model or the user; deleted by the model that made it, and only paused by one that did not.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const M = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'model-command.js'));
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');

  /* ── The shape ── */
  const shape = (line, platform = 'linux') => { const r = M.shapeOf(line, { platform }); return r.refused ? r.refused.split(':')[0] : JSON.stringify([r.script, ...r.args]); };
  eq([shape('./check.sh --since 1d'), shape('/opt/x/run.py "two words" \'one\''), shape('../tools/t.sh --out=report.txt')],
    ['["./check.sh","--since","1d"]', '["/opt/x/run.py","two words","one"]', '["../tools/t.sh","--out=report.txt"]'], 'a script\'s path then plain arguments, quotes taken out');
  eq(['python3 x.py', 'make', './x.sh $HOME', './x.sh `id`', './x.sh a|b', './x.sh a; rm b', './x.sh ~/f', './x.sh *.c', './x.sh a > b', 'A=1 ./x.sh', './x.sh "open', './x.sh a\\b',
    './x.sh \u202eab', './x.sh a\nb', '', './x.sh (a)', './x.sh {a}', './x.sh a&'].map((l) => shape(l)),
  Array(18).fill('command-shape'), 'a bare program, shell syntax of any kind, an assignment, an open quote, a backslash or an invisible character is refused');
  eq([shape('.\\tools\\check.ps1 -Since 1d', 'win32'), shape('C:\\work\\run.cmd a', 'win32'), shape('.\\x.ps1 %PATH%', 'win32'), shape('.\\x.ps1 a!', 'win32'), shape('.\\x.ps1 a^b', 'win32'), shape('\\\\srv\\share\\x.ps1', 'win32')],
    ['[".\\\\tools\\\\check.ps1","-Since","1d"]', '["C:\\\\work\\\\run.cmd","a"]', 'command-shape', 'command-shape', 'command-shape', 'command-shape'], 'on Windows its paths, and no % ! ^ nor a network path');
  eq(M.shapeOf('./x.sh $A').refused, `${M.SHAPE} (it has "$")`, 'the refusal says what to do and what was in the way');

  /* ── The program and the fingerprint ── */
  const dir = tmp('model-command');
  const script = path.join(dir, 'check.sh');
  fs.writeFileSync(script, '#!/bin/sh\necho checked "$@"\n');
  const conf = path.join(dir, 'conf.txt');
  fs.writeFileSync(conf, 'level=2\n');
  const sh = fs.realpathSync('/bin/sh');
  const p = M.programOf(M.shapeOf('./check.sh conf.txt'), { cwd: dir, platform: 'linux' });
  eq([p.program.interpreter, p.program.interpArgs, p.program.script], [sh, [], fs.realpathSync(script)], '#!/absolute/path runs that program, the script by its real path');
  const node = path.join(dir, 'bin');
  fs.mkdirSync(node);
  fs.symlinkSync(process.execPath, path.join(node, 'nodejs-x'));
  fs.writeFileSync(path.join(dir, 'e.js'), '#!/usr/bin/env nodejs-x\nconsole.log(1)\n');
  const e = M.programOf(M.shapeOf('./e.js'), { cwd: dir, platform: 'linux', env: { PATH: `/nowhere:${node}` }, envFrom: 'login-shell' });
  eq([e.program.interpreter, e.program.pathFrom], [fs.realpathSync(process.execPath), 'login-shell'], '#!/usr/bin/env <name> runs the program the environment\'s PATH finds, by its real path, and says whose PATH it was');
  const refusedBy = (name, bytes) => { fs.writeFileSync(path.join(dir, name), bytes); return (M.programOf(M.shapeOf(`./${name}`), { cwd: dir, platform: 'linux', env: { PATH: '' } }).refused || '').replace(dir, '<dir>'); };
  eq([refusedBy('n.sh', 'echo no line\n'), refusedBy('z.sh', Buffer.from('#!/bin/sh\n\0')), refusedBy('l.sh', Buffer.from([0x23, 0x21, 0x2f, 0x62, 0xff, 0x0a])), refusedBy('b.sh', `#!/bin/sh\n${'x'.repeat(M.SCRIPT_MAX)}`),
    refusedBy('v.sh', '#!/usr/bin/env -S sh -x\n'), refusedBy('w.sh', '#!/usr/bin/env notthere\n'), (M.programOf(M.shapeOf('./gone.sh'), { cwd: dir, platform: 'linux' }).refused || '').replace(dir, '<dir>')].map((x) => x.split(':')[0]),
  Array(7).fill('command-script'), 'a script without #!, with a NUL, not UTF-8, larger than 256 KB, an env line that names no program or one not on PATH, or none there, is refused');
  const files = M.filesOf(p.program, ['conf.txt', '--x'], dir);
  eq(files, [fs.realpathSync(script), sh, fs.realpathSync(conf)], 'the fingerprint holds the script, its program, and each argument that is a file');
  const f1 = await M.fingerprintOf(files, { platform: 'linux' });
  const own = typeof process.getuid === 'function' && process.getuid() === 0;
  eq([f1.fingerprint.map((x) => [path.basename(x.real), x.exempt, typeof x.sha256]), typeof f1.texts[fs.realpathSync(script)]],
    [[['check.sh', false, 'string'], [path.basename(sh), !own, own ? 'string' : 'object'], ['conf.txt', false, 'string']], 'string'],
    'a file of the system is kept by its path; the user\'s by their hashes, and their texts beside them');
  const key = M.keyOf(f1.fingerprint);
  const same = await M.fingerprintOf(files, { platform: 'linux' });
  eq([M.keyOf(same.fingerprint) === key, M.changeOf(f1.fingerprint, same.fingerprint)], [true, ''], 'the same files give the same key and no change');
  fs.writeFileSync(script, '#!/bin/sh\necho changed\n');
  const f2 = await M.fingerprintOf(files, { platform: 'linux' });
  eq([M.keyOf(f2.fingerprint) === key, M.changeOf(f1.fingerprint, f2.fingerprint)], [false, `${fs.realpathSync(script)} changed`], 'a changed script changes the key, and says which file');
  eq([M.changeOf(f1.fingerprint, f1.fingerprint.slice(0, 2)), M.changeOf(f1.fingerprint.slice(0, 2), f1.fingerprint), M.changeOf(f1.fingerprint, f1.fingerprint.map((x) => Object.assign({}, x, { exempt: !x.exempt })))].map((x) => x.replace(/^\S+ /, '')),
    ['is no longer one of its files', 'is a new file of it', 'is now a file of the system'], 'a file gone, a new one, or one now taken as the system\'s is a change too');
  eq([M.argvOf(p.program, ['a b'], 'linux'), M.argvOf({ interpreter: 'C:\\Windows\\System32\\cmd.exe', interpArgs: ['/d', '/s', '/c'], script: 'C:\\w\\run.cmd', kind: '.cmd' }, ['a b', 'c'], 'win32'),
    M.argvOf({ interpreter: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', interpArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'], script: 'C:\\w\\c.ps1', kind: '.ps1' }, ['x'], 'win32')],
  [{ file: sh, args: [fs.realpathSync(script), 'a b'], verbatim: false }, { file: 'C:\\Windows\\System32\\cmd.exe', args: ['/d', '/s', '/c', '""C:\\w\\run.cmd" "a b" "c""'], verbatim: true },
    { file: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'C:\\w\\c.ps1', 'x'], verbatim: false }],
  'no shell: the program, its own argument, the script, then the arguments; cmd.exe\'s line as /s reads it');
  const copies = path.join(dir, 'copies');
  /* Windows: a file under the system's folders is the system's whatever the case of the variables' names. */
  const cmdExe = 'C:\\Windows\\System32\\cmd.exe';
  eq([M.exemptOf(cmdExe, {}, { platform: 'win32', env: { SYSTEMROOT: 'C:\\Windows' } }), M.exemptOf(cmdExe, {}, { platform: 'win32', env: { SystemRoot: 'c:\\windows\\' } }),
    M.exemptOf('C:\\work\\check.cmd', {}, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } })], [true, true, false], 'a Windows system file is known by its folder, the variable read in any case');
  const prop = await M.proposalOf({ line: './check.sh conf.txt', cwd: dir }, { platform: 'linux' });
  M.saveCopies(copies, prop);
  const back = M.readCopies(copies);
  eq([back.fingerprint.length, back.texts[fs.realpathSync(script)], (fs.statSync(path.join(copies, 'meta.json')).mode & 0o777).toString(8)], [3, '#!/bin/sh\necho changed\n', '600'],
    'the texts read for the fingerprint are kept, readable by the user alone');
  eq(M.diffOf('a\nb\nc\n', 'a\nB\nc\n'), [[' ', 'a'], ['-', 'b'], ['+', 'B'], [' ', 'c']], 'the lines that changed, with the lines around them, and no empty line for the last line end');
  eq(M.diffOf('a\nb', 'a\nb\n'), [[' ', 'a'], [' ', 'b'], ['+', '']], 'a line end added at the end is a change');
  eq(M.diffOf('a\r\nb\r\n', 'a\r\nb\r\nc\r\n'), [[' ', 'a'], [' ', 'b'], ['+', 'c']], 'a Windows script\'s lines, without their CR');

  /* ── The core ── */
  const NOW = Date.parse('2026-12-01T00:00:00Z');
  let t = NOW;
  const base = tmp('sched-model-cmd');
  const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => t });
  store.ready();
  const sw = (commands) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands, newConversations: true });
  sw(true);
  const runs = [];
  const commands = { run: (task, run) => new Promise((resolve) => runs.push({ task, run, end: resolve })), adopt: async () => ({ lost: true }), stop: () => 'x', sweep: () => {} };
  const asked = [];
  const sched = createScheduler({ store, now: () => t, timers: { setTimeout: () => 0, clearTimeout: () => {} }, machine: 'm', machineLabel: 'm', pid: 4242, alive: () => true, log: () => {}, commands,
    onAsk: (id) => asked.push(id) });
  await sched.tick();
  const by = { kind: 'model', key: 'codex:c-1', title: 'Build triage', permission: 'auto', trust: { trusted: true, realPath: dir, at: 1 } };
  const target = { kind: 'conversation', key: 'codex:c-1', engine: 'codex', sessionId: 'c-1', cwd: dir, title: 'Build triage' };
  const cmd = (over = {}) => Object.assign({ kind: 'command', name: 'Nightly check', command: { line: './check.sh conf.txt', cwd: dir, timeoutMinutes: 30 }, target, wake: { when: 'failure' },
    prompt: 'The check failed. Find the cause.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' }, over);
  const made = sched.create({ task: cmd() }, by);
  const task = store.task(made.id);
  eq([typeof made.id, task.createdBy.kind, task.command.origin, task.needs, task.approval.state, store.state(made.id).status, task.expiresAt, task.trust.realPath, task.permission.recorded],
    ['string', 'model', 'model', ['wake-conversation', 'model-command'], 'pending', 'pending', null, dir, 'auto'],
    'a model\'s command task is the model\'s, waits for approval, has no end unless it names one, and needs a build that knows a model\'s command');
  const why = (src, b = by) => (sched.create({ task: cmd(src) }, b).refused || '').split(':')[0];
  eq([why({ target: { kind: 'none' }, prompt: '' }), why({ command: { line: 'python3 x.py', cwd: dir } }), why({ schedule: { type: 'every', minutes: 2 } }), why({ permission: { recorded: 'x' } })],
    ['wake', 'command-shape', 'too-often', 'not-yours'], 'it wakes a conversation, has the one shape, runs at most every five minutes, and sets no field only the user sets');
  sw(false);
  await sched.tick();
  eq(why({}), 'command-off', 'with command tasks turned off a model asks for none');
  sw(true);
  await sched.tick();
  for (let i = 0; i < 3; i++) sched.create({ task: { name: `P${i}`, prompt: 'Look.', target, schedule: { type: 'every', minutes: 60 }, tz: 'UTC' } }, by);
  sched.create({ task: cmd({ name: 'Second' }) }, by);
  eq(why({ name: 'Sixth' }), 'limit', 'its tasks count with the conversation\'s prompt tasks toward five');
  const userTask = sched.create({ task: cmd({ name: 'Mine', command: { line: 'make check && echo ok', cwd: dir } }) });
  eq([store.task(userTask.id).approval.command, store.task(userTask.id).command.origin], [M.hashOf(store.task(userTask.id).command), 'user'], 'the user\'s command task is approved with the hash of its command');

  /* Approval */
  const approve = (a) => sched.approve(Object.assign({ id: made.id, revision: 1 }, a));
  const found = { program: prop.program, fingerprint: prop.fingerprint };
  eq([(approve({}).refused || '').split(':')[0], approve({ command: 'nope' }).conflict, (approve({ command: M.hashOf(task.command) }).refused || '').split(':')[0]], ['window-old', 1, 'window-old'],
    'approval names the command the window showed, else is refused as from a window that shows none, or is a conflict when it showed another; a model\'s command needs the files found');
  const ok = approve({ command: M.hashOf(task.command), found });
  const after = store.task(made.id);
  eq([ok.state.status, after.approval.state, after.approval.fingerprint.length, after.command.program.interpreter, after.revision], ['active', 'approved', 3, sh, 1],
    'approved with them, the task keeps the files and the program they were found with');

  /* Its files changed */
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  sched.runNow({ id: made.id });
  await flush();
  const r1 = runs.find((x) => x.task.id === made.id);
  r1.end({ outcome: 'skipped', reason: `script-changed: ${fs.realpathSync(script)} changed` });
  await flush();
  const again = store.task(made.id);
  const st = store.state(made.id);
  eq([again.approval.state, again.approval.again, 'fingerprint' in again.approval, again.revision, st.status, String(st.pausedReason).split(':')[0]], ['pending', true, false, 1, 'pending', 'script-changed'],
    'a run that found its files changed ran nothing, and the task waits for the approval of the same revision again');
  eq(again.approval.askedAt, t, 'with the time it started to wait again, which tells this wait from an earlier one of the same revision');
  const re = approve({ command: M.hashOf(again.command), found });
  eq([re.state.status, store.task(made.id).approval.fingerprint.length], ['active', 3], 'approved again, it runs');
  t += 60e3;
  sched.runNow({ id: made.id });
  await flush();
  const r2 = runs.filter((x) => x.task.id === made.id).pop();
  r2.end({ outcome: 'failed', reason: 'exit: code 2', summary: 'x', command: { exitCode: 2, tail: 'boom\n', news: true, log: '/l.log', scriptChanged: `${fs.realpathSync(script)} changed` } });
  await flush();
  const rec = store.runs(made.id).map((x) => x.doc).pop();
  eq([rec.outcome, rec.wake && rec.wake.state, String(rec.wake && rec.wake.reason).split(':')[0], store.task(made.id).approval.state, store.state(made.id).status],
    ['failed', 'none', 'script-changed', 'pending', 'pending'], 'one whose files changed while it ran keeps its result, wakes nobody, and the task waits for approval again');

  /* Changes */
  const u = sched.update({ id: made.id, revision: 1, patch: { name: 'Renamed' } });
  eq([u.revision, store.task(made.id).approval.state], [1, 'pending'], 'a rename by the user leaves it waiting for the approval of its files');
  approve({ command: M.hashOf(store.task(made.id).command), found });
  const u2 = sched.update({ id: made.id, revision: 1, patch: { schedule: { type: 'every', minutes: 120 } } });
  eq([u2.revision, store.task(made.id).approval.state, store.task(made.id).approval.fingerprint.length], [2, 'approved', 3], 'the user\'s change of its times keeps the files approved');
  const u3 = sched.update({ id: made.id, revision: 2, patch: { command: { line: './check.sh', cwd: dir } } }, by);
  eq([u3.revision, store.task(made.id).command.origin, 'program' in store.task(made.id).command, store.task(made.id).approval.state], [3, 'model', false, 'pending'], 'the model\'s change of the command waits for approval, its program found again then');
  const u4 = sched.update({ id: made.id, revision: 3, patch: { command: { line: 'make check', cwd: dir } } });
  eq([u4.revision, store.task(made.id).command.origin, store.task(made.id).approval.state], [4, 'user', 'approved'], 'the user\'s change of its line makes the command the user\'s');
  eq([(sched.update({ id: userTask.id, revision: 1, patch: { command: { line: 'make x', cwd: dir } } }, by).refused || 'none').split(':')[0],
    (sched.update({ id: userTask.id, revision: 1, patch: { command: { line: './check.sh', cwd: dir } } }, by).refused || 'none').split(':')[0]], ['command-shape', 'none'],
  'a model may change the command of a task that wakes it, to one of the one shape');
  eq(store.task(userTask.id).command.origin, 'model', 'which makes the command the model\'s');

  /* Delete */
  const other = { kind: 'model', key: 'codex:c-2', permission: '', trust: by.trust };
  const theirs = sched.create({ task: cmd({ name: 'Other', target: Object.assign({}, target, { key: 'codex:c-2', sessionId: 'c-2' }) }) }, other);
  const viaTarget = sched.create({ task: cmd({ name: 'To me', command: { line: 'make y', cwd: dir } }) });
  eq([sched.remove({ id: theirs.id }, other).deleted, !store.task(theirs.id)], [true, true], 'the model that made one deletes it');
  const stopped = sched.remove({ id: viaTarget.id }, by);
  eq([stopped.stopped, store.state(viaTarget.id).status, store.state(viaTarget.id).pausedReason, asked.includes(viaTarget.id)], [true, 'paused', 'model', true],
    'one the user made that wakes it is only paused, the user asked whether to delete it');
  sched.stop();
};
