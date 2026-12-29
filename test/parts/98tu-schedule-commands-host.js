// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the scheduled commands (src/agent-host/schedule-commands.js), with a stand-in for the keeper's
 * process (the checks write the files a keeper would) and a clock they move: the outcome a result gives, a program not
 * found told by the shell's exit code on each system; the shell of each system; the command's environment from the
 * window that has its folder open, else the login shell's read once, a failure read again, else on Windows the
 * registry's, without the processes' own variables and with the run's; a folder that is gone, moved, untrusted or a
 * network path on Windows; the keeper started with what to run on its standard input and owner.json filled in; the
 * result read with the tail of the log; a keeper gone with no result, and what it left stopped only where it can be
 * told to be the run's; a run another host took on; a keeper that stopped answering; a run an earlier host left taken
 * on in each of the ways it can be found; a stop asked for; the claims of removed tasks cleared once their keeper is
 * gone.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

module.exports = async ({ eq, tmp }) => {
  const C = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'schedule-commands.js'));
  const { createStore, writeJson, readJson } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'store.js'));
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  /* Until run() of `s` has started its keeper: it reads the files the command names first (src/schedules/file-hash.js),
     whose reads end as the file system answers, not in a number of turns; at most 10 seconds. */
  const started = async (s) => { const end = Date.now() + 10e3; while (!s.spawned.length && Date.now() < end) await new Promise((r) => setImmediate(r)); await flush(); };
  function fakeClock(start = 1e12) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; }, clearTimeout: (id) => { timers.delete(id); } },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          await flush();
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at); timers.delete(next[0]); next[1].fn();
        }
        t = end; await flush();
      },
    };
  }

  /* ── The outcome a result gives ── */
  const o = (r, platform = 'linux') => { const x = C.outcomeOf(r, { platform, timeoutMinutes: 30 }); return `${x.outcome} ${x.reason || ''}`.trim(); };
  eq([o({ exitCode: 0 }), o({ exitCode: 2 }), o({ exitCode: 127 }), o({ exitCode: 126 }), o({ exitCode: 9009 }, 'win32'), o({ exitCode: 127 }, 'win32'), o({ exitCode: 137 })],
    ['done', 'failed exit: code 2', 'failed not-found: exit code 127', 'failed not-found: exit code 126', 'failed not-found: exit code 9009', 'failed exit: code 127',
      'failed exit: code 137, which may mean it was ended by a signal'], 'exit codes, a program not found as each system\'s shell says it');
  eq([o({ signal: 'SIGSEGV' }), o({ timedOut: true, signal: 'SIGTERM' }), o({ stopped: 'delete', signal: 'SIGTERM' }), o({ startError: 'spawn /bin/sh ENOENT' }), o({ exitCode: null })],
    ['failed signal: SIGSEGV', 'timeout timeout: the command ran longer than 30 minutes and was stopped', 'failed stopped: the task was deleted', 'failed cannot-start: spawn /bin/sh ENOENT',
      'unknown keeper-gone: the command\'s end was not recorded'], 'a signal, the time limit, a stop, a command that could not start');
  eq([C.shellOf('ls -la', { platform: 'linux' }), C.shellOf('dir & echo x', { platform: 'win32', env: { SystemRoot: 'C:\\Windows', ComSpec: 'C:\\evil.exe' } })],
    [{ file: '/bin/sh', args: ['-c', 'ls -la'], verbatim: false }, { file: 'C:\\Windows\\System32\\cmd.exe', args: ['/d', '/s', '/c', '"dir & echo x"'], verbatim: true }],
    'the shells: /bin/sh, and the system folder\'s cmd.exe whatever ComSpec says, the command as given');
  eq(C.finishEnv({ PATH: '/bin', ELECTRON_RUN_AS_NODE: '1', VSCODE_PID: '3', VSCODE_RESOLVING_ENVIRONMENT: '1', HOME: '/h' }, { AGENT_TOWER_RUN_ID: 'r' }, 'linux'),
    { PATH: '/bin', HOME: '/h', AGENT_TOWER_RUN_ID: 'r' }, 'the processes\' own variables go, the run\'s are added');
  eq(C.finishEnv({ Path: 'C:\\a', PATH: 'C:\\b', TEMP: 'x' }, { temp: 'y' }, 'win32'), { PATH: 'C:\\b', temp: 'y' }, 'on Windows each name once, whatever its case');

  /* A store with a task's claim, and the commands over it. */
  function setup(over = {}) {
    const clock = over.clock || fakeClock();
    const base = tmp('cmd-host');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    const work = over.cwd || tmp('cmd-work');
    const task = Object.assign({ id: 'c0c0c0c0c0c0', kind: 'command', number: 4, name: 'Check', target: { kind: 'none' }, command: { line: 'echo hi', cwd: work, timeoutMinutes: 30, origin: 'user' },
      trust: { trusted: true, realPath: fs.realpathSync(work), at: 1 } }, over.task || {});
    store.putTask(task);
    const runId = `${task.id}-1000`;
    const owner = { pid: 4242, procStart: 's4242', machine: 'm', runId, at: clock.now(), heartbeatAt: clock.now() };
    store.claim(task.id, owner);
    fs.mkdirSync(store.paths.runsOf(task.id), { recursive: true });
    const spawned = [];
    const calls = { kill: [], killGroup: [], login: 0, registry: 0 };
    const live = new Set(over.live || []);
    const cmds = C.createCommands({ store, d: { base, run: path.join(base, 'run') }, platform: over.platform || 'linux', now: clock.now, timers: clock.timers, pid: 4242,
      procStart: (p) => `s${p}`, alive: over.alive || ((p, s) => live.has(p) && (s === null || s === `s${p}`)), keeperScript: '/k/command-run.js', node: '/node',
      spawn: (cmd, args, opts) => { const c = new EventEmitter(); c.pid = 5000 + spawned.length; c.stdin = new PassThrough(); let text = ''; c.stdin.on('data', (b) => { text += b; }); c.unref = () => {};
        spawned.push({ cmd, args, opts, spec: () => JSON.parse(text), pid: c.pid }); live.add(c.pid); return c; },
      api: over.api || { windowEnvFor: () => null },
      loginEnv: over.loginEnv || (async () => { calls.login++; return { ok: true, env: { PATH: '/usr/bin', HOME: '/home/u', ELECTRON_RUN_AS_NODE: '1' } }; }),
      registryEnv: over.registryEnv || (async () => { calls.registry++; return { ok: true, env: { Path: 'C:\\Windows' } }; }), codePages: async () => ({ oem: 437, acp: 1252 }),
      trustOf: over.trustOf || (() => ({ state: 'trusted' })), realpath: over.realpath || ((p) => fs.realpathSync(p)),
      killGroup: (g, sig) => { calls.killGroup.push([g, sig]); return true; }, groupAlive: over.groupAlive || (() => false), kill: (p, sig) => { calls.kill.push([p, sig]); live.delete(p); return true; },
      pollMs: 1000, checkMs: 5000, stuckMs: 180000, startGraceMs: 30000, beatFreshMs: 90000 });
    const dir = store.paths.runningOf(task.id);
    const result = (r) => writeJson(path.join(dir, `result-${runId}.json`), Object.assign({ format: 1, runId, nonce: readJson(path.join(dir, 'owner.json')).nonce }, r));
    return { clock, base, store, task, runId, owner, spawned, calls, live, cmds, dir, work, result, run: { runId, slot: 1000, n: 1, catchUp: false, owner } };
  }

  /* ── The environment ── */
  {
    const s = setup({ api: { windowEnvFor: (cwd) => ({ env: { PATH: '/win/bin', VSCODE_PID: '1' }, folder: path.dirname(cwd) }) } });
    const e = await s.cmds.envFor(s.task, s.run, '/l.log');
    eq([e.source, e.env.PATH, e.env.VSCODE_PID, e.env.AGENT_TOWER_TASK_ID, e.env.AGENT_TOWER_TASK_NUMBER, e.env.AGENT_TOWER_RUN_ID, e.env.AGENT_TOWER_SLOT, e.env.AGENT_TOWER_CATCH_UP, e.env.AGENT_TOWER_LOG, s.calls.login],
      [`window: ${path.dirname(s.work)}`, '/win/bin', undefined, s.task.id, '4', s.runId, new Date(1000).toISOString(), '0', '/l.log', 0], 'a window with the folder open gives its environment, and the run\'s variables are added');
  }
  {
    const s = setup();
    const e1 = await s.cmds.envFor(s.task, s.run, '/l.log');
    await s.cmds.envFor(s.task, s.run, '/l.log');
    eq([e1.source, e1.env.PATH, e1.env.ELECTRON_RUN_AS_NODE, s.calls.login], ['login-shell', '/usr/bin', undefined, 1], 'with no window, the login shell\'s, read once');
  }
  {
    let n = 0;
    const s = setup({ loginEnv: async () => { n++; return n === 1 ? { ok: false, reason: 'timeout', detail: 'slow' } : { ok: true, env: { PATH: '/p' } }; } });
    const e1 = await s.cmds.envFor(s.task, s.run, '');
    const e2 = await s.cmds.envFor(s.task, s.run, '');
    eq([e1.error, e2.source, n], ['env-failed: timeout: slow', 'login-shell', 2], 'a read that failed is not kept: the next run reads again; the run says why, once');
  }
  {
    const s = setup({ platform: 'win32' });
    const e = await s.cmds.envFor(s.task, s.run, '');
    eq([e.source, e.env.Path, s.calls.login, s.calls.registry], ['registry', 'C:\\Windows', 0, 1], 'on Windows, the registry\'s');
    const bad = setup({ platform: 'win32', registryEnv: async () => ({ ok: false, detail: 'reg.exe was not found' }) });
    eq((await bad.cmds.envFor(bad.task, bad.run, '')).error, 'registry-failed: reg.exe was not found', 'on Windows a registry that cannot be read is said as such');
  }

  /* ── The folder ── */
  {
    const s = setup({ task: { command: { line: 'x', cwd: '/no/such/folder/here', timeoutMinutes: 30 } } });
    eq((await s.cmds.run(s.task, s.run)).reason.split(':')[0], 'folder-changed', 'a folder that is not there');
    const s2 = setup({ task: { trust: { trusted: true, realPath: '/elsewhere', at: 1 } } });
    eq((await s2.cmds.run(s2.task, s2.run)).reason.split(':')[0], 'folder-changed', 'a folder that is another now');
    const s3 = setup({ trustOf: () => ({ state: 'untrusted', realPath: '/w' }) });
    eq((await s3.cmds.run(s3.task, s3.run)).reason.split(':')[0], 'untrusted', 'a folder not trusted');
    const s4 = setup({ platform: 'win32', task: { command: { line: 'dir', cwd: '\\\\server\\share', timeoutMinutes: 30 } } });
    eq((await s4.cmds.run(s4.task, s4.run)).reason.split(':')[0], 'cannot-start', 'a network path on Windows');
    const s5 = setup({ loginEnv: async () => ({ ok: false, reason: 'exit', detail: 'code 1' }) });
    eq((await s5.cmds.run(s5.task, s5.run)).reason.split(':')[0], 'env-failed', 'an environment that cannot be read');
    eq(s5.spawned.length, 0, 'and nothing starts then');
  }

  /* ── A run ── */
  {
    const s = setup();
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    const sp = s.spawned[0];
    const spec = sp.spec();
    const own = readJson(path.join(s.dir, 'owner.json'));
    eq([sp.cmd, sp.args, sp.opts.detached, sp.opts.stdio, sp.opts.windowsHide], ['/node', ['/k/command-run.js', s.dir], true, ['pipe', 'ignore', 'ignore'], true], 'the keeper starts detached, told what to run on its standard input');
    eq([spec.runId, spec.file, spec.args, spec.cwd, spec.timeoutMs, spec.env.AGENT_TOWER_RUN_ID, spec.log, typeof spec.nonce], [s.runId, '/bin/sh', ['-c', 'echo hi'], s.work, 30 * 60e3, s.runId,
      path.join(s.store.paths.runsOf(s.task.id), '1000-1.log'), 'string'], 'what to run: the shell, the folder, the time limit, the environment and the log');
    eq([own.kind, own.nonce === spec.nonce, own.gen, own.keeperPid, own.keeperStart, own.env, s.cmds.watched()], ['command', true, 1, sp.pid, `s${sp.pid}`, 'login-shell', [s.task.id]], 'owner.json says whose run it is, and which keeper');
    fs.writeFileSync(spec.log, 'one\ntwo\n\x1b[31mthree\x1b[0m\n');
    s.result({ exitCode: 0, bytes: 20, activeMs: 1234, truncated: false, leftBehind: false, tailB64: '' });
    await s.clock.advance(1000);
    const r = await p;
    eq([r.outcome, r.reason, r.summary, r.command.tail, r.command.exitCode, r.command.activeMs, r.command.news, r.command.env, r.command.log, s.cmds.watched()],
      ['done', null, 'one\ntwo\nthree', 'one\ntwo\nthree\n', 0, 1234, true, 'login-shell', spec.log, []], 'the result is read with the tail of the log');
  }
  {
    const s = setup({ groupAlive: () => true });
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    const sp = s.spawned[0];
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, pid: sp.pid, procStart: `s${sp.pid}`, childPid: 7000, pgid: 7000, childStart: 's7000' });
    s.live.delete(sp.pid);
    s.live.add(7000);
    await s.clock.advance(11000);
    const r = await p;
    eq([r.outcome, r.reason.split(':')[0], s.calls.killGroup], ['unknown', 'keeper-gone', [[7000, 'SIGKILL']]], 'a keeper gone with no result ends the run as not known, and its group is stopped');
  }
  {
    const s = setup({ groupAlive: () => true, alive: (p, st) => (p === 7000 ? st === null || st === 'someone-else' : false) });
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, pid: s.spawned[0].pid, childPid: 7000, pgid: 7000, childStart: 's7000' });
    await s.clock.advance(11000);
    await p;
    eq(s.calls.killGroup, [], 'a group whose leader is another process now is not stopped');
  }
  {
    const s = setup({ groupAlive: () => true, alive: () => false });
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, pid: s.spawned[0].pid, childPid: 7000, pgid: 7000, childStart: 's7000' });
    await s.clock.advance(11000);
    await p;
    eq(s.calls.killGroup, [[7000, 'SIGKILL']], 'a group with no leader left and processes still in it is the run\'s, and is stopped');
  }
  {
    const s = setup({ platform: 'win32', alive: () => false, task: { command: { line: 'dir', cwd: tmp('cmd-win'), timeoutMinutes: 30 } } });
    s.task.trust = { trusted: true, realPath: s.task.command.cwd, at: 1 };
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, pid: s.spawned[0].pid, childPid: 7000 });
    await s.clock.advance(11000);
    const r = await p;
    eq([r.outcome, s.calls.killGroup, s.calls.kill, r.command.left], ['unknown', [], [], 'processes the command started may still be running'], 'on Windows nothing is stopped by a pid read from a file; it says what may be left');
  }
  {
    const s = setup();
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    const own = readJson(path.join(s.dir, 'owner.json'));
    writeJson(path.join(s.dir, 'owner.json'), Object.assign({}, own, { pid: 999, gen: 2 }));
    await s.clock.advance(6000);
    eq(await p, { lost: true }, 'a run another host took on is left to it');
  }
  {
    const s = setup();
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    const sp = s.spawned[0];
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, pid: sp.pid, procStart: `s${sp.pid}` });
    writeJson(path.join(s.dir, 'beat.json'), { runId: s.runId, at: s.clock.now(), activeMs: 5, bytes: 3 });
    await s.clock.advance(186000);
    const r = await p;
    eq([r.outcome, /stopped answering/.test(r.reason), s.calls.kill], ['timeout', true, [[sp.pid, 'SIGKILL']]], 'a keeper whose heartbeat has not moved for three minutes of watching is stopped, as a timeout');
  }

  /* ── A run an earlier host left ── */
  const earlier = (s, more = {}) => {
    const o2 = Object.assign({}, s.owner, { pid: 1111, procStart: 's1111', kind: 'command', nonce: 'nn', gen: 1, log: path.join(s.store.paths.runsOf(s.task.id), '1000-1.log'), env: 'login-shell', keeperPid: 6000, keeperStart: 's6000' }, more);
    writeJson(path.join(s.dir, 'owner.json'), o2);
    return o2;
  };
  {
    const s = setup();
    const o2 = earlier(s);
    writeJson(path.join(s.dir, `result-${s.runId}.json`), { format: 1, runId: s.runId, nonce: 'nn', exitCode: 3 });
    const mine = {};
    const r = await s.cmds.adopt(s.task, o2, mine);
    eq([r.outcome, r.reason, readJson(path.join(s.dir, 'owner.json')).pid, readJson(path.join(s.dir, 'owner.json')).gen], ['failed', 'exit: code 3', 4242, 2], 'a result left there is read, the claim taken as this host\'s with its gen one more');
  }
  {
    const s = setup({ live: [6000] });
    const o2 = earlier(s);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, nonce: 'nn', pid: 6000, procStart: 's6000' });
    const mine = {};
    const p = s.cmds.adopt(s.task, o2, mine);
    await flush();
    eq([s.cmds.watched(), mine.pid, mine.gen], [[s.task.id], 4242, 2], 'a keeper still running is taken on and watched');
    writeJson(path.join(s.dir, `result-${s.runId}.json`), { format: 1, runId: s.runId, nonce: 'nn', exitCode: 0 });
    await s.clock.advance(1000);
    eq((await p).outcome, 'done', 'and its result read once it comes');
  }
  {
    const s = setup();
    const o2 = earlier(s);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, nonce: 'nn', pid: 6000, procStart: 's6000' });
    writeJson(path.join(s.dir, 'beat.json'), { runId: s.runId, at: s.clock.now() - 10 * 60e3 });
    const r = await s.cmds.adopt(s.task, o2, {});
    eq([r.outcome, r.reason.split(':')[0]], ['unknown', 'keeper-gone'], 'a keeper gone with no result: not known (as after the machine restarted)');
  }
  {
    const s = setup({ live: [6000] });
    const o2 = earlier(s);
    const p = s.cmds.adopt(s.task, o2, {});
    await s.clock.advance(31000);
    const r = await p;
    eq([r.outcome, r.reason.split(':')[0], s.calls.kill], ['skipped', 'host-stopped', [[6000, 'SIGKILL']]], 'no keeper.json after the grace: the command never started, and a keeper still there is stopped');
  }
  {
    const s = setup();
    const o2 = earlier(s);
    const p = s.cmds.adopt(s.task, o2, {});
    await s.clock.advance(4000);
    writeJson(path.join(s.dir, 'keeper.json'), { format: 1, runId: s.runId, nonce: 'nn', pid: 6000, procStart: 's6000' });
    writeJson(path.join(s.dir, 'beat.json'), { runId: s.runId, at: s.clock.now() });
    writeJson(path.join(s.dir, `result-${s.runId}.json`), { format: 1, runId: s.runId, nonce: 'nn', exitCode: 0 });
    await s.clock.advance(31000);
    eq((await p).outcome, 'done', 'a keeper.json that comes within the grace is followed');
  }
  {
    const s = setup();
    const o2 = earlier(s, { keeperPid: 0 });
    eq((await s.cmds.adopt(s.task, o2, {})).reason.split(':')[0], 'host-stopped', 'a claim whose keeper was never started: the command never started');
  }

  /* ── Stopping, and the claims of removed tasks ── */
  {
    const s = setup();
    const p = s.cmds.run(s.task, s.run);
    await started(s);
    eq([s.cmds.stop(s.task.id, 'stop-run'), readJson(path.join(s.dir, 'stop.json')).reason, s.cmds.stop(s.task.id, 'explode'), s.cmds.stop('ffffffffffff', 'delete')], [s.runId, 'stop-run', '', ''],
      'a stop is written for the run watched, for a reason it knows');
    s.result({ stopped: 'stop-run' });
    await s.clock.advance(1000);
    eq((await p).reason, 'stopped: you stopped it', 'and its result says so');
  }
  {
    const s = setup();
    const gone = path.join(s.store.tasks, 'ddddddddddd1.running');
    const kept = path.join(s.store.tasks, 'ddddddddddd2.running');
    for (const [dir, pid] of [[gone, 8001], [kept, 8002]]) { fs.mkdirSync(dir); writeJson(path.join(dir, 'deleted.json'), { at: 1 }); writeJson(path.join(dir, 'keeper.json'), { pid, procStart: `s${pid}` }); }
    s.live.add(8002);
    s.cmds.sweep();
    eq([fs.existsSync(gone), fs.existsSync(kept), fs.existsSync(s.dir)], [false, true, true], 'a removed task\'s claim goes once its keeper is gone, not before; a task\'s own claim stays');
  }
};
