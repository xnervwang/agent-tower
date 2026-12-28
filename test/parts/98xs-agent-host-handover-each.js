// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that a window of a newer build asks to hand its conversations over one at a time (host.js
 * retire(), relay.js), with the fake engine of test/fake-host-engine.js. Both hosts run in this process, each with an
 * engine of its own over one store of records, as two hosts share the files on disk:
 *
 *   - two conversations, one running a turn and one idle: the idle one goes to the newer host at once while the other
 *     stays in the earlier host; a message sent to each meanwhile runs once, the busy one's queued behind its turn there;
 *     a conversation started meanwhile starts in the newer host; once the turn and the queued one are over the busy
 *     conversation goes too, and the earlier host exits;
 *   - a message sent while the earlier host has let go of a conversation and the newer host is still opening it waits
 *     for it there and runs once;
 *   - an engine that leaves its programs to the next host (suspend(), adopt()): an idle conversation goes at once, and
 *     once what is left only has work going on (a timer) and no turn, the earlier host hands it over with its program
 *     running and exits; the newer host takes that program on, and a message sent to it then runs once;
 *   - relay.js wrap(): a message the earlier host turned away once it had let go of the conversation goes to the
 *     conversation opened here, once; one it took (the window sends it again marked `again`, or its operation id is
 *     among those the earlier host said the conversation took) is not sent again.
 *
 * The moments are fixed by the checks: a turn is held until the check lets it end, and the newer host's engine opens a
 * conversation only once the check opens its gate.
 */
const path = require('path');
const fs = require('fs');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const what = (end) => (typeof end === 'string' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  /* A send's answer, or 'unanswered' after `ms`. */
  const answer = (p, ms = 8000) => Promise.race([p, wait(ms).then(() => 'unanswered')]);
  const OLD = 1000;
  const NEW = 2000;
  /* The message whose turn works until the check lets it end. */
  const HOLD = 'hold';

  function setUp(name, { keeps = false } = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const holds = [];
    /* Conversation ids the newer host's engine opens only once the check resolves their gate. */
    const gates = new Map();
    const logs = [];
    const hosts = [];
    /* How many times each text reached a conversation's record, by conversation. */
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text).length);
    /* With `keeps`: suspend() leaves the conversations that have something going for the next host (store.left), and
       adopt() takes them on, as an engine that leaves its programs running does. */
    const counts = { suspended: 0, adopted: [] };
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
      /* A message HOLD begins a turn that works until release(); a message sent meanwhile is held behind it (userMessage
         `held`), as Claude Code's and OpenCode's engines hold one, and runs once the turn is over. */
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        const subs = new Set();
        let turn = null;
        let held = 0;
        w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
        /* One named in store.follows shows, in the earlier build's host, a turn that a process it did not start runs, as
           Claude Code's engine follows a program an earlier window or host left (followsOnly()). */
        const followed = () => build === 'b1' && !!store.follows && store.follows.has(conv.id);
        w.followsOnly = () => followed();
        Object.defineProperty(w, 'status', { get: () => (followed() ? 'working' : conv.status), set: (v) => { conv.status = v; }, configurable: true });
        const emit = (ev) => { for (const fn of [...subs]) fn(ev); };
        w.send = (text, extra) => {
          if (turn) {
            const messageId = `held${++held}`;
            emit({ type: 'userMessage', text, messageId, held: true, at: Date.now() });
            return turn.then(() => { emit({ type: 'userMessage', text, messageId, synthetic: true, at: Date.now() }); return conv.send(text, extra); });
          }
          if (text !== HOLD) return conv.send(text, extra);
          const turnId = `hold${holds.length + 1}`;
          conv.status = 'working';
          emit({ type: 'turnStart', turnId, at: Date.now() });
          emit({ type: 'userMessage', text, at: Date.now() });
          turn = new Promise((resolve) => {
            holds.push(() => {
              conv.status = 'idle';
              const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
              emit(end);
              turn = null;
              resolve(end);
            });
          });
          return turn;
        };
        wrapped.set(conv, w);
        return w;
      };
      return {
        ...fake.engine,
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => { const g = build !== 'b1' ? gates.get(id) : null; if (g) await g.promise; return wrap(await fake.engine.session(id)); },
        ...(keeps ? {
          suspend: async () => { counts.suspended += 1; store.left = [...fake.live.keys()]; fake.live.clear(); },
          adopt: async () => {
            const out = [];
            for (const id of (store.left || []).splice(0)) { counts.adopted.push(id); out.push({ conv: wrap(await fake.engine.session(id)), replaysTurn: '' }); }
            return { conversations: out, start: () => {} };
          },
        } : {}),
      };
    };
    const release = () => { for (const end of holds.splice(0)) end(); };
    const makeHost = (build, installed) => {
      const engine = engineFor(build);
      /* stopsEarlier off: the hand-over one conversation at a time that these checks follow, which on an update now has
         the newer host stop the earlier host's conversations instead (host.js stopEarlier(), 98xt-agent-host-relay-upgrade.js). */
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100, stopsEarlier: false,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const starts = [];
    const windows = [];
    const window = (build, loadedAt, installed) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => {
          const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed, version: 't' }, () => true);
          const b = claimed ? path.basename(claimed).slice(5, -3) : build;
          starts.push(b);
          return makeHost(b, claimed ? handoff.readClaim(d).installed : installed).listen();
        },
        engines: { opencode: { channels: () => [], storageDir: base } } });
      windows.push(w);
      return w;
    };
    const gate = (id) => { const g = {}; g.promise = new Promise((r) => { g.open = r; }); gates.set(id, g); return g; };
    const tearDown = async () => {
      release();
      for (const g of gates.values()) g.open();
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, store, holds, release, logs, hosts, makeHost, window, starts, said, gate, tearDown, counts };
  }

  /* ── Two conversations, one running a turn, one idle: one at a time, each once its turn is over ── */
  {
    const k = setUp('each-two');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await w1.createSession(k.base, {});
      await busy.history();
      const idle = await w1.createSession(k.base, {});
      await idle.history();
      eq(what(await answer(idle.send('hello'))), 'turnEnd', 'the idle conversation has had a turn, which is over');
      const bKey = `opencode:${busy.id}`;
      const iKey = `opencode:${idle.id}`;
      const running = busy.send(HOLD);
      await until(() => k.holds.length === 1 && h1.busy(bKey));
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      const h2 = await until(() => k.hosts.find((h) => h.build === 'b2' && !h.exited && h.records.has(iKey) && !h.records.get(iKey).relay), 8000);
      eq([!!h2, h1.exited || false, h1.records.has(bKey), h1.records.has(iKey)], [true, false, true, false],
        'a window of a build installed later has the idle conversation go to the newer host at once, and the one whose turn runs stay in the earlier host');
      eq([!!h2 && !!h2.records.get(bKey) && !!h2.records.get(bKey).relay, k.starts.filter((b) => b !== 'b2')], [true, []],
        'the newer host relays the busy one from the earlier host, and no window started a host of the earlier build');
      const toIdle = await answer(idle.send('to the idle one'));
      eq([what(toIdle), k.said(idle.id, 'to the idle one')], ['turnEnd', 1], 'a message to the conversation that went runs once, in the newer host');
      const toBusy = busy.send('to the busy one');
      await until(() => (h1.records.get(bKey) || { held: new Set() }).held.size === 1);
      eq([h1.records.has(bKey), k.said(busy.id, 'to the busy one')], [true, 0], 'a message to the busy one waits behind its turn in the earlier host');
      const fresh = await w1.createSession(k.base, {});
      await fresh.history();
      const fKey = `opencode:${fresh.id}`;
      eq([!!h2 && h2.records.has(fKey) && !h2.records.get(fKey).relay, h1.records.has(fKey)], [true, false], 'a conversation started meanwhile starts in the newer host');
      k.release();
      const end = await answer(running);
      const queued = await answer(toBusy);
      await until(() => h1.exited, 5000);
      const now = h2 && h2.records.get(bKey);
      eq([what(end), what(queued), k.said(busy.id, 'to the busy one')], ['turnEnd', 'turnEnd', 1],
        'the turn ends in the earlier host as it would have, and the message held behind it runs once after it');
      eq([h1.exited === true, !!now && !now.relay, !!h2 && !h2.exited], [true, true, true], 'then the busy conversation goes to the newer host too, and the earlier host exits');
      const after = await answer(busy.send('after the move'));
      eq([what(after), k.said(busy.id, 'after the move')], ['turnEnd', 1], 'a message to it runs once there');
      const leases = fs.readdirSync(k.d.leases).map((f) => JSON.parse(fs.readFileSync(path.join(k.d.leases, f), 'utf8')).instanceId);
      eq([leases.length, leases.every((x) => x === h2.instanceId), fs.existsSync(path.join(k.d.instances, h1.instanceId))], [3, true, false],
        'the newer host holds the lease of each of the three conversations, and the earlier host left no folder');
      const moves = k.logs.filter((l) => /^b1: .* moves to the newer host/.test(l)).map((l) => (l.includes(idle.id) ? 'idle' : l.includes(busy.id) ? 'busy' : '?'));
      eq(moves, ['idle', 'busy'], 'the earlier host let go of the idle conversation first, then of the busy one');
    } catch (e) {
      bad(`a hand-over one conversation at a time: ${(e && e.stack) || e}; host log: ${k.logs.slice(-20).join(' | ').slice(0, 3000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A turn the earlier host only follows, run by a process it did not start: it goes at once ── */
  {
    const k = setUp('each-follows');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      eq(what(await answer(c.send('hello'))), 'turnEnd', 'follows: the conversation has had a turn');
      const key = `opencode:${c.id}`;
      k.store.follows = new Set([c.id]);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 8000);
      const h2 = k.hosts.find((h) => h.build === 'b2' && !h.exited);
      eq([h1.exited === true, !!h2 && !!h2.records.get(key) && !h2.records.get(key).relay], [true, true],
        'follows: a conversation whose turn runs in a process the earlier host only follows goes to the newer host, and the earlier host exits');
      eq(k.logs.filter((l) => l === `b1: ${key} moves to the newer host: the turn it shows runs in a process this host only follows, which goes on there`).length, 1,
        'follows: and the earlier host says why it let it go');
    } catch (e) {
      bad(`a turn the earlier host only follows: ${(e && e.stack) || e}; host log: ${k.logs.slice(-20).join(' | ').slice(0, 3000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A message sent as the conversation changes hosts ── */
  {
    const k = setUp('each-moment');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const key = `opencode:${c.id}`;
      const running = c.send(HOLD);
      await until(() => k.holds.length === 1 && h1.busy(key));
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      const h2 = await until(() => k.hosts.find((h) => h.build === 'b2' && !h.exited && h.records.has(key) && h.records.get(key).relay), 8000);
      eq(!!h2, true, 'the newer host relays the conversation while its turn runs in the earlier host');
      /* The window sends the message whose turn runs again to the newer host, as its connection to the earlier one went. */
      const again = await until(() => k.logs.some((l) => l.startsWith(`b2: opencode:${c.id}: message `)), 8000);
      eq(again, true, 'the window sends the running message again to the newer host, which relays it to the earlier one');
      const g = k.gate(c.id);
      k.release();
      eq(what(await answer(running)), 'turnEnd', 'its turn ends in the earlier host');
      await until(() => h1.exited, 5000);
      eq([h1.exited === true, !!h2 && h2.records.get(key) && !!h2.records.get(key).relay], [true, true],
        'the earlier host let go of it and exited, and the newer host is still opening it');
      const during = c.send('as it changes hosts');
      await wait(200);
      eq(k.said(c.id, 'as it changes hosts'), 0, 'a message sent then waits for the newer host to have it open');
      g.open();
      eq([what(await answer(during)), k.said(c.id, 'as it changes hosts'), !!h2.records.get(key) && !h2.records.get(key).relay], ['turnEnd', 1, true],
        'once it is open there the message runs once, there');
    } catch (e) {
      bad(`a message as a conversation changes hosts: ${(e && e.stack) || e}; host log: ${k.logs.slice(-20).join(' | ').slice(0, 3000)}`);
    } finally { if (process.env.DEBUG_EACH) require('fs').writeFileSync(process.env.DEBUG_EACH, k.logs.join('\n')); await k.tearDown(); }
  }

  /* ── What is left has work going on and no turn: handed over with its program running ── */
  {
    const k = setUp('each-left', { keeps: true });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const idle = await w1.createSession(k.base, {});
      await idle.history();
      const timer = await w1.createSession(k.base, {});
      await timer.history();
      eq([what(await answer(idle.send('hello'))), what(await answer(timer.send('pend')))], ['turnEnd', 'turnEnd'], 'one conversation is idle, the other has a timer left once its turn is over');
      const tKey = `opencode:${timer.id}`;
      const iKey = `opencode:${idle.id}`;
      eq(h1.busy(tKey), true, 'the timer keeps that one busy');
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 8000);
      const h2 = k.hosts.find((h) => h.build === 'b2' && !h.exited);
      const there = (key) => !!h2 && !!h2.records.get(key) && !h2.records.get(key).relay;
      await until(() => there(tKey) && there(iKey), 5000);
      eq([h1.exited === true, k.counts.suspended, k.counts.adopted, there(iKey), there(tKey)], [true, 1, [timer.id], true, true],
        'the idle one goes at once; the one left with its timer goes with its program running once nothing else is left, and the newer host takes that program on');
      const moves = k.logs.filter((l) => /^b1: .* moves to the newer host/.test(l)).length;
      const left = k.logs.some((l) => /^b1: 1 conversation\(s\) left, each with work going on and no turn/.test(l));
      eq([moves, left], [1, true], 'the earlier host let go of the idle one by itself, then handed over the one left as it runs');
      const after = await answer(timer.send('after the move'));
      eq([what(after), k.said(timer.id, 'after the move'), h2.busy(tKey)], ['turnEnd', 1, true], 'a message to it runs once in the newer host, its timer still there');
    } catch (e) {
      bad(`what is left handed over with its program: ${(e && e.stack) || e}; host log: ${k.logs.slice(-20).join(' | ').slice(0, 3000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── relay.js wrap() ── */
  try {
    const relay = H('relay.js');
    const sent = { remote: [], local: [] };
    const subsOf = () => { const subs = new Set(); return { subs, on: (fn) => { subs.add(fn); return () => subs.delete(fn); }, emit: (ev) => { for (const fn of [...subs]) fn(ev); } }; };
    const r = subsOf();
    let refuse = null;
    const inner = { id: 's1', status: 'idle', title: 'remote', on: r.on, send: (text) => { sent.remote.push(text); return new Promise((res) => { refuse = () => res(null); }); }, dispose() {} };
    const w = relay.wrap(inner);
    const heard = [];
    w.conv.on((ev) => heard.push(ev.type));
    r.emit({ type: 'text' });
    const going = w.conv.send('turned away');
    w.moving();
    refuse();
    const l = subsOf();
    const local = { id: 's1', status: 'idle', title: 'local', on: l.on, send: (text) => { sent.local.push(text); return Promise.resolve({ type: 'turnEnd' }); }, dispose() {} };
    await wait(10);
    w.swapTo(local);
    const out = await going;
    l.emit({ type: 'turnEnd' });
    r.emit({ type: 'text' });
    eq([sent.remote, sent.local, out && out.type, w.conv.title, heard], [['turned away'], ['turned away'], 'turnEnd', 'local', ['text', 'turnEnd']],
      'a message the earlier host turned away as it let go goes to the conversation here once, whose events and fields the stand-in gives from then on');
    const r2 = subsOf();
    const took = { id: 's2', status: 'idle', on: r2.on, send: () => Promise.resolve(undefined), dispose() {} };
    const w2 = relay.wrap(took);
    const p = w2.conv.send('taken');
    w2.moving();
    w2.swapTo({ id: 's2', on: subsOf().on, send: () => { throw new Error('sent again'); }, dispose() {} });
    eq(what(await p), 'sent', 'one the earlier host took is not sent again');
    /* Turned away by the earlier host that had let go (null), but taken there before the window's connection went. */
    const late = async (how, ops) => {
      const tries = { local: 0 };
      const w3 = relay.wrap({ id: 's3', status: 'idle', on: subsOf().on, send: () => Promise.resolve(null), dispose() {} });
      w3.moving(ops);
      const q = w3.conv.send('late', undefined, how);
      w3.swapTo({ id: 's3', on: subsOf().on, send: () => { tries.local += 1; return Promise.resolve({ type: 'turnEnd' }); }, dispose() {} });
      return [what(await q), tries.local];
    };
    eq([await late({ op: 'aa11bb22', again: true }, []), await late({ op: 'aa11bb22' }, ['aa11bb22']), await late({ op: 'aa11bb22' }, ['cc33dd44'])],
      [['sent', 0], ['sent', 0], ['turnEnd', 1]],
      'a window\'s message sent again marked as taken, or one the earlier host said the conversation took, is not sent a second time; any other goes once');
  } catch (e) {
    bad(`relay.js wrap(): ${(e && e.stack) || e}`);
  }
};
