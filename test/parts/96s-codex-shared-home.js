// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Machines that share a home folder (over NFS) share VS Code's storage folder, CODEX_HOME and ~/.agent-tower, while a
 * process id, /proc and the lock list mean something only on the machine they come from. The Codex engine keeps its
 * state there apart by machine: the host records (src/engines/codex/holders.js, elsewhere.js), which of two machines
 * sends a wake-up of a conversation both have open (wakeup.js), and the lock on the plugin's staging folder
 * (plugin.js). This process is one machine, named as the conversation host names it (src/agent-host/dirs.js); the
 * other machine is records, wake-up state and a lock written under another name into the same folders.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const H = require(path.join(dir, 'holders.js'));
  const { hostName } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ME = hostName();
  const OTHER = ME === 'other-machine' ? 'another-machine' : 'other-machine';
  const { HOST_ENV } = H;
  const X = '01a2cccc-0000-7000-8000-0000000000a1', Y = '01a2cccc-0000-7000-8000-0000000000a2';
  const until = async (fn, ms = 3000) => { for (let t = 0; t < ms && !fn(); t += 20) await wait(20); return fn(); };

  /* A stand-in process under `proc`, as in 96h. */
  const fakeProc = (proc, pid, ppid, argv, { env = null, state = 'S' } = {}) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (x y) ${state} ${ppid} 0 0`);
    if (env) fs.writeFileSync(path.join(d, 'environ'), `${env.join('\0')}\0`);
  };
  const HOST = ['/opt/code/code', '--type=extensionHost'];

  /* ── host records of two machines ── */
  try {
    const hosts = tmp('sh-hosts');
    H.writeHostRecord(hosts, { pid: 500, open: [X] }, { host: OTHER });
    H.writeHostRecord(hosts, { pid: 500, open: [Y] });
    const mine = H.readHostRecord(hosts, 500);
    const theirs = H.readHostRecord(hosts, 500, { host: OTHER });
    eq([mine && mine.open, theirs && theirs.open, H.readHostRecords(hosts).map((r) => r.open)], [[Y], [X], [[Y]]],
      'two machines sharing the storage folder keep their host records apart, even for the same process id, and each lists only its own');
    H.dropHostRecord(hosts, 500);
    eq([H.readHostRecord(hosts, 500), (H.readHostRecord(hosts, 500, { host: OTHER }) || {}).open], [null, [X]],
      'dropping this machine\'s record of a process leaves the other machine\'s record of the same id');
    if (typeof H.recordFolder !== 'function') bad('holders.js gives the folder of one machine\'s host records (recordFolder)');
    else {
      fs.writeFileSync(path.join(H.recordFolder(hosts), '501.json'), JSON.stringify({ pid: 501, host: OTHER, open: [X], closed: {}, at: Date.now() }));
      eq(H.readHostRecord(hosts, 501), null, 'a record that names another machine is not taken for this machine\'s, wherever it lies');
    }
  } catch (e) { bad(`host records of two machines: ${(e && e.stack) || e}`); }

  /* ── telling a holder with another machine's records about ── */
  try {
    const proc = tmp('sh-proc');
    const hosts = tmp('sh-hosts-kind');
    fakeProc(proc, 10, 1, HOST);
    fakeProc(proc, 20, 1, HOST);
    fakeProc(proc, 21, 20, ['/usr/bin/codex', 'app-server'], { env: [`${HOST_ENV}=20`] });
    H.writeHostRecord(hosts, { pid: 20, open: [], closed: { [X]: Date.now() - 1000 }, stopping: true }, { host: OTHER });
    eq(H.holderKind(21, { proc, hostPid: 10, hosts, threadId: X }), 'agentTower',
      'a window here that has a conversation open is not taken for one letting it go because a window with the same process id on another machine is closing');
    const procOff = tmp('sh-proc-off');
    const off = tmp('sh-hosts-off');
    H.writeHostRecord(off, { pid: 700, open: [X] }, { host: OTHER });
    H.writeHostRecord(off, { pid: 701, open: [], closed: { [Y]: Date.now() - 1000 } }, { host: OTHER });
    const of = (id) => H.holderOfThread(id, { proc: procOff, hostPid: 10, hosts: off, alive: () => true });
    eq([of(X), of(Y)], [null, null],
      'with no lock list, the records another machine wrote name no window on this one, as open or as letting go, though some process here has each id');
  } catch (e) { bad(`holders and another machine's records: ${(e && e.stack) || e}`); }

  /* ── the engine on this machine ── */
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'elsewhere.js');
  const home = tmp('sh-codex-home');
  const userHome = tmp('sh-user-home');
  const proc = tmp('sh-proc-engine');
  const store = tmp('sh-store');
  const hosts = path.join(store, 'hosts');
  const log = path.join(tmp('sh-fake'), 'requests.jsonl');
  fakeProc(proc, 10, 1, HOST);
  fs.writeFileSync(path.join(proc, 'locks'), '');
  const lines = [];
  const engines = [];
  const make = (env = {}, more = {}) => {
    const e = createEngine({
      log: (l) => lines.push(l),
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, CODEX_HOME: home, FAKE_CODEX_EXTRA: extra, ...env } }],
      env: { ...process.env, CODEX_HOME: home }, storageDir: store, proc, hostPid: 10, home: userHome, version: '9.9.9',
      openWaitMs: 300, leavingWaitMs: 4000, watchMs: 30, listScanMs: 30, ...more,
    });
    engines.push(e);
    return e;
  };
  try {
    /* Another machine's window 4700 and an earlier window 4800 of this machine, whose app-server has gone too: neither
       runs here. */
    H.writeHostRecord(hosts, { pid: 4700, open: [X] }, { host: OTHER });
    H.writeHostRecord(hosts, { pid: 4800, open: [Y], servers: [4801] });
    /* Records of the layout before machines were kept apart, one not written for two days. */
    fs.writeFileSync(path.join(hosts, '4900.json'), JSON.stringify({ pid: 4900, open: [X], closed: {}, at: 1 }));
    const twoDays = (Date.now() - 2 * 86400e3) / 1000;
    fs.utimesSync(path.join(hosts, '4900.json'), twoDays, twoDays);
    fs.writeFileSync(path.join(hosts, '4901.json'), JSON.stringify({ pid: 4901, open: [X], closed: {}, at: Date.now() }));
    const e = make();
    eq([(H.readHostRecord(hosts, 4700, { host: OTHER }) || {}).open, H.readHostRecord(hosts, 4800), fs.existsSync(path.join(hosts, '4900.json')), fs.existsSync(path.join(hosts, '4901.json'))],
      [[X], null, false, true],
      'a window starting here drops the records of this machine\'s windows that have gone and an old record of the earlier layout, and keeps another machine\'s, whose process ids mean nothing here');
    const c = await e.createSession('/w');
    const rec = H.readHostRecord(hosts, 10);
    eq([rec && rec.open.includes(c.id), rec && rec.host, (H.readHostRecord(hosts, 4700, { host: OTHER }) || {}).open], [true, ME, [X]],
      'this window\'s record is filed under this machine, with its name in it, beside the other machine\'s');
    eq([rec && Array.isArray(rec.servers) && rec.servers.length, rec && rec.servers && rec.servers.every((p) => Number.isInteger(p) && p > 0)], [1, true],
      'and it names the app-server the window started, so that after a reload the next window can tell whether that one still runs');
    c.dispose();
  } catch (e) { bad(`the engine and another machine's records: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`); }

  /* ── after a reload, where there is no lock list ── */
  try {
    /* The window before the reload (extension host 4600) has gone, and its app-server 4601 still runs for a moment;
       window 4650 has gone with its app-server; window 4660 is of a build that did not name its app-servers. */
    const procOff = tmp('sh-proc-reload');
    const store2 = tmp('sh-store-reload');
    const hosts2 = path.join(store2, 'hosts');
    const R = '01a2cccc-0000-7000-8000-0000000000c1';
    H.writeHostRecord(hosts2, { pid: 4600, open: [R], servers: [4601] });
    H.writeHostRecord(hosts2, { pid: 4650, open: [X], servers: [4651] });
    H.writeHostRecord(hosts2, { pid: 4660, open: [Y] });
    const e = make({ FAKE_CODEX_RELEASING: R }, { proc: procOff, storageDir: store2, alive: (pid) => pid === 4601, goneRecordMs: 60000 });
    eq([!!H.readHostRecord(hosts2, 4600), !!H.readHostRecord(hosts2, 4650), !!H.readHostRecord(hosts2, 4660)], [true, false, true],
      'with no lock list, a window starting keeps the record of the window before a reload while its app-server runs, and one whose app-server is not named, and drops one whose app-server has gone');
    const c = await e.session(R, {}).catch((x) => x);
    eq(c && c.id, R, 'so a tab restored after the reload waits for that app-server to let the conversation go, and opens');
    if (c && c.dispose) c.dispose();
    await e.dispose();
    /* Once the minute Codex keeps a lock has passed, the records of windows still gone are dropped. */
    H.writeHostRecord(hosts2, { pid: 4600, open: [R], servers: [4601] });
    make({}, { proc: procOff, storageDir: store2, alive: (pid) => pid === 4601, goneRecordMs: 50 });
    const dropped = await until(() => !H.readHostRecord(hosts2, 4600) && !H.readHostRecord(hosts2, 4660));
    eq(dropped, true, 'the records kept for a reload are dropped once Codex has let go, whether or not their app-server was named');
  } catch (e) { bad(`after a reload with no lock list: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`); }

  /* ── a conversation another machine holds ── */
  try {
    /* Codex refuses it, and the lock list here names no holder: the holder runs where this machine cannot see. */
    const F = '01a2cccc-0000-7000-8000-0000000000f1';
    const lock = path.join(home, 'thread-writer-locks', `${F}.lock`);
    fs.mkdirSync(path.dirname(lock), { recursive: true });
    fs.writeFileSync(lock, '');
    const e = make({ FAKE_CODEX_HELD: F });
    const events = [];
    e.onDidChangeSessions((ev) => events.push(ev));
    const refused = await e.session(F, {}).then(() => null, (x) => x);
    const given = await until(() => lines.some((l) => l.includes(F) && /followed by its lock file/.test(l)));
    await wait(200);
    eq([refused && refused.code, refused && refused.retryable, given, events.some((ev) => ev.sessionId === F && ev.released === true)],
      ['elsewhere', true, true, false],
      'a conversation Codex refuses while the lock list here names no holder, as when another machine has it open, is followed by its lock file and not told released while the file is there');
    fs.unlinkSync(lock);
    eq(await until(() => events.some((ev) => ev.sessionId === F && ev.released === true)), true,
      'and it is told released once Codex there lets it go and removes the file');
  } catch (e) { bad(`a conversation held on another machine: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`); }
  finally { await Promise.all(engines.map((x) => x.dispose().catch(() => {}))); }

  /* ── a wake-up of a conversation open on two machines ── */
  try {
    const wakeup = require(path.join(dir, 'wakeup.js'));
    const codexHome = tmp('sh-wake-home');
    const plans = path.join(codexHome, 'plugins', 'data', wakeup.PLAN_FOLDER);
    fs.mkdirSync(plans, { recursive: true });
    const W = '01a2cccc-0000-7000-8000-0000000000b1';
    const clock = Date.UTC(2026, 11, 13, 12, 0, 0);
    const set = () => fs.writeFileSync(path.join(plans, `${W}.wakeup`), JSON.stringify({ thread: W, everyMinutes: 5, prompt: 'Go on.', setAt: (clock - 6 * 60e3) / 1000, expiresAt: (clock + 86400e3) / 1000 }));
    const sent = [];
    /* One machine's window with the conversation open: `onLook` runs when the wake-up there has been found due and the
       window looks whether the conversation is idle, the moment the other machine may be checking too. */
    const machine = (name, onLook = null) => {
      const open = new Map();
      let looked = false;
      const conv = { id: W, send: (text) => { sent.push(name); return Promise.resolve({ reason: 'endTurn', text }); }, on: () => () => {} };
      Object.defineProperty(conv, 'status', { get() { if (onLook && !looked) { looked = true; onLook(); } return 'idle'; } });
      open.set(W, conv);
      const part = wakeup.create({ ctx: { env: { CODEX_HOME: codexHome }, home: codexHome, wakeupTiming: { now: () => clock, tickMs: 0, settleMs: 0 } }, log: () => {}, open });
      return part;
    };
    set();
    const b = machine('b');
    const a = machine('a', () => { b.engine.checkWakeups(); });
    const n = await a.engine.checkWakeups();
    eq([sent, n], [['b'], 0], 'when two machines both have the conversation open and both find its wake-up due, one sends it and the other, which looked a moment later, does not');
    a.dispose(); b.dispose();

    /* Another machine in the middle of sending it: its claim is left alone, and an old one is taken over. */
    sent.length = 0;
    fs.rmSync(path.join(plans, `${W}.woke`), { force: true });
    const claim = path.join(plans, `${W}.waking`);
    fs.mkdirSync(claim);
    fs.writeFileSync(path.join(claim, 'owner.json'), JSON.stringify({ pid: 4242, host: OTHER, at: Date.now() }));
    const c1 = machine('c');
    const fresh = await c1.engine.checkWakeups();
    const past = (Date.now() - 10 * 60e3) / 1000;
    fs.utimesSync(claim, past, past);
    const old = await c1.engine.checkWakeups();
    eq([fresh, old, sent, fs.existsSync(claim)], [0, 1, ['c'], false],
      'a wake-up another machine is sending at the moment is not sent here as well, and a claim left by a machine that went away mid-send is taken over');
    c1.dispose();
  } catch (e) { bad(`wake-ups on two machines: ${(e && e.stack) || e}`); }

  /* ── the lock on the plugin's staging folder ── */
  try {
    const plugin = require(path.join(dir, 'plugin.js'));
    const stage = path.join(tmp('sh-stage'), 'codex');
    const lock = `${stage}.lock`;
    /* A process id no system gives out. */
    const NOBODY = 99999999;
    const hold = (owner, ageMs = 0) => {
      fs.rmSync(lock, { recursive: true, force: true });
      fs.mkdirSync(lock, { recursive: true });
      fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify(owner));
      if (ageMs) { const t = (Date.now() - ageMs) / 1000; fs.utimesSync(lock, t, t); }
    };
    const take = () => plugin.stageLock(stage, { waitMs: 400 }).then((release) => { release(); return 'taken'; }, (e) => (/too long/.test(e.message) ? 'waited' : e.message));
    hold({ pid: NOBODY, host: OTHER, at: Date.now() });
    const busy = await take();
    hold({ pid: NOBODY, host: ME, at: Date.now() });
    const gone = await take();
    hold({ pid: NOBODY, host: OTHER, at: Date.now() - 10 * 60e3 }, 10 * 60e3);
    const stale = await take();
    eq([busy, gone, stale], ['waited', 'taken', 'taken'],
      'another machine\'s install is waited for though its process id runs nowhere here; this machine\'s, whose process has gone, is taken over at once, and any is once old');
    const release = await plugin.stageLock(stage, { waitMs: 400 });
    let owner = null;
    try { owner = JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8')); } catch (_) { owner = null; }
    release();
    eq([owner && owner.pid, owner && owner.host, owner && Number.isFinite(owner.at), fs.existsSync(lock)], [process.pid, ME, true, false],
      'the lock says which machine and process took it, and goes once released');
  } catch (e) { bad(`the staging lock on two machines: ${(e && e.stack) || e}`); }
  ok('the shared home checks ran');
};
