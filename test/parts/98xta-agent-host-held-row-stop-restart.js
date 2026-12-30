// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a message held behind a turn when the conversation host goes without that message having reached a turn
 * (host.js stop(), close()), as a page draws it (chat/src/ui/view-model.js):
 *
 *   - the user stops the host (stop with `by: 'user'`, as Stop Background Conversations asks it): the windows hear the
 *     message withdrawn as unsent before the host closes the conversation, as its engine says it of a message its
 *     program did not take, so the page's row goes and the page gives the words back to its message box; a stop that
 *     does not say it is the user's (a newer build's host, or an older sender) withdraws nothing, and the newer host
 *     sends such a message again as before;
 *   - the restart command, with an engine whose suspend() leaves its programs to the next host but not the messages
 *     held behind their turns (suspendDropsHeld): the host carries each held message over (carried.json) with the id
 *     its row has, and the next host sends it once more and takes that row away by its id; a message of the same words
 *     held behind a turn of the next host keeps its row;
 *   - the same, the next host starting only once what was carried over is too old to go on with (CARRY_MAX_MS): the
 *     message is not sent, and its row goes as unsent, as on the user's stop: the page takes the row away and gives
 *     the words back to its message box.
 *
 * Both hosts run in this process, each with the fake engine of test/fake-host-engine.js wrapped so that a message sent
 * while a turn runs is held behind it with an id of that host's own, over one store of records, as two hosts share the
 * files on disk. A stopped turn leaves the messages held behind it held, as Claude Code's program keeps its queue after
 * an interrupt until it exits; suspend() lets go of the turns that run and drops the held messages. The page is the view
 * model given what the window heard, or the earlier host's events and then the next host's with the rows it held, as
 * the chat panel draws a conversation again (chat-panel.js bareView()). The ids and words are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const carried = H('carried.js');
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  /* A message whose words begin so runs a turn until the check ends it, it is stopped, or its engine is suspended. */
  const LONG = /^hold/;

  function setUp(name, { suspends = false } = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const logs = [];
    const hosts = [];
    const apis = {};
    const turns = new Map();
    const counts = { suspended: 0 };
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text && e.held !== true).length);
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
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
            h.resolve(await w.send(h.text));
          }
        };
        w.send = (text, extra) => {
          if (turn) {
            const messageId = `${build}-held${++heldN}`;
            return new Promise((resolve) => {
              held.push({ messageId, text, resolve });
              emit({ type: 'userMessage', text, messageId, held: true, at: Date.now() });
            });
          }
          if (!LONG.test(text)) return conv.send(text, extra);
          const turnId = `${build}-turn${store.n += 1}`;
          conv.status = 'working';
          stored({ type: 'turnStart', turnId, at: Date.now() });
          stored({ type: 'userMessage', text, at: Date.now() });
          stored({ type: 'text', delta: 'working', at: Date.now() });
          return new Promise((resolve) => {
            turn = { turnId };
            const end = (reason) => {
              if (!turn || turn.turnId !== turnId) return;
              conv.status = 'idle';
              turn = null;
              turns.delete(conv.id);
              if (reason === 'letGo') { resolve(null); return; }
              const ev = { type: 'turnEnd', turnId, reason, at: Date.now() };
              stored(ev);
              resolve(ev);
              if (reason !== 'aborted') runHeld();
            };
            turns.set(conv.id, end);
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        w.queued = async () => held.map((h) => ({ messageId: h.messageId, text: h.text, attachments: [] }));
        w.takeBack = async () => false;
        w.letGo = () => { const end = turns.get(conv.id); if (end) end('letGo'); for (const h of held.splice(0)) h.resolve(null); };
        wrapped.set(conv, w);
        return w;
      };
      return {
        ...fake.engine,
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => wrap(await fake.engine.session(id)),
        ...(suspends ? { suspendDropsHeld: true, suspend: async () => { counts.suspended += 1; for (const w of wrapped.values()) w.letGo(); } } : {}),
      };
    };
    const makeHost = (build, installed) => {
      const engine = engineFor(build);
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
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
        start: () => makeHost(build, installed).listen(),
        engines: { opencode: { channels: () => [], storageDir: base } } });
      windows.push(w);
      return w;
    };
    const tearDown = async () => {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { d, logs, hosts, apis, turns, counts, said, makeHost, window, tearDown };
  }
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);
  /* The events host `h` has of conversation `key`: none where it has not opened it. */
  const eventsOf = (h, key) => { const rec = h.records.get(key); return rec ? rec.ring.all() : []; };
  const pageOf = (h, key) => vm.reduceAll(eventsOf(h, key), vm.initialState(), Date.now());
  const drawnAgain = (page, h, key) => vm.reduceAll(eventsOf(h, key), { ...vm.initialState(), held: page.held || [], heldActions: page.heldActions || null }, Date.now());
  const heldRows = (page) => vm.head(page).held.map((x) => ({ id: x.messageId, text: x.text }));
  const shownTimes = (page, text) => page.items.filter((it) => it.kind === 'user' && !it.hidden && it.text === text).length;

  /* A conversation of window `w` in host `h` whose turn runs with `queued` held behind it: { conv, key, id, heard }, with
     `heard` the events the window got for it. */
  async function heldIn(k, h, w, queued) {
    const conv = await w.createSession(tmp('held-stop-cwd'), {});
    const heard = [...(await conv.history())];
    conv.on((ev) => heard.push(ev));
    await conv.send('hello');
    const key = `opencode:${conv.id}`;
    conv.send('hold the turn').catch(() => {});
    await until(() => k.turns.has(conv.id));
    conv.send(queued).catch(() => {});
    await until(() => (h.records.get(key) || { held: new Set() }).held.size === 1);
    await until(() => heard.some((e) => e.type === 'userMessage' && e.held === true));
    return { conv, key, id: conv.id, heard };
  }

  /* ── The user stops the host ── */
  {
    const k = setUp('held-user-stop');
    try {
      const WORDS = 'queued behind the turn the user stopped';
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await heldIn(k, h1, w1, WORDS);
      const before = vm.reduceAll(c.heard, vm.initialState(), Date.now());
      eq(heldRows(before), [{ id: 'b1-held1', text: WORDS }], 'the page draws the message held behind the running turn as a row of its own');
      const stopped = await remote.askHost('stop', { d: k.d, params: { by: 'user' } });
      await until(() => h1.exited, 15000);
      await wait(200);
      const gone = c.heard.filter((e) => e.type === 'userMessageWithdrawn' && e.messageId === 'b1-held1');
      const after = vm.reduceAll(c.heard, vm.initialState(), Date.now());
      eq([!!stopped && stopped.stopped, h1.exited === true, gone.map((e) => e.reason), heldRows(after), k.said(c.id, WORDS)], [1, true, ['unsent'], [], 0],
        'the user stops the host: the window hears the held message withdrawn as unsent before the host goes, and the page has no row of it held; nothing sent it');
      const back = gone.length ? vm.withdrawnOf(before, gone[0]) : null;
      eq(back && { kind: back.kind, text: back.text, typed: back.typed }, { kind: 'held', text: WORDS, typed: true },
        'and what the withdrawal names is the row of the user\'s own words, which the chat panel gives back to the message box');
    } catch (e) {
      bad(`the row of a message held as the user stops the host: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('held-stop-unsaid');
    try {
      const WORDS = 'queued behind a turn of a host stopped for an update';
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await heldIn(k, h1, w1, WORDS);
      await remote.askHost('stop', { d: k.d });
      await until(() => h1.exited, 15000);
      await wait(200);
      eq([h1.exited === true, c.heard.filter((e) => e.type === 'userMessageWithdrawn').length], [true, 0],
        'a stop that does not say it is the user\'s, as a newer build\'s host or an older sender asks it, withdraws nothing: the host that asked sends such a message again');
    } catch (e) {
      bad(`a stop that does not say who asked it: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The restart command, an engine whose suspend() drops the held messages ── */
  /* Opens a conversation with `queued` held behind its turn in host h1, restarts with the restart command, and starts
     the next host: { h1, h2, key, id, page }, `page` as drawn from h1 before the restart. With `late`, the next host
     starts once what h1 carried over is past CARRY_MAX_MS: the file's time is moved back by that much. */
  async function heldThenRestart(k, queued, { late = false } = {}) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c = await heldIn(k, h1, w1, queued);
    const page = pageOf(h1, c.key);
    /* The window goes first, so that the host the check starts next is the one that takes what h1 left, not one the
       window starts as it connects again. */
    await w1.dispose();
    await remote.askHost('yield', { d: k.d, params: { now: true } });
    await until(() => h1.exited, 15000);
    if (late) {
      const file = path.join(k.d.run, carried.FILE);
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, `${JSON.stringify({ ...v, at: Number(v.at) - carried.CARRY_MAX_MS - 5000 })}\n`);
    }
    const h2 = k.makeHost('b2', NEW);
    await h2.listen();
    const w2 = k.window('b2', 200, NEW);
    await w2.listSessions();
    return { h1, h2, key: c.key, id: c.id, page };
  }
  {
    const k = setUp('held-restart-sent', { suspends: true });
    try {
      const QUEUED = 'queued behind a turn as the host restarted';
      const c = await heldThenRestart(k, QUEUED);
      eq([heldRows(c.page), c.h1.exited === true, k.counts.suspended], [[{ id: 'b1-held1', text: QUEUED }], true, 1],
        'a page draws the message held behind the turn as a row; the restart command has the host go, its engine suspended');
      await until(() => k.said(c.id, QUEUED) === 1 && !!c.h2.records.get(c.key), 8000);
      await until(() => eventsOf(c.h2, c.key).some((e) => e.type === 'turnEnd' && !/-turn/.test(String(e.turnId))), 5000);
      await wait(300);
      const page = drawnAgain(c.page, c.h2, c.key);
      eq([k.said(c.id, QUEUED), heldRows(page), shownTimes(page, QUEUED), carried.exists(k.d)], [1, [], 1, false],
        'the next host sends the message the engine\'s suspend() dropped once, and the page drawn from that host has no row of it held and shows it once');
    } catch (e) {
      bad(`a held message across the restart command: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('held-restart-same-words', { suspends: true });
    try {
      const SAME = 'hold on with these same words';
      const c = await heldThenRestart(k, SAME);
      await until(() => k.said(c.id, SAME) === 1 && k.turns.has(c.id) && !!c.h2.records.get(c.key), 8000);
      const again = await k.apis.b2.deliver(c.key, SAME);
      await until(() => (c.h2.records.get(c.key) || { held: new Set() }).held.size === 1, 5000);
      await wait(300);
      const page = drawnAgain(c.page, c.h2, c.key);
      eq([again.outcome !== 'notReceived', heldRows(page)], [true, [{ id: 'b2-held1', text: SAME }]],
        'the message the next host sent again runs a turn there, and one of the same words held behind that turn keeps its row: only the row of the one carried over goes');
    } catch (e) {
      bad(`a held message of the same words across the restart command: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
  {
    const k = setUp('held-restart-late', { suspends: true });
    try {
      const LATE = 'queued behind a turn the next host came to too late';
      const c = await heldThenRestart(k, LATE, { late: true });
      await until(() => eventsOf(c.h2, c.key).some((e) => e.type === 'userMessageWithdrawn'), 8000);
      await wait(300);
      const gone = eventsOf(c.h2, c.key).filter((e) => e.type === 'userMessageWithdrawn' && e.messageId === 'b1-held1');
      const page = drawnAgain(c.page, c.h2, c.key);
      eq([k.said(c.id, LATE), gone.map((e) => e.reason), heldRows(page), carried.exists(k.d)], [0, ['unsent'], [], false],
        'a next host that starts once what was carried over is too old sends nothing, and withdraws the held message as unsent by the id its row has: the page drawn from that host has no row of it held');
      const back = gone.length ? vm.withdrawnOf(c.page, gone[0]) : null;
      eq(back && { kind: back.kind, text: back.text, typed: back.typed }, { kind: 'held', text: LATE, typed: true },
        'and what the withdrawal names is the row of the user\'s own words, which the chat panel gives back to the message box');
    } catch (e) {
      bad(`a held message carried over too long ago: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
};
