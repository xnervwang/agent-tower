// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's listings (src/agent-host/listings.js): one at a time in each lane, the asks of one connection with the same
 * options sharing a run, and none started while a message handed to a conversation has not been taken, for a while at
 * most. A listing that waits for its program's answers holds back neither another lane's listings nor, once it ends, the
 * next one of its own lane for as long as it took; one that ends slowMs or more after its ask is logged. Then a host with the
 * fake engine of test/fake-host-engine.js, asked for three listings at once by a connection whose message comes while
 * the first of them runs: the conversation takes in the message, over a few turns of the event loop, before the next
 * listing starts, and the two asks with the same options are answered by one listing.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createListings } = H('listings.js');
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { handshake } = H('client.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const turn = () => new Promise((r) => setImmediate(r));

  /* ── The queue alone ── */
  {
    const runs = [];
    let open = null;
    const gate = new Promise((r) => { open = r; });
    const q = createListings({ gapMaxMs: 0 });
    let started = null;
    const first = new Promise((r) => { started = r; });
    const a = q.run('k', () => { runs.push('a'); started(); return gate.then(() => 'first'); });
    await first;
    /* Asked while the first runs: the two with the same key share the next run, the other has one of its own. */
    const b = q.run('k', () => { runs.push('b'); return 'second'; });
    const c = q.run('k', () => { runs.push('c'); return 'not run'; });
    const d = q.run('other', () => { runs.push('d'); return 'third'; });
    eq(q.size(), 3, 'one listing runs and two wait, the asks with the same key counted as one');
    open();
    eq(await Promise.all([a, b, c, d]), ['first', 'second', 'second', 'third'],
      'an ask made while the same listing waits gets the answer of that run');
    eq(runs, ['a', 'b', 'd'], 'the listings ran one after another, the shared one once');
  }
  {
    let hold = true;
    const runs = [];
    const q = createListings({ gapMaxMs: 0, holdStepMs: 1, holding: () => hold });
    const p = q.run('', () => { runs.push('x'); return 1; });
    await turn();
    await turn();
    eq(runs, [], 'while it is told to hold, no listing starts');
    hold = false;
    eq(await p, 1, 'and it runs once the hold ends');
    const waiting = createListings({ holding: () => true, holdStepMs: 1 });
    const refused = waiting.run('', () => 'ran').then(() => 'answered', (e) => e.message);
    waiting.stop(new Error('stopping'));
    eq(await refused, 'stopping', 'a listing still waiting when the queue stops is refused');
  }

  /* What a listing gives within a second, else 'not yet'. */
  const soon = (x) => Promise.race([x, new Promise((r) => setTimeout(() => r('not yet'), 1000))]);
  /* A clock the checks move by hand, and timers that fire when it reaches them. */
  const clock = () => {
    let t = 0;
    const timers = [];
    return {
      now: () => t,
      setTimer: (fn, ms) => { const x = { at: t + ms, fn, ms }; timers.push(x); return x; },
      clearTimer: (x) => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); },
      delays: () => timers.map((x) => x.ms),
      async advance(ms) {
        t += ms;
        for (let x = timers.find((y) => y.at <= t); x; x = timers.find((y) => y.at <= t)) { timers.splice(timers.indexOf(x), 1); x.fn(); await turn(); await turn(); }
        await turn(); await turn();
      },
    };
  };
  {
    /* Two lanes: a Codex listing that waits for its app-server's answers, and Claude Code's listings meanwhile. */
    const runs = [];
    let answer = null;
    const q = createListings({ gapMaxMs: 0 });
    const slow = q.run('a', () => { runs.push('codex'); return new Promise((r) => { answer = r; }); }, 'codex');
    await turn(); await turn();
    const quick = await soon(q.run('b', () => { runs.push('claude 1'); return 'one'; }, 'claude'));
    const next = await soon(q.run('c', () => { runs.push('claude 2'); return 'two'; }, 'claude'));
    eq([quick, next, runs], ['one', 'two', ['codex', 'claude 1', 'claude 2']], 'a listing of one lane that waits for its program does not hold back the listings of another lane');
    let third = false;
    const queued = q.run('d', () => { third = true; return 'three'; }, 'codex');
    await turn(); await turn();
    eq([third, q.size()], [false, 2], 'in its own lane the next listing waits for it, one at a time');
    if (answer) answer('first');
    eq(await soon(Promise.all([slow, queued])), ['first', 'three'], 'the next listing runs once the first has ended');
  }
  {
    /* The gap after a listing is how long the thread was busy while it ran, not how long it took. */
    const c = clock();
    let busy = 0;
    let done = null;
    const q = createListings({ now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, busy: () => busy });
    const a = q.run('a', () => new Promise((r) => { done = r; }));
    await turn(); await turn();
    await c.advance(1500);
    busy += 30;
    done('waited');
    await a;
    let started = false;
    const b = q.run('b', () => { started = true; return 'next'; });
    await turn(); await turn();
    eq([started, c.delays()], [false, [30]], 'the gap after a listing is the 30 ms it kept the thread busy, not the 1.5 s it waited for its program');
    await c.advance(30);
    eq([started, await soon(b)], [true, 'next'], 'the next listing starts once that gap is over');
    let sync = null;
    const d = q.run('d', () => { busy += 800; c.now(); return new Promise((r) => { sync = r; }); });
    await c.advance(2000);
    if (sync) sync('busy');
    await soon(d);
    q.run('e', () => 'after');
    await turn(); await turn();
    eq(c.delays(), [800], 'a listing that kept the thread busy for 800 ms waits as long before the next');
    await c.advance(800);
  }
  {
    /* A message whose program takes seconds to start holds a listing for HOLD_MAX_MS at most after it was asked. */
    const c = clock();
    let ran = false;
    const q = createListings({ now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, holding: () => true, holdStepMs: 50, holdMaxMs: 2000 });
    const p = q.run('', () => { ran = true; return 'listed'; });
    await c.advance(1950);
    eq(ran, false, 'a listing asked while a message has not reached its program waits for it');
    await c.advance(100);
    eq([ran, await soon(p)], [true, 'listed'], 'for at most HOLD_MAX_MS after it was asked, then it runs though the message has not reached its program yet');
  }
  {
    /* A listing that ends slowMs or more after it was asked is logged with how long it waited to start and ran; a quicker
       one is not. */
    const c = clock();
    let busy = 0;
    let done = null;
    const lines = [];
    const q = createListings({ now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, gapMaxMs: 0, busy: () => busy, log: (l) => lines.push(l), slowMs: 5000 });
    const a = q.run('a', () => new Promise((r) => { done = r; }), 'opencode');
    const b = q.run('b', () => 'quick', 'opencode');
    await turn(); await turn();
    await c.advance(6000);
    busy += 40;
    done('slow');
    eq([await a, await soon(b)], ['slow', 'quick'], 'both listings answer');
    eq(lines, ['listing (opencode) waited 0 ms to start and ran 6000 ms, the thread busy 40 ms meanwhile with it and all else; 1 more waiting in its lane',
      'listing (opencode) waited 6000 ms to start and ran 0 ms, the thread busy 0 ms meanwhile with it and all else; 0 more waiting in its lane'],
    'the one that ran 6 s and the one that waited 6 s behind it are logged, with the lane and how busy the thread was');
    lines.length = 0;
    eq(await soon(q.run('c', () => 'fast')), 'fast', 'a listing of no lane answers');
    eq(lines, [], 'one that ends within slowMs of its ask is not logged');
  }

  /* ── In a host ── */
  const base = tmp('host-listings');
  const d = dirs(base);
  const fake = createFakeEngine();
  const order = [];
  let duringFirst = null;
  /* Each listing does all its work at once, as an engine that looks at processes synchronously does; the first one
     lets the test send its message while it runs. */
  fake.engine.listSessions = async (opts) => {
    order.push(`list ${(opts && opts.tag) || ''}`);
    if (duringFirst) { const f = duringFirst; duringFirst = null; f(); }
    return [];
  };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  let raw = null;
  try {
    const conv = await w.createSession(tmp('host-listings-cwd'), {});
    await conv.history();
    const key = `opencode:${conv.id}`;
    const inner = fake.live.get(conv.id);
    if (!inner || !host.records.has(key)) { bad('the conversation is not open in the host'); return; }
    /* A program that needs a few turns of the event loop before it takes the message, as one that starts does. */
    inner.takenSignal = true;
    const emit = (ev) => fake.emitTo(conv.id, ev);
    inner.send = (text) => (async () => {
      order.push('handed');
      for (let i = 0; i < 3; i++) await turn();
      emit({ type: 'turnStart', turnId: 't1', at: Date.now() });
      emit({ type: 'userMessage', text, messageId: 'm1', at: Date.now() });
      emit({ type: 'userMessageTaken', messageId: 'm1' });
      order.push('taken');
      emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: Date.now() });
      return { type: 'turnEnd', turnId: 't1', reason: 'endTurn' };
    })();

    raw = await handshake(d, { version: 't' });
    const waiting = new Map();
    raw.take((m) => { if (m.id !== undefined && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
    let next = 100;
    const line = (method, params) => { const id = next++; return { text: `${JSON.stringify({ id, method, params })}\n`, answer: new Promise((r) => waiting.set(id, r)) }; };
    const sent = line('send', { key, text: 'hello', op: 'op-listings' });
    duringFirst = () => raw.sock.write(sent.text);
    const asks = [line('listSessions', { opts: { tag: 'a' } }), line('listSessions', { opts: { tag: 'b' } }), line('listSessions', { opts: { tag: 'b' } })];
    raw.sock.write(asks.map((x) => x.text).join(''));
    const answers = await Promise.all(asks.map((x) => x.answer));
    await sent.answer;
    eq(answers.map((m) => (m.error ? m.error.message : Array.isArray(m.result))), [true, true, true], 'each listing is answered');
    const firstList = order.indexOf('list a');
    const nextList = order.findIndex((x, i) => i > firstList && x.startsWith('list'));
    eq([order.indexOf('handed') > firstList, order.indexOf('taken') >= 0 && (nextList < 0 || order.indexOf('taken') < nextList)], [true, true],
      `a message that comes while a listing runs is taken by its conversation before the next listing starts (${order.join(', ')})`);
    eq(order.filter((x) => x === 'list b').length, 1, 'two asks of one connection with the same options waiting together are answered by one listing');

    /* A conversation that gives the message back at once and decides its receipt only later (OpenCode's is decided after
       a grace with nothing against it): the listings go on once the message is given back, not after the grace. */
    {
      const conv2 = await w.createSession(tmp('host-listings-cwd2'), {});
      await conv2.history();
      const key2 = `opencode:${conv2.id}`;
      const inner2 = fake.live.get(conv2.id);
      let finishTurn = null;
      inner2.send = (text) => {
        fake.emitTo(conv2.id, { type: 'turnStart', turnId: 't2', at: Date.now() });
        fake.emitTo(conv2.id, { type: 'userMessage', text, at: Date.now() });
        order.push('given back');
        return new Promise((r) => { finishTurn = () => { fake.emitTo(conv2.id, { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: Date.now() }); r({ type: 'turnEnd', turnId: 't2', reason: 'endTurn' }); }; });
      };
      let pendingAtList = -1;
      fake.engine.listSessions = async (opts) => {
        order.push(`list ${(opts && opts.tag) || ''}`);
        if (opts && opts.tag === 'd') { const r = host.records.get(key2); pendingAtList = r ? r.receipts.size : -1; }
        if (duringFirst) { const f = duringFirst; duringFirst = null; f(); }
        return [];
      };
      const sent2 = line('send', { key: key2, text: 'hi there', op: 'op-listings-2' });
      duringFirst = () => raw.sock.write(sent2.text);
      const two = [line('listSessions', { opts: { tag: 'c' } }), line('listSessions', { opts: { tag: 'd' } })];
      raw.sock.write(two.map((x) => x.text).join(''));
      await Promise.all(two.map((x) => x.answer));
      eq([order.indexOf('given back') < order.indexOf('list d'), pendingAtList], [true, 1],
        `the next listing starts once the conversation gave the message back, while its receipt still waits (${order.slice(-3).join(', ')})`);
      if (finishTurn) finishTurn();
      await sent2.answer;
    }
  } finally {
    if (raw) { try { raw.sock.destroy(); } catch (_) { /* gone */ } }
    try { w.dispose(); } catch (_) { /* gone */ }
    await host.close({});
  }
};
