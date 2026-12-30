// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice a conversation host sends a conversation whose turn an update of Agent Tower or a restart of the machine
 * cut off, while agentTower.chat.resumeInterruptedTurns is on (src/agent-host/resume-notice.js, host.js resumeCut()),
 * with the fake engines of test/fake-host-engine.js and test/fake-host-queue.js, the hosts in this process over one
 * store of records, as hosts share the files on disk:
 *
 *   - an update, where the newer host has the earlier build's host stop all it has (host.js stopEarlier()): the
 *     conversation whose turn ran there and the one with work in the background are each told once, by a message that
 *     begins as Agent Tower's notices do and says it was an update and when; an idle one, one idle with a work plan row
 *     in progress, one with a message that waited behind its turn (which goes on here), and one a supervisor leads are
 *     not; with the setting off none is;
 *   - a hand-over that carries a message whose turn was cut off after it began to answer, which the conversation cannot
 *     resume (carried.js 'partial'): told once; one the conversation resumes (resumeInterrupted()) is not;
 *   - a restart of the machine: a host a signal stops leaves on disk the conversations it had at work, and a host that
 *     starts after the machine's boot tells each once, saying the machine restarted and when its host was stopped; the
 *     next host tells none again; one that starts on a machine that did not restart since, and one with the setting off,
 *     tell none.
 *
 * The setting is the file the windows write (resume-notice.js SETTING_FILE), written here as a window writes it. The
 * moments are fixed by the checks: a turn is held until the check ends it or a host stops it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const carried = H('carried.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createQueueCase } = require(path.join(root, 'test', 'fake-host-queue.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  const HOLD = 'hold';
  const HEAD = 'Agent Tower notice, not a message from the user:';
  /* A process that does not run: the pid a host a restart stopped names itself by (host.js deps.pid). */
  const GONE_PID = 2147483000;
  const pad = (n) => String(n).padStart(2, '0');
  const utc = (ms) => { const x = new Date(ms); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())} ${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())} UTC`; };
  /* The setting, as a window writes it for the host under `base`. */
  const setting = (base, on) => fs.writeFileSync(path.join(base, 'resume-turns.json'), `${JSON.stringify({ format: 1, on, at: Date.now() })}\n`);
  /* The notices of Agent Tower's in conversation `id`'s record. */
  const noticesIn = (records, id) => ((records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && String(e.text || '').startsWith(HEAD)));
  /* Puts conversation `id` of the opencode engine on a supervisor's list in the shared folder's table, as the Supervisor panel does. */
  const leadIt = (id) => {
    const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    const key = keys.keyOf(require(path.join(root, 'src', 'engines', 'registry.js')).sourceIdOf('opencode'), id);
    table.setManaged('7a3c1e2f-0b4d-4e6a-9c8b-1d2e3f405162', [key], { [key]: 'led' }, { dir: path.join(process.env.AGENT_WORK_PLAN_HOME, 'supervisors') });
    return key;
  };
  /* A work plan with a row in progress for OpenCode conversation `id`, where the chat pages keep its plan. */
  const planWith = (id) => {
    const file = require(path.join(root, 'chat', 'src', 'workplan')).planPath(id);
    if (!file) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ nodes: [{ title: 'Port the parser', state: 'doing' }] }));
    return true;
  };

  function setUp(name) {
    const base = tmp(name);
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const logs = [];
    const hosts = [];
    /* The turns HOLD began, by conversation id: end(reason). */
    const turns = new Map();
    const engineFor = () => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
      /* HOLD begins a turn that runs until the check ends it or it is stopped; a message sent meanwhile is held behind
         it, listed by queued() and taken back by takeBack() as Claude Code's engine does, and runs once it ends. */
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
          for (const e of evs) stored({ ...e, status: 'done', outcome: 'stopped', at: Date.now() });
          return { ok: true };
        };
        wrapped.set(conv, w);
        return w;
      };
      return { ...fake.engine, createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)), session: async (id) => wrap(await fake.engine.session(id)) };
    };
    const makeHost = (build, installed, more = {}) => {
      const engine = engineFor(build);
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
        atWorkMs: 50, ...more,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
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
    const told = (id) => noticesIn(store.records, id).length;
    const tearDown = async () => {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, store, logs, hosts, turns, told, makeHost, window, newer, tearDown };
  }
  const made = async (k, w, words) => {
    const conv = await w.createSession(k.base, {});
    await conv.history();
    if (words) await conv.send(words);
    return { conv, key: `opencode:${conv.id}`, id: conv.id };
  };
  const holding = async (k, w) => {
    const c = await made(k, w, 'hello');
    c.running = c.conv.send(HOLD);
    c.running.catch(() => {});
    await until(() => k.turns.has(c.id));
    return c;
  };
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);
  /* The state.json of the instance that says it stopped an earlier build's host (state.js stoppedEarlier). */
  const stoppedNote = (k) => { const s = H('state.js').readStates(k.d.instances).find((x) => x && x.stoppedEarlier); return s ? s.stoppedEarlier : null; };

  /* ── An update, the setting on ── */
  {
    const k = setUp('resume-update');
    try {
      setting(k.base, true);
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await holding(k, w1);
      const left = await made(k, w1, 'leave');
      await until(() => h1.busy(left.key));
      const idle = await made(k, w1, 'hello');
      const planned = await made(k, w1, 'hello');
      const plan = planWith(planned.id);
      const queued = await holding(k, w1);
      queued.conv.send('queued behind the turn').catch(() => {});
      await until(() => (h1.records.get(queued.key) || { held: new Set() }).held.size === 1);
      const led = await holding(k, w1);
      leadIt(led.id);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      const all = [busy, left, idle, planned, queued, led];
      await until(() => all.every(here), 15000);
      eq([h1.exited === true, all.every(here)], [true, true], 'the earlier build\'s host stops all it has and exits, and each conversation opens in the newer host');
      await until(() => k.told(busy.id) >= 1 && k.told(left.id) >= 1, 8000);
      await wait(1500);
      eq({ busy: k.told(busy.id), left: k.told(left.id), idle: k.told(idle.id), planned: k.told(planned.id), queued: k.told(queued.id), led: k.told(led.id), plan },
        { busy: 1, left: 1, idle: 0, planned: 0, queued: 0, led: 0, plan: true },
        'the conversation whose turn ran and the one with background work are each told once; not an idle one, one idle with a plan row in progress, one whose waiting message goes on here, or one a supervisor leads');
      eq([k.logs.some((l) => l.startsWith(`b2: ${led.key}: a supervisor leads it`)), k.logs.some((l) => l.startsWith(`b2: ${queued.key}: it went on after`))], [true, true],
        'the one a supervisor leads is left to it, and the one whose waiting message went on here counts as gone on, as the newer host logs');
      const note = stoppedNote(k);
      const text = String((noticesIn(k.store.records, busy.id)[0] || {}).text || '');
      eq([!!note, /An Agent Tower update stopped your last turn/.test(text), !!note && text.includes(utc(note.at)), /machine restart/i.test(text), /claude --bg/.test(text)], [true, true, true, false, true],
        'the notice says an Agent Tower update stopped its last turn, at the time the earlier host was asked to stop, and asks it to check the work it left running');
      eq(k.store.records.get(queued.id).events.filter((e) => e.type === 'userMessage' && e.text === 'queued behind the turn' && e.held !== true).length, 1,
        'the message that waited behind the stopped turn is sent once here, as before');
    } catch (e) {
      bad(`an update with the setting on: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An update, the setting off ── */
  {
    const k = setUp('resume-update-off');
    try {
      setting(k.base, false);
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await holding(k, w1);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      await until(() => !!h2 && !!h2.records.get(busy.key) && !h2.records.get(busy.key).relay, 15000);
      await wait(1500);
      eq([h1.exited === true, k.told(busy.id), k.logs.some((l) => /resumeInterruptedTurns is off/.test(l))], [true, 0, true],
        'with the setting off, the conversation whose turn the update stopped is not told, and the newer host logs why');
    } catch (e) {
      bad(`an update with the setting off: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A hand-over that carries a turn cut off after it began to answer ── */
  {
    const cutAt = Date.now() - 3000;
    const partialTurn = [{ type: 'turnStart', turnId: 'q1', at: cutAt }, { type: 'userMessage', text: 'the cut words', at: cutAt }, { type: 'text', delta: 'half of it' },
      { type: 'turnEnd', turnId: 'q1', reason: 'aborted', at: cutAt + 100 }];
    const carriedCut = [{ text: 'the cut words', at: cutAt - 500, op: 'op-cut' }];
    for (const [name, opts, want, why] of [
      ['resume-carried-partial', {}, { told: 1, resumed: 0 }, 'a turn cut off after it began to answer, which the conversation cannot resume, is told once'],
      ['resume-carried-resumed', { resumes: true }, { told: 0, resumed: 1 }, 'one the conversation resumes is resumed and not told'],
    ]) {
      const k = createQueueCase({ root, tmp, wait }, name, opts);
      try {
        setting(k.base, true);
        const conv = await k.fake.engine.createSession(k.base);
        const id = conv.id;
        conv.dispose();
        k.fake.records.get(id).events.push(...partialTurn);
        carried.write(k.d, { at: Date.now() - 1000, from: 'b1', to: 'b2', conversations: [{ key: `opencode:${id}`, engine: 'opencode', id, cwd: k.base, messages: carriedCut }] });
        const h2 = k.makeHost('b2', NEW);
        await h2.listen();
        const w2 = k.window('b2', 200, NEW);
        await w2.listSessions();
        await until(() => !!h2.records.get(`opencode:${id}`), 3000);
        await until(() => noticesIn(k.fake.records, id).length >= want.told && k.counts.resumed >= want.resumed, 3000);
        await wait(800);
        eq({ told: noticesIn(k.fake.records, id).length, resumed: k.counts.resumed }, want, why);
      } catch (e) {
        bad(`${why}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
      } finally { await k.tearDown(); }
    }
  }

  /* ── A restart of the machine ── */
  /* Runs a host the machine's shutdown stops (a signal), with a conversation whose turn runs, one with work in the
     background and an idle one, then a host that starts after it on a machine whose boot is `bootAt()`. */
  async function restart(name, { on = true, bootAt } = {}) {
    const k = setUp(name);
    setting(k.base, on);
    const h1 = k.makeHost('b1', OLD, { pid: GONE_PID, start: 'gone' });
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const busy = await holding(k, w1);
    const left = await made(k, w1, 'leave');
    await until(() => h1.busy(left.key));
    const idle = await made(k, w1, 'hello');
    /* Its record of what is at work is on disk a moment after it changes. */
    await wait(400);
    await w1.dispose();
    const stoppedAt = Date.now();
    await h1.close({ signal: true });
    const h2 = k.makeHost('b1', OLD, { bootAt: () => bootAt(stoppedAt) });
    await h2.listen();
    const w2 = k.window('b1', 100, OLD);
    await w2.listSessions();
    return { k, h2, w2, busy, left, idle, stoppedAt };
  }
  {
    let r = null;
    try {
      r = await restart('resume-restart', { bootAt: (at) => at + 30000 });
      const { k } = r;
      await until(() => k.told(r.busy.id) >= 1 && k.told(r.left.id) >= 1, 8000);
      await wait(1000);
      eq({ busy: k.told(r.busy.id), left: k.told(r.left.id), idle: k.told(r.idle.id) }, { busy: 1, left: 1, idle: 0 },
        'after a restart, the conversation whose turn ran and the one with background work are each told once, and the idle one is not');
      const text = String((noticesIn(k.store.records, r.busy.id)[0] || {}).text || '');
      eq([/A machine restart stopped your last turn/.test(text), text.includes(utc(r.stoppedAt)) || text.includes(utc(r.stoppedAt + 60000)), text.includes(utc(r.stoppedAt + 30000)), /Agent Tower update/.test(text)],
        [true, true, true, false], 'the notice says a machine restart stopped its last turn, when its background process was stopped and when the machine started again');
      await r.w2.dispose();
      await r.h2.close();
      const h3 = k.makeHost('b1', OLD, { bootAt: () => r.stoppedAt + 30000 });
      await h3.listen();
      const w3 = k.window('b1', 100, OLD);
      await w3.listSessions();
      await wait(1500);
      eq({ busy: k.told(r.busy.id), left: k.told(r.left.id) }, { busy: 1, left: 1 }, 'the host after that tells neither again');
    } catch (e) {
      bad(`a restart: ${(e && e.stack) || e}; host log: ${r ? tail(r.k) : ''}`);
    } finally { if (r) await r.k.tearDown(); }
  }
  for (const [name, opts, why] of [
    ['resume-no-restart', { bootAt: (at) => at - 3600e3 }, 'a host a signal stopped on a machine that did not restart since: none is told'],
    ['resume-restart-off', { on: false, bootAt: (at) => at + 30000 }, 'a restart with the setting off: none is told'],
  ]) {
    let r = null;
    try {
      r = await restart(name, opts);
      await until(() => !!r.h2.records.size || true, 500);
      await wait(1500);
      const files = (() => { try { return fs.readdirSync(path.join(r.k.d.run, 'at-work')).filter((n) => n.endsWith('.json')).length; } catch (_) { return 0; } })();
      eq({ busy: r.k.told(r.busy.id), left: r.k.told(r.left.id), idle: r.k.told(r.idle.id), files: files <= 1 },
        { busy: 0, left: 0, idle: 0, files: true }, why);
    } catch (e) {
      bad(`${why}: ${(e && e.stack) || e}; host log: ${r ? tail(r.k) : ''}`);
    } finally { if (r) await r.k.tearDown(); }
  }
};
