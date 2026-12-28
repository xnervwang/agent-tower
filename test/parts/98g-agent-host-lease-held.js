// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host whose lock another host took as stale while its process still ran (host.js takeLock()): the
 * conversations it has open stay its own (leases.js), and it hands them over once it answers again (reviewLock(),
 * retire()), or is ended when a window's user asks (endHeld). With the fake engine of test/fake-host-engine.js; the host
 * that lost its lock runs in this process under the process number and start of a `sleep` of this check's, as the
 * leases, lock and stamps of a host of another process name it, and the lock is moved aside as a host that took it as
 * stale moves it.
 *
 *   - leases: one whose holder's process runs, started when the lease says, stands; one of a process that is gone, of
 *     another start, of this process, or with no start (from an earlier build) is taken over;
 *   - the host that took the lock opens none of the conversations the other has open (no session() of its engine), the
 *     window hearing why with the process named, and that host's journal of it stays; once the other looks at the lock
 *     it hands them over one at a time, leaving the fixed entry to the host that holds it, and that host relays them:
 *     the window hears that each may open, opens them, a turn running there ends once, the conversation then goes to
 *     the host that holds the lock, and the other exits;
 *   - endHeld: a host asked to end one that holds a conversation here ends its process once it is that host (its start,
 *     or on Windows its command line), takes on what it left, and the conversation then opens; a process it cannot tell
 *     so is left running; one that exits on its own is taken on from all the same;
 *   - the lock gone, or naming a process that is gone, while the entry is still the host's: the host takes it again.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the held host is a sleep process, which these checks start on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createLeases } = H('leases.js');
  const { createJournal } = H('journal.js');
  const { removeAside } = H('files.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
  /* The host counts a killed process as gone once it is a zombie; it leaves the process table only when this process,
     its parent, reaps it on a later turn of the event loop. */
  const reaped = (pid) => until(() => gone(pid), 3000);
  const deadPid = cp.spawnSync('true').pid;
  const sleepers = [];
  const sleeper = async () => {
    const s = cp.spawn('sleep', ['300'], { stdio: 'ignore' });
    sleepers.push(s);
    const start = await until(() => procStart.startOf(s.pid), 5000);
    return { pid: s.pid, start, proc: s };
  };
  const failOf = (p) => Promise.resolve(p).then(() => null, (e) => e);
  const HOLD = 'hold';

  /* ── Leases ── */
  {
    const s = await sleeper();
    const dir = tmp('lease-held-leases');
    const a = createLeases({ dir, self: { instanceId: 'aaaa', pid: s.pid, start: s.start } });
    const b = createLeases({ dir, self: { instanceId: 'bbbb', pid: process.pid, start: procStart.startOf(process.pid) } });
    eq((await a.acquire('opencode', 'l1')).ok, true, 'a host takes a free lease');
    eq(a.holder('opencode', 'l1').start, s.start, "the lease names its holder's start");
    const refused = await b.acquire('opencode', 'l1');
    eq([refused.ok, refused.holder && refused.holder.instanceId], [false, 'aaaa'], "another instance's lease stands while the process it names runs, started when it says");
    const write = (id, h) => fs.writeFileSync(b.fileOf('opencode', id), JSON.stringify({ engine: 'opencode', id, at: Date.now(), ...h }));
    write('l2', { instanceId: 'cccc', pid: s.pid, start: `${s.start}9` });
    write('l3', { instanceId: 'dddd', pid: deadPid, start: '1' });
    write('l4', { instanceId: 'eeee', pid: s.pid });
    write('l5', { instanceId: 'ffff', pid: process.pid, start: procStart.startOf(process.pid) });
    const took = [];
    for (const id of ['l2', 'l3', 'l4', 'l5']) took.push((await b.acquire('opencode', id)).ok);
    eq(took, [true, true, true, true], 'a lease of a process of another start, of one that is gone, with no start, or of this process is one left over, and taken over');
  }

  function setUp(name, over = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const holds = [];
    const logs = [];
    const hosts = [];
    const windows = [];
    /* How many times each host's engine opened each conversation. */
    const opened = new Map();
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text).length);
    const engineFor = (tag) => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
      /* HOLD begins a turn that works until release(). */
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        const subs = new Set();
        w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
        const emit = (ev) => { for (const fn of [...subs]) fn(ev); };
        w.send = (text, extra) => {
          if (text !== HOLD) return conv.send(text, extra);
          const turnId = `hold${holds.length + 1}`;
          conv.status = 'working';
          emit({ type: 'turnStart', turnId, at: Date.now() });
          emit({ type: 'userMessage', text, at: Date.now() });
          const rec = store.records.get(conv.id);
          if (rec) rec.events.push({ type: 'userMessage', text, at: Date.now() });
          return new Promise((resolve) => {
            holds.push(() => {
              conv.status = 'idle';
              const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
              emit(end);
              resolve(end);
            });
          });
        };
        wrapped.set(conv, w);
        return w;
      };
      return {
        ...fake.engine,
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => { opened.set(`${tag}:${id}`, (opened.get(`${tag}:${id}`) || 0) + 1); return wrap(await fake.engine.session(id)); },
      };
    };
    const makeHost = (tag, more = {}) => {
      const engine = engineFor(tag);
      const h = createHost({ d, version: 't', build: 'b1', installed: 1, log: (l) => logs.push(`${tag}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
        heldCheckMs: 50, makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        onExit: () => { h.exited = true; }, ...over, ...more });
      h.tag = tag;
      hosts.push(h);
      return h;
    };
    const window = () => {
      const w = remote.createBackend({ dirs: d, version: 't', build: 'b1', loadedAt: 100, installed: 1, reconnectMs: 100, connectMs: 3000, notice: () => {}, start: () => {},
        engines: { opencode: { channels: () => [], storageDir: base } } });
      w.heard = [];
      w.onDidChangeSessions((e) => { if (e && e.released === true) w.heard.push(e.sessionId); });
      windows.push(w);
      return w;
    };
    const release = () => { for (const end of holds.splice(0)) end(); };
    const tearDown = async () => {
      release();
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, store, holds, logs, hosts, opened, said, makeHost, window, release, tearDown };
  }

  /* ── A host that lost its lock while it still ran hands its conversations over once it answers again ── */
  {
    const k = setUp('lease-held-handover');
    const s = await sleeper();
    try {
      const a = k.makeHost('a', { pid: s.pid, start: s.start, checkMs: 600000 });
      eq(await a.listen(), { listening: true }, 'the first host listens');
      const wa = k.window();
      const busy = await wa.createSession(k.base, {});
      await busy.history();
      const idle = await wa.createSession(k.base, {});
      await idle.history();
      await wa.listSessions();
      const idleEnd = await Promise.race([idle.send('hello'), wait(5000).then(() => 'unanswered')]);
      const running = busy.send(HOLD);
      const bKey = `opencode:${busy.id}`;
      const iKey = `opencode:${idle.id}`;
      await until(() => k.holds.length === 1 && a.busy(bKey));
      const journalDir = createJournal({ dir: k.d.conversations }).folderOf(bKey);
      eq([idleEnd && idleEnd.type, a.busy(bKey), fs.existsSync(journalDir)], ['turnEnd', true, true], 'in the first host one conversation runs a turn and the other has had one');

      /* The lock is moved aside as a host that finds it stale moves it, and that host listens. */
      removeAside(k.d.lock);
      const b = k.makeHost('b');
      eq(await b.listen(), { listening: true }, 'the host that took the lock listens');
      const wb = k.window();
      await wb.listSessions();
      const refused = await failOf(wb.session(busy.id, {}));
      const detail = refused && refused.detail;
      eq([refused && refused.code, detail && detail.instanceId, detail && detail.pid, detail && Array.isArray(detail.conversations) ? detail.conversations.map((c) => c.id).sort() : null],
        ['leaseHeld', a.instanceId, s.pid, [busy.id, idle.id].sort()],
        'a window that asks the host that took the lock for a conversation the first host has open hears why, with that host\'s process and the conversations it has open');
      eq([k.opened.get(`b:${busy.id}`) || 0, b.records.has(bKey), fs.existsSync(journalDir)], [0, false, true],
        'that host does not open it, nor start a program of it, and the first host\'s journal of it stays');

      /* The first host answers again and looks at the lock. */
      if (typeof a.reviewLock === 'function') a.reviewLock();
      const retiring = await until(() => fs.existsSync(path.join(k.d.instances, a.instanceId, 'retiring.json')), 3000);
      const hello = await remote.askHost('conversations', { d: k.d }).then((r) => Array.isArray(r), () => false);
      eq([!!retiring, hello], [true, true], 'the first host, finding the lock taken, hands its conversations over one at a time, and leaves the fixed entry to the host that holds the lock');
      const heard = await until(() => [busy.id, idle.id].every((id) => wb.heard.includes(id)), 5000);
      eq(!!heard, true, 'the window hears that each of the first host\'s conversations may open');
      const relayed = await until(() => { const r = b.records.get(bKey); return r && r.relay ? r : null; }, 5000);
      const idleHere = await until(() => { const r = b.records.get(iKey); return r && !r.relay ? r : null; }, 5000);
      eq([!!relayed, !!idleHere], [true, true], 'the host that holds the lock relays the busy one and opens the idle one, which the first host let go of at once');
      const seen = await wb.session(busy.id, {});
      eq(!!seen, true, 'the window opens the busy one through it');
      k.release();
      const end = await Promise.race([running, wait(5000).then(() => 'unanswered')]);
      const exited = await until(() => a.exited, 8000);
      const home = await until(() => { const r = b.records.get(bKey); return r && !r.relay ? r : null; }, 5000);
      eq([end && end.type, k.said(busy.id, HOLD), !!exited, !!home, k.opened.get(`b:${busy.id}`) || 0], ['turnEnd', 1, true, true, 1],
        'the turn ends there once; the busy conversation then goes to the host that holds the lock, which opens it once, and the first host exits');
      const after = await Promise.race([seen.send('after'), wait(5000).then(() => 'unanswered')]);
      eq([after && after.type, k.said(busy.id, 'after')], ['turnEnd', 1], 'a message to it then runs once there');
    } catch (e) {
      bad(`a host that lost its lock hands its conversations over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-24).join(' | ').slice(0, 3600)}`);
    } finally { await k.tearDown(); }
  }

  /* The lease and the journal of a conversation a host of a `sleep` holds, as one whose lock was taken would leave
     them. */
  const holdBy = (d, s, iid, id, start = s.start) => {
    const leases = createLeases({ dir: d.leases, self: { instanceId: iid, pid: s.pid, start } });
    const j = createJournal({ dir: d.conversations });
    j.setWriter({ instance: iid, pid: s.pid, start, build: 'b0', version: 't', installed: 1 });
    const w = j.start(`opencode:${id}`, { engine: 'opencode', id, cwd: d.base, epoch: 'e1', base: [] });
    w.append(1, { type: 'turnStart', turnId: 't1' });
    w.close();
    return { leases, folder: j.folderOf(`opencode:${id}`) };
  };

  /* ── Ending a host that holds a conversation and does not answer ── */
  {
    const k = setUp('lease-held-end');
    const s = await sleeper();
    try {
      k.store.records.set('x1', { title: 'held', cwd: k.base, events: [] });
      const iid = 'feedfacefeedface';
      const held = holdBy(k.d, s, iid, 'x1');
      await held.leases.acquire('opencode', 'x1');
      const c = k.makeHost('c');
      eq(await c.listen(), { listening: true }, 'a host listens beside one that holds a conversation');
      const w = k.window();
      await w.listSessions();
      const refused = await failOf(w.session('x1', {}));
      eq([refused && refused.code, refused && refused.detail && refused.detail.pid, fs.existsSync(held.folder)], ['leaseHeld', s.pid, true],
        'it does not open that conversation, and leaves its journal');
      const wrong = await remote.askHost('endHeld', { d: k.d, params: { instanceId: iid, pid: s.pid + 1 } }).catch((e) => ({ error: e.message }));
      eq([wrong && wrong.ended, gone(s.pid)], [false, false], 'asked to end a process the host does not hold the conversation, it ends nothing');
      const ended = typeof w.endHeldHost === 'function' ? await w.endHeldHost({ instanceId: iid, pid: s.pid }).catch((e) => ({ error: e.message })) : null;
      eq([ended && ended.ended, ended && Array.isArray(ended.conversations) ? ended.conversations.map((x) => x.id) : null, await reaped(s.pid), fs.existsSync(held.folder)],
        [true, ['x1'], true, false],
        'asked by the window (endHeldHost) to end the host that holds it, it ends that process, takes on what it left (its journal goes), and answers once that is done');
      const heard = await until(() => w.heard.includes('x1'), 3000);
      const conv = await w.session('x1', {});
      eq([!!heard, !!conv, k.opened.get('c:x1') || 0], [true, true, 1], 'the window hears that the conversation may open, and it opens there');
    } catch (e) {
      bad(`ending a host that holds a conversation: ${(e && e.stack) || e}; host log: ${k.logs.slice(-16).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── On Windows, where no start is read: its command line tells ── */
  {
    const k = setUp('lease-held-win');
    const s = await sleeper();
    let line = 'C:\\Program Files\\Other\\node.exe C:\\Other\\main.js';
    try {
      k.store.records.set('w1', { title: 'held', cwd: k.base, events: [] });
      const iid = 'facefeedfacefeed';
      const held = holdBy(k.d, s, iid, 'w1', null);
      await held.leases.acquire('opencode', 'w1');
      const c = k.makeHost('c', { platform: 'win32', commandLineOf: async () => line });
      await c.listen();
      const w = k.window();
      await w.listSessions();
      const refused = await failOf(w.session('w1', {}));
      eq(refused && refused.code, 'leaseHeld', 'a lease that names no start stands while its process runs, as on Windows');
      const other = await remote.askHost('endHeld', { d: k.d, params: { instanceId: iid, pid: s.pid } }).catch((e) => ({ error: e.message }));
      eq([other && other.ended, other && other.reason, gone(s.pid)], [false, 'unknown', false], 'a process whose command line is not this home folder\'s host is left running');
      line = `"C:\\node.exe" ${path.join(k.base, 'run', 'pc', 'host', '1.0.0-abc', 'src', 'agent-host', 'main.js')}`;
      const ended = await remote.askHost('endHeld', { d: k.d, params: { instanceId: iid, pid: s.pid } }).catch((e) => ({ error: e.message }));
      eq([ended && ended.ended, await reaped(s.pid)], [true, true], 'one whose command line is that host\'s is ended');
    } catch (e) {
      bad(`ending a held host by its command line: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A held host that exits on its own ── */
  {
    const k = setUp('lease-held-exits');
    const s = await sleeper();
    try {
      k.store.records.set('y1', { title: 'held', cwd: k.base, events: [] });
      const held = holdBy(k.d, s, 'beefbeefbeefbeef', 'y1');
      await held.leases.acquire('opencode', 'y1');
      const c = k.makeHost('c');
      await c.listen();
      const w = k.window();
      await w.listSessions();
      const refused = await failOf(w.session('y1', {}));
      eq(refused && refused.code, 'leaseHeld', 'the conversation does not open while the host that holds it runs');
      await new Promise((r) => { s.proc.once('exit', r); s.proc.kill('SIGKILL'); });
      const heard = await until(() => w.heard.includes('y1'), 5000);
      const cleared = !fs.existsSync(held.folder);
      const conv = await w.session('y1', {});
      eq([!!heard, cleared, !!conv], [true, true, true],
        'once that host has gone, the host takes on what it left, the window hears that the conversation may open, and it opens');
    } catch (e) {
      bad(`a held host that exits: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The lock gone while the entry is still the host's ── */
  {
    const k = setUp('lease-held-relock');
    try {
      const h = k.makeHost('h', { checkMs: 50 });
      await h.listen();
      const lockId = () => { try { return JSON.parse(fs.readFileSync(path.join(k.d.lock, 'instance.json'), 'utf8')).instanceId; } catch (_) { return ''; } };
      removeAside(k.d.lock);
      const again = await until(() => lockId() === h.instanceId, 3000);
      fs.mkdirSync(k.d.lock, { recursive: true });
      fs.writeFileSync(path.join(k.d.lock, 'instance.json'), JSON.stringify({ instanceId: 'dead', pid: deadPid, start: '1', at: Date.now() }));
      const back = await until(() => lockId() === h.instanceId, 3000);
      const answers = await remote.askHost('conversations', { d: k.d }).then((r) => Array.isArray(r), () => false);
      eq([!!again, !!back, answers, h.exited || false], [true, true, true, false],
        'a host whose lock is gone, or names a process that is gone, while its entry is still its own takes the lock again and goes on answering');
    } catch (e) {
      bad(`taking the lock again: ${(e && e.stack) || e}; host log: ${k.logs.slice(-8).join(' | ').slice(0, 1600)}`);
    } finally { await k.tearDown(); }
  }

  for (const x of sleepers) { if (!gone(x.pid)) x.kill('SIGKILL'); }
  ok('the hosts stopped');
};
