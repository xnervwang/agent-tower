// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine on Windows, where a pid may name a later process: a `claude -p` worker a conversation started
 * is listed (left-running.js namedSnapshot(), by the session ids its Bash commands gave) and stopped (stop.js), and the
 * Supervisor panel's Stop the old process stops another process that has the conversation open (process-stop.js), once
 * a PowerShell answer read just before tells its process from a later one by its creation time (win-stop.js). The
 * PowerShell answers and taskkill are stand-ins; ids, pids and times are made up.
 */
const fs = require('fs');
const path = require('path');

const S = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
const W1 = '6f5e4d3c-2b1a-4f0e-9d8c-7b6a5f4e3d2c';
const W2 = '7a6f5e4d-3c2b-4a1f-8e9d-8c7b6a5f4e3d';
const SELF = 4242;

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const WS = require(path.join(C, 'win-stop.js'));
  const WP = require(path.join(C, 'winprocs.js'));
  const ST = require(path.join(C, 'stop.js'));
  const PS = require(path.join(C, 'process-stop.js'));
  const LR = require(path.join(C, 'left-running.js'));
  const T0 = Date.parse('2026-12-14T10:00:00.000Z');
  /* A Windows file time (100-nanosecond intervals since 1601) of a time in milliseconds since the epoch. */
  const fileTime = (ms) => String(BigInt(ms) * 10000n + 116444736000000000n);
  const ENDED = 'It has already ended.';
  const NOT_TOLD = 'Its process cannot be told from a later one with the same pid, so it is not stopped.';

  /* ── Reading the pid's process now, and telling it from a later one ── */
  {
    const scripts = [];
    const answer = (list) => async (script) => { scripts.push(script); return `${JSON.stringify({ ok: true, list })}\r\n`; };
    eq(await WS.readNow(601, { run: answer([{ p: 601, c: 'C:\\Users\\u\\.local\\bin\\claude.exe -p "check"', s: fileTime(T0 - 900) }]) }),
      { info: { args: 'C:\\Users\\u\\.local\\bin\\claude.exe -p "check"', created: String(T0 - 900) } },
      'a run of its own gives the command line and the creation time of the pid\'s process, in milliseconds since the epoch');
    eq([scripts.length, scripts[0].includes("-Filter 'ProcessId=601'")], [1, true], 'and it asks about that pid alone');
    eq(await WS.readNow(601, { run: answer([]) }), { info: null }, 'a pid PowerShell does not list has no process');
    const fail = (e) => async () => { throw e; };
    eq([(await WS.readNow(601, { run: fail(Object.assign(new Error('spawn C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe ENOENT'), { code: 'ENOENT' })) })).error,
      (await WS.readNow(601, { run: fail(new Error(`PowerShell did not answer within ${WP.TIMEOUT_MS} ms`)) })).error,
      (await WS.readNow(601, { run: fail(Object.assign(new Error('Command failed'), { code: 1 })) })).error,
      (await WS.readNow(601, { run: async () => 'Get-CimInstance : Access denied' })).error],
    ['could not be started', `did not answer within ${Math.round(WP.TIMEOUT_MS / 1000)} s`, 'failed', 'gave an answer that could not be read'],
    'without an answer it says why: PowerShell could not be started, did not answer in time, failed, or answered something else');

    const at = T0;
    eq([WS.isThatProcess({ created: String(at - 900) }, { startedAt: at }), WS.isThatProcess({ created: String(at + WS.START_SLACK_MS) }, { startedAt: at }),
      WS.isThatProcess({ created: String(at + WS.START_SLACK_MS + 1) }, { startedAt: at })], [true, true, false],
    'a process created before its record\'s startedAt, or within the slack after it, is the one; one created later has the pid since');
    eq([WS.isThatProcess({ created: String(at - 900) }, { startedAt: at, seen: String(at - 900) }), WS.isThatProcess({ created: String(at - 900) }, { startedAt: at, seen: String(at - 950) }),
      WS.isThatProcess({ created: '' }, { startedAt: at }), WS.isThatProcess({ created: String(at - 900) }, { startedAt: 0 })], [true, null, null, null],
    'a creation time read before must be the same, and without a creation time or a startedAt nothing can be told');
  }

  /* ── taskkill ── */
  {
    const calls = [];
    const exec = (result) => (file, args, opts, cb) => { calls.push([file, args, opts.windowsHide]); cb(...result); };
    eq([await WS.killTree(601, { env: { SystemRoot: 'D:\\Win' }, execFile: exec([null, 'SUCCESS: The process with PID 601 (child process of PID 77) has been terminated.\r\n', '']) }), calls[0]],
      [{ code: 0, text: 'SUCCESS: The process with PID 601 (child process of PID 77) has been terminated.' }, ['D:\\Win\\System32\\taskkill.exe', ['/PID', '601', '/T', '/F'], true]],
      'the system folder\'s taskkill ends the pid with the processes under it, forced, without a window');
    eq(await WS.killTree(601, { env: {}, execFile: exec([Object.assign(new Error('Command failed'), { code: 1 }), '', 'ERROR: The process with PID 601 could not be terminated.\r\nReason: Access is denied.\r\n']) }),
      { code: 1, text: 'ERROR: The process with PID 601 could not be terminated.' }, 'a taskkill that fails gives its exit code and its first line');
    eq(WS.taskkillOf({}), 'C:\\Windows\\System32\\taskkill.exe', 'without SystemRoot the usual system folder is used');
  }

  /* ── Stopping a worker ── */
  {
    const home = tmp('win-worker-home');
    const sessions = path.join(home, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    const rec = (fields) => fs.writeFileSync(path.join(sessions, '601.json'), JSON.stringify({ pid: 601, sessionId: W1, entrypoint: 'sdk-cli', kind: 'interactive', startedAt: T0, ...fields }));
    rec({});
    const w = { kind: 'worker', pid: 601, start: String(T0 - 900), sessionId: W1, procStart: '', home };
    let alive = true;
    const reads = [], kills = [], forgot = [], logged = [];
    const win = (answer, { after = () => { alive = false; }, killed = { code: 0, text: '' } } = {}) => ({
      alive: () => alive,
      read: async (pid) => { reads.push(pid); return typeof answer === 'function' ? answer(reads.length) : answer; },
      kill: async (pid) => { kills.push(pid); after(); return killed; },
      table: { forget: (pid) => forgot.push(pid) },
    });
    const run = (answer, more) => ST.stopProcess(w, { platform: 'win32', self: SELF, wait: async () => {}, kill: () => { throw new Error('not a signal on Windows'); },
      log: (l) => logged.push(l), win: win(answer, more) });
    const reset = () => { alive = true; reads.length = 0; kills.length = 0; forgot.length = 0; logged.length = 0; };
    const now = { info: { args: 'C:\\Users\\u\\.local\\bin\\claude.exe -p "check"', created: String(T0 - 900) } };

    eq([await run(now), reads, kills, forgot], [{ ok: true, said: '' }, [601], [601], [601]],
      'a worker whose pid has the process created as the listing read it, before its record\'s startedAt, is ended with taskkill and counts as stopped once gone');
    eq(logged, ['ending process 601 and the processes under it: C:\\Users\\u\\.local\\bin\\claude.exe -p "check"'], 'the log names the process and its command line');
    reset();
    eq([await run({ info: { args: 'notepad.exe', created: String(T0 + 45000) } }), kills], [{ ok: false, said: ENDED }, []],
      'a pid whose process was created after the record\'s startedAt has a later process, which is not stopped');
    reset();
    eq([await run({ info: { args: 'claude.exe -p "check"', created: String(T0 - 950) } }), kills], [{ ok: false, said: NOT_TOLD }, []],
      'one created at another time than the listing read is not stopped either');
    reset();
    eq([await run({ info: null }), kills], [{ ok: false, said: ENDED }, []], 'a pid with no process now: the worker has ended');
    reset();
    eq([await run({ error: 'could not be started' }), kills], [{ ok: false, said: 'It is not stopped: PowerShell, which tells which process has its pid now, could not be started.' }, []],
      'without PowerShell\'s answer nothing is stopped, and the reason is said');
    reset();
    eq([await run({ error: `did not answer within ${Math.round(WP.TIMEOUT_MS / 1000)} s` }), kills],
      [{ ok: false, said: `It is not stopped: PowerShell, which tells which process has its pid now, did not answer within ${Math.round(WP.TIMEOUT_MS / 1000)} s.` }, []],
      'nor when it does not answer in time');
    reset();
    eq([await run((n) => (n === 1 ? now : { info: { args: 'other.exe', created: String(T0 + 9000) } }), { after: () => {} }), kills], [{ ok: true, said: '' }, [601]],
      'a pid that runs again after taskkill, with a process created since, counts as stopped');
    reset();
    eq([await run(now, { after: () => {}, killed: { code: 1, text: 'ERROR: The process with PID 601 could not be terminated.' } }), kills],
      [{ ok: false, said: 'taskkill could not end it: ERROR: The process with PID 601 could not be terminated.' }, [601]], 'a taskkill that fails says why, and the worker still runs');
    reset();
    eq((await run(now, { after: () => {} })).said, 'taskkill ended it, but it still runs.', 'one that taskkill reports ended and that still runs is not counted as stopped');

    reset();
    eq([await ST.stopProcess({ ...w, start: '' }, { platform: 'win32', self: SELF, wait: async () => {}, win: win(now) }), kills], [{ ok: true, said: '' }, [601]],
      'a worker listed before PowerShell answered is told by its record\'s startedAt alone');
    reset();
    rec({ startedAt: undefined });
    eq([await run(now), reads], [{ ok: false, said: NOT_TOLD }, []], 'a record without startedAt tells nothing, and PowerShell is not asked');
    reset();
    rec({ sessionId: W2 });
    eq([await run(now), reads], [{ ok: false, said: ENDED }, []], 'a record that names another session now: the worker has ended');
    reset();
    rec({ pidDomain: 'linux:00112233445566778899aabbccddeeff:pid:[4026531836]' });
    eq((await run(now)).said, 'Its session record now names a process of another machine that shares this home folder, so it is not stopped.', 'another machine\'s record is not stopped from here');
    reset();
    rec({});
    alive = false;
    eq([await run(now), reads], [{ ok: false, said: ENDED }, []], 'a pid that runs nothing has ended');
    reset();
    fs.writeFileSync(path.join(sessions, `${SELF}.json`), JSON.stringify({ pid: SELF, sessionId: W1, entrypoint: 'sdk-cli', startedAt: T0 }));
    eq([await ST.stopProcess({ ...w, pid: SELF }, { platform: 'win32', self: SELF, wait: async () => {}, win: win(now) }), kills],
      [{ ok: false, said: 'That is this extension\'s own process; it is not stopped.' }, []], 'this extension\'s own process is never stopped');
  }

  /* ── Listing a worker, and stopping what the listing gave ── */
  {
    const home = tmp('win-list-home');
    const sessions = path.join(home, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(path.join(sessions, '701.json'), JSON.stringify({ pid: 701, sessionId: W1, entrypoint: 'sdk-cli', kind: 'interactive', status: 'busy', startedAt: T0, name: 'log reader' }));
    fs.writeFileSync(path.join(sessions, '702.json'), JSON.stringify({ pid: 702, sessionId: W2, entrypoint: 'sdk-cli', kind: 'interactive', status: 'busy', startedAt: T0 }));
    const infos = { 701: { args: 'C:\\Users\\u\\.local\\bin\\claude.exe -p "read the logs"', created: String(T0 - 700) }, 702: { args: 'claude.exe -p "x"', created: String(T0 - 600) } };
    const asked = [];
    const table = { fetch: async (pids) => { asked.push(...pids); return true; }, peek: (pid) => (pid in infos ? infos[pid] : undefined), forget: () => {} };
    let clock = T0 + 5000;
    const now = () => clock;
    const tr = LR.createTracker({ sessionId: S, home: () => home, now, platform: 'win32',
      scanNamed: (h, ids, launcher) => LR.namedSnapshot({ home: h, ids, launcher, platform: 'win32', alive: () => true, table, now }) });
    tr.named([W1]);
    clock += LR.SOON_MS;
    tr.check();
    await tr.settled();
    const evs = tr.check();
    eq([evs.map((e) => [e.kind, e.id, e.pid, e.title, e.command]), asked], [[['worker', `worker:${W1}`, 701, 'log reader', 'C:\\Users\\u\\.local\\bin\\claude.exe -p "read the logs"']], [701]],
      'Windows: a worker whose session id a Bash command gave is listed, with the command line PowerShell read; one whose id was never given is not looked for');
    const what = tr.stoppable(`worker:${W1}`);
    eq(what, { kind: 'worker', pid: 701, start: String(T0 - 700), sessionId: W1, procStart: '', home }, 'what stopping it needs has the creation time the listing read');
    const kills = [];
    let alive = true;
    const r = await ST.stopProcess(what, { platform: 'win32', self: SELF, wait: async () => {},
      win: { alive: () => alive, read: async (pid) => ({ info: infos[pid] }), kill: async (pid) => { kills.push(pid); alive = false; return { code: 0, text: '' }; }, table } });
    eq([r, kills], [{ ok: true, said: '' }, [701]], 'and Stop on its card ends it');
  }

  /* ── The Supervisor panel's Stop the old process ── */
  {
    const home = tmp('win-proc-home');
    const sessions = path.join(home, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    const rec = (fields) => fs.writeFileSync(path.join(sessions, '801.json'), JSON.stringify({ pid: 801, sessionId: S, entrypoint: 'cli', kind: 'interactive', startedAt: T0, ...fields }));
    rec({});
    let alive = true;
    const kills = [];
    const deps = (answer) => ({ homes: [{ dir: home }], conversations: [], platform: 'win32', self: SELF, alive: () => alive, wait: async () => {},
      kill: () => { throw new Error('not a signal on Windows'); },
      win: { read: async () => answer, kill: async (pid) => { kills.push(pid); alive = false; return { code: 0, text: '' }; }, table: { forget: () => {} } } });
    eq([await PS.stopProcess(S, { pid: 801, startedAt: T0 }, deps({ info: { args: 'claude.exe --resume x', created: String(T0 - 1200) } })), kills],
      [{ stopped: true, work: [] }, [801]], 'Windows: a process whose record names the conversation and whose creation time comes before the record\'s startedAt is ended with its tree');
    alive = true; kills.length = 0;
    eq([await PS.stopProcess(S, { pid: 801, startedAt: T0 }, deps({ info: { args: 'notepad.exe', created: String(T0 + 30000) } })), kills],
      [{ stopped: false, reason: ENDED, work: [] }, []], 'one created later has the pid since, and is not stopped');
    eq((await PS.stopProcess(S, { pid: 801, startedAt: T0 }, deps({ error: 'could not be started' }))).reason,
      'It is not stopped: PowerShell, which tells which process has its pid now, could not be started.', 'without PowerShell\'s answer nothing is stopped, and the reason is given');
    rec({ kind: 'bg' });
    eq((await PS.stopProcess(S, { pid: 801, startedAt: T0 }, deps({ info: { args: 'claude.exe', created: String(T0 - 1200) } }))).reason,
      'It is a claude --bg session or a daemon\'s process, which Claude Code\'s daemon starts again; it is not stopped from here.', 'a claude --bg session is still not stopped from here');
    rec({});
    eq((await PS.stopProcess(S, { pid: 801, startedAt: T0 + 1 }, deps({ info: { args: 'claude.exe', created: String(T0 - 1200) } }))).reason, ENDED,
      'a row whose startedAt is not the record\'s is a process that has ended');
  }
};
