// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine where processes and settings are not read as on Linux, checked on any system: the command
 * lines of Windows processes from a PowerShell run (src/engines/claude/winprocs.js) for the processes an earlier window
 * left (processes.js); the managed settings of macOS's configuration profile and of Windows's registry (managed.js) for
 * the sign-in row (account.js) and the transcript retention (retention.js); and the records of a home folder that
 * several machines share (machine.js, processes.js). PowerShell, plutil and reg.exe are stood in for by functions that
 * answer as those programs do; the ids, pids, machine ids and paths are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = 'fa4efa4e-0000-4000-8000-000000000011';
const OTHER = 'a1d4e7f0-2b3c-4d5e-8f9a-0b1c2d3e4f5a';
const HERE = 'linux:0123456789abcdef0123456789abcdef:pid:[4026531836]';
const THERE = 'linux:fedcba9876543210fedcba9876543210:pid:[4026531836]';
/* A time as the Windows file time PowerShell prints for it. */
const ft = (ms) => String(BigInt(ms) * 10000n + 116444736000000000n);
const answer = (list) => JSON.stringify({ ok: true, list });
const regOut = (value, type = 'REG_SZ', hive = 'HKEY_LOCAL_MACHINE') => `\r\n${hive}\\SOFTWARE\\Policies\\ClaudeCode\r\n    Settings    ${type}    ${value}\r\n\r\n`;
const REG_MISSING = { code: 1, stdout: '', stderr: 'ERROR: The system was unable to find the specified registry key or value.\r\n', timedOut: false };
const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); return file; };

async function windowsPart({ eq, tmp, root, wait }) {
  const W = require(path.join(root, 'src', 'engines', 'claude', 'winprocs.js'));
  const P = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const at = Date.UTC(2026, 11, 13, 21, 25, 44, 123);
  const line = `"C:\\Users\\Ann Lee\\.local\\bin\\claude.exe" -p --output-format stream-json --resume ${SID}`;

  eq([...W.parseAnswer(answer([{ p: 4100, c: line, s: ft(at) }, { p: 4200, c: '', s: '' }])).entries()],
    [[4100, { args: line, created: String(at) }], [4200, { args: '', created: '' }]],
    'a PowerShell run gives each process\'s command line, and its creation time as milliseconds since the epoch');
  const one = W.parseAnswer('\uFEFFWARNING: noise\r\n' + JSON.stringify({ ok: true, list: { p: 7, c: 'claude', s: ft(at) } }) + '\r\n');
  eq([one && one.get(7).args, W.parseAnswer(answer([])).size, W.parseAnswer(JSON.stringify({ ok: false, error: 'Access denied' })), W.parseAnswer(''),
    W.parseAnswer('Get-CimInstance : Invalid class')], ['claude', 0, null, null, null],
  'one process given as an object, none at all; and a run that failed, or printed no answer, gives nothing');
  const script = W.scriptFor([4100, 4200]);
  eq([script.includes("-Filter 'ProcessId=4100 OR ProcessId=4200'"), script.includes('Win32_Process'), script.includes('UTF8Encoding')], [true, true, true],
    'the script asks Win32_Process about those pids only, and prints UTF-8');

  {
    let now = 1000;
    const runs = [];
    let reply = answer([{ p: 4100, c: line, s: ft(at) }]);
    const t = W.createWindowsTable({ now: () => now, run: async (s) => { runs.push(s); if (reply instanceof Error) throw reply; return reply; } });
    const before = t.peek(4100);
    const got = await t.fetch([4100, 4300]);
    eq([before, got, (t.peek(4100) || {}).args, t.peek(4300), runs.length], [undefined, true, line, null, 1],
      'the table knows nothing before it asks; one run answers for every pid asked about, and a pid not in the answer does not run');
    await t.fetch([4100]);
    eq(runs.length, 1, 'a fresh answer is used without running PowerShell again');
    now += W.FRESH_MS;
    eq(t.peek(4100), undefined, 'an old answer is not used');
    reply = new Error('PowerShell did not answer within 10000 ms');
    eq([await t.fetch([4100]), runs.length], [false, 2], 'a run that fails tells nothing');
    eq([await t.fetch([4100]), runs.length], [false, 2], 'and no run starts for a while after it');
    now += W.RETRY_MS;
    reply = answer([]);
    eq([await t.fetch([4100]), runs.length, t.peek(4100)], [true, 3, null], 'after that while it runs again');
  }
  {
    const releases = [];
    const runs = [];
    const t = W.createWindowsTable({ run: (s) => { runs.push(s); return new Promise((r) => { releases.push(() => r(answer([{ p: 9, c: 'x', s: '' }]))); }); } });
    const a = t.fetch([9]), b = t.fetch([9]);
    await wait(10);
    for (const release of releases) release();
    eq([await a, await b, runs.length], [true, true, 1], 'two calls at once share one run');
  }
  {
    let killed = false, file = '', args = [], opts = {}, err = null;
    const t0 = Date.now();
    try {
      await W.runPowerShell('Get-Date', { timeoutMs: 50, env: { SystemRoot: 'C:\\Windows' },
        execFile: (f, a, o) => { file = f; args = a; opts = o; return { kill: () => { killed = true; } }; } });
    } catch (e) { err = e; }
    eq([!!err && /did not answer/.test(err.message), killed, Date.now() - t0 < 5000, file, args.includes('-EncodedCommand'),
      Buffer.from(args[args.length - 1] || '', 'base64').toString('utf16le'), opts.windowsHide, opts.timeout],
    [true, true, true, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', true, 'Get-Date', true, 50],
    'a PowerShell run that does not answer in time is ended and counts as failed; it is the system folder\'s PowerShell, given the script encoded, with no window');
  }

  /* processes.js on Windows: the extension host that started the processes has exited (an earlier window) */
  const gone = 2 ** 22 + 11;
  const setup = (name, { reply, running = [5100, 5200] } = {}) => {
    const store = tmp(name);
    const runs = [];
    const live = new Set(running);
    const table = W.createWindowsTable({ run: async (s) => { runs.push(s); const r = typeof reply === 'function' ? reply() : reply; if (r instanceof Error) throw r; return r; } });
    const opts = { dir: store, alive: (p) => p === process.pid || live.has(p), start: () => '', platform: 'win32', table, domain: HERE, sleep: () => wait(5), pollMs: 5, settleMs: 3000 };
    P.createProcesses({ ...opts, host: gone }).started(5100, SID);
    P.createProcesses({ ...opts, host: gone }).started(5200, OTHER);
    return { procs: P.createProcesses({ ...opts, host: process.pid }), runs, live, opts };
  };
  {
    const { procs, runs } = setup('win-left', { reply: answer([{ p: 5100, c: line, s: ft(at) }]) });
    const first = procs.left(SID);
    const ran = runs.length;
    await wait(20);
    eq([first, ran, runs.length, procs.left(SID), runs.length, (runs[0] || '').includes('ProcessId=5100') && !(runs[0] || '').includes('5200')], [[], 0, 1, [5100], 1, true],
      'on Windows left() gives what the last PowerShell run said: nothing before a run has answered, which it starts in the background for that conversation\'s processes only, and the process an earlier window left once one has');
  }
  {
    const { procs, runs } = setup('win-look', { reply: answer([{ p: 5100, c: line, s: ft(at) }]) });
    await procs.look(SID);
    eq([procs.left(SID), runs.length], [[5100], 1], 'look() asks PowerShell first, so that left() at once names the process an earlier window left');
  }
  {
    const { procs, live, runs } = setup('win-settle', { reply: answer([{ p: 5100, c: line, s: ft(at) }]) });
    let heard = null;
    setTimeout(() => live.delete(5100), 150);
    const t0 = Date.now();
    const still = await procs.settle(SID, { waiting: (p) => { heard = p; } });
    eq([still, heard, Date.now() - t0 >= 120, runs.length], [[], [5100], true, 1],
      'settle() asks PowerShell about the process first, then waits until the process an earlier window left has ended');
  }
  {
    const { procs, runs, opts } = setup('win-reused', { reply: answer([{ p: 5100, c: 'C:\\Windows\\System32\\notepad.exe', s: ft(at) }]) });
    const settled = await procs.settle(SID);
    const kept = JSON.parse(fs.readFileSync(path.join(opts.dir, P.FILE), 'utf8')).map((e) => e.pid);
    const left = procs.left(SID);
    await wait(20);
    eq([settled, kept, left, runs.length], [[], [5200], [], 1],
      'a process that took the pid, whose command line does not name the conversation, is not waited for, and its entry is dropped so that PowerShell is not asked about it again');
  }
  {
    const { runs, live, opts } = setup('win-new-pid', { reply: answer([{ p: 5400, c: 'C:\\Windows\\System32\\notepad.exe', s: ft(at) }]) });
    live.add(5400);
    /* The last run saw another program with pid 5400; then this window starts claude, which gets that pid. */
    await opts.table.fetch([5400]);
    const mine = P.createProcesses({ ...opts, host: process.pid });
    mine.started(5400, SID);
    mine.started(5500, OTHER);
    const pids = JSON.parse(fs.readFileSync(path.join(opts.dir, P.FILE), 'utf8')).map((e) => e.pid);
    eq([pids.includes(5400), runs.length], [true, 1], 'a process started with a pid that the last PowerShell run saw on another program keeps its entry');
  }
  {
    const { procs, runs } = setup('win-nops', { reply: new Error('PowerShell is not there') });
    const t0 = Date.now();
    eq([await procs.settle(SID), Date.now() - t0 < 1000, runs.length], [[], true, 1],
      'when PowerShell fails, no process counts and settle() does not wait, as before');
  }
  {
    /* The earlier window's processes have ended; this window's own process runs. */
    const { procs, runs, opts } = setup('win-quiet', { reply: answer([]), running: [5300] });
    P.createProcesses({ ...opts, host: process.pid }).started(5300, SID);
    const settled = await procs.settle(SID);
    const left = procs.left(SID);
    await wait(20);
    eq([settled, left, runs.length], [[], [], 0],
      'PowerShell is not run when no process an earlier window left is in question: ended ones, and one whose window still runs');
  }
}

async function machinesPart({ eq, tmp, root }) {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'machine.js'));
  const P = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const files = (o) => (f) => { if (Object.prototype.hasOwnProperty.call(o, f)) return o[f]; throw Object.assign(new Error(`ENOENT: ${f}`), { code: 'ENOENT' }); };
  const ns = () => 'pid:[4026531836]';
  eq([M.pidDomain({ platform: 'linux', readFile: files({ '/etc/machine-id': '0123456789abcdef0123456789abcdef\n' }), readlink: ns, hostname: () => 'build-7' }),
    M.pidDomain({ platform: 'linux', readFile: files({ '/var/lib/dbus/machine-id': 'fedcba9876543210fedcba9876543210' }), readlink: ns, hostname: () => 'build-7' }),
    M.pidDomain({ platform: 'linux', readFile: files({}), readlink: ns, hostname: () => 'build-7' }),
    M.pidDomain({ platform: 'darwin', hostname: () => 'Ann-MBP.local' }), M.pidDomain({ platform: 'win32', hostname: () => 'DESKTOP-7Q' })],
  [HERE, THERE, 'linux-host:build-7:pid:[4026531836]', 'darwin:ann-mbp.local', 'win32:desktop-7q'],
  'on Linux the pid domain is the machine id and the pid namespace, in the form of the pidDomain Claude Code writes in its session records; elsewhere the platform and the host name');
  if (process.platform === 'linux') {
    let id = '', pidns = '';
    try { id = fs.readFileSync('/etc/machine-id', 'utf8').trim(); } catch (_) { id = ''; }
    try { pidns = fs.readlinkSync('/proc/self/ns/pid'); } catch (_) { pidns = ''; }
    if (id) eq(M.pidDomain(), `linux:${id}:${pidns}`, 'this machine\'s pid domain is read from its machine id and this process\'s pid namespace');
  }
  eq([M.isLocal(undefined, HERE), M.isLocal('', HERE), M.isLocal(HERE, HERE), M.isLocal(THERE, HERE)], [true, true, true, false],
    'a record is checked here when it has this domain or none');
  eq([M.claudeRecordElsewhere(THERE, { platform: 'linux', ours: HERE }), M.claudeRecordElsewhere(HERE, { platform: 'linux', ours: HERE }), M.claudeRecordElsewhere(undefined, { platform: 'linux', ours: HERE }),
    M.claudeRecordElsewhere(THERE, { platform: 'darwin' }), M.claudeRecordElsewhere('darwin:somewhere', { platform: 'darwin' })], [true, false, false, true, false],
  'a Claude Code session record names another machine when its pidDomain is another one on Linux, and only a Linux one elsewhere');

  /* Two machines share the home folder, and with it the engine's storage folder. */
  let clock = Date.UTC(2026, 11, 13);
  const sidArgs = () => `claude -p --resume ${SID}`;
  {
    const store = tmp('shared-home-a');
    const make = (domain, host, alive) => P.createProcesses({ dir: store, host, domain, alive, start: () => '', args: sidArgs, now: () => clock });
    make(THERE, 6000, () => true).started(6100, SID);
    /* On this machine an unrelated process happens to have pid 6100, and nothing has pid 6000. */
    const here = make(HERE, 7000, (p) => p !== 6000);
    eq(here.left(SID), [], 'another machine\'s process is not taken for one that an earlier window of this machine left');
  }
  {
    const store = tmp('shared-home-b');
    const make = (domain, host, alive) => P.createProcesses({ dir: store, host, domain, alive, start: () => '', args: sidArgs, now: () => clock });
    make(THERE, 6000, () => true).started(6100, SID);
    const here = make(HERE, 7000, (p) => p === 7000 || p === 7100 || p === 7200);
    here.started(7100, OTHER);
    const list = () => JSON.parse(fs.readFileSync(path.join(store, P.FILE), 'utf8')).map((e) => [e.pid, e.domain === THERE ? 'there' : e.domain === HERE ? 'here' : '']);
    const kept = list();
    clock += P.FOREIGN_MS + 1;
    here.started(7200, OTHER);
    eq([kept, list()], [[[6100, 'there'], [7100, 'here']], [[7100, 'here'], [7200, 'here']]],
      'another machine\'s entry is kept when this machine writes the file, though its pid does not run here, until long after it was written');
  }
  {
    const store = tmp('shared-home-c');
    writeJson(path.join(store, P.FILE), [{ pid: 8100, sessionId: SID, host: 2 ** 22 + 5 }, { pid: 8200, sessionId: SID, host: 2 ** 22 + 5 }]);
    const here = P.createProcesses({ dir: store, host: 7000, domain: HERE, alive: (p) => p === 8200, start: () => '', args: sidArgs, now: () => clock });
    eq(here.left(SID), [8200], 'an entry written before entries had a domain is checked here as before');
  }
  {
    const store = tmp('shared-home-d');
    const alive = (p) => [6000, 6100, 6200, 6300, 7000].includes(p);
    const make = (domain, host) => P.createProcesses({ dir: store, host, domain, alive, start: () => '', args: sidArgs, now: () => clock });
    make(HERE, 6000).started(6100, SID);
    make(THERE, 6000).started(6200, SID);
    make(HERE, 7000).started(6300, OTHER);
    eq([...make(HERE, 7000).drivenElsewhere()], [6100], 'drivenElsewhere() names this machine\'s processes whose window still runs, not another machine\'s nor this window\'s own');
  }
  {
    const store = tmp('shared-home-e');
    /* A part named after the pid alone, as another machine with the same pid would name its own */
    fs.mkdirSync(path.join(store, `${P.FILE}.${process.pid}.tmp`), { recursive: true });
    const seen = [];
    P.createProcesses({ dir: store, host: 7000, domain: HERE, alive: () => true, start: () => '', args: sidArgs, log: (l) => seen.push(l) }).started(7100, SID);
    let pids = [];
    try { pids = JSON.parse(fs.readFileSync(path.join(store, P.FILE), 'utf8')).map((e) => e.pid); } catch (_) { pids = []; }
    eq([pids, seen], [[7100], []], 'the file is written through a part whose name is this process\'s alone, not one another machine with the same pid would also use');
  }
}

async function managedPart({ eq, root, wait }) {
  const G = require(path.join(root, 'src', 'engines', 'claude', 'managed.js'));
  eq([G.sourcesOf('darwin', { user: 'ann' }).map((s) => [s.id, s.kind, s.file]), G.sourcesOf('win32').map((s) => [s.id, s.kind, s.key]), G.sourcesOf('linux')],
    [[['profile', 'mdm', '/Library/Managed Preferences/com.anthropic.claudecode.plist'], ['profile-user', 'mdm', '/Library/Managed Preferences/ann/com.anthropic.claudecode.plist']],
      [['hklm', 'mdm', 'HKLM\\SOFTWARE\\Policies\\ClaudeCode'], ['hkcu', 'user', 'HKCU\\SOFTWARE\\Policies\\ClaudeCode']], []],
    'the sources: on macOS the configuration profile of the device and the account\'s copy, on Windows the HKLM and HKCU policy keys, and none on Linux');

  const [profile] = G.sourcesOf('darwin', { user: 'ann' });
  const [hklm, hkcu] = G.sourcesOf('win32');
  const calls = [];
  const exec = (reply) => async (file, args) => { calls.push([file, ...args].join(' ')); return { code: 0, stdout: '', stderr: '', timedOut: false, ...reply }; };
  const there = async () => true, missing = async () => false;
  const read = (src, reply, exists = there) => G.readSource(src, { exec: exec(reply), exists, env: { SystemRoot: 'C:\\Windows' } });
  const r1 = await read(profile, { stdout: '{"cleanupPeriodDays":9,"env":{"CLAUDE_CODE_USE_VERTEX":"1"}}\n' });
  eq([r1, calls[0]], [{ id: 'profile', kind: 'mdm', from: 'the configuration profile /Library/Managed Preferences/com.anthropic.claudecode.plist', present: true,
    settings: { cleanupPeriodDays: 9, env: { CLAUDE_CODE_USE_VERTEX: '1' } } }, '/usr/bin/plutil -convert json -o - /Library/Managed Preferences/com.anthropic.claudecode.plist'],
  'a configuration profile is read with plutil -convert json');
  calls.length = 0;
  eq([await read(profile, {}, missing), calls.length, (await read(profile, { code: 1, stderr: 'invalid object in plist for destination format' })).settings,
    await read(profile, { code: null, timedOut: true })], [null, 0, null, null],
  'no profile, and plutil is not run; a profile plutil rejects is there but gives no settings; plutil that does not answer in time gives nothing');
  calls.length = 0;
  const r2 = await read(hklm, { stdout: regOut('{"cleanupPeriodDays": 5, "env": {"CLAUDE_CODE_USE_BEDROCK": "1"}}') });
  eq([r2.settings, r2.present, calls[0]], [{ cleanupPeriodDays: 5, env: { CLAUDE_CODE_USE_BEDROCK: '1' } }, true, 'C:\\Windows\\System32\\reg.exe query HKLM\\SOFTWARE\\Policies\\ClaudeCode /v Settings'],
    'the HKLM policy is the JSON of its Settings value, read with the system folder\'s reg.exe');
  eq([(await read(hkcu, { stdout: regOut('{"cleanupPeriodDays":3}', 'REG_EXPAND_SZ', 'HKEY_CURRENT_USER') })).settings, await read(hklm, REG_MISSING),
    await read(hklm, { stdout: regOut('0x1', 'REG_DWORD') }), await read(hklm, { stdout: regOut('{"cleanupPeriodDays":') }), await read(hklm, { code: null, timedOut: true })],
  [{ cleanupPeriodDays: 3 }, null, { id: 'hklm', kind: 'mdm', from: hklm.from, present: true, settings: null }, { id: 'hklm', kind: 'mdm', from: hklm.from, present: true, settings: null }, null],
  'a REG_EXPAND_SZ value is read too; no key gives nothing; a value that is not a string or not JSON is there with no settings; reg.exe that does not answer in time gives nothing');

  {
    const t0 = Date.now();
    const slow = await G.execFile(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { timeoutMs: 200 });
    const quick = await G.execFile(process.execPath, ['-e', 'process.stdout.write("{}")'], { timeoutMs: 10000 });
    eq([slow.timedOut, Date.now() - t0 < 10000, quick.code, quick.stdout], [true, true, 0, '{}'], 'a program that does not answer in time is ended, without waiting for it');
  }

  {
    let runs = 0, now = 0;
    const fired = [];
    const s = G.createManagedSources({ platform: 'win32', sources: G.sourcesOf('win32'), env: { SystemRoot: 'C:\\Windows' }, now: () => now, onChange: () => fired.push(now),
      exec: async (f, a) => { runs++; return a[1].startsWith('HKLM') ? { code: 0, stdout: regOut('{"cleanupPeriodDays":5}'), stderr: '', timedOut: false } : REG_MISSING; } });
    const first = s.peek();
    await wait(20);
    const second = s.peek().map((d) => d.id);
    await s.read();
    eq([first, second, fired.length, runs], [[], ['hklm'], 1, 2],
      'peek() gives nothing until the sources have been read, which it starts; once they have, it gives them and tells of the change; read() uses a fresh outcome');
    now += G.FRESH_MS;
    await s.read();
    eq([runs, fired.length], [4, 1], 'an old outcome is read again, and one that has not changed tells of nothing');
  }
  {
    let runs = 0;
    const s = G.createManagedSources({ platform: 'linux', exec: async () => { runs++; return { code: 0, stdout: '' }; } });
    eq([s.peek(), await s.read(), runs], [[], [], 0], 'on Linux nothing is run');
  }

  /* What the managed tier gives for signing in */
  const mdm = { id: 'hklm', kind: 'mdm', from: 'the registry value HKLM', present: true, settings: { env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' }, forceLoginMethod: 'console' } };
  const user = { id: 'hkcu', kind: 'user', from: 'the registry value HKCU', present: true, settings: { env: { ANTHROPIC_API_KEY: 'user-key' }, apiKeyHelper: 'C:\\tools\\key.cmd' } };
  const file = { from: 'C:\\Program Files\\ClaudeCode\\managed-settings.json', settings: { env: { AWS_REGION: 'eu-west-1', ANTHROPIC_MODEL: 'opus' }, apiKeyHelper: 'C:\\tools\\file-key.cmd' } };
  const value = (layers, name) => { for (let i = layers.length - 1; i >= 0; i--) if (name in layers[i].vars) return [layers[i].vars[name], layers[i].from]; return null; };
  let t = G.signInTier({ documents: [mdm, user], files: [file] });
  eq([value(t.layers, 'AWS_REGION'), value(t.layers, 'ANTHROPIC_MODEL'), value(t.layers, 'ANTHROPIC_API_KEY'), t.helper, t.login],
    [['us-west-2', mdm.from], ['opus', file.from], null, null, { value: 'console', from: mdm.from }],
    'the MDM policy\'s variables are over the file\'s, which fill in the rest; HKCU does not count under them; the apiKeyHelper and forceLoginMethod are the MDM policy\'s alone');
  t = G.signInTier({ documents: [{ ...mdm, settings: { ...mdm.settings, managedSourcesBehavior: 'merge' } }], files: [file] });
  eq(t.helper, { from: file.from }, 'with managedSourcesBehavior "merge" in the MDM policy, a lower source\'s apiKeyHelper applies');
  t = G.signInTier({ documents: [user], files: [] });
  eq([value(t.layers, 'ANTHROPIC_API_KEY'), t.helper], [['user-key', user.from], { from: user.from }], 'with no other managed source, the HKCU value applies');
  t = G.signInTier({ documents: [user], files: [file] });
  eq([value(t.layers, 'ANTHROPIC_API_KEY'), t.helper], [null, { from: file.from }], 'a managed settings file shuts the HKCU value out');
  t = G.signInTier({ documents: [{ ...mdm, settings: { managedSourcesBehavior: 'merge' } }, user], files: [] });
  eq(value(t.layers, 'ANTHROPIC_API_KEY'), ['user-key', user.from], 'an MDM policy with no policy key does not count');
}

async function accountPart({ eq, tmp, root }) {
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const home = tmp('managed-acct-home');
  const dir = tmp('managed-acct-files');
  const managed = writeJson(path.join(dir, 'managed-settings.json'), { env: { ANTHROPIC_API_KEY: 'from-file' } });
  writeJson(path.join(dir, 'managed-settings.d', '20-team.json'), { env: { CLAUDE_CODE_USE_VERTEX: '1' } });
  let r = A.signInFromFiles({ env: {}, home, managed });
  eq([r.value, r.tooltip.includes('20-team.json')], ['Google Vertex AI', true], 'sign-in from files: the drop-in folder beside the managed settings file is read too');
  const hklm = { id: 'hklm', kind: 'mdm', from: 'the registry value HKLM\\SOFTWARE\\Policies\\ClaudeCode\\Settings', present: true,
    settings: { env: { CLAUDE_CODE_USE_BEDROCK: '1' }, forceLoginMethod: 'console' } };
  r = A.signInFromFiles({ env: {}, home, managed, documents: [hklm] });
  eq([r.value, r.tooltip], ['Amazon Bedrock', 'Read from CLAUDE_CODE_USE_BEDROCK in the registry value HKLM\\SOFTWARE\\Policies\\ClaudeCode\\Settings. The registry value HKLM\\SOFTWARE\\Policies\\ClaudeCode\\Settings sets forceLoginMethod to "console", which limits how Claude Code may sign in.'],
    'sign-in from the HKLM policy, over the managed settings files, and its forceLoginMethod named');
  const profile = { id: 'profile', kind: 'mdm', from: 'the configuration profile /Library/Managed Preferences/com.anthropic.claudecode.plist', present: true, settings: { apiKeyHelper: '/usr/local/bin/key' } };
  r = A.signInFromFiles({ env: {}, home, managed: '', documents: [profile], platform: 'darwin' });
  eq([r.value, r.tooltip], ['API key', `Read from the apiKeyHelper in ${profile.from}.`], 'sign-in from macOS\'s configuration profile');
  const hkcu = { id: 'hkcu', kind: 'user', from: 'the registry value HKCU\\SOFTWARE\\Policies\\ClaudeCode\\Settings', present: true, settings: { env: { ANTHROPIC_AUTH_TOKEN: 't' } } };
  eq([A.signInFromFiles({ env: {}, home, managed: '', documents: [hkcu] }).value, A.signInFromFiles({ env: {}, home, managed: path.join(tmp('managed-none'), 'managed-settings.json'), documents: [hkcu] }).value,
    A.signInFromFiles({ env: {}, home, managed, documents: [hkcu] }).value], ['Auth token', 'Auth token', 'Google Vertex AI'],
  'the HKCU value applies only when no managed settings file or MDM policy is there');

  let docs = [];
  const subs = new Set();
  const sources = { peek: () => docs, read: async () => docs, onChange: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; } };
  const acc = A.createAccount({ channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], env: {}, home, managed: '', transcriptOf: () => '', managedSources: sources, platform: 'win32' });
  let heard = 0;
  acc.onDidChangeAccountInfo(() => { heard++; });
  const before = acc.accountInfo('').rows[0].value;
  docs = [hklm];
  for (const fn of [...subs]) fn();
  const after = acc.accountInfo('').rows[0].value;
  acc.dispose();
  eq([before, heard, after, subs.size], ['Not signed in', 1, 'Amazon Bedrock', 0],
    'Account & usage says what the files say until the MDM policy has been read, then changes; disposed, it stops listening');
}

async function retentionPart({ eq, tmp, root }) {
  const R = require(path.join(root, 'src', 'engines', 'claude', 'retention.js'));
  const file = writeJson(path.join(tmp('managed-ret'), 'settings.json'), { cleanupPeriodDays: 12 });
  eq([R.retentionDays([], [{ settings: { cleanupPeriodDays: 9 } }, { settings: { cleanupPeriodDays: 0 } }, { settings: null }]),
    R.retentionDays([file], [{ settings: { cleanupPeriodDays: 20 } }]), R.retentionDays([file], [{ settings: { cleanupPeriodDays: 4 } }])], [9, 12, 4],
  'the retention is the smallest cleanupPeriodDays among the settings files and the managed sources');

  const NOW = Date.parse('2026-06-15T12:00:00Z');
  const config = tmp('managed-ret-config');
  const id = '00000077-1111-4222-8333-000000000077';
  const t = writeJson(path.join(config, 'projects', '-work-app', `${id}.jsonl`), [
    { type: 'user', message: { role: 'user', content: 'fix the retry delay' }, uuid: 'u1', timestamp: new Date(NOW - 12 * R.DAY).toISOString(), cwd: '/work/app', sessionId: id, entrypoint: 'cli', origin: { kind: 'human' }, version: '2.1.346' },
    { type: 'assistant', message: { role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: 'Done.' }] }, uuid: 'a1', parentUuid: 'u1', timestamp: new Date(NOW - 12 * R.DAY).toISOString(), cwd: '/work/app', sessionId: id, entrypoint: 'cli' },
  ].map((o) => JSON.stringify(o)).join('\n') + '\n');
  const age = (d) => { const x = new Date(NOW - d * R.DAY); fs.utimesSync(t, x, x); };
  const noManaged = tmp('managed-ret-none');
  age(12);
  const without = await R.keep({ entries: [{ id, configDir: config }], now: NOW, managed: noManaged, documents: [] });
  age(12);
  const withPolicy = await R.keep({ entries: [{ id, configDir: config }], now: NOW, managed: noManaged, documents: [{ id: 'hklm', kind: 'mdm', present: true, settings: { cleanupPeriodDays: 20 } }] });
  eq([without.results.map((x) => x.outcome), withPolicy.results.map((x) => x.outcome)], [['fresh'], ['moved']],
    'a twelve-day-old conversation is kept ahead of a twenty-day retention that only the MDM policy sets');
}

/* The checks point the default Claude Code folder at one of their own. */
module.exports = async (h) => {
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = h.tmp('compat2-default-claude-config');
  try {
    await windowsPart(h);
    await machinesPart(h);
    await managedPart(h);
    await accountPart(h);
    await retentionPart(h);
  } finally {
    if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was;
  }
};
