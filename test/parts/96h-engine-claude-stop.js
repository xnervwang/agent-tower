// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stopping what a Claude Code conversation left running (src/engines/claude/stop.js, and background.js's
 * stoppable()): a command, a monitor or a subagent in the background with the control request stop_task, and a
 * `claude --bg` session with `claude stop`. The messages are shaped like those of Claude Code 2.1.346, with made-up
 * ids; the programs `claude stop` would run are stand-ins whose runs are recorded, not run.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const X = require(path.join(root, 'src', 'engines', 'claude', 'stop.js'));
  const S = '5e4d3c2b-1a09-4f8e-9d7c-6b5a4e3d2c1b';
  const sys = (subtype, fields) => ({ type: 'system', subtype, session_id: S, ...fields });
  const noWait = () => Promise.resolve();
  const ELF = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]);

  /* A command in the background: stoppable by its call's id and by its task's id until its task ends */
  {
    const w = B.createWork();
    w.call('tu1', 'Bash', { command: 'sleep 600', description: 'Sleep in the background', run_in_background: true });
    w.system(sys('background_tasks_changed', { tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'Sleep in the background' }] }));
    w.system(sys('task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Sleep in the background', is_backgrounded: true, task_type: 'local_bash' }));
    w.result('tu1', { meta: { backgroundTaskId: 'b1', backgroundOutputPath: '/nowhere/b1.output' }, text: 'Command running in background with ID: b1.' });
    eq([w.stoppable('tu1'), w.stoppable('b1')], [{ kind: 'task', taskId: 'b1', type: 'shell' }, { kind: 'task', taskId: 'b1', type: 'shell' }],
      'a command in the background is stoppable by the id of its background event and by its task\'s id, as a task of the program');
    w.system(sys('task_updated', { task_id: 'b1', patch: { status: 'killed' } }));
    w.system(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu1', status: 'stopped', summary: 'Sleep in the background' }));
    eq([w.stoppable('tu1'), w.stoppable('b1'), w.stoppable('nothing'), w.stoppable('')], [null, null, null, null],
      'once its task has ended, and for an id the conversation does not have, there is nothing to stop');
  }

  /* A monitor, a subagent in the background, and a task in the foreground */
  {
    const w = B.createWork();
    w.call('tu2', 'Monitor', { command: 'tail -f app.log', description: 'Errors in app.log' });
    w.system(sys('task_started', { task_id: 'b2', tool_use_id: 'tu2', description: 'Errors in app.log', is_backgrounded: true, task_type: 'local_bash' }));
    w.call('tu3', 'Agent', { description: 'Look through the notes', prompt: 'Find the retry delay.', run_in_background: true });
    w.system(sys('background_tasks_changed', { tasks: [{ task_id: 'b2', task_type: 'local_bash', description: 'Errors in app.log' },
      { task_id: 'a3', task_type: 'local_agent', description: 'Look through the notes' }] }));
    w.system(sys('task_started', { task_id: 'a3', tool_use_id: 'tu3', description: 'Look through the notes', is_backgrounded: true, task_type: 'local_agent' }));
    w.call('tu4', 'Bash', { command: 'make', description: 'Build' });
    w.system(sys('task_started', { task_id: 'b4', tool_use_id: 'tu4', description: 'Build', is_backgrounded: false, task_type: 'local_bash' }));
    eq([w.stoppable('tu2'), w.stoppable('tu3'), w.stoppable('tu4')],
      [{ kind: 'task', taskId: 'b2', type: 'monitor' }, { kind: 'task', taskId: 'a3', type: 'agent' }, null],
      'a monitor and a subagent in the background (by its call\'s id, the childId of its subagent events) are tasks to stop; a command a turn waits for is not');
    /* A subagent the turn waits for: the program stops it with stop_task as well (2.1.346). */
    w.call('tu5', 'Agent', { description: 'Read the logs', prompt: 'Sleep, then say done.' });
    w.system(sys('task_started', { task_id: 'a5', tool_use_id: 'tu5', description: 'Read the logs', is_backgrounded: false, task_type: 'local_agent' }));
    const asked = [];
    const r = await X.stopWork('tu5', { find: (k) => w.stoppable(k), wait: noWait,
      request: async (sub, fields) => {
        asked.push([sub, fields]);
        w.system(sys('task_updated', { task_id: 'a5', patch: { status: 'killed' } }));
        w.system(sys('task_notification', { task_id: 'a5', tool_use_id: 'tu5', status: 'stopped', summary: 'Read the logs' }));
      } });
    eq([asked, r, w.stoppable('tu5')], [[['stop_task', { task_id: 'a5' }]], { ok: true, said: '' }, null],
      'a subagent in the foreground of a turn is stopped by its call\'s id with stop_task, and once its task has ended there is nothing to stop');
  }

  /* A claude --bg session: stoppable by its job id while its record says it runs */
  {
    const home = tmp('claude-home');
    const job = (id, d) => { fs.mkdirSync(path.join(home, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(home, 'jobs', id, 'state.json'), JSON.stringify(d)); };
    job('3a4b5c6d', { state: 'working', name: 'nightly-report', updatedAt: new Date().toISOString() });
    const jobs = B.createJobs({ dir: home, isAlive: () => true });
    const w = B.createWork({ jobs });
    w.call('tu5', 'Bash', { command: 'claude --bg "Write the nightly report"' });
    w.result('tu5', { text: 'backgrounded · 3a4b5c6d\n  claude stop 3a4b5c6d     stop this session' });
    eq([w.stoppable('3a4b5c6d'), jobs.isRunning('3a4b5c6d'), jobs.isRunning('0a0b0c0d')], [{ kind: 'session', jobId: '3a4b5c6d' }, true, false],
      'a claude --bg session the conversation started is stoppable by its job id');
    job('3a4b5c6d', { state: 'stopped', name: 'nightly-report', updatedAt: new Date().toISOString() });
    w.check();
    eq(w.stoppable('3a4b5c6d'), null, 'once its record says it has ended, there is nothing to stop');
  }

  /* stopTask: one stop_task, and the task seen to end */
  {
    let running = true;
    const sent = [];
    const r = await X.stopTask({ taskId: 'b1', running: () => running, wait: noWait,
      request: async (subtype, fields) => { sent.push([subtype, fields]); running = false; return {}; } });
    eq([r, sent], [{ ok: true, said: '' }, [['stop_task', { task_id: 'b1' }]]], 'a task is stopped with one stop_task request naming its task id, and counts as stopped once it has ended');

    let waits = 0;
    const still = await X.stopTask({ taskId: 'b1', running: () => true, request: async () => ({}), waitMs: 1000, pollMs: 100, wait: () => { waits++; return Promise.resolve(); } });
    eq([still.ok, /still runs/.test(still.said), waits], [false, true, 10],
      'the program answers success for any id, so a task that has not ended when the wait is over is not taken as stopped');

    const asked = [];
    const gone = await X.stopTask({ taskId: 'b1', running: () => false, request: async (s) => { asked.push(s); } });
    eq([gone, asked], [{ ok: false, said: 'It has already ended.' }, []], 'a task that has ended is not asked about');

    const closed = await X.stopTask({ taskId: 'b1', running: () => true, request: async () => { throw Object.assign(new Error('Claude Code is not running.'), { code: 'closed' }); } });
    const refused = await X.stopTask({ taskId: 'b1', running: () => true, request: async () => { throw Object.assign(new Error('stop_task: task_id must be a string'), { code: '' }); } });
    eq([closed.ok, /not running/.test(closed.said), refused.ok, /could not stop it: stop_task: task_id must be a string/.test(refused.said)], [false, true, false, true],
      'a program that is not running, or that refuses the request, stops nothing and says why');
  }

  /* isNative: only a native executable is taken for Claude Code's program */
  {
    const d = tmp('programs');
    const f = (name, bytes) => { const p = path.join(d, name); fs.writeFileSync(p, bytes, { mode: 0o755 }); return p; };
    eq([X.isNative(f('elf', ELF)), X.isNative(f('macho', Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 7, 0]))), X.isNative(f('pe.exe', Buffer.from('MZ\x90\x00'))),
      X.isNative(f('script', '#!/bin/sh\nexec claude "$@"\n')), X.isNative(f('cmd.cmd', '@echo off\r\nclaude %*\r\n')), X.isNative(path.join(d, 'none')), X.isNative(d)],
    [true, true, true, false, false, false, false], 'an ELF, Mach-O or PE file is a native executable; a script, a missing file and a folder are not');
  }

  /* stopSession: claude stop run with the program of the session's own process */
  const ID = '6d5c4b3a';
  const setup = ({ state = 'working', start = '777', recordStart = '777', exeBytes = ELF } = {}) => {
    const base = tmp('bg-stop');
    const home = path.join(base, 'claude');
    const proc = path.join(base, 'proc');
    fs.mkdirSync(path.join(home, 'jobs', ID), { recursive: true });
    fs.writeFileSync(path.join(home, 'jobs', ID, 'state.json'), JSON.stringify({ state, name: 'nightly-report' }));
    fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, 'sessions', '4242.json'), JSON.stringify({ pid: 4242, sessionId: S, kind: 'bg', jobId: ID, procStart: recordStart, status: 'busy' }));
    fs.writeFileSync(path.join(home, 'sessions', '4343.json'), JSON.stringify({ pid: 4343, sessionId: S, kind: 'interactive', procStart: '888' }));
    const exe = path.join(base, 'versions', '2.1.346');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, exeBytes, { mode: 0o755 });
    fs.mkdirSync(path.join(proc, '4242'), { recursive: true });
    fs.writeFileSync(path.join(proc, '4242', 'stat'), `4242 (claude) S 1 4242 4242 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 ${start} 0 0\n`);
    fs.symlinkSync(exe, path.join(proc, '4242', 'exe'));
    const other = path.join(base, 'other-claude');
    fs.writeFileSync(other, ELF, { mode: 0o755 });
    const script = path.join(base, 'launcher');
    fs.writeFileSync(script, '#!/bin/sh\nexec claude "$@"\n', { mode: 0o755 });
    const calls = [];
    const setState = (s) => fs.writeFileSync(path.join(home, 'jobs', ID, 'state.json'), JSON.stringify({ state: s, name: 'nightly-report' }));
    /* A stand-in for the programs: `answers[file]` gives each one's answer to `stop <id>`. */
    const run = (answers) => async (file, args, opts) => {
      calls.push([path.basename(file), args, { config: (opts.env || {}).CLAUDE_CONFIG_DIR, parent: (opts.env || {}).CLAUDE_CODE_SESSION_ID }]);
      const a = answers[file] || {};
      if (args[1] === '--help') return a.help || { code: 0, stdout: 'Usage: claude stop <id>\n\n  Stop a background session.\n', stderr: '' };
      if (a.then) setState(a.then);
      return a.stop || { code: null, stdout: '', stderr: '', error: 'spawn ENOENT' };
    };
    return { home, proc, exe, other, script, calls, run, setState };
  };
  const env = { PATH: '/usr/bin', CLAUDE_CONFIG_DIR: '/c/claude-config', CLAUDE_CODE_SESSION_ID: S };
  const stopped = { code: 0, stdout: `stopped ${ID}\n`, stderr: '' };
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [s.other], wait: noWait,
      run: s.run({ [s.exe]: { stop: stopped, then: 'stopped' } }) });
    eq([r, s.calls], [{ ok: true, said: '', program: s.exe }, [['2.1.346', ['stop', ID], { config: '/c/claude-config', parent: undefined }]]],
      'a claude --bg session is stopped with `claude stop <id>`, run with the executable of its own process, with the conversation\'s Claude Code folder and without a parent conversation\'s variables; the session\'s record then says it stopped');
    eq(X.sessionProgram({ home: s.home, jobId: ID, proc: s.proc, platform: 'linux' }), s.exe,
      'the session\'s program is the executable of the pid its session record names, while /proc gives that pid the record\'s start time');
    eq([X.sessionProgram({ home: s.home, jobId: ID, proc: s.proc, platform: 'linux', start: () => '999' }), X.sessionProgram({ home: s.home, jobId: ID, proc: s.proc, platform: 'darwin', start: () => '777' }),
      X.sessionProgram({ home: s.home, jobId: '0a0b0c0d', proc: s.proc, platform: 'linux', start: () => '777' })], ['', '', ''],
    'a pid that now has another start time, a system without /proc, or a job with no session record gives no program');
  }
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '999', programs: [s.script, s.other], wait: noWait,
      run: s.run({ [s.other]: { stop: stopped, then: 'stopped' } }) });
    eq([r.ok, r.program, s.calls.map((c) => [c[0], c[1]])], [true, s.other, [['other-claude', ['stop', '--help']], ['other-claude', ['stop', ID]]]],
      'without the session\'s own process, a launcher script is passed over and the next native program is asked for `stop --help` before it is run');
  }
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '999', programs: [s.other, s.exe], wait: noWait,
      run: s.run({ [s.other]: { help: { code: 0, stdout: 'Usage: claude [options] [command] [prompt]\n', stderr: '' } }, [s.exe]: { stop: stopped, then: 'stopped' } }) });
    eq([r.ok, r.program, s.calls.map((c) => [c[0], c[1][1]])], [true, s.exe, [['other-claude', '--help'], ['2.1.346', '--help'], ['2.1.346', ID]]],
      'a program whose `stop --help` does not describe `claude stop <id>` is not run with `stop`');
  }
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [s.other], wait: noWait,
      run: s.run({ [s.other]: { stop: stopped, then: 'stopped' } }) });
    eq([r.ok, r.program, s.calls.map((c) => [c[0], c[1][1]])], [true, s.other, [['2.1.346', ID], ['other-claude', '--help'], ['other-claude', ID]]],
      'a program that cannot be started is passed over for the next');
  }
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [s.other], wait: noWait,
      run: s.run({ [s.exe]: { stop: { code: 1, stdout: '', stderr: `No session matching '${ID}'. Run 'claude agents' to list running sessions.\n` } } }) });
    eq([r.ok, /claude stop did not stop it: No session matching/.test(r.said), s.calls.length], [false, true, 1],
      'a program that answers without `stopped <id>` decides: nothing else is tried, and its answer is what the user is told');
  }
  {
    const s = setup();
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [], wait: noWait,
      run: s.run({ [s.exe]: { stop: { code: 0, stdout: 'I stopped looking into it.\n', stderr: '' } } }) });
    const t = setup();
    const r2 = await X.stopSession({ jobId: ID, home: t.home, env, proc: t.proc, platform: 'linux', start: () => '777', programs: [], wait: noWait,
      run: t.run({ [t.exe]: { stop: { code: 0, stdout: 'stopped 0a0b0c0d\n', stderr: '' }, then: 'stopped' } }) });
    eq([r.ok, r.said, r2.ok, r2.said], [false, 'claude stop did not stop it: I stopped looking into it.', false, 'claude stop did not stop it: stopped 0a0b0c0d'],
      'an answer with a zero exit is not taken as a stop unless it is `stopped <id>` or `removed <id>` for this session');
  }
  {
    const s = setup();
    let waits = 0;
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [], waitMs: 500, pollMs: 100,
      wait: () => { waits++; return Promise.resolve(); }, run: s.run({ [s.exe]: { stop: stopped } }) });
    eq([r.ok, /record still says working/.test(r.said), waits], [false, true, 5],
      'a `stopped <id>` answer counts only once the session\'s record says it has ended');
  }
  {
    const s = setup({ state: 'done' });
    const r = await X.stopSession({ jobId: ID, home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [s.other], run: s.run({}) });
    const none = setup();
    const r2 = await X.stopSession({ jobId: ID, home: none.home, env, proc: none.proc, platform: 'darwin', programs: [none.script], run: none.run({}) });
    const r3 = await X.stopSession({ jobId: 'not-a-job', home: none.home, env, programs: [], run: none.run({}) });
    eq([r.said, s.calls.length, r2.ok, /`claude stop 6d5c4b3a` in a terminal stops it/.test(r2.said), none.calls.length, r3.ok],
      ['It has already ended.', 0, false, true, 0, false],
      'a session whose record says it has ended is not stopped again; with no program of Claude Code\'s own, none is run and the user is told the command to use');
  }

  /* stopWork: the id of an event, stopped the way its kind allows */
  {
    let w = { kind: 'task', taskId: 'b9' };
    const sent = [];
    const r = await X.stopWork('tu9', { find: (id) => (id === 'tu9' ? w : null), wait: noWait, request: async (subtype, fields) => { sent.push([subtype, fields]); w = null; } });
    const s = setup();
    const r2 = await X.stopWork(ID, { find: () => ({ kind: 'session', jobId: ID }), home: s.home, env, proc: s.proc, platform: 'linux', start: () => '777', programs: [], wait: noWait,
      run: s.run({ [s.exe]: { stop: stopped, then: 'stopped' } }) });
    const r3 = await X.stopWork('tu0', { find: () => null, request: async () => { bad('stopWork asked the program about an item it does not have'); } });
    eq([r, sent, r2, s.calls.map((c) => c[1]), r3], [{ ok: true, said: '' }, [['stop_task', { task_id: 'b9' }]], { ok: true, said: '' }, [['stop', ID]], { ok: false, said: 'It has already ended.' }],
      'stopWork stops a task with stop_task and a session with claude stop, and stops nothing for an item that has ended');
  }

  /* runFile: a program run without a shell */
  {
    const r = await X.runFile(process.execPath, ['-e', 'console.log("stopped 6d5c4b3a"); process.exit(0)'], { timeoutMs: 20000 });
    const missing = await X.runFile(path.join(tmp('missing'), 'claude'), ['stop', ID], { timeoutMs: 20000 });
    const slow = await X.runFile(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { timeoutMs: 300 });
    const quoted = await X.runFile(process.execPath, ['-e', 'console.log(process.argv[1])', '$(echo no) ; echo shell'], { timeoutMs: 20000 });
    eq([r.code, r.stdout.trim(), missing.code, !!missing.error, slow.code, /no answer/.test(slow.stderr), quoted.stdout.trim()],
      [0, 'stopped 6d5c4b3a', null, true, null, true, '$(echo no) ; echo shell'],
      'runFile gives the exit code and output, null for a program that cannot start or does not answer in time, and passes arguments to no shell');
  }
};
