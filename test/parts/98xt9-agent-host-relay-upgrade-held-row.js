// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a message held behind a turn in an earlier build's host, once a newer build's host has had that host stop
 * all it has (host.js stopEarlier()) and sends the message again in the conversation it opens itself (keepHeld(),
 * goOnTaken()). The earlier host's program cannot take the message back (as Claude Code's without
 * cancel_async_message), so it stops with the message still held, and nothing of that host withdraws it. A page
 * that drew the row keeps the rows of the messages held across a redraw of the conversation (chat-panel.js
 * bareView()), so only an event naming the row's own id takes it away:
 *
 *   - the newer host's record names that id as withdrawn, the page's row goes, and the message is shown once, as
 *     the newer host sent it and its program answered it;
 *   - a message of the same words held there behind a turn of the newer host keeps its row: only the row of the
 *     message the newer host sent again goes.
 *
 * Both hosts run in this process, each with the fake engine of test/fake-host-engine.js wrapped so that a message
 * sent while a turn runs is held behind it with an id of that host's own, over one store of records, as two hosts
 * share the files on disk. The page is the view model of chat/src/ui/view-model.js given the earlier host's events,
 * then drawn again from the newer host's with the rows it held, as the chat panel draws a conversation that a newer
 * host took over. The ids and words are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  /* A message whose words begin so runs a turn until the check ends it or the turn is stopped. */
  const LONG = /^hold/;

  function setUp(name) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const logs = [];
    const hosts = [];
    const apis = {};
    const turns = new Map();
    /* How many times `text` reached conversation `id` as its user's message, held or not. */
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text && e.held !== true).length);
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
      /* A message sent while a turn runs is held behind it under an id of this build's, listed by queued(); the earlier
         build's program cannot take one back, and one held there as its turn is stopped stops with it. */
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
              const ev = { type: 'turnEnd', turnId, reason, at: Date.now() };
              stored(ev);
              turn = null;
              turns.delete(conv.id);
              resolve(ev);
              if (reason === 'aborted' && build === 'b1') { for (const h of held.splice(0)) h.resolve(null); return; }
              runHeld();
            };
            turns.set(conv.id, end);
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        w.queued = async () => held.map((h) => ({ messageId: h.messageId, text: h.text, attachments: [] }));
        w.takeBack = async () => false;
        wrapped.set(conv, w);
        return w;
      };
      return {
        ...fake.engine,
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => wrap(await fake.engine.session(id)),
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
    const tearDown = async () => {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { logs, hosts, apis, turns, said, makeHost, window, newer, tearDown };
  }
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);
  /* A page that drew conversation `key` from host `h`'s events. */
  const pageOf = (h, key) => vm.reduceAll(h.records.get(key).ring.all(), vm.initialState(), Date.now());
  /* That page drawn again from host `h`'s events of `key`, with the rows of the messages it held, as the chat panel
     draws a conversation again (chat-panel.js replaceHistory(), bareView()). */
  const drawnAgain = (page, h, key) => vm.reduceAll(h.records.get(key).ring.all(), { ...vm.initialState(), held: page.held || [], heldActions: page.heldActions || null }, Date.now());
  const heldRows = (page) => vm.head(page).held.map((x) => ({ id: x.messageId, text: x.text }));
  const shownTimes = (page, text) => page.items.filter((it) => it.kind === 'user' && !it.hidden && it.text === text).length;

  /* Opens a conversation of window `w` with a turn that runs and `queued` held behind it in host `h1`, then has the
     newer build's host take it over: { k, h1, h2, key, id, page } with `page` as drawn from `h1` before that. */
  async function heldThenUpgrade(k, queued) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const conv = await w1.createSession(tmp('held-row-cwd'), {});
    await conv.history();
    await conv.send('hello');
    const key = `opencode:${conv.id}`;
    conv.send('hold the turn').catch(() => {});
    await until(() => k.turns.has(conv.id));
    conv.send(queued).catch(() => {});
    await until(() => (h1.records.get(key) || { held: new Set() }).held.size === 1);
    const page = pageOf(h1, key);
    const w2 = k.window('b2', 200, NEW);
    await w2.listSessions();
    await until(() => h1.exited, 15000);
    const h2 = k.newer();
    await until(() => !!h2 && !!h2.records.get(key) && !h2.records.get(key).relay, 15000);
    return { h1, h2, key, id: conv.id, page };
  }

  /* ── The message held there, sent again here and answered ── */
  {
    const k = setUp('held-row-sent');
    try {
      const QUEUED = 'queued behind the stopped turn';
      const c = await heldThenUpgrade(k, QUEUED);
      eq(heldRows(c.page), [{ id: 'b1-held1', text: QUEUED }], 'a page of the earlier host draws the message held behind the turn as a row of its own');
      await until(() => k.said(c.id, QUEUED) === 1, 8000);
      await until(() => c.h2.records.get(c.key).ring.all().some((e) => e.type === 'turnEnd' && !/-turn/.test(String(e.turnId))), 5000);
      await wait(300);
      const page = drawnAgain(c.page, c.h2, c.key);
      eq([k.said(c.id, QUEUED), heldRows(page), shownTimes(page, QUEUED)], [1, [], 1],
        'once the newer host has sent it again and its program has answered it, the page drawn from that host has no row of it held, and shows the message once');
      const fresh = pageOf(c.h2, c.key);
      eq([heldRows(fresh), shownTimes(fresh, QUEUED)], [[], 1], 'and a page that opens the conversation there shows it once, with no row held');
    } catch (e) {
      bad(`the row of a message held in the earlier host: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A message of the same words held behind a turn of the newer host ── */
  {
    const k = setUp('held-row-same-words');
    try {
      const SAME = 'hold on with the same words';
      const c = await heldThenUpgrade(k, SAME);
      eq(heldRows(c.page), [{ id: 'b1-held1', text: SAME }], 'a page of the earlier host draws the message held behind the turn as a row of its own');
      await until(() => k.said(c.id, SAME) === 1 && k.turns.has(c.id), 8000);
      const again = await k.apis.b2.deliver(c.key, SAME);
      await until(() => c.h2.records.get(c.key).held.size === 1, 5000);
      await wait(300);
      const page = drawnAgain(c.page, c.h2, c.key);
      eq([again.outcome !== 'notReceived', heldRows(page)], [true, [{ id: 'b2-held1', text: SAME }]],
        'the message the newer host sent again runs a turn there, and one of the same words sent behind that turn keeps its row: only the row of the one sent again goes');
    } catch (e) {
      bad(`a message of the same words held in the newer host: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
};
