// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host of a newer build that relays the conversations an earlier build's host still has (host.js,
 * relay.js), with the fake engine of test/fake-host-engine.js. Both hosts run in this process, each with an engine of
 * its own over one store of records, as two hosts share the files on disk. The earlier host ends a connection whose
 * unsent answers grow past its limit (wire.js write(), BUFFER_MAX; `bufferMax` here, so that the histories stay small):
 *
 *   - histories that together are past that limit, read through the earlier host: each record here gets its whole
 *     history, as the histories are read one at a time;
 *   - a history whose reading the earlier host cut off: read again once the connection is back, and the window attached
 *     to the conversation reads it again whole;
 *   - the earlier host let go of a conversation while its program has not exited yet (the engine answers `elsewhere`,
 *     either kind): the conversation opens here once the program has gone, and takes a message; when it has not gone
 *     within the wait, a message for it opens it then, and is taken;
 *   - the session list does not name the earlier host's programs as places a relayed conversation is open in;
 *   - stopsEarlier: the earlier build's host stops every conversation (the turn that runs, the work left in the
 *     background) and lets go of all of them, each opens here, and a message queued behind a turn there is sent here
 *     once, and the newer host's state.json says when it stopped which conversations of which build (state.js
 *     stoppedEarlier); a window of the same build reloading stops nothing, and no state.json says a host stopped another.
 *
 * The moments are fixed by the checks: a turn is held until the check ends it, and the engine of the newer host
 * answers `elsewhere` for a conversation until the check says the earlier program has gone.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  const HOLD = 'hold';
  /* The earlier host's limit on a connection's unsent bytes, and the size of each long reply: a few of them are past it,
     and each is past what the system's socket buffer takes at once. */
  const LIMIT = 256 * 1024;
  const LONG = 700 * 1024;

  function setUp(name, { b1 = {}, b2 = {} } = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const logs = [];
    const hosts = [];
    const apis = {};
    const fakes = {};
    /* The turns HOLD began, by conversation id: end(reason). */
    const turns = new Map();
    /* What the newer host's engine answers as the place a conversation is open in, by id ('' once its program has gone),
       and the `elsewhere` entry its listing gives a row, by id. */
    const elsewhere = new Map();
    const listed = new Map();
    /* How many times `text` reached conversation `id` as its user's message. */
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text && e.held !== true).length);
    const stopped = [];
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      fakes[build] = fake;
      const wrapped = new Map();
      /* HOLD begins a turn that runs until the check ends it (turns) or it is stopped; a message sent meanwhile is held
         behind it, listed by queued() and taken back by takeBack() as Claude Code's engine does, and runs once it ends. */
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        const subs = new Set();
        let turn = null;
        const held = [];
        let heldN = 0;
        const emit = (ev) => { for (const fn of [...subs]) fn(ev); };
        const stored = (ev) => fake.emitTo(conv.id, ev);
        w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
        const runHeld = async () => {
          while (!turn && held.length) {
            const h = held.shift();
            h.resolve(await conv.send(h.text));
          }
        };
        w.send = (text, extra) => {
          if (turn) {
            const messageId = `held${++heldN}`;
            return new Promise((resolve) => {
              held.push({ messageId, text, resolve });
              emit({ type: 'userMessage', text, messageId, held: true, at: Date.now() });
            });
          }
          if (text !== HOLD) return conv.send(text, extra);
          const turnId = `hold${store.n += 1}`;
          conv.status = 'working';
          stored({ type: 'turnStart', turnId, at: Date.now() });
          stored({ type: 'userMessage', text, at: Date.now() });
          stored({ type: 'text', delta: 'working', at: Date.now() });
          return new Promise((resolve) => {
            turn = { turnId };
            const end = (reason) => {
              if (!turn || turn.turnId !== turnId) return;
              conv.status = 'idle';
              const ev = { type: 'turnEnd', turnId, reason, at: Date.now() };
              stored(ev);
              turn = null;
              turns.delete(conv.id);
              resolve(ev);
              runHeld();
            };
            turns.set(conv.id, end);
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        w.queued = async () => held.map((h) => ({ messageId: h.messageId, text: h.text, attachments: [] }));
        w.takeBack = async (messageId) => {
          const i = held.findIndex((h) => h.messageId === messageId);
          if (i < 0) return false;
          const [h] = held.splice(i, 1);
          emit({ type: 'userMessageWithdrawn', messageId });
          h.resolve(null);
          return true;
        };
        w.stopAllBackground = async () => {
          const evs = (store.records.get(conv.id) || { events: [] }).events.filter((e) => e.type === 'background' && e.status === 'running');
          for (const e of evs) { stopped.push(`${conv.id}:${e.id}`); stored({ ...e, status: 'done', outcome: 'stopped', at: Date.now() }); }
          return { ok: true };
        };
        wrapped.set(conv, w);
        return w;
      };
      const engine = {
        ...fake.engine,
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => wrap(await fake.engine.session(id)),
        listSessions: async () => (await fake.engine.listSessions()).map((r) => (build !== 'b1' && listed.has(r.id) ? { ...r, elsewhere: [listed.get(r.id)] } : r)),
      };
      if (build !== 'b1') engine.runningElsewhere = (id) => elsewhere.get(id) || '';
      return engine;
    };
    const makeHost = (build, installed) => {
      const engine = engineFor(build);
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
        ...(build === 'b1' ? b1 : b2),
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        modules: [(a) => { apis[build] = a; return { dispose() {} }; }],
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const windows = [];
    const window = (build, loadedAt, installed) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => {
          const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed, version: 't' }, () => true);
          const b = claimed ? path.basename(claimed).slice(5, -3) : build;
          return makeHost(b, claimed ? handoff.readClaim(d).installed : installed).listen();
        },
        engines: { opencode: { channels: () => [], storageDir: base } } });
      windows.push(w);
      return w;
    };
    const newer = () => hosts.find((h) => h.build === 'b2' && !h.exited);
    const endTurns = () => { for (const end of [...turns.values()]) end('endTurn'); };
    const tearDown = async () => {
      endTurns();
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, store, logs, hosts, apis, fakes, turns, elsewhere, listed, said, stopped, makeHost, window, newer, endTurns, tearDown };
  }
  /* Conversation `n` of window `w`: { conv, key }, made with `words` sent to it first when given. */
  const made = async (k, w, words) => {
    const conv = await w.createSession(k.base, {});
    await conv.history();
    if (words) await conv.send(words);
    return { conv, key: `opencode:${conv.id}`, id: conv.id };
  };
  /* The window lets go of conversation `c`, whose turn goes on in the host: no window of the earlier host gets what
     the check gives the conversation from then on, which would be past that host's limit for that window's connection. */
  const away = async (h, c) => {
    if (c.running) c.running.catch(() => {});
    c.conv.dispose();
    await until(() => !!h.records.get(c.key) && h.records.get(c.key).clients.size === 0);
  };
  const longOf = (rec) => !!rec && rec.ring.all().some((ev) => ev && ev.type === 'text' && String(ev.delta || '').length >= LONG);
  /* The state.json of each host instance of `k` that says it stopped an earlier build's host (state.js stoppedEarlier). */
  const stoppedOf = (k) => H('state.js').readStates(k.d.instances).filter((s) => s && s.stoppedEarlier);
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);

  /* ── Histories past the earlier host's limit together ── */
  {
    const k = setUp('relay-long', { b1: { bufferMax: LIMIT }, b2: { stopsEarlier: false } });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const cs = [];
      for (let i = 0; i < 4; i++) {
        const c = await made(k, w1, 'hello');
        c.running = c.conv.send(HOLD);
        await until(() => k.turns.has(c.id));
        await away(h1, c);
        k.fakes.b1.emitTo(c.id, { type: 'text', delta: `${String.fromCharCode(97 + i)}${'x'.repeat(LONG)}`, at: Date.now() });
        cs.push(c);
      }
      await until(() => cs.every((c) => longOf(h1.records.get(c.key))));
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => k.newer() && cs.every((c) => k.newer().records.has(c.key)), 10000);
      await until(() => cs.every((c) => longOf(k.newer().records.get(c.key))), 10000);
      const h2 = k.newer();
      eq(cs.map((c) => !!h2 && !!h2.records.get(c.key) && !!h2.records.get(c.key).relay), [true, true, true, true], 'the newer host relays the four conversations whose turns run in the earlier host');
      eq(cs.map((c) => !!h2 && longOf(h2.records.get(c.key))), [true, true, true, true],
        'each record there has its whole history, though the four histories together are past what the earlier host lets a connection keep unsent');
    } catch (e) {
      bad(`histories past the earlier host's limit: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The reading of a history cut off ── */
  {
    const k = setUp('relay-cut', { b1: { bufferMax: LIMIT }, b2: { stopsEarlier: false } });
    let ticking = true;
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      /* One that sends small events all the time, listed first, then one with a long reply. */
      const chatty = await made(k, w1, 'hello');
      chatty.running = chatty.conv.send(HOLD);
      await until(() => k.turns.has(chatty.id));
      const long = await made(k, w1, 'hello');
      long.running = long.conv.send(HOLD);
      await until(() => k.turns.has(long.id));
      await away(h1, chatty);
      await away(h1, long);
      k.fakes.b1.emitTo(long.id, { type: 'text', delta: `l${'x'.repeat(LONG * 2)}`, at: Date.now() });
      const tick = () => { if (!ticking) return; k.fakes.b1.emitTo(chatty.id, { type: 'background', id: 'tick', kind: 'shell', title: 'tick', status: 'running', at: Date.now() }); setTimeout(tick, 1); };
      /* The events begin once the newer host has read the first one's history, as it reads the long one. */
      const ticks = until(() => k.newer() && k.newer().records.has(chatty.key), 15000, 1).then(tick);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await ticks;
      const dropped = await until(() => k.logs.some((l) => /^b2: .*the connection to the earlier host dropped/.test(l)), 10000);
      ticking = false;
      eq(dropped, true, 'the earlier host cut off the connection as it wrote the long history while the other conversation sent events');
      const h2 = await until(() => k.newer() && k.newer().records.has(long.key) && k.newer(), 10000);
      /* A window shows the conversation from the newer host meanwhile. */
      const resets = [];
      w2.onDidReset((e) => { if (e && e.id === long.id) resets.push(e.events || []); });
      const shown = await w2.session(long.id);
      await shown.history();
      await until(() => longOf(h2.records.get(long.key)), 10000);
      eq(!!h2 && longOf(h2.records.get(long.key)), true, 'once the connection is back the newer host reads the history again, whole');
      await until(() => resets.some((evs) => evs.some((ev) => ev && ev.type === 'text' && String(ev.delta || '').length >= LONG)), 5000);
      eq(resets.some((evs) => evs.some((ev) => ev && ev.type === 'text' && String(ev.delta || '').length >= LONG)), true, 'and the window attached to it reads it again whole');
    } catch (e) {
      bad(`a history whose reading was cut off: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { ticking = false; await k.tearDown(); }
  }

  /* ── Let go of while its program still exits ── */
  {
    const k = setUp('relay-exiting', { b2: { stopsEarlier: false, homeWaitMs: 5000, homeStepMs: 50 } });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const a = await made(k, w1, 'hello');
      const b = await made(k, w1, 'hello');
      for (const c of [a, b]) { c.running = c.conv.send(HOLD); await until(() => k.turns.has(c.id)); }
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      const h2 = await until(() => k.newer() && k.newer().records.has(a.key) && k.newer().records.has(b.key) && k.newer(), 10000);
      k.elsewhere.set(a.id, 'the Agent Tower background process');
      k.elsewhere.set(b.id, 'another VS Code window');
      k.endTurns();
      await until(() => k.logs.filter((l) => /^b1: .* moves to the newer host/.test(l)).length === 2, 8000);
      await wait(600);
      k.elsewhere.delete(a.id);
      k.elsewhere.delete(b.id);
      const here = (c) => !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(a) && here(b), 8000);
      eq([here(a), here(b)], [true, true],
        'a conversation the earlier host let go of while its program had not exited (open in the background process, or in another VS Code window, as the engine says) opens here once that program has gone');
      const r = await k.apis.b2.deliver(a.key, 'after the move');
      await until(() => k.said(a.id, 'after the move') === 1);
      eq([r.outcome !== 'notReceived', k.said(a.id, 'after the move')], [true, 1], `and takes a message then (${r.outcome}: ${r.reason})`);
    } catch (e) {
      bad(`let go of while its program exits: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('relay-stalled', { b2: { stopsEarlier: false, homeWaitMs: 400, homeStepMs: 50 } });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const a = await made(k, w1, 'hello');
      a.running = a.conv.send(HOLD);
      await until(() => k.turns.has(a.id));
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      const h2 = await until(() => k.newer() && k.newer().records.has(a.key) && k.newer(), 10000);
      k.elsewhere.set(a.id, 'the Agent Tower background process');
      k.endTurns();
      await until(() => k.logs.some((l) => /^b1: .* moves to the newer host/.test(l)), 8000);
      await until(() => !h2.records.has(a.key), 3000);
      await wait(200);
      k.elsewhere.delete(a.id);
      const r = await k.apis.b2.deliver(a.key, 'after the stall');
      await until(() => k.said(a.id, 'after the stall') === 1, 3000);
      eq([r.outcome !== 'notReceived', k.said(a.id, 'after the stall'), !!h2.records.get(a.key) && !h2.records.get(a.key).relay], [true, 1, true],
        `a conversation not opened here within the wait opens when a message comes for it, and takes it (${r.outcome}: ${r.reason})`);
    } catch (e) {
      bad(`not opened within the wait: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The session list ── */
  {
    const k = setUp('relay-list', { b2: { stopsEarlier: false } });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const a = await made(k, w1, 'hello');
      a.running = a.conv.send(HOLD);
      await until(() => k.turns.has(a.id));
      const other = await made(k, w1, 'hello');
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => k.newer() && k.newer().records.has(a.key) && k.newer().records.get(a.key).relay, 10000);
      await until(() => k.newer().records.has(other.key) && !k.newer().records.get(other.key).relay, 10000);
      k.listed.set(a.id, { kind: 'vscode', label: 'another VS Code window', detail: ['pid 4242'], running: true });
      k.listed.set(other.id, { kind: 'terminal', label: 'a terminal', detail: ['pid 4343'], running: false });
      const rows = await w2.listSessions();
      const row = (id) => rows.find((r) => r.id === id) || {};
      eq([(row(a.id).elsewhere || []).length, (row(other.id).elsewhere || []).map((e) => e.kind)], [0, ['terminal']],
        'a conversation the newer host relays is not listed as open elsewhere for the earlier host\'s program; another conversation keeps its places');
    } catch (e) {
      bad(`the session list: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An earlier build's host stops all it has ── */
  {
    const k = setUp('relay-stops');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await made(k, w1, 'hello');
      busy.running = busy.conv.send(HOLD);
      await until(() => k.turns.has(busy.id));
      busy.queued = busy.conv.send('queued behind the turn');
      await until(() => (h1.records.get(busy.key) || { held: new Set() }).held.size === 1);
      const left = await made(k, w1, 'leave');
      await until(() => h1.busy(left.key));
      const idle = await made(k, w1, 'hello');
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(busy) && here(left) && here(idle), 15000);
      eq([h1.exited === true, here(busy), here(left), here(idle)], [true, true, true, true],
        'the earlier build\'s host stops every conversation it has, the one running a turn and the one with work in the background too, and exits; each opens in the newer host');
      const ends = (store, id) => (store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'turnEnd' && /^hold/.test(String(e.turnId))).map((e) => e.reason);
      eq([ends(k.store, busy.id), k.stopped.some((s) => s.startsWith(`${left.id}:`))], [['aborted'], true], 'its running turn was stopped, and the work left in the background stopped');
      await until(() => k.said(busy.id, 'queued behind the turn') === 1, 8000);
      await wait(300);
      eq(k.said(busy.id, 'queued behind the turn'), 1, 'the message queued behind the stopped turn is sent once, to the conversation opened in the newer host');
      const after = await k.apis.b2.deliver(busy.key, 'after the upgrade');
      await until(() => k.said(busy.id, 'after the upgrade') === 1, 5000);
      eq([after.outcome !== 'notReceived', k.said(busy.id, 'after the upgrade')], [true, 1], 'and a message for it after that is taken there');
      const noted = await until(() => stoppedOf(k)[0], 3000);
      const note = noted ? noted.stoppedEarlier : null;
      eq(note && { from: note.from, to: note.to, keys: [...note.keys].sort(), at: Number.isFinite(note.at) && note.at > 0 && note.at <= Date.now() },
        { from: { build: 'b1', version: 't' }, to: { build: 'b2', version: 't' }, keys: [busy.key, left.key, idle.key].sort(), at: true },
        'the newer host\'s state.json says when it stopped the earlier build\'s host, the builds and versions of both, and which conversations it stopped');
      eq(stoppedOf(k).length, 1, 'only the newer host\'s says so');
    } catch (e) {
      bad(`an earlier build's host stops all it has: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('relay-same-build');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await made(k, w1, 'hello');
      busy.running = busy.conv.send(HOLD);
      await until(() => k.turns.has(busy.id));
      await w1.dispose();
      const again = k.window('b1', 100, OLD);
      await again.listSessions();
      const shown = await again.session(busy.id);
      await shown.history();
      await wait(300);
      eq([h1.exited || false, h1.busy(busy.key), k.hosts.length, k.turns.has(busy.id)], [false, true, 1, true],
        'a window of the same build that loads again leaves the host and the turn running in it alone');
      busy.running.catch(() => {});
      k.endTurns();
      const ends = (k.store.records.get(busy.id) || { events: [] }).events.filter((e) => e.type === 'turnEnd' && /^hold/.test(String(e.turnId))).map((e) => e.reason);
      eq(ends, ['endTurn'], 'and the turn ends as it would have');
      await wait(400);
      eq(stoppedOf(k), [], 'no state.json says a host stopped another');
    } catch (e) {
      bad(`a window of the same build loading again: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
};
