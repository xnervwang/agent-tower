// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex conversations open in another process (src/engines/codex/holders.js, src/engines/codex/elsewhere.js): telling
 * a holder that lets go by itself from one that keeps the conversation open, the host records, the places listed rows
 * get, the notice once a conversation is let go, the systems without a lock list, and what Delete... says it removes.
 * Processes are stand-ins under a folder in place of /proc, and the app-server is test/fake-codex-app-server.js with
 * test/fake-codex/elsewhere.js.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const H = require(path.join(dir, 'holders.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'elsewhere.js');
  const { HOST_ENV } = H;
  const has = (name) => typeof H[name] === 'function';

  /* A stand-in process under `proc`: its command line, its parent and state, and optionally its environment, folder and
     standard input. */
  const fakeProc = (proc, pid, ppid, argv, { env = null, cwd = '', tty = '', state = 'S' } = {}) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (x y) ${state} ${ppid} 0 0`);
    if (env) fs.writeFileSync(path.join(d, 'environ'), `${env.join('\0')}\0`);
    if (cwd) fs.symlinkSync(cwd, path.join(d, 'cwd'));
    if (tty) fs.symlinkSync(tty, path.join(d, 'fd', '0'));
  };
  const HOST = ['/opt/code/code', '--type=extensionHost'];
  /* A holder's folder and terminal are read from /proc's links, which only Linux has. Windows reads a stand-in link to
     /dev/pts/7 back as \dev\pts\7, and writes a folder under ~ with \, so the places of a terminal are not checked there. */
  const linuxLinks = process.platform !== 'win32';
  const unlessWindows = (what, fn) => { if (linuxLinks) fn(); else note(`${what}: read from /proc's links, which Windows does not have`); };

  /* ── what a holder is ── */
  try {
    const proc = tmp('eh-proc');
    const hosts = tmp('eh-hosts');
    const A = '01a2abcd-0000-7000-8000-00000000000a', B = '01a2abcd-0000-7000-8000-00000000000b';
    fakeProc(proc, 10, 1, HOST);
    fakeProc(proc, 20, 1, HOST);
    fakeProc(proc, 30, 1, ['/usr/bin/python3', 'serve.py']);
    fakeProc(proc, 40, 1, HOST, { state: 'Z' });
    fakeProc(proc, 21, 20, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=20`] });
    fakeProc(proc, 22, 1, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=99`] });
    fakeProc(proc, 23, 1, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=30`] });
    fakeProc(proc, 24, 1, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=40`] });
    fakeProc(proc, 25, 10, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=10`] });
    if (has('writeHostRecord')) H.writeHostRecord(hosts, { pid: 20, open: [A], closed: { [B]: Date.now() - 1000 } });
    const kind = (pid, threadId) => H.holderKind(pid, { proc, hostPid: 10, hosts, threadId });
    eq([kind(21, A), kind(21, B), kind(22, A), kind(23, A), kind(24, A), kind(25, A)],
      ['agentTower', 'agentTowerLeaving', 'agentTowerGone', 'agentTowerGone', 'agentTowerGone', 'agentTowerHere'],
      'an Agent Tower app-server keeping a conversation open in another window is told from one whose window let it go a moment ago, one whose extension host is gone, has become another program or a zombie, and one of this window\'s own');
    if (has('writeHostRecord')) H.writeHostRecord(hosts, { pid: 20, open: [A], stopping: true });
    eq(kind(21, A), 'agentTowerLeaving', 'and one whose window is closing lets go of every conversation');
    eq(H.holderKind(21, { proc, hostPid: 10 }), 'agentTower', 'without host records, an app-server of another live extension host keeps the conversation open there');
  } catch (e) { bad(`holderKind: ${(e && e.stack) || e}`); }

  /* ── host records ── */
  try {
    const hosts = tmp('eh-hosts-rw');
    const old = Date.now() - 10 * 60 * 1000;
    const wrote = H.writeHostRecord(hosts, { pid: 77, open: ['01A2ABCD-0000-7000-8000-000000000001'], closed: { '01a2abcd-0000-7000-8000-000000000002': Date.now(), '01a2abcd-0000-7000-8000-000000000003': old }, stopping: false });
    const rec = H.readHostRecord(hosts, 77);
    eq([wrote, rec.open, Object.keys(rec.closed), rec.stopping, fs.readdirSync(H.recordFolder(hosts))],
      [true, ['01a2abcd-0000-7000-8000-000000000001'], ['01a2abcd-0000-7000-8000-000000000002'], false, ['77.json']],
      'a host record keeps the conversations open and those let go lately, in lower case, written whole with no file left beside it');
  } catch (e) { bad(`host records: ${(e && e.stack) || e}`); }

  /* ── where a holder is ── */
  try {
    const proc = tmp('eh-proc-place');
    const home = tmp('eh-home');
    const work = path.join(home, 'proj');
    fs.mkdirSync(work);
    fakeProc(proc, 50, 1, ['/usr/bin/codex'], { tty: '/dev/pts/7', cwd: work, env: ['TMUX=/tmp/tmux-1/default,1,0'] });
    fakeProc(proc, 51, 1, ['/usr/bin/codex'], { tty: '/dev/pts/8', cwd: work, env: ['TERM_PROGRAM=vscode'] });
    fakeProc(proc, 60, 1, ['/usr/bin/codex', 'exec', 'do it'], { cwd: work });
    fakeProc(proc, 70, 1, ['/usr/bin/codex', 'resume']);
    const at = (pid, k) => H.placeOf(pid, k, { proc, home });
    unlessWindows('the terminal interface named by its terminal and folder', () => {
      eq(at(50, ''), { where: 'the terminal interface on pts/7 in ~/proj',
        place: { kind: 'terminal', label: 'terminal pts/7 in ~/proj', detail: ['process 50', `folder ${work}`, 'command /usr/bin/codex', 'in tmux'], running: false } },
      'the terminal interface is named by its terminal and folder, with tmux in its details');
      eq([at(51, '').place.detail.pop(), at(60, 'exec').place.label, at(60, 'exec').place.kind, at(70, '').where, at(70, '').place.kind],
        ['in a terminal of VS Code', 'codex exec in ~/proj', 'exec', 'another Codex process (pid 70)', 'other'],
        'one in a terminal of VS Code says so, `codex exec` is named with its folder, and a process with no terminal stays another Codex process');
    });
    eq([at(21, 'agentTower').place.kind, at(21, 'agentTowerGone').place, at(21, 'agentTowerLeaving').place, at(21, 'agentTowerHere').place],
      ['vscode', null, null, null], 'Agent Tower in another window is a VS Code window, and a holder letting go has no place');
  } catch (e) { bad(`placeOf: ${(e && e.stack) || e}`); }

  /* ── without a lock list ── */
  try {
    const procOff = tmp('eh-proc-off');
    const hosts = tmp('eh-hosts-off');
    const X = '01a2abcd-0000-7000-8000-0000000000e1', Y = '01a2abcd-0000-7000-8000-0000000000e2', Z = '01a2abcd-0000-7000-8000-0000000000e3';
    H.writeHostRecord(hosts, { pid: 700, open: [X] });
    H.writeHostRecord(hosts, { pid: 701, open: [Y] });
    H.writeHostRecord(hosts, { pid: 702, open: [], closed: { [Z]: Date.now() - 1000 } });
    const of = (id) => H.holderOfThread(id, { proc: procOff, hostPid: 10, hosts, alive: (pid) => pid === 700 || pid === 702 });
    const x = of(X);
    eq([x && x.kind, x && x.leaving, x && x.where, x && x.place && x.place.kind, (of(Y) || {}).kind, (of(Y) || {}).leaving, (of(Z) || {}).kind, of('01a2abcd-0000-7000-8000-0000000000e4')],
      ['agentTower', false, 'Agent Tower in another window', 'vscode', 'agentTowerGone', true, 'agentTowerLeaving', null],
      'with no lock list, the host records still say which Agent Tower window has a conversation open, and which one is letting it go');
    /* A window killed with W open, whose extension host's id the system has given to another process since. */
    const W = '01a2abcd-0000-7000-8000-0000000000e5';
    H.writeHostRecord(hosts, { pid: 703, open: [W] }, { now: Date.now() - H.RECORD_STALE_MS - 1000 });
    const w = H.holderOfThread(W, { proc: procOff, hostPid: 10, hosts, alive: (pid) => pid === 703 });
    eq([w && w.kind, w && w.leaving], ['agentTowerGone', true],
      'with no lock list, a record its window has not written again for longer than it rewrites one is of a window that has gone, though some process has its id');
  } catch (e) { bad(`holderOfThread without a lock list: ${(e && e.stack) || e}`); }

  /* ── the engine ── */
  const home = tmp('eh-codex-home');
  const userHome = tmp('eh-user-home');
  const work = path.join(userHome, 'proj');
  fs.mkdirSync(work);
  const proc = tmp('eh-proc-engine');
  const procOff = tmp('eh-proc-engine-off');
  const store = tmp('eh-store');
  const hosts = path.join(store, 'hosts');
  const log = path.join(tmp('eh-fake'), 'requests.jsonl');
  const requests = () => { try { return readJsonLines(log); } catch (_) { return []; } };
  const count = (method, id) => requests().filter((r) => r.method === method && r.params.threadId === id).length;
  /* A lock file of `id` in CODEX_HOME, and its line in a lock list as `pid` holding it. */
  const lockLine = (n, pid, id) => {
    const f = path.join(home, 'thread-writer-locks', `${id}.lock`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '');
    const st = fs.statSync(f, { bigint: true });
    const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
    const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
    return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
  };
  /* Host records as another window of this machine writes them (holders.js writeHostRecord), and this window's as read. */
  const record = (rec) => {
    fs.mkdirSync(H.recordFolder(hosts), { recursive: true });
    fs.writeFileSync(path.join(H.recordFolder(hosts), `${rec.pid}.json`), JSON.stringify({ open: [], closed: {}, stopping: false, ...rec, at: Date.now() }));
  };
  const readRecord = (pid) => { try { return JSON.parse(fs.readFileSync(path.join(H.recordFolder(hosts), `${pid}.json`), 'utf8')); } catch (_) { return null; } };
  const locks = (...lines) => fs.writeFileSync(path.join(proc, 'locks'), lines.length ? `${lines.join('\n')}\n` : '');
  /* The engines' processes are made up (test/lib/fake-pids.js): each engine leaves its own app-servers and what runs
     under them out of a conversation's holders, so a made-up holder or its parent that had the id of one of those would
     not count. FP(10) is this window's extension host; FP(4500) a window that has gone, whose app-server FP(4501) still
     holds a conversation; FP(4600) and FP(4700) other live windows with their app-servers; FP(4801) the terminal
     interface. */
  const FP = fakePid;
  fakeProc(proc, FP(10), 1, HOST);
  fakeProc(proc, FP(4501), 1, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=${FP(4500)}`] });
  fakeProc(proc, FP(4600), 1, HOST);
  fakeProc(proc, FP(4601), FP(4600), ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=${FP(4600)}`] });
  fakeProc(proc, FP(4700), 1, HOST);
  fakeProc(proc, FP(4701), FP(4700), ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=${FP(4700)}`] });
  fakeProc(proc, FP(4800), 1, ['bash']);
  fakeProc(proc, FP(4801), FP(4800), ['/usr/bin/codex'], { tty: '/dev/pts/9', cwd: work, env: ['TERM_PROGRAM=vscode'] });
  locks();
  const lines = [];
  const make = (env = {}, more = {}) => createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, CODEX_HOME: home, FAKE_CODEX_EXTRA: extra, ...env } }],
    env: { ...process.env, CODEX_HOME: home }, storageDir: store, proc, hostPid: FP(10), home: userHome, version: '9.9.9',
    openWaitMs: 300, leavingWaitMs: 4000, watchMs: 30, listScanMs: 30, ...more,
  });
  const until = async (fn, ms = 3000) => { for (let t = 0; t < ms && !fn(); t += 20) await wait(20); return fn(); };
  const R1 = '01a2eeee-0000-7000-8000-0000000000a1';
  const H1 = '01a2eeee-0000-7000-8000-0000000000a2';
  const L = '01a2ffff-0000-7000-8000-000000000001';
  const D = '01a2eeee-0000-7000-8000-0000000000a3';
  const engines = [];
  const use = (e) => { engines.push(e); return e; };

  try {
    /* A window reloaded: the app-server of the extension host before it still holds the conversation for a moment. */
    {
      locks(lockLine(1, FP(4501), R1));
      const e = use(make({ FAKE_CODEX_RELEASING: R1 }));
      const where = await e.runningElsewhere(R1);
      const c = await e.session(R1, {}).catch((x) => x);
      eq([where, c && c.id, count('thread/resume', R1)], ['', R1, 2],
        'after a reload, the app-server whose extension host has gone is not another window: opening waits for it, and the conversation opens once it lets go');
      if (c && c.dispose) c.dispose();
    }
    /* Remote SSH again, or a conversation closed in another window: that window let it go, and Codex keeps the lock about a minute. */
    {
      record({ pid: FP(4600), open: [], closed: { [R1]: Date.now() } });
      locks(lockLine(1, FP(4601), R1));
      const before = count('thread/resume', R1);
      const e = use(make({ FAKE_CODEX_RELEASING: R1 }));
      const where = await e.runningElsewhere(R1);
      const c = await e.session(R1, {}).catch((x) => x);
      eq([where, c && c.id, count('thread/resume', R1) - before, lines.some((l) => /still held by Agent Tower in another window, which has let it go; waiting up to 4 s/.test(l))], ['', R1, 2, true],
        'a conversation another live window has just let go of is waited for and opens, and the log says what it waited for');
      if (c && c.dispose) c.dispose();
    }
    /* Open in another window: refused, retryable, and told once it is let go. */
    {
      record({ pid: FP(4700), open: [H1] });
      locks(lockLine(1, FP(4701), H1));
      const e = use(make({ FAKE_CODEX_HELD: H1 }));
      const events = [];
      e.onDidChangeSessions((ev) => events.push(ev));
      const where = await e.runningElsewhere(H1);
      const refused = await e.session(H1, {}).then(() => null, (x) => x);
      eq([where, refused && refused.code, refused && refused.retryable, refused && refused.where, count('thread/resume', H1)],
        ['Agent Tower in another window', 'elsewhere', true, 'Agent Tower in another window', 0],
        'a conversation another window keeps open is refused before Codex is asked, with a retryable error naming the window');
      locks();
      const told = await until(() => events.some((ev) => ev.sessionId === H1 && ev.released === true));
      eq(told, true, 'once nothing else holds it, the engine tells its listeners the conversation is released');
    }
    /* The windows share the entries of conversations started with no message, and one stays after its first message is
       sent in another window: Codex has a record of it then, so whoever holds it counts. */
    {
      const S1 = '01a2eeee-0000-7000-8000-0000000000a5';
      fs.writeFileSync(path.join(store, 'unsent.json'), JSON.stringify({ [S1]: { cwd: '/w', channel: 'Test', model: '', effort: '', temporary: false, at: Date.now() } }));
      record({ pid: FP(4700), open: [S1] });
      locks(lockLine(1, FP(4701), S1));
      const e = use(make({}));
      const where = await e.runningElsewhere(S1);
      const left = JSON.parse(fs.readFileSync(path.join(store, 'unsent.json'), 'utf8'));
      eq([where, S1 in left], ['Agent Tower in another window', false],
        'an entry for a conversation with no message that Codex has kept since is dropped, and the window holding it is named');
      locks();
    }
    /* Listed rows: a place for a conversation open in a terminal, none for one being let go, and a change told. */
    {
      locks(lockLine(1, FP(4801), L));
      const e = use(make({}));
      const events = [];
      e.onDidChangeSessions((ev) => events.push(ev));
      const row = (await e.listSessions()).find((r) => r.id === L);
      unlessWindows('a listed conversation open in the terminal interface', () => eq(row && row.elsewhere,
        [{ kind: 'terminal', label: 'terminal pts/9 in ~/proj', detail: [`process ${FP(4801)}`, `folder ${work}`, 'command /usr/bin/codex', 'in a terminal of VS Code'], running: false }],
        'a listed conversation open in the terminal interface carries where, for the row and its hover'));
      locks(lockLine(1, FP(4501), L));
      const told = await until(() => events.some((ev) => ev.sessionId === L && !ev.released));
      const again = (await e.listSessions()).find((r) => r.id === L);
      eq([told, again && again.elsewhere], [true, undefined], 'when its holder changes the list is told, and a holder letting go puts no place on the row');
      locks();
    }
    /* Delete and rename while the holder lets go. */
    {
      locks(lockLine(1, FP(4501), D));
      const e = use(make({}));
      const del = await e.deleteSession(D).then(() => null, (x) => x && [x.code, x.message, x.retryable]);
      const renamed = await e.renameSession(D, 'Kept name').then(() => true, (x) => x && x.message);
      eq([del, renamed, count('thread/delete', D), count('thread/name/set', D)],
        [['elsewhere', 'Not deleted: it is still held by Agent Tower in a window that has reloaded or closed, which lets go within about a minute. Try again then.', true], true, 0, 1],
        'a conversation being let go is not deleted yet, with a word to try again, and is renamed, which Codex allows');
      locks();
    }
    /* Systems without a lock list. */
    {
      const e = use(make({ FAKE_CODEX_HELD: H1 }, { proc: procOff, openWaitMs: 1500, alive: () => false }));
      const t0 = Date.now();
      const before = count('thread/resume', H1);
      const refused = await e.session(H1, {}).then(() => null, (x) => x);
      eq([refused && refused.code, refused && refused.retryable, refused && /which this system cannot name/.test(refused.message), count('thread/resume', H1) - before, Date.now() - t0 < 1200],
        ['elsewhere', true, true, 1, true],
        'with no lock list and no record explaining it, Codex\'s first refusal is taken at once, saying the holder cannot be named');
      const e2 = use(make({ FAKE_CODEX_HELD: H1, FAKE_CODEX_RELEASING: R1 }, { proc: procOff, alive: (pid) => pid === FP(4700) || pid === FP(4600) }));
      record({ pid: FP(4700), open: [H1] });
      record({ pid: FP(4600), open: [], closed: { [R1]: Date.now() } });
      const where = await e2.runningElsewhere(H1);
      const c = await e2.session(R1, {}).catch((x) => x);
      eq([where, c && c.id], ['Agent Tower in another window', R1],
        'the host records name the other Agent Tower window that has it open, and a conversation another window let go of is waited for');
      if (c && c.dispose) c.dispose();
      const D2 = '01a2eeee-0000-7000-8000-0000000000a4';
      const e3 = use(make({ FAKE_CODEX_DELETE_HELD: D2 }, { proc: procOff, alive: () => false }));
      const del = await e3.deleteSession(D2).then(() => null, (x) => x && [x.code, x.message]);
      eq(del, ['elsewhere', 'Not deleted: it is open in another Codex process, which this system cannot name. Close it there first.'],
        'Codex refusing to delete a conversation another process holds is told as open elsewhere');
      /* A record of a window killed long enough ago for it to have been written again, whose id a process has now. */
      fs.mkdirSync(H.recordFolder(hosts), { recursive: true });
      fs.writeFileSync(path.join(H.recordFolder(hosts), `${FP(4900)}.json`),
        JSON.stringify({ pid: FP(4900), open: [D2], closed: {}, stopping: false, servers: [], at: Date.now() - H.RECORD_STALE_MS - 1000 }));
      use(make({}, { proc: procOff, alive: () => true }));
      eq(readRecord(FP(4900)), null, 'with no lock list, a window starting drops a record not written again for longer than a window rewrites its own');
    }
    /* This window's host record. */
    {
      const e = make({}, { recordBeatMs: 30 });
      const c = await e.createSession('/w');
      const rec1 = readRecord(FP(10));
      const again = await until(() => ((readRecord(FP(10)) || {}).at || 0) > ((rec1 && rec1.at) || Infinity));
      eq(again, true, 'this window writes its host record again while its engine runs, with nothing opened or closed meanwhile');
      c.dispose();
      const rec2 = readRecord(FP(10));
      await e.dispose();
      const rec3 = readRecord(FP(10));
      eq([rec1 && rec1.open.includes(c.id), rec2 && rec2.open.includes(c.id), rec2 && Number.isFinite(rec2.closed[c.id]), rec3 && rec3.stopping],
        [true, false, true, true],
        'this window\'s record has each conversation it opens, the ones it let go with when, and says it is stopping once the engine is disposed');
    }
    /* What Delete... removes. */
    {
      const P = '01a2eeee-0000-7000-8000-0000000000c1', C = '01a2eeee-0000-7000-8000-0000000000c2';
      const files = tmp('eh-rollouts');
      const fp = path.join(files, 'p.jsonl'), fc = path.join(files, 'c.jsonl');
      fs.writeFileSync(fp, 'x'.repeat(1000));
      fs.writeFileSync(fc, 'y'.repeat(536));
      const planDir = tmp('eh-plans');
      fs.writeFileSync(path.join(planDir, `${P}.json`), '{}');
      fs.writeFileSync(path.join(planDir, `${P}.wakeup`), '{}');
      const e = use(make({ FAKE_CODEX_CHILD: `${P}:${C}`, FAKE_CODEX_PATHS: JSON.stringify({ [P]: fp, [C]: fc }) }));
      const said = typeof e.describeDeletion === 'function' ? await e.describeDeletion([P, 'not-an-id'], { planDir }) : 'no describeDeletion';
      eq(said, [{ sessionId: P, what: 'the rollout and 1 sub-agent conversation, the work plan, the wake-up (1.5\u00a0KB)' }],
        'Delete... is told what goes: Codex\'s record of the conversation and its sub-agents with their size, and the work plan and wake-up in the folder given');
      /* The long pastes the chat page kept for it: in its own folder under any working folder's name; a folder that
         holds something else is not one. */
      const paste = (work, uuid, more) => { const d = path.join(home, 'scratch', work, P, 'attachments', uuid); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Pasted text.txt'), 'rows'); if (more) fs.writeFileSync(path.join(d, more), 'x'); };
      paste('-w', '1ef25744-03f7-4ca3-a72d-58d0949fd8f9');
      paste('-elsewhere', '2ef25744-03f7-4ca3-a72d-58d0949fd8f9');
      paste('-w', '3ef25744-03f7-4ca3-a72d-58d0949fd8f9', 'notes.txt');
      const pasted = await e.describeDeletion([P], { planDir });
      eq(pasted.map((x) => x.what), ['the rollout and 1 sub-agent conversation, the work plan, the wake-up, 2 pasted texts (1.5\u00a0KB)'],
        'and the long pastes it was sent, which go with it');
      fs.rmSync(path.join(home, 'scratch'), { recursive: true, force: true });
      paste('-w', '1ef25744-03f7-4ca3-a72d-58d0949fd8f9');
      eq((await e.describeDeletion([P])).map((x) => x.what), ['the rollout and 1 sub-agent conversation, the pasted text (1.5\u00a0KB)'], 'one of them is the pasted text');
      fs.rmSync(path.join(home, 'scratch'), { recursive: true, force: true });
      locks(lockLine(1, FP(4801), C));
      const held = typeof e.describeDeletion === 'function' ? await e.describeDeletion([P]) : [];
      unlessWindows('Delete... with a sub-agent open in the terminal interface', () => eq(held.map((x) => x.what),
        ['the rollout and 1 sub-agent conversation (1.5\u00a0KB); a sub-agent is open in the terminal interface on pts/9 in ~/proj, so it is not deleted until it is closed there'],
        'and that it is not deleted while a sub-agent is open elsewhere'));
      locks();
    }
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await Promise.all(engines.map((e) => e.dispose().catch(() => {})));
  }
  ok('the engines are disposed');
};
