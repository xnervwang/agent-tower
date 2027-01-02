// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 *     begins as Agent Tower's notices do and says it was an update and when; so are the ones a supervisor leads, the
 *     supervisor too when its own turn was cut off, it after the ones it leads; an idle one, one idle with a work plan row
 *     in progress and one with a message that waited behind its turn (which goes on here) are not. The lead supervisor
 *     gets one supervisor notice for them all, naming those that took the notice and the one that did not, with why;
 *     with the setting off none is told and the supervisor gets nothing;
 *   - an update after which a conversation's program writes only what it writes for the stop itself: the notice of the
 *     background command the stop ended, taken up with no turn; read back from its record, a turn of the reply the
 *     program wrote itself for the stopped turn (Claude Code's "No response requested.") before that notice; or a turn
 *     of its own that takes up only that notice, which is judged once it ends: each is told once. Not one that went on
 *     since: a turn of its own with a call or words of the model's, a message typed elsewhere, or a call the model makes
 *     in the turn that takes up the notice;
 *   - a hand-over that carries a message whose turn was cut off after it began to answer, which the conversation cannot
 *     resume (carried.js 'partial'): told once; one the conversation resumes (resumeInterrupted()) is not;
 *   - a restart of the machine: a host a signal stops leaves on disk the conversations it had at work, and a host that
 *     starts after the machine's boot tells each once, saying the machine restarted and when its host was stopped, and
 *     the lead supervisor of the one it leads, which was idle and not open, is opened and told once; the next host
 *     tells none again, nor does one that reads the same file after it (the claims of resume-notice.js createClaims()),
 *     and the supervisor is not told again; one that starts on a machine that did not restart since, and one with the
 *     setting off, tell none, the supervisor neither.
 *
 * The setting is the file the windows write (resume-notice.js SETTING_FILE), written here as a window writes it. The
 * moments are fixed by the checks: a turn is held until the check ends it or a host stops it, and a host is done with
 * a stop once it logs how many it resumed (DONE).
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
  const SUP_HEAD = 'Supervisor notice from Agent Tower, not a message from the user:';
  /* The supervisor notices in conversation `id`'s record that tell of conversations a stop cut off. */
  const leadNoticesIn = (records, id) => ((records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage'
    && String(e.text || '').startsWith(SUP_HEAD) && /stopped the turns? of (?:a conversation|\d+ conversations) you lead/.test(String(e.text || ''))).map((e) => String(e.text)));
  const ocKey = (id) => require(path.join(root, 'src', 'supervisors', 'keys.js')).keyOf(require(path.join(root, 'src', 'engines', 'registry.js')).sourceIdOf('opencode'), id);
  /* Puts the OpenCode conversations of `list` ([{ id, name }]) on the list of OpenCode conversation `sup` in the shared
     folder's table, under those names, as the Supervisor panel does; it is their lead, the only supervisor. */
  const leadBy = (sup, list) => {
    const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
    table.setManaged(ocKey(sup), list.map((c) => ocKey(c.id)), Object.fromEntries(list.map((c) => [ocKey(c.id), c.name])),
      { dir: path.join(process.env.AGENT_WORK_PLAN_HOME, 'supervisors') });
  };
  /* The line a host logs once it is done with the conversations a stop cut off, the lead supervisors told. */
  const DONE = /^b\d: the conversations whose turn (an update of Agent Tower|a restart of this machine) cut off: /;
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
    /* The conversations whose program takes no notice of the engine's own (sendNotice() resolves with null, as a Codex
       conversation's does while Codex cannot run it), and the order in which the hosts sent Agent Tower's notices. */
    const refuse = new Set();
    const noticeOrder = [];
    /* What a conversation's program does as the newer host ('b2') opens it, by conversation id: `transcript()`, the
       events it wrote to its record since the stop, which that host reads as its history, and `live(emit, conv)`, what
       it sends while that host reads it, which comes after the history; each once, the times it did kept in `at`. */
    const goesOn = new Map();
    const fakes = new Map();
    const engineFor = (build) => {
      const newer = build === 'b2';
      const fake = createFakeEngine({ store, duringHistory: ({ id, emit }) => {
        const g = newer ? goesOn.get(id) : null;
        if (!g || !g.live || g.sent) return;
        g.sent = true;
        g.at.push(Date.now());
        g.live(emit, fake.live.get(id));
      } });
      fakes.set(build, fake);
      const wrapped = new Map();
      /* HOLD begins a turn that runs until the check ends it or it is stopped; a message sent meanwhile is held behind
         it, listed by queued() and taken back by takeBack() as Claude Code's engine does, and runs once it ends. */
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        w.history = async () => {
          const g = newer ? goesOn.get(conv.id) : null;
          if (g && g.transcript && !g.wrote) {
            g.wrote = true;
            g.at.push(Date.now());
            store.records.get(conv.id).events.push(...g.transcript());
          }
          return conv.history();
        };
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
        w.sendNotice = (text) => {
          noticeOrder.push(conv.id);
          return refuse.has(conv.id) ? Promise.resolve(null) : w.send(text);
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
    const leadTold = (id) => leadNoticesIn(store.records, id);
    const done = () => logs.filter((l) => DONE.test(l)).length;
    /* Ends the turn a conversation's program began of its own in the newer host (goesOn live), after events `evs` of it. */
    const endOwn = (id, evs = []) => {
      const f = fakes.get('b2');
      const conv = f && f.live.get(id);
      if (!conv) return false;
      for (const ev of evs) f.emitTo(id, ev);
      conv.status = 'idle';
      f.emitTo(id, { type: 'turnEnd', turnId: `own-${id}`, reason: 'endTurn', at: Date.now() });
      return true;
    };
    const tearDown = async () => {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, store, logs, hosts, turns, told, leadTold, done, refuse, noticeOrder, goesOn, endOwn, makeHost, window, newer, tearDown };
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
      /* A supervisor whose own turn runs, and three conversations it leads whose turns run: one takes no notice. */
      const sup = await holding(k, w1);
      const led = await holding(k, w1);
      const led2 = await holding(k, w1);
      const refused = await holding(k, w1);
      k.refuse.add(refused.id);
      leadBy(sup.id, [{ id: led.id, name: 'Port the parser' }, { id: led2.id, name: 'Fix the flaky test' }, { id: refused.id, name: 'Write the guide' }]);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      const all = [busy, left, idle, planned, queued, sup, led, led2, refused];
      await until(() => all.every(here), 15000);
      eq([h1.exited === true, all.every(here)], [true, true], 'the earlier build\'s host stops all it has and exits, and each conversation opens in the newer host');
      await until(() => k.done() >= 1, 15000);
      eq({ busy: k.told(busy.id), left: k.told(left.id), idle: k.told(idle.id), planned: k.told(planned.id), queued: k.told(queued.id), sup: k.told(sup.id), led: k.told(led.id), led2: k.told(led2.id), plan },
        { busy: 1, left: 1, idle: 0, planned: 0, queued: 0, sup: 1, led: 1, led2: 1, plan: true },
        'the conversation whose turn ran, the one with background work, the supervisor and the two it leads that take notices are each told once; not an idle one, one idle with a plan row in progress, or one whose waiting message goes on here');
      const sent = (id) => k.noticeOrder.indexOf(id);
      eq({ refused: k.noticeOrder.filter((id) => id === refused.id).length, supLast: [led, led2, refused].every((c) => sent(c.id) >= 0 && sent(c.id) < sent(sup.id)) },
        { refused: 1, supLast: true }, 'the one that takes no notice is sent it once, and the supervisor is told after each of the conversations it leads');
      eq(k.logs.some((l) => l.startsWith(`b2: ${queued.key}: it went on after`)), true, 'the one whose waiting message went on here counts as gone on, as the newer host logs');
      /* The newer host's state.json is written a moment after it changes (state.js). */
      const note = await until(() => stoppedNote(k), 8000);
      const text = String((noticesIn(k.store.records, busy.id)[0] || {}).text || '');
      eq([!!note, /An Agent Tower update stopped your last turn/.test(text), !!note && text.includes(utc(note.at)), /machine restart/i.test(text), /claude --bg/.test(text)], [true, true, true, false, true],
        'the notice says an Agent Tower update stopped its last turn, at the time the earlier host was asked to stop, and asks it to check the work it left running');
      const toSup = k.leadTold(sup.id);
      const body = toSup[0] || '';
      /* The first sentence gives the counts; the sentences after it name the conversations. */
      const cut = body.search(/Agent Tower could not resume th(?:is one|ese):/);
      const resumedPart = cut >= 0 ? body.slice(0, cut) : body;
      const failedPart = cut >= 0 ? body.slice(cut) : '';
      eq({ notices: toSup.length, update: /An Agent Tower update at /.test(body) && !!note && body.includes(utc(note.at)),
        resumed: resumedPart.includes(`"Port the parser" (${ocKey(led.id)})`) && resumedPart.includes(`"Fix the flaky test" (${ocKey(led2.id)})`) && !resumedPart.includes('Write the guide'),
        failed: failedPart.includes(`"Write the guide" (${ocKey(refused.id)}): it did not take the notice`), others: [busy, left, idle, queued].some((c) => body.includes(c.id)) },
      { notices: 1, update: true, resumed: true, failed: true, others: false },
      'the lead supervisor gets one notice: an update at the time the earlier host was asked to stop cut off the conversations it leads; the two that took the notice are named as resumed, and the one that did not with why; none it does not lead');
      eq(k.store.records.get(queued.id).events.filter((e) => e.type === 'userMessage' && e.text === 'queued behind the turn' && e.held !== true).length, 1,
        'the message that waited behind the stopped turn is sent once here, as before');
    } catch (e) {
      bad(`an update with the setting on: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  /* ── An update, after which a conversation's program writes only what it writes for the stop itself ── */
  {
    const k = setUp('resume-update-own');
    try {
      setting(k.base, true);
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const NOTICE = '<task-notification>\n<task-id>bfake0042</task-id>\n<status>stopped</status>\n<summary>Background command was stopped</summary>\n</task-notification>';
      const notice = (more = {}) => ({ type: 'userMessage', text: NOTICE, at: Date.now(), synthetic: true, origin: 'task-notification', ...more });
      const plan = (c, g) => k.goesOn.set(c.id, { at: [], ...g });
      const turn = (turnId, evs, more = {}) => [{ type: 'turnStart', turnId, at: Date.now(), ...more }, ...evs, { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() }];
      /* Claude Code's program, going on from the transcript the stop cut off, takes up the notice of the background
         command the stop ended with no turn, as its engine gives that live; read back from the transcript, the notice
         comes after a turn of the reply the program writes itself for the turn the stop cut off. */
      const lone = await holding(k, w1);
      plan(lone, { live: (emit) => emit(notice({ noLine: true })) });
      const placeholder = await holding(k, w1);
      plan(placeholder, { transcript: () => [...turn('own-fake-1', [{ type: 'text', delta: 'No response requested.', at: Date.now(), byProgram: true, replyId: 'syn-fake-1' }], { unsolicited: true }),
        notice()] });
      /* A turn the program begins of its own to take up such a notice, running as the newer host looks at it: it ends
         with nothing else in it, or the model makes a call in it. */
      const taking = await holding(k, w1);
      const takingCall = await holding(k, w1);
      for (const c of [taking, takingCall]) {
        plan(c, { live: (emit, conv) => {
          conv.status = 'working';
          emit({ type: 'turnStart', turnId: `own-${c.id}`, at: Date.now(), unsolicited: true, origin: 'task-notification' });
          emit(notice({ noLine: true }));
        } });
      }
      /* Going on: a turn the agent begins of its own in which it makes a call (the next turn of a Codex goal, a turn
         OpenCode begins as its output comes) or the model says something, and a message typed elsewhere. */
      const called = await holding(k, w1);
      plan(called, { live: (emit) => {
        for (const ev of turn('own-fake-2', [{ type: 'toolCall', id: 'call_fake_7', name: 'bash', input: { command: 'npm test' }, at: Date.now() },
          { type: 'toolResult', id: 'call_fake_7', content: 'ok', isError: false, at: Date.now() }], { unsolicited: true })) emit(ev);
      } });
      const spoke = await holding(k, w1);
      plan(spoke, { live: (emit) => { for (const ev of turn('own-fake-3', [{ type: 'text', delta: 'The build passed.', at: Date.now(), replyId: 'msg_fake_7' }], { unsolicited: true })) emit(ev); } });
      const typed = await holding(k, w1);
      plan(typed, { transcript: () => turn('typed-fake-1', [{ type: 'userMessage', text: 'Go on with the parser.', at: Date.now(), messageId: 'msg-typed-1' },
        { type: 'text', delta: 'On it.', at: Date.now(), replyId: 'msg_fake_8' }]) });
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      /* The newer host says it waits for the turns that take up the notice; then they end. */
      const waits = (c) => k.logs.some((l) => l.startsWith(`b2: opencode:${c.id}: `) && /it is judged once that turn ends/.test(l));
      await until(() => waits(taking) && waits(takingCall), 15000);
      const waited = { taking: waits(taking), takingCall: waits(takingCall) };
      k.endOwn(taking.id);
      k.endOwn(takingCall.id, [{ type: 'toolCall', id: 'call_fake_8', name: 'bash', input: { command: 'git status' }, at: Date.now() }]);
      await until(() => k.done() >= 1, 15000);
      const note = await until(() => stoppedNote(k), 8000);
      /* Each program did what the check scripts for it once, after the earlier host was asked to stop. */
      const after = !!note && [...k.goesOn.values()].every((g) => g.at.length === 1 && g.at[0] > note.at);
      const once = (c) => k.told(c.id) === 1 && k.logs.filter((l) => l === `b2: opencode:${c.id}: telling it that an update of Agent Tower cut off its turn`).length === 1;
      eq({ told: k.told(lone.id), once: once(lone), after }, { told: 1, once: true, after: true },
        'one whose program took up, with no turn, only the notice of the background command the stop ended is told once');
      eq({ told: k.told(placeholder.id), once: once(placeholder), after }, { told: 1, once: true, after: true },
        'one whose record has since the stop only a turn of the reply its program wrote itself for the stopped turn, and that notice, is told once');
      eq({ told: k.told(taking.id), once: once(taking), waited: waited.taking }, { told: 1, once: true, waited: true },
        'one whose program runs a turn that takes up only that notice is judged once that turn ends, and told once');
      eq({ called: k.told(called.id), spoke: k.told(spoke.id), typed: k.told(typed.id), takingCall: k.told(takingCall.id), waited: waited.takingCall, after },
        { called: 0, spoke: 0, typed: 0, takingCall: 0, waited: true, after: true },
        'not one that went on: a turn of its own with a call or words of the model\'s, a message typed elsewhere, or a call the model made in the turn that took up the notice');
    } catch (e) {
      bad(`an update after which a program writes only what it writes for the stop: ${(e && e.stack) || e}; host log: ${tail(k)}`);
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
      const sup = await made(k, w1, 'hello');
      const led = await holding(k, w1);
      leadBy(sup.id, [{ id: led.id, name: 'Port the parser' }]);
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      await until(() => [busy, led].every((c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay), 15000);
      await until(() => k.logs.some((l) => /resumeInterruptedTurns is off/.test(l)), 15000);
      eq([h1.exited === true, k.told(busy.id), k.told(led.id), k.leadTold(sup.id).length, k.logs.some((l) => /resumeInterruptedTurns is off/.test(l))], [true, 0, 0, 0, true],
        'with the setting off, neither the conversation whose turn the update stopped nor the one a supervisor leads is told, the supervisor gets no notice, and the newer host logs why');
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
     background, an idle one, and an idle supervisor that leads one whose turn runs, then a host that starts after it on
     a machine whose boot is `bootAt()`. The files the stopped host left are copied to `kept` before the next host
     takes them. */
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
    const sup = await made(k, w1, 'hello');
    const led = await holding(k, w1);
    leadBy(sup.id, [{ id: led.id, name: 'Port the parser' }]);
    /* Its record of what is at work is on disk a moment after it changes. */
    await wait(400);
    await w1.dispose();
    const stoppedAt = Date.now();
    await h1.close({ signal: true });
    const atWork = path.join(k.d.run, 'at-work');
    const kept = path.join(k.base, 'kept-at-work');
    fs.cpSync(atWork, kept, { recursive: true });
    const h2 = k.makeHost('b1', OLD, { bootAt: () => bootAt(stoppedAt) });
    await h2.listen();
    const w2 = k.window('b1', 100, OLD);
    await w2.listSessions();
    return { k, h2, w2, busy, left, idle, sup, led, stoppedAt, atWork, kept };
  }
  {
    let r = null;
    try {
      r = await restart('resume-restart', { bootAt: (at) => at + 30000 });
      const { k } = r;
      await until(() => k.done() >= 1, 15000);
      eq({ busy: k.told(r.busy.id), left: k.told(r.left.id), idle: k.told(r.idle.id), led: k.told(r.led.id), sup: k.told(r.sup.id) }, { busy: 1, left: 1, idle: 0, led: 1, sup: 0 },
        'after a restart, the conversation whose turn ran, the one with background work and the one a supervisor leads are each told once; the idle one and the idle supervisor are not');
      const text = String((noticesIn(k.store.records, r.busy.id)[0] || {}).text || '');
      eq([/A machine restart stopped your last turn/.test(text), text.includes(utc(r.stoppedAt)) || text.includes(utc(r.stoppedAt + 60000)), text.includes(utc(r.stoppedAt + 30000)), /Agent Tower update/.test(text)],
        [true, true, true, false], 'the notice says a machine restart stopped its last turn, when its background process was stopped and when the machine started again');
      const toSup = k.leadTold(r.sup.id);
      eq({ notices: toSup.length, restart: /A machine restart stopped the turn of a conversation you lead, and Agent Tower resumed it\./.test(toSup[0] || '') && (toSup[0] || '').includes(utc(r.stoppedAt + 30000)),
        resumed: (toSup[0] || '').includes(`"Port the parser" (${ocKey(r.led.id)})`) && !/could not resume/.test(toSup[0] || ''), opened: !!r.h2.records.get(r.sup.key) },
      { notices: 1, restart: true, resumed: true, opened: true },
      'its lead supervisor, idle and not open, is opened and gets one notice that a machine restart cut off the conversation it leads, when the machine started again, and that Agent Tower resumed it');
      await r.w2.dispose();
      await r.h2.close();
      const h3 = k.makeHost('b1', OLD, { bootAt: () => r.stoppedAt + 30000 });
      await h3.listen();
      const w3 = k.window('b1', 100, OLD);
      await w3.listSessions();
      await wait(1500);
      eq({ busy: k.told(r.busy.id), left: k.told(r.left.id), led: k.told(r.led.id), sup: k.leadTold(r.sup.id).length }, { busy: 1, left: 1, led: 1, sup: 1 },
        'the host after that tells none again, nor the supervisor');
      /* A host that reads the same file after another took it, as two hosts that start at once may. */
      await w3.dispose();
      await h3.close();
      fs.cpSync(r.kept, r.atWork, { recursive: true });
      const h4 = k.makeHost('b1', OLD, { bootAt: () => r.stoppedAt + 30000 });
      await h4.listen();
      const w4 = k.window('b1', 100, OLD);
      await w4.listSessions();
      await until(() => k.done() >= 2, 15000);
      eq({ done: k.done(), busy: k.told(r.busy.id), left: k.told(r.left.id), led: k.told(r.led.id), sup: k.leadTold(r.sup.id).length,
        already: [r.busy, r.left, r.led].every((c) => k.logs.some((l) => l === `b1: ${c.key}: told already that a restart of this machine cut off its turn`)) },
      { done: 2, busy: 1, left: 1, led: 1, sup: 1, already: true },
      'a host that reads the same file again tells none again, each told already, and the supervisor gets no second notice');
    } catch (e) {
      bad(`a restart: ${(e && e.stack) || e}; host log: ${r ? tail(r.k) : ''}`);
    } finally { if (r) await r.k.tearDown(); }
  }
  for (const [name, opts, why] of [
    ['resume-no-restart', { bootAt: (at) => at - 3600e3 }, 'a host a signal stopped on a machine that did not restart since: none is told, the supervisor neither'],
    ['resume-restart-off', { on: false, bootAt: (at) => at + 30000 }, 'a restart with the setting off: none is told, the supervisor neither'],
  ]) {
    let r = null;
    try {
      r = await restart(name, opts);
      await until(() => !!r.h2.records.size || true, 500);
      await wait(1500);
      const files = (() => { try { return fs.readdirSync(path.join(r.k.d.run, 'at-work')).filter((n) => n.endsWith('.json')).length; } catch (_) { return 0; } })();
      eq({ busy: r.k.told(r.busy.id), left: r.k.told(r.left.id), idle: r.k.told(r.idle.id), led: r.k.told(r.led.id), sup: r.k.leadTold(r.sup.id).length, files: files <= 1 },
        { busy: 0, left: 0, idle: 0, led: 0, sup: 0, files: true }, why);
    } catch (e) {
      bad(`${why}: ${(e && e.stack) || e}; host log: ${r ? tail(r.k) : ''}`);
    } finally { if (r) await r.k.tearDown(); }
  }
};
