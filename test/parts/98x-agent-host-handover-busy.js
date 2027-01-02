// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that a window of a newer build asks to hand over while its conversations are busy, with the fake
 * engine of test/fake-host-engine.js, with and without suspend(), in this process, each case on its own set of folders:
 *
 *   - its engine leaves its programs to the next host (suspend()) and work is left running once the turn is over (a
 *     timer, a detached command): the host hands over at once, and the conversation goes on in the next host, of the
 *     newer build, a message sent there running once;
 *   - the same engine, a turn running or waiting for its user's answer: the host hands over at once, and the window's
 *     send of the message whose turn runs is answered as sent, once;
 *   - its engine cannot leave its programs (no suspend()): the host waits while a turn runs or work is left running,
 *     and hands over once that is over;
 *   - its engine leaves its programs but not the messages a conversation holds back behind its turn (suspendDropsHeld,
 *     as OpenCode's): with such a message the host waits, and the restart command's list says the conversation is not
 *     kept, until the message has gone to the program;
 *   - a window of a build installed earlier, loaded later, leaves the host of the newer build where it is.
 *
 * The moments are fixed by the checks, not by waiting: a turn is held until the check lets it end (or the engine lets
 * go of it), and whether the host leaves now is its answer to `yield`, decided as it takes the request.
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
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  /* What a window's send() gave: nothing for a message sent, null for one dropped, else the turn's end ('unanswered'
     when the check stopped waiting). */
  const what = (end) => (typeof end === 'string' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  const OLD = 1000;
  const NEW = 2000;
  /* The message whose turn works until the check lets it end. */
  const HOLD = 'hold';

  /*
   * One case: hosts on folders of their own whose engine is the fake one, with suspend() when `suspends`. A message
   * HOLD begins a turn that works until release() ends it; suspend() lets go of it instead, its send() resolving with
   * nothing, as Claude Code's engine does for a program it leaves to finish its turn.
   */
  function setUp(name, suspends, { dropsHeld = false } = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const fake = createFakeEngine();
    const holds = [];
    const counts = { holdSends: 0, released: 0, suspended: 0 };
    const wrapped = new Map();
    const wrap = (conv) => {
      if (wrapped.has(conv)) return wrapped.get(conv);
      const w = Object.create(conv);
      const subs = new Set();
      w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
      const emit = (ev) => { for (const fn of [...subs]) fn(ev); };
      /* A message held behind the turn, as an engine reports it (userMessage `held`), and the same message taken up. */
      w.holdBack = (messageId) => emit({ type: 'userMessage', text: 'held', messageId, held: true, at: Date.now() });
      w.takeUp = (messageId) => emit({ type: 'userMessage', text: 'held', messageId, at: Date.now() });
      w.send = (text, extra) => {
        if (text !== HOLD) return conv.send(text, extra);
        counts.holdSends += 1;
        const turnId = `hold${counts.holdSends}`;
        conv.status = 'working';
        emit({ type: 'turnStart', turnId, at: Date.now() });
        emit({ type: 'userMessage', text, at: Date.now() });
        emit({ type: 'text', delta: 'working on it' });
        return new Promise((resolve) => {
          holds.push((letGo) => {
            conv.status = 'idle';
            if (letGo) { resolve(null); return; }
            const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
            emit(end);
            resolve(end);
          });
        });
      };
      wrapped.set(conv, w);
      return w;
    };
    const engine = {
      ...fake.engine,
      createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
      session: async (id) => wrap(await fake.engine.session(id)),
      ...(suspends ? { suspend: async () => { counts.suspended += 1; for (const end of holds.splice(0)) end(true); } } : {}),
      ...(dropsHeld ? { suspendDropsHeld: true } : {}),
    };
    const release = () => { for (const end of holds.splice(0)) { counts.released += 1; end(false); } };
    const logs = [];
    const hosts = [];
    const makeHost = (build, installed) => {
      /* stopsEarlier off: the newer host relays what the earlier one still has, as before an update stopped the earlier
         host's conversations (host.js stopEarlier(), test/parts/98xt-agent-host-relay-upgrade.js). */
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, stopsEarlier: false,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    /* What each window's start() does here: a host of the build it would start, in this process. */
    const starts = [];
    const windows = [];
    /* The status bar lines each window gives, [build, text]. */
    const notices = [];
    const window = (build, loadedAt, installed) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: (t) => notices.push([build, t]),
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
    /* The request a window of build b2, installed later, sends to have the host hand over. */
    const askOver = () => remote.askHost('yield', { d, params: { build: 'b2', loadedAt: 200, installed: NEW, version: 't' } });
    const tearDown = async () => {
      release();
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, fake, holds, counts, release, logs, hosts, makeHost, window, starts, askOver, tearDown, notices };
  }

  /* ── An engine that leaves its programs to the next host, work left running after the turn: at once ── */
  {
    const k = setUp('keeps-pending', true);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const key = `opencode:${c.id}`;
      await c.send('pend');
      eq(h1.busy(key), true, 'the conversation has a timer left running once its turn is over');
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      /* Handing its conversations over one at a time, the host hands over what is left with work going on a few seconds
         after its last turn ended (host.js leavesNow()). */
      await until(() => h1.exited, 15000);
      eq([h1.exited === true, k.counts.suspended], [true, 1], 'a window of a build installed later has the host hand over while that work is left, the engine suspended');
      const h2 = await until(() => k.hosts.find((h) => h !== h1 && !h.exited && h.instanceId && h.build === 'b2'), 5000);
      eq([!!h2, k.starts.filter((b) => b !== 'b2')], [true, []], 'the next host is of the newer build, and no window started one of the older build');
      const again = await c.send('again');
      const said = k.fake.records.get(c.id).events.filter((e) => e.type === 'userMessage' && e.text === 'again').length;
      eq([what(again), said, !!h2 && !!h2.records.get(key)], ['turnEnd', 1, true], 'the conversation goes on in the next host: a message sent there runs once');
      const lines = () => k.notices.filter(([b]) => b === 'b2').map(([, t]) => t);
      await until(() => lines().length >= 2, 5000);
      eq(lines(), ['Agent Tower: restarting background conversations', 'Agent Tower: background process updated'],
        'the newer window\'s status bar says it restarts the conversations, then that the background process is of its version, in words true with no conversation as well');
    } catch (e) {
      bad(`a handover with work left running: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The same engine, a command left running in the background: at once ── */
  {
    const k = setUp('keeps-background', true);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      await c.send('leave');
      eq(h1.busy(`opencode:${c.id}`), true, 'the conversation has a detached command left running once its turn is over');
      eq(await k.askOver(), { yielding: true }, 'a newer build asks the host to hand over: it hands over now, what goes on being the engine\'s suspend()\'s to say');
      await until(() => h1.exited, 5000);
      eq([h1.exited === true, k.counts.suspended], [true, 1], 'and the host is gone, its engine suspended');
    } catch (e) {
      bad(`a handover with a command left running: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The same engine, a turn running: the host hands over at once, the engine leaving the turn to the next host ── */
  {
    const k = setUp('keeps-turn', true);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const sending = c.send(HOLD);
      await until(() => k.holds.length === 1 && h1.busy(`opencode:${c.id}`));
      eq(await k.askOver(), { yielding: true }, 'while a turn runs, a newer build\'s request has the host hand over at once, its engine leaving the program to the next host');
      await until(() => h1.exited, 5000);
      eq([h1.exited === true, k.counts.suspended, k.counts.released], [true, 1, 0], 'the host is gone, its engine suspended with the turn running');
      eq([what(await Promise.race([sending, wait(3000).then(() => 'unanswered')])), k.counts.holdSends], ['sent', 1],
        "the window's send of the message whose turn ran across is answered as sent before the host goes: neither dropped nor sent again");
    } catch (e) {
      bad(`a handover while a turn runs: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── suspendDropsHeld ── */
  {
    const k = setUp('keeps-held', true, { dropsHeld: true });
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const sending = c.send(HOLD);
      await until(() => k.holds.length === 1 && h1.busy(`opencode:${c.id}`));
      const conv = h1.records.get(`opencode:${c.id}`).conv;
      conv.holdBack('m-held-1');
      const listed = async () => ((await remote.askHost('conversations', { d: k.d })) || []).find((x) => x.id === c.id) || {};
      eq([(await listed()).keeps, await k.askOver()], [false, { yielding: false }],
        'with a message held behind the turn, the restart command\'s list says the conversation is not kept, and a newer build\'s request has the host wait');
      conv.takeUp('m-held-1');
      await until(() => h1.exited, 5000);
      eq([h1.exited === true, k.counts.suspended], [true, 1], 'once the message has gone to the program, the host hands over and suspends its engine');
      await Promise.race([sending, wait(2000)]);
    } catch (e) {
      bad(`a handover with a message held back: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The same engine, a turn waiting for its user's answer: at once too, the prompt left to the next host ── */
  {
    const k = setUp('keeps-waiting', true);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const seen = [];
      c.on((ev) => seen.push(ev));
      c.send('ask').catch(() => {});
      const asked = await until(() => seen.find((e) => e.type === 'permission'));
      eq([!!asked, await k.askOver()], [true, { yielding: true }], 'while a turn waits for its user\'s answer, a newer build\'s request has the host hand over at once, its engine leaving the prompt to the next host');
      await until(() => h1.exited, 5000);
      eq([h1.exited === true, k.counts.suspended], [true, 1], 'and the host is gone, its engine suspended');
    } catch (e) {
      bad(`a handover while a turn waits for an answer: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An engine that cannot leave its programs, a turn running: the host waits for its end ── */
  {
    const k = setUp('stops-turn', false);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      const sending = c.send(HOLD);
      await until(() => k.holds.length === 1 && h1.busy(`opencode:${c.id}`));
      eq(await k.askOver(), { yielding: false }, 'while a turn of an engine that cannot leave its programs runs, a newer build\'s request has the host wait');
      eq(h1.exited || false, false, 'the host goes on with the turn');
      k.release();
      const end = await sending;
      await until(() => h1.exited, 5000);
      eq([end && end.reason, h1.exited === true], ['endTurn', true], 'the turn ends as it would have, and then the host hands over');
    } catch (e) {
      bad(`a handover after a turn of an engine without suspend(): ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── The same engine, work left running in the background: the host waits until it is over ── */
  {
    const k = setUp('stops-background', false);
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      await c.send('pend');
      eq(await k.askOver(), { yielding: false }, 'while work of an engine that cannot leave its programs runs in the background, the host waits');
      await c.send('unpend');
      await until(() => h1.exited, 5000);
      eq(h1.exited === true, true, 'once that work is over the host hands over');
    } catch (e) {
      bad(`a handover after work of an engine without suspend(): ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A window of the build installed earlier, loaded later, while the host of the later one has work left running,
     which a newer build's request would not wait for ── */
  {
    const k = setUp('older-window', true);
    try {
      handoff.claim(k.d, { build: 'b2', at: 200, main: path.join(k.base, 'main-b2.js'), installed: NEW, version: 't' });
      const h2 = k.makeHost('b2', NEW);
      await h2.listen();
      const w2 = k.window('b2', 200, NEW);
      const c = await w2.createSession(k.base, {});
      await c.history();
      await c.send('pend');
      eq(h2.busy(`opencode:${c.id}`), true, 'the host of the later build has a conversation with a timer left running');
      const wo = k.window('b1', 900, OLD);
      await wo.listSessions();
      const refused = await remote.askHost('yield', { d: k.d, params: { build: 'b1', loadedAt: 900, installed: OLD, version: 't' } });
      eq([h2.exited || false, handoff.readClaim(k.d).build, refused && refused.refused, k.counts.suspended], [false, 'b2', 'notNewer', 0],
        'a window of the build installed earlier, reloaded later, leaves the host of the later build where it is and claims nothing');
    } catch (e) {
      bad(`an older window at a busy host: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }
};
