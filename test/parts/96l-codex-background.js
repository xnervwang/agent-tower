// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation leaves running after its turn (src/engines/codex/conversation.js and
 * src/engines/codex/background.js), against the stand-in app-server with test/fake-codex/background.js: a command
 * Codex's unified exec still runs, which ends after turn/completed, and the commands that left Codex.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, ok, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { NOTICE_END } = require(path.join(root, 'chat', 'src', 'notices.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'background.js');
  const log = path.join(tmp('codex-bg'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const until = async (test) => { for (let i = 0; i < 200 && !test(); i++) await wait(10); return test(); };
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  try {
    /* ── a command left running ends after its turn ── */
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const end = await conv.send('leave');
    const atEnd = events.length;
    const page = () => vm.head(events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()));
    eq([end.reason, page().status], ['endTurn', 'idle'], 'a turn that leaves a command running ends, and the page is idle');
    const call = events.find((e) => e.type === 'toolCall' && e.name === 'shell');
    const running = events.filter((e) => e.type === 'background');
    eq(running.map((e) => [e.id, e.kind, e.title, e.status]), [[call && call.id, 'shell', 'sleep 20; echo finished', 'running']],
      'the command still running is a background event on its call, titled with the command as Codex lists it');
    await conv._server.request('test/endCommand', { threadId: conv.id, itemId: call.id });
    await until(() => events.some((e) => e.type === 'background' && e.status === 'done'));
    /* The pending list (pending.js) is sent after a request of its own, before or after these. */
    const after = events.slice(atEnd).filter((e) => e.type !== 'pending');
    eq(after.map((e) => [e.type, e.id || '', e.status || '']), [['toolResult', call.id, ''], ['background', call.id, 'done']],
      'when it exits after the turn, its result and the end of the background work come, and no new tool call');
    const shown = page();
    const row = events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()).items.find((it) => it.kind === 'tool' && it.toolId === call.id);
    eq([shown.status, shown.background.length, row && row.state, row && row.result], ['idle', 0, 'done', 'finished\n'],
      'the page stays idle, nothing is left running, and the command\'s row has its output');

    /* ── listing, stopping and checking what Codex still runs ── */
    events.length = 0;
    await conv.send('leave twice');
    const work = conv.backgroundWork();
    eq(work.map((w) => [w.command, w.processId !== '', w.startedMs > 0]), [['sleep 20; echo finished', true, true], ['sleep 30', true, true]],
      'backgroundWork() lists each command still running, oldest first, with the process Codex names for it');
    const stopped = await conv.stopBackground(work[1].id);
    await until(() => events.some((e) => e.type === 'background' && e.id === work[1].id && e.status === 'done'));
    const killed = events.find((e) => e.type === 'toolResult' && e.id === work[1].id);
    const terminate = requests().filter((r) => r.method === 'thread/backgroundTerminals/terminate').pop();
    eq([stopped, terminate && terminate.params, killed && killed.isError, conv.backgroundWork().map((w) => w.id)],
      [{ ok: true, said: '' }, { threadId: conv.id, processId: work[1].processId }, true, [work[0].id]],
      'stopBackground() has Codex terminate it by its process, and its end comes as a failed result');
    await conv._server.request('test/forgetCommand', { threadId: conv.id, itemId: work[0].id });
    await conv.checkBackground();
    eq([events.filter((e) => e.type === 'background' && e.id === work[0].id).map((e) => e.status), conv.backgroundWork(), await conv.stopBackground(work[0].id)],
      [['running', 'done'], [], { ok: false, said: 'It has already ended.' }],
      'a command Codex no longer lists has ended though Codex said nothing, and one that has ended cannot be stopped');
    eq(events.some((e) => e.type === 'toolCall' && events.indexOf(e) > events.findIndex((x) => x.type === 'turnEnd')), false, 'and no tool call comes after the turn ended');

    /* ── a notice turn ── */
    const { NOTICE_HEAD, markNotices, scriptOf } = require(path.join(dir, 'conversation.js'));
    events.length = 0;
    const userBefore = conv.lastUserAt;
    const told = await conv.sendNotice(`${NOTICE_HEAD} something ended.`);
    const noticeStart = requests().filter((r) => r.method === 'turn/start').pop();
    const seen = events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState());
    eq([told && told.type, events[0].type, events[0].synthetic, events[1].type, events[1].unsolicited, noticeStart.params.input[0].text,
      seen.items.some((it) => it.kind === 'user'), conv.lastUserAt === userBefore],
    ['turnEnd', 'userMessage', true, 'turnStart', true, `${NOTICE_HEAD} something ended.\n${NOTICE_END}`, false, true],
    'sendNotice() starts a turn of its own: its text, ending with the notices\' end line, a synthetic message the page does not draw as the user\'s, before the turn, which is unsolicited');
    const busy = conv.send('wait');
    const early = await conv.sendNotice(`${NOTICE_HEAD} too soon.`);
    await until(() => conv.status === 'working');
    eq([early, await conv.sendNotice(`${NOTICE_HEAD} again.`)], [null, null], 'no notice is sent while a turn is starting or runs');
    conv.abort();
    await busy;
    const replayed = markNotices([{ type: 'turnStart', turnId: 'a' }, { type: 'userMessage', text: 'Hi' }, { type: 'turnEnd', turnId: 'a' },
      { type: 'turnStart', turnId: 'b' }, { type: 'userMessage', text: 'hook', synthetic: true }, { type: 'userMessage', text: `${NOTICE_HEAD} x` }, { type: 'turnEnd', turnId: 'b' },
      { type: 'turnStart', turnId: 'c' }, { type: 'userMessage', text: 'Hi' }, { type: 'userMessage', text: `${NOTICE_HEAD} y` }]);
    eq(replayed.map((e) => [e.type, !!e.unsolicited, !!e.synthetic]), [['turnStart', false, false], ['userMessage', false, false], ['turnEnd', false, false],
      ['userMessage', false, true], ['turnStart', true, false], ['userMessage', false, true], ['turnEnd', false, false],
      ['turnStart', false, false], ['userMessage', false, false], ['userMessage', false, true]],
    'replayed, a notice is synthetic, and it makes its turn unsolicited only when no message of the user\'s came first');
    eq([scriptOf("/bin/bash -lc 'echo '\\''hi'\\''; sleep 5'"), scriptOf('/bin/bash -lc "printf \\"%s\\" \\$HOME"'), scriptOf('/usr/bin/env ls -l')],
      ["echo 'hi'; sleep 5", 'printf "%s" $HOME', '/usr/bin/env ls -l'],
      'a command line Codex wraps in a shell is shown as its script, single or double quoted, and any other as it is');
    eq([scriptOf(`"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe" -Command 'Get-ChildItem -Recurse src | Select-Object -First 5'`),
      scriptOf(`'C:\\Program Files\\PowerShell\\7\\pwsh.exe' -NoProfile -Command 'Start-Sleep 30'`),
      scriptOf(`/bin/bash -lc 'echo $HOME && echo '"'it'"`)],
    ['Get-ChildItem -Recurse src | Select-Object -First 5', 'Start-Sleep 30', "echo $HOME && echo 'it'"],
    'so is one Codex starts PowerShell with on Windows, and one whose script shlex quoted in chunks');

    /* ── a conversation opened again finds what it left running ── */
    events.length = 0;
    await conv.send('leave');
    const still = conv.backgroundWork().map((w) => w.id);
    const id = conv.id;
    conv.dispose();
    const again = await engine.session(id, { cwd: '/w' });
    const later = [];
    again.on((ev) => later.push(ev));
    await again.history();
    await until(() => later.some((e) => e.type === 'background'));
    eq([later.filter((e) => e.type === 'background').map((e) => [e.id, e.status]), again.backgroundWork().map((w) => w.command)],
      [[[still[0], 'running']], ['sleep 20; echo finished']], 'a conversation opened again in the same app-server lists the command it left running');
    await again._server.request('test/endCommand', { threadId: id, itemId: still[0] });
    await until(() => later.some((e) => e.type === 'background' && e.status === 'done'));
    eq([later.filter((e) => e.type === 'toolCall').length, later.filter((e) => e.type === 'toolResult').map((e) => e.id)], [0, [still[0]]],
      'and its end there is a result, not a new call');
    again.dispose();
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }

  /* ── a Codex without thread/backgroundTerminals ── */
  const older = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_NO_TERMINALS: '1' } }], env: process.env });
  try {
    const conv = await older.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await conv.send('leave');
    const [w] = conv.backgroundWork();
    const refused = await conv.stopBackground(w.id);
    await conv.checkBackground();
    await conv._server.request('test/endCommand', { threadId: conv.id, itemId: w.id });
    await until(() => events.some((e) => e.type === 'background' && e.status === 'done'));
    eq([w.command, refused, events.filter((e) => e.type === 'background').map((e) => e.status), conv.backgroundWork()],
      ['sleep 20; echo finished', { ok: false, said: 'This Codex cannot stop a command it left running.' }, ['running', 'done'], []],
      'without Codex\'s list, the items alone say what runs and when it ends, and Stop says it cannot be done');
    conv.dispose();
  } catch (e) {
    bad(`the run without background terminals failed: ${(e && e.stack) || e}`);
  } finally {
    await older.dispose();
  }

  /* ── commands that left Codex, found in /proc by CODEX_THREAD_ID ── */
  const bg = require(path.join(dir, 'background.js'));
  const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
  const proc = tmp('codex-bg-proc');
  /* The processes in it are made up (test/lib/fake-pids.js): a stop leaves this process, its parent and the app-servers
     alone, and the processes under an app-server are Codex's own, so a made-up process with the id of one of those
     would be read as something else. FP(10) is an app-server, FP(20) and FP(21) a shell and its child, and so on. */
  const FP = fakePid;
  const BOOT = 1797000000;
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, ppid = 1, sid = 0, state = 'S', start = 100, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) ${state} ${ppid} ${sid || pid} ${sid || pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  /* The processes of process group `g`, by the group in their stat file. */
  const groupOf = (g) => fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)).map(Number)
    .filter((p) => { try { return Number(fs.readFileSync(path.join(proc, String(p), 'stat'), 'utf8').split(') ')[1].split(' ')[2]) === g; } catch (_) { return false; } });
  let clock = 1797000500000;
  let tick = null;
  const sent = [];
  const notices = { on: true };
  const logD = path.join(tmp('codex-bg-detached'), 'requests.jsonl');
  const killed = [];
  const withProc = createEngine({
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logD, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, proc, now: () => clock, codexSettings: () => ({ detachedEndNotices: notices.on }),
    timers: { setInterval: (fn) => { tick = fn; return { unref() {} }; }, clearInterval: () => { tick = null; } },
    kill: (pid, sig) => { killed.push([pid, sig]); if (sig === 'SIGTERM') { for (const p of pid < 0 ? groupOf(-pid) : [pid]) if (p !== FP(92)) drop(p); } }, wait: async () => {},
  });
  const turnTexts = () => readJsonLines(logD).filter((r) => r.method === 'turn/start')
    .map((r) => r.params.input[0].text);
  try {
    const conv = await withProc.createSession('/w', {});
    const other = '01a2ffff-0000-7000-8000-0000000000aa';
    const id = { CODEX_THREAD_ID: conv.id };
    put(FP(10), { comm: 'codex', argv: ['/usr/bin/codex', 'app-server'] });
    put(FP(11), { comm: 'bash', ppid: FP(10), argv: ['/bin/bash', '-lc', 'sleep 9'], env: id });
    put(FP(20), { comm: 'bash', argv: ['/bin/bash', '-c', 'make all'], env: id, start: 200 });
    put(FP(21), { comm: 'make', ppid: FP(20), sid: FP(20), argv: ['make', 'all'], env: id, start: 210 });
    put(FP(30), { comm: 'sleep', argv: ['sleep', '200'], env: id, start: 300 });
    put(FP(31), { comm: 'python3', sid: FP(5), argv: ['python3', 'job.py'], env: id });
    put(FP(40), { comm: 'tool', argv: ['/opt/tool/bin/tool', '__otel-server'], env: id });
    put(FP(50), { comm: 'codex', argv: ['/usr/bin/codex', '-c', 'x=1', 'exec', 'do it'], env: id, start: 500 });
    put(FP(60), { comm: 'bash', argv: ['/bin/bash', 'other.sh'], env: { CODEX_THREAD_ID: other } });
    put(FP(70), { comm: 'bash', state: 'Z', argv: ['/bin/bash'], env: id });
    put(FP(80), { comm: 'claude', argv: ['claude', '-p', 'x'] });
    put(FP(81), { comm: 'bash', ppid: FP(80), argv: ['/bin/bash', '-c', 'y'], env: id });
    const changed = [];
    const off = withProc.onDidChangeLeftRunning((ev) => changed.push(ev.sessionId));
    eq(await withProc.scanLeftRunning(), true, 'the /proc folder is read for the open conversations');
    const found = await conv.detached();
    eq([found.detached.map((d) => [d.pid, d.command, d.startedAt]), found.codexExec.map((d) => [d.pid, d.command]), found.runs, changed],
      [[[FP(20), '/bin/bash -c make all', BOOT * 1000 + 2000], [FP(30), 'sleep 200', BOOT * 1000 + 3000]], [[FP(50), '/usr/bin/codex -c x=1 exec do it']], [], [conv.id]],
      'a shell or a session leader outside Codex carrying the conversation\'s id is a detached command, only the top of its tree; a `codex exec` is listed apart; a command Codex runs, one under claude, a helper mode, a non-leader program, a zombie and another conversation\'s are not');
    /* Show Status's lines, from the part made on its own over the same /proc. */
    const stub = { id: conv.id, title: 'Parser fix', on: () => () => {}, backgroundWork: () => [{ id: 'exec-1', command: 'sleep 20; echo finished', startedMs: Date.UTC(2026, 11, 13, 9, 30, 5) }] };
    const alone = bg.create({ ctx: { proc, now: () => clock }, log: () => {}, open: new Map([[conv.id, stub]]), ownServers: () => [] });
    await alone.engine.scanLeftRunning();
    eq(alone.status(), ['Commands Codex runs in a turn now: none', 'Commands Codex still runs after their turn: sleep 20; echo finished (since 09:30:05 UTC, in Parser fix)',
      `Commands that left Codex: /bin/bash -c make all (pid ${FP(20)}, since 14:40:02 UTC, in Parser fix); sleep 200 (pid ${FP(30)}, since 14:40:03 UTC, in Parser fix); `
      + `/usr/bin/codex -c x=1 exec do it (pid ${FP(50)}, since 14:40:05 UTC, in Parser fix)`,
    `Commands that left Codex in conversations not open here: /bin/bash other.sh (pid ${FP(60)}, in 01a2ffff-0000-7000-8000-0000000000aa) (the reading this machine's windows share, of 14:48:20 UTC)`],
    'status() gives a line for the commands Codex still runs, one for those that left it, each with when it started and its conversation, and one for what the reading found of conversations not open here');
    alone.dispose();
    const away = bg.create({ ctx: { proc: path.join(proc, 'none') }, log: () => {}, open: new Map(), ownServers: () => [] });
    eq(away.status(), ['Commands Codex runs in a turn now: none', 'Commands Codex still runs after their turn: none', 'Commands that left Codex: none', 'Commands that left Codex in conversations not open here: not read yet'],
      'with nothing running, each line says none, and the one for other conversations that /proc has not been read');
    away.dispose();

    drop(FP(21)); drop(FP(20));
    await withProc.scanLeftRunning();
    await wait(20);
    eq(turnTexts().filter((t) => t.startsWith(NOTICE_HEAD)).length, 0, 'an end waits for others that may follow it');
    clock += bg.BATCH_QUIET_MS;
    tick();
    await until(() => turnTexts().some((t) => t.startsWith(NOTICE_HEAD)));
    const notice = turnTexts().find((t) => t.startsWith(NOTICE_HEAD)) || '';
    eq(notice.split('\n'), [`${NOTICE_HEAD} a command this conversation left running detached is no longer running. Its exit code cannot be known; look at its output if you need the result.`,
      `- /bin/bash -c make all (pid ${FP(20)}, started 2026-12-11 14:40 UTC, ran for about 8m 18s)`, NOTICE_END],
    'when a detached command is gone, the conversation is told in a turn of its own what ended, when it started and for how long it ran, and the notice ends with the end line');
    await until(() => conv.status === 'idle');
    drop(FP(30));
    await withProc.scanLeftRunning();
    await wait(20);
    eq(turnTexts().filter((t) => t.startsWith(NOTICE_HEAD)).length, 1, 'another end within a minute of a notice waits');
    clock += bg.BATCH_MS;
    eq(typeof tick, 'function', 'a timer runs while some conversation has detached work or ends to tell');
    tick();
    await until(() => turnTexts().filter((t) => t.startsWith(NOTICE_HEAD)).length === 2);
    eq(turnTexts().filter((t) => t.startsWith(NOTICE_HEAD)).pop().split('\n')[1], `- sleep 200 (pid ${FP(30)}, started 2026-12-11 14:40 UTC, ran for about 8m 32s)`,
      'and is told once the minute has passed');
    await until(() => conv.status === 'idle');

    /* Stopping one: it and the processes under it that carry the conversation's id. */
    put(FP(90), { comm: 'bash', argv: ['/bin/bash', '-c', 'serve'], env: id, start: 900 });
    put(FP(91), { comm: 'node', ppid: FP(90), sid: FP(90), argv: ['node', 'server.js'], env: id, start: 910 });
    put(FP(92), { comm: 'helper', ppid: FP(90), sid: FP(90), argv: ['helper'], start: 920 });
    await withProc.scanLeftRunning();
    const wrong = await conv.stopDetached({ pid: FP(90), startedAt: BOOT * 1000 + 5000 });
    const right = await conv.stopDetached({ pid: FP(90), startedAt: BOOT * 1000 + 9000 });
    eq([wrong.ok, wrong.said, right.ok, right.signalled, killed.map(([p, sig]) => `${p}:${sig}`)],
      [false, 'It has already ended, or it is no longer a process of this conversation.', true, [FP(90)], [`-${FP(90)}:SIGTERM`]],
      'a stop with another start time touches nothing; the right one sends SIGTERM to the process group the command leads, once, and nothing more');
    const appServer = await conv.stopDetached({ pid: FP(50), startedAt: BOOT * 1000 + 5000 });
    eq(appServer.ok, true, 'a `codex exec` it started can be stopped too');
    notices.on = false;
    drop(FP(92));
    await withProc.scanLeftRunning();
    eq((await conv.detached()).detached.map((d) => d.pid), [], 'with notices off, an end is not told');
    await wait(20);
    eq(turnTexts().filter((t) => t.startsWith(NOTICE_HEAD)).length, 2, 'and no turn is started for it');
    off.dispose();
    conv.dispose();
  } catch (e) {
    bad(`the run with a /proc failed: ${(e && e.stack) || e}`);
  } finally {
    await withProc.dispose();
  }

  /* ── the list is told only when a reading changes what a row of a conversation not open here shows ── */
  const quiet = tmp('codex-bg-quiet');
  fs.writeFileSync(path.join(quiet, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const told = [];
  const here = '01a2eeee-0000-7000-8000-000000000001';
  const elsewhere = '01a2eeee-0000-7000-8000-0000000000aa';
  const lone = bg.create({ ctx: { proc: quiet }, log: () => {}, ownServers: () => [], fireSessions: (ev) => told.push(ev),
    open: new Map([[here, { id: here, title: 'Here', on: () => () => {}, backgroundWork: () => [] }]]) });
  /* A shell of `elsewhere` that left Codex, the leader of a session of its own. */
  const leftShell = (n) => {
    const d = path.join(quiet, String(FP(n)));
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'stat'), `${FP(n)} (bash) S 1 ${FP(n)} ${FP(n)} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${10 * n} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), '/bin/bash\0other.sh\0');
    fs.writeFileSync(path.join(d, 'environ'), `PATH=/usr/bin\0CODEX_THREAD_ID=${elsewhere}\0`);
    return d;
  };
  try {
    await lone.engine.scanLeftRunning();
    eq(told, [], 'a first reading that finds nothing for conversations not open here tells the list nothing');
    leftShell(70);
    await lone.engine.scanLeftRunning();
    eq(told, [], 'a reading that finds a command of a conversation the list has no row of tells it nothing: no row shows it');
    const row = (n) => ({ hover: ['A command it detached is still running'], leftRunning: { detached: n, codexExec: 0, workers: 0, sessions: 0, commands: 0 } });
    eq([lone.sessionInfo({ id: elsewhere }), told], [row(1), []], 'its row, once the list is given one, shows the command from that reading, which tells nothing more');
    const second = leftShell(72);
    await lone.engine.scanLeftRunning();
    eq(told, [{}], 'a reading that finds one more command of a conversation the list has a row of tells it once');
    await lone.engine.scanLeftRunning();
    eq(told, [{}], 'and the same finding again tells nothing more');
    fs.rmSync(second, { recursive: true, force: true });
    leftShell(74);
    await lone.engine.scanLeftRunning();
    eq([told, lone.sessionInfo({ id: elsewhere })], [[{}], row(2)],
      'nor does one that finds another process in place of one that ended: the row shows as many commands as before');

    /* A reading asked for while another is under way, as a stop asks for one, is made after that one ends: the one
       under way began before a command ended and may still list it. */
    const job = path.join(quiet, String(FP(80)));
    fs.mkdirSync(job);
    fs.writeFileSync(path.join(job, 'stat'), `${FP(80)} (bash) S 1 ${FP(80)} ${FP(80)} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 800 0 0\n`);
    fs.writeFileSync(path.join(job, 'cmdline'), '/bin/bash\0job.sh\0');
    fs.writeFileSync(path.join(job, 'environ'), `PATH=/usr/bin\0CODEX_THREAD_ID=${here}\0`);
    await lone.engine.scanLeftRunning();
    const listedBefore = lone.pending(here).length;
    const underWay = lone.engine.scanLeftRunning();
    fs.rmSync(job, { recursive: true, force: true });
    const after = lone.engine.scanLeftRunning();
    await underWay;
    await after;
    eq([listedBefore, lone.pending(here).length], [1, 0],
      'a reading asked for while one is under way is made once that one ends, so it no longer finds a command that ended before it was asked for');
  } finally {
    lone.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads', 'codexCommands']);
