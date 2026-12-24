// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a command an OpenCode conversation left running detached is no longer running, told by the
 * conversation host (src/agent-host/opencode-ends.js) to a conversation it has open while no window is attached to it:
 * once, in a turn of its own; not while a window is attached, whose chat page tells it (chat/src/host/detached-ends.js);
 * not when another place claimed that end first; not once the host let go of the conversation; and the host opening a
 * conversation starts no turn. An end a window's page claimed and gave back as it closed with the notice still in its
 * batch, and one found while a window was attached with no page of the conversation, the host tells once that window
 * lets go of it; one the page told, it does not tell again. The switch comes from the window's settings (src/agent-host/context.js opencodeSettings,
 * the OpenCode engine's detachedEndNotices()). With the fake engine of test/fake-host-engine.js, a stand-in reading of
 * the machine's processes and a folder standing in for /proc.
 */
const fs = require('fs');
const path = require('path');

const BOOT = 1799990000;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const context = H('context.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { NOTICE_HEAD } = require(path.join(root, 'chat', 'src', 'opencode', 'tower-turns.js'));
  const { createIdleTurns } = require(path.join(root, 'chat', 'src', 'host', 'idle-turns.js'));
  const { createDetachedEnds, claimer } = require(path.join(root, 'chat', 'src', 'host', 'detached-ends.js'));
  /* The host reads the machine's processes again only once its last reading is detached.js KEEP_MS old, so what a
     reading after an end brings comes up to that long after the end: each wait for it is for the event itself, its
     limit well past that. */
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* ── the window's switch reaches the host ── */
  {
    const packed = context.pack({ opencode: { channels: () => [], storageDir: '/s', opencode: () => ({}), opencodeSettings: () => ({ detachedEndNotices: true }) } });
    const ctxs = context.createContexts({ log: () => {} });
    ctxs.update({ engines: packed });
    const ctx = ctxs.contexts().opencode;
    const read = ctx && typeof ctx.opencodeSettings === 'function' ? ctx.opencodeSettings() : null;
    eq([packed.opencode && packed.opencode.opencodeSettings, read], [{ detachedEndNotices: true }, { detachedEndNotices: true }],
      'a window\'s OpenCode settings cross to the host as Claude Code\'s and Codex\'s do');
    const kept = H('engines-config.js').keep({ opencode: { channels: [], storageDir: '/s', opencodeSettings: { detachedEndNotices: true, other: 'x' } } });
    eq(kept.engines.opencode && kept.engines.opencode.opencodeSettings, { detachedEndNotices: true },
      'and the switch is kept on disk for a host no window configures, nothing else of that object');
    const stub = path.join(tmp('oc-ends-stub'), 'stub.js');
    fs.writeFileSync(stub, "'use strict';\nmodule.exports = { createOpenCode: () => ({ detect: async () => null }) };\n");
    const was = process.env.AGENT_TOWER_CHAT_TEST_BACKEND;
    process.env.AGENT_TOWER_CHAT_TEST_BACKEND = stub;
    try {
      const { createEngine } = require(path.join(root, 'src', 'engines', 'opencode', 'index.js'));
      let on = true;
      const engine = createEngine({ opencodeSettings: () => ({ detachedEndNotices: on }) });
      const said = [typeof engine.detachedEndNotices === 'function' && engine.detachedEndNotices()];
      on = false;
      said.push(typeof engine.detachedEndNotices === 'function' && engine.detachedEndNotices());
      const none = createEngine({});
      said.push(typeof none.detachedEndNotices === 'function' && none.detachedEndNotices());
      eq(said, [true, false, false], 'the OpenCode engine says whether the notices are on as the window\'s settings say, off when no window said');
    } finally { if (was === undefined) delete process.env.AGENT_TOWER_CHAT_TEST_BACKEND; else process.env.AGENT_TOWER_CHAT_TEST_BACKEND = was; }
  }

  /* ── the host tells a conversation no window shows ── */
  if (process.platform === 'win32') return;
  const base = tmp('host-oc-ends');
  const d = dirs(base);
  /* The stand-in /proc: its boot time and a folder for each process that runs. */
  const proc = tmp('host-oc-ends-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const ticksOf = (ms) => Math.round((ms / 1000 - BOOT) * 100);
  const start = (pid, startedAt) => {
    fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
    fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (sh) S 1 ${[...Array(17).fill('0'), String(ticksOf(startedAt))].join(' ')} 0 0\n`);
  };
  const end = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  /* What a reading of the machine's processes finds of each conversation: { <id>: [{ pid, command, startedAt }] }. */
  const listed = {};
  let readings = 0;
  const scan = () => { readings++; return Promise.resolve(new Map(Object.entries(listed).map(([id, detached]) => [id, { detached: detached.slice(), runs: [] }]))); };
  const fake = createFakeEngine();
  let on = true;
  fake.engine.detachedEndNotices = () => on;
  const hostLog = [];
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), idleHostMs: 600000, idleConversationMs: 600000, runsUnasked: () => false,
    openCodeEnds: { proc, scan, quietMs: 60, maxMs: 300, settleMs: 60, everyMs: 150 },
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  await w.listSessions();
  const notices = (id) => (api.events(`opencode:${id}`, 0) || { events: [] }).events.map((x) => (x && x.ev) || x)
    .filter((ev) => ev && ev.type === 'userMessage' && String(ev.text || '').startsWith(NOTICE_HEAD));
  const turns = (id) => (api.events(`opencode:${id}`, 0) || { events: [] }).events.map((x) => (x && x.ev) || x).filter((ev) => ev && ev.type === 'turnStart').length;
  const recOf = (id) => host.records.get(`opencode:${id}`);
  /* A conversation whose turn's shell call starts `script` detached, the command then running as `pid`. */
  const conversation = async (script, pid) => {
    const id = (await api.create(base, {})).id;
    /* The host's first reading of it, before the command starts. */
    await wait(100);
    const seen = readings;
    const startedAt = Date.now() - 1000;
    start(pid, startedAt);
    listed[id] = [{ pid, command: `/bin/sh ${script}`, startedAt }];
    await api.send(`opencode:${id}`, `call ${JSON.stringify({ name: 'bash', input: { command: `setsid nohup ${script} > /dev/null 2>&1 &` } })}`);
    await until(() => recOf(id) && recOf(id).conv.status === 'idle');
    /* The reading the end of its turn makes, and one after it. */
    await until(() => readings > seen + 1);
    return id;
  };
  try {
    /* No window: the end is told once, in a turn of its own, after the host opened the conversation with no turn of its own. */
    const A = await conversation('/w/watch-build.sh', 4101);
    const turnsBefore = turns(A);
    await wait(400);
    eq([notices(A).length, turns(A)], [0, turnsBefore], 'opening the conversation and reading what it left running start no turn');
    end(4101);
    listed[A] = [];
    const told = await until(() => notices(A).length > 0, 5000);
    await wait(600);
    const texts = notices(A).map((ev) => ev.text);
    eq([!!told, texts.length, texts.length === 1 && /`\/bin\/sh \/w\/watch-build\.sh` \(pid 4101/.test(texts[0]), turns(A) > turnsBefore, recOf(A) ? recOf(A).clients.size : -1],
      [true, 1, true, true, 0], 'with no window attached, the host tells the conversation once that its detached command ended, and it runs a turn');

    /* A window attached: its chat page tells it, so the host does not. */
    const B = await conversation('/w/serve.sh', 4102);
    const s = await w.session(B);
    await s.history();
    await until(() => recOf(B) && recOf(B).clients.size > 0);
    end(4102);
    listed[B] = [];
    const left = await until(() => hostLog.some((l) => /detached command 4102 .*not told here, since another place tells it/.test(l)));
    await wait(600);
    eq([recOf(B).clients.size > 0, !!left, notices(B).length], [true, true, 0], 'while a window is attached the host leaves the end to the window\'s page');

    /* Claimed by another place first (a window's page of the same conversation): not told again. */
    const C = await conversation('/w/fetch.sh', 4103);
    const claims = path.join(d.run, 'opencode-told-ends');
    fs.mkdirSync(claims, { recursive: true });
    fs.writeFileSync(path.join(claims, `${C}.4103-${listed[C][0].startedAt}`), '');
    end(4103);
    listed[C] = [];
    const taken = await until(() => hostLog.some((l) => /detached command 4103 .*not told here, since another place told it/.test(l)));
    await wait(600);
    eq([!!taken, notices(C).length], [true, 0], 'an end another place claimed first is not told again');

    /* A window's chat page over its session in the host, as chat/index.js has one: its gate, and its follower of the
       ends with claims where the host makes its own. The page's readings are the test's. Closing it releases the page,
       then lets go of the session, as its chat editor does. */
    const windowPage = async (id, batchMs) => {
      const s = await w.session(id);
      s.saved = { events: await s.history() };
      await until(() => recOf(id) && recOf(id).clients.size > 0);
      const sent = [];
      for (const k of ['send', 'sendNotice']) {
        if (typeof s[k] !== 'function') continue;
        const was = s[k].bind(s);
        s[k] = (text, ...rest) => { sent.push(text); return was(text, ...rest); };
      }
      const turnsHere = createIdleTurns({ settleMs: 60 });
      const ends = createDetachedEnds({ turns: turnsHere, proc, quietMs: batchMs, maxMs: batchMs, claim: claimer(claims) });
      const page = turnsHere.open(s);
      return { s, sent, ends, close: () => { page.release(); s.dispose(); } };
    };
    const leftToWindow = (pid) => until(() => hostLog.some((l) => new RegExp(`detached command ${pid} .*not told here, since another place tells it`).test(l)));

    /* The page claimed the end and its notice waits in its batch when it closes: the host tells it, once. */
    const F = await conversation('/w/report.sh', 4106);
    const pf = await windowPage(F, 60000);
    const cmdF = listed[F][0];
    pf.ends.saw(F, [cmdF]);
    end(4106);
    listed[F] = [];
    const tookF = pf.ends.saw(F, []).map((e) => e.pid);
    const leftF = await leftToWindow(4106);
    await wait(300);
    const heldF = [notices(F).length, fs.existsSync(path.join(claims, `${F}.4106-${cmdF.startedAt}`))];
    pf.close();
    const toldF = await until(() => notices(F).length > 0, 5000);
    await wait(800);
    eq([tookF, !!leftF, heldF, !!toldF, notices(F).length, pf.sent.length], [[4106], true, [0, true], true, 1, 0],
      'a page that closes while the notice of an end it claimed waits gives the end back, and the host tells it once; the window does not');

    /* The page told it before it closed: the host does not tell it again. */
    const G = await conversation('/w/index.sh', 4107);
    const pg = await windowPage(G, 50);
    pg.ends.saw(G, [listed[G][0]]);
    end(4107);
    listed[G] = [];
    pg.ends.saw(G, []);
    const leftG = await leftToWindow(4107);
    const toldG = await until(() => notices(G).length > 0, 5000);
    await until(() => recOf(G) && recOf(G).conv.status === 'idle');
    await wait(300);
    pg.close();
    await until(() => recOf(G) && recOf(G).clients.size === 0);
    await wait(900);
    eq([!!leftG, !!toldG, notices(G).length, pg.sent.length], [true, true, 1, 1], 'the page told it while it showed the conversation; once it closed, the host does not tell it again');

    /* The host had not found the end yet when the page gave it back: it tells it once its reading finds it. */
    const H2 = await conversation('/w/backup.sh', 4108);
    const ph = await windowPage(H2, 60000);
    ph.ends.saw(H2, [listed[H2][0]]);
    end(4108);
    /* The host's readings still list the command, as one made before it ended. */
    ph.ends.saw(H2, []);
    ph.close();
    await until(() => recOf(H2) && recOf(H2).clients.size === 0);
    await wait(600);
    const beforeH = notices(H2).length;
    listed[H2] = [];
    const toldH = await until(() => notices(H2).length > 0, 5000);
    await wait(800);
    eq([beforeH, !!toldH, notices(H2).length, ph.sent.length], [0, true, 1, 0], 'an end the host finds after the page gave it back is told once, by the host');

    /* A window attached with no page of the conversation, as one that opens it to hand it a message: the host leaves the
       end to it, and tells it once that window lets go. */
    const I = await conversation('/w/deploy.sh', 4109);
    const si = await w.session(I);
    await si.history();
    await until(() => recOf(I) && recOf(I).clients.size > 0);
    end(4109);
    listed[I] = [];
    const leftI = await leftToWindow(4109);
    await wait(300);
    const beforeI = notices(I).length;
    si.dispose();
    const toldI = await until(() => notices(I).length > 0, 5000);
    await wait(800);
    eq([!!leftI, beforeI, !!toldI, notices(I).length], [true, 0, true, 1], 'an end found while a window was attached with no page is told once by the host after that window lets go');

    /* Let go of: a conversation the host no longer has open is not told. */
    const D = await conversation('/w/sync.sh', 4104);
    api.close(`opencode:${D}`, {});
    await until(() => !recOf(D));
    end(4104);
    listed[D] = [];
    await wait(900);
    eq([!!recOf(D), notices(D).length], [false, 0], 'once the host let go of the conversation, its command\'s end is not told');

    /* The switch off: nothing told. */
    on = false;
    const E = await conversation('/w/lint.sh', 4105);
    end(4105);
    listed[E] = [];
    await wait(900);
    eq(notices(E).length, 0, 'with the notices off, nothing is told');
  } catch (e) {
    bad(`the host's notices of OpenCode's detached commands: ${(e && e.stack) || e}; host log: ${hostLog.slice(-8).join(' | ').slice(0, 1200)}`);
  } finally {
    await w.dispose();
    await host.close({});
  }
};
