// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host across hosts (src/agent-host/): a new host answers no conversation request before the runners
 * an earlier one left have stopped; a window of a newer build has the host hand over once no conversation is busy,
 * and starts the claimed build; a window of an older build does not; a host from before handing over is stopped once
 * idle; the restart command. In temporary folders, with the fake engine of test/fake-host-engine.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };

  /* ── Which build is newer, and the claim ── */
  {
    eq([handoff.newer({ build: 'b2', loadedAt: 200 }, { hostBuild: 'b1', hostBuildAt: 100 }), handoff.newer({ build: 'b1', loadedAt: 50 }, { hostBuild: 'b2', hostBuildAt: 100 }),
      handoff.newer({ build: 'b1', loadedAt: 300 }, { hostBuild: 'b1', hostBuildAt: 100 }), handoff.newer({ build: '', loadedAt: 300 }, { hostBuild: 'b1', hostBuildAt: 0 })],
    [true, false, false, false], 'a window is newer than the host when its build differs and it loaded after the host\'s windows; the same build or an unknown one never is');
    const cd = dirs(tmp('claim'));
    eq([handoff.claim(cd, { build: 'b2', at: 200, main: '/m2' }), handoff.claim(cd, { build: 'b1', at: 100, main: '/m1' }), handoff.readClaim(cd)],
      [true, false, { build: 'b2', at: 200, main: '/m2' }], 'a later window\'s claim stands, and an earlier window cannot claim over it');
    eq([handoff.claimedMain(cd, { build: 'b1', loadedAt: 100 }, () => true), handoff.claimedMain(cd, { build: 'b1', loadedAt: 100 }, () => false), handoff.claimedMain(cd, { build: 'b2', loadedAt: 200 }, () => true)],
      ['/m2', null, null], 'a window of an older build starts the claimed one when its copy is there; the claiming build starts its own');
  }

  /* ── A host and its windows, of two builds ── */
  const base = tmp('durable');
  const d = dirs(base);
  let fake = createFakeEngine();
  const logs = [];
  const hosts = [];
  const makeHost = (over = {}) => {
    const h = createHost({ d, version: 't', log: (l) => logs.push(l), descendants: async () => 0, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      onExit: () => { h.exited = true; }, ...over });
    hosts.push(h);
    return h;
  };
  /* What each window's start() does here: a host of the build it would start, in this process. */
  const starts = [];
  const window = (build, loadedAt, over = {}) => remote.createBackend({ dirs: d, version: 't', build, loadedAt, reconnectMs: 100, connectMs: 5000, notice: (t) => notices.push(t),
    install: () => ({ main: path.join(base, `main-${build}.js`) }),
    start: () => {
      const claimed = handoff.claimedMain(d, { build, loadedAt }, () => true);
      const b = claimed ? path.basename(claimed).slice(5, -3) : build;
      starts.push(b);
      makeHost({ build: b }).listen();
    },
    engines: { opencode: { channels: () => [], storageDir: base } }, ...over });
  const notices = [];

  const h1 = makeHost({ build: 'b1' });
  await h1.listen();
  const w1 = window('b1', 100);
  const c1 = await w1.createSession(base, {});
  await c1.history();
  const seen1 = [];
  c1.on((ev) => seen1.push(ev));
  await c1.send('hello');
  eq(seen1.filter((e) => e.type === 'turnEnd').length, 1, 'a conversation runs on the host of build b1');

  /* A window of an older build connects: nothing changes. */
  const w0 = window('b0', 50);
  await w0.listSessions();
  await wait(100);
  eq([h1.exited || false, notices.length], [false, 0], 'a window of a build that loaded before the host\'s windows does not ask it to hand over');

  /* A window of a newer build connects while a turn runs: the host hands over once the turn is over. */
  const running = c1.send('stream 20');
  await until(() => seen1.filter((e) => e.type === 'text').length > 2);
  const w2 = window('b2', 200);
  await w2.listSessions();
  await until(() => notices.length > 0, 2000);
  eq([h1.exited || false, handoff.readClaim(d) && handoff.readClaim(d).build], [false, 'b2'], 'a window of a newer build claims it and the host waits while a turn runs');
  ok(`the status bar says: ${notices[0]}`);
  await running;
  await until(() => h1.exited, 5000);
  eq(h1.exited, true, 'once no conversation is busy the host hands over and exits');
  const h2 = await until(() => hosts.find((h) => h !== h1 && h.records && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))), 5000);
  eq(!!h2 && starts.includes('b2'), true, 'the newer window starts the next host right away, of its build');
  eq(starts.filter((b) => b !== 'b2'), [], 'no window started a host of an older build');
  const seenAfter = [];
  c1.on((ev) => seenAfter.push(ev));
  await c1.send('again');
  eq([seenAfter.filter((e) => e.type === 'turnEnd').length, !!h2.records.get(`opencode:${c1.id}`)], [1, true], 'the conversation of the first window opens again on the new host and goes on');
  await until(() => notices.length > 1, 2000);
  ok(`and the newer window says: ${notices[notices.length - 1]}`);
  await w0.listSessions();
  await wait(100);
  eq(h2.exited || false, false, 'a window of an older build connects to the newer host and leaves it running');

  /* The restart command: at once, with the turn that runs stopped after asking. */
  {
    const asked = [];
    const told = [];
    const askHost = (method, params) => remote.askHost(method, { d, params });
    const r = c1.send('stream 200');
    await until(() => seenAfter.filter((e) => e.type === 'text').length > 2);
    const done = await background.restartBackground({ confirm: async (m) => { asked.push(m); return true; }, tell: (t) => told.push(t), askHost });
    eq([done, asked.length, /busy/.test(asked[0] || '')], [true, 1, true], 'restarting while a turn runs asks first');
    await until(() => h2.exited, 5000);
    eq(h2.exited, true, 'and the host leaves at once');
    await r;
    const h3 = await until(() => hosts.find((h) => h !== h1 && h !== h2 && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))), 5000);
    eq(!!h3, true, 'a window showing a conversation starts the next host by itself');
    ok(`the command says: ${told[0]}`);
  }

  /* A host from before handing over (no `yield`) is stopped by a newer window once nothing is busy. */
  {
    for (const h of hosts) if (!h.exited) await h.close();
    await w0.dispose(); await w1.dispose(); await w2.dispose();
    const old = makeHost({ build: '', capabilities: [] });
    await old.listen();
    const wOld = window('', 100);
    const cOld = await wOld.createSession(base, {});
    await cOld.history();
    const slow = cOld.send('stream 15');
    const wNew = window('b3', 300, { oldHostCheckMs: 100 });
    await wNew.listSessions();
    await wait(150);
    eq(old.exited || false, false, 'a host without yield is left alone while a turn runs');
    await slow;
    await until(() => old.exited, 5000);
    eq(old.exited, true, 'and stopped once every conversation it lists is stopped');
    const next = await until(() => hosts.find((h) => h !== old && !h.exited && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))), 5000);
    eq(!!next && starts[starts.length - 1] === 'b3', true, 'the newer window starts the host of its build');
    await wOld.dispose(); await wNew.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }

  /* ── An engine's Account & usage part through the host (backend.engine(id) in the chat pages) ── */
  {
    const ab = tmp('account');
    const ad = dirs(ab);
    const fa = createFakeEngine();
    let plan = 'Free';
    const changed = new Set();
    fa.engine.accountInfo = (sessionId) => ({ rows: [{ label: 'Plan', value: plan }], ...(sessionId ? { conversation: { title: sessionId, rows: [] } } : {}) });
    fa.engine.onDidChangeAccountInfo = (fn) => { changed.add(fn); return { dispose: () => changed.delete(fn) }; };
    const h = createHost({ d: ad, version: 't', log: () => {}, descendants: async () => 0,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fa.engine }) }) });
    await h.listen();
    const { createBackend: chatBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
    const b = chatBackend({ host: true, load: () => ({ createBackend: (o) => remote.createBackend({ ...o, dirs: ad, version: 't', build: '', start: () => {}, connectMs: 3000 }) }),
      options: { engines: { opencode: { channels: () => [], storageDir: ab } } } });
    await b.listSessions();
    const e = b.engine('opencode');
    eq([!!e, typeof (e && e.accountInfo), typeof (e && e.onDidChangeAccountInfo)], [true, 'function', 'function'], "with the host the chat pages' backend gives the engine's accountInfo and its change event");
    let fired = 0;
    e.onDidChangeAccountInfo(() => { fired += 1; });
    eq(e.accountInfo('ses_a'), null, 'the first ask answers at once with nothing, and asks the host');
    await until(() => fired > 0, 3000);
    eq([fired, e.accountInfo('ses_a')], [1, { rows: [{ label: 'Plan', value: 'Free' }], conversation: { title: 'ses_a', rows: [] } }], "once the host answers the change event fires and the engine's answer is there, for that conversation");
    plan = 'Pro';
    for (const fn of changed) fn();
    await until(() => fired > 1, 3000);
    eq([fired, e.accountInfo('ses_a').rows[0].value], [2, 'Pro'], "the engine's own change event reaches the window, which asks again and fires once the new answer is in");
    await b.dispose();
    await h.close();
  }

  /* ── Each conversation runs with the environment of the window that created or opened it ── */
  {
    const eb = tmp('env');
    const ed = dirs(eb);
    const { createContexts } = H('context.js');
    const contexts = createContexts({ d: ed });
    const fe = createFakeEngine();
    const seen = [];
    let ctxOf = null;
    const create = fe.engine.createSession;
    fe.engine.createSession = async (...a) => { const c = await create(...a); seen.push(['create', c.id, ctxOf.env.AP_MARK]); const send = c.send; c.send = (t) => { seen.push(['send', c.id, ctxOf.env.AP_MARK]); return send(t); }; return c; };
    const h = createHost({ d: ed, version: 't', log: () => {}, descendants: async () => 0,
      onConfigure: (p) => contexts.update(p), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      makeBackend: () => createRouter({ engines: contexts.contexts(), loadEngine: () => ({ createEngine: (ctx) => { ctxOf = ctx; return fe.engine; } }) }) });
    const engines = { opencode: { channels: () => [], storageDir: eb } };
    contexts.update({ engines: { opencode: { channels: [] } } });
    await h.listen();
    const wa = remote.createBackend({ dirs: ed, version: 't', build: '', start: () => {}, connectMs: 3000, engines, env: { ...process.env, AP_MARK: 'a' } });
    const wb = remote.createBackend({ dirs: ed, version: 't', build: '', start: () => {}, connectMs: 3000, engines, env: { ...process.env, AP_MARK: 'b' } });
    const ca = await wa.createSession(eb, {});
    await ca.history();
    const cb = await wb.createSession(eb, {});
    await cb.history();
    await ca.send('one');
    eq(seen, [['create', ca.id, 'a'], ['create', cb.id, 'b'], ['send', ca.id, 'a']], "a conversation is created and goes on with its own window's environment, not that of the window that connected last");
    const again = await wb.session(ca.id);
    await again.history();
    await again.send('two');
    eq(seen[seen.length - 1], ['send', ca.id, 'b'], "opened again from another window, it goes on with that window's environment");
    eq(ctxOf.env.AP_MARK, 'b', 'outside a conversation the environment is that of the window that configured last');
    await wa.dispose(); await wb.dispose();
    await h.close();
  }

  /* ── A new host waits for the runners an earlier one left ── */
  if (process.platform === 'win32') note('the runner checks use sh and run on Linux and macOS');
  else {
    const { createRunners } = H('runners.js');
    const rb = tmp('left');
    const rd = dirs(rb);
    const before = createRunners({ d: rd });
    /* A program that takes two seconds to go after SIGTERM. */
    const left = before.spawn('sh', ['-c', 'trap "sleep 2; exit 0" TERM; while :; do sleep 0.1; done'], { cwd: rd.base, env: process.env });
    await new Promise((r) => left.on('spawn', r));
    const pid = left.pid;
    let goneAtCreate = null;
    const f2 = createFakeEngine();
    const create = f2.engine.createSession;
    f2.engine.createSession = async (...a) => { goneAtCreate = gone(pid); return create(...a); };
    const h = createHost({ d: rd, version: 't', log: () => {}, descendants: async () => 0, runners: createRunners({ d: rd }),
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => f2.engine }) }) });
    await h.listen();
    const w = remote.createBackend({ dirs: rd, version: 't', build: '', start: () => {}, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: rb } } });
    const t0 = Date.now();
    const c = await w.createSession(rb, {});
    eq([goneAtCreate, !!c.id], [true, true], `a new conversation waits until the program an earlier host left has stopped (${Date.now() - t0} ms)`);
    await w.dispose();
    await h.close();
  }
};
