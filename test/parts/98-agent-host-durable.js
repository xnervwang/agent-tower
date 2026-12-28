// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host across hosts (src/agent-host/): a new host answers no conversation request before the runners
 * an earlier one left have stopped; a window of a newer build has the host hand over once no conversation is busy,
 * and starts the claimed build; a window of an older build does not, nor one of the build installed earlier that loaded
 * since; a window of a build installed later does, though it loaded before; a host from before handing over is stopped once
 * idle; the restart command; after Stop Background Conversations, the window's own reads start no host; a message whose
 * turn a restart cuts off reaches the engine once, whether or not the engine suspends; an engine's accountInfo and each conversation's environment through the host; the
 * journal, cut at a turn or after a checkpoint's mark; a program an earlier host left with no checkpoint stopped before
 * a new conversation starts; and after a host that ended without handing over, the program whose engine checkpointed
 * it taken on, its journal cut after the mark the checkpoint kept and the rest told again once, one handed over going on
 * under its epoch, one whose mark does not place kept as it is, and the programs no engine takes stopped. In temporary
 * folders, with the fake engine of test/fake-host-engine.js. Then real hosts, each a process of
 * its own, running the OpenCode module on test/fake-opencode.js through runners: one is killed while a turn waits on a
 * permission request and the next takes the program on, the request still open; one is killed in the middle of a reply
 * and the next tells the reply whole; a restart leaves the turn running; the program is the same throughout. Then new
 * settings start the program again under the host that took it on, and its reply reaches the window and the history.
 * Then the same for Codex, its engine on the stand-in app-server of test/fake-codex-app-server.js: a host killed while
 * a turn waits on an approval, one killed in the middle of a reply, the restart command, and a host killed between turns
 * after Codex sent a token count its last checkpoint is from before, the next host cutting its journal at that
 * checkpoint's mark so that the count shows once; the app-server the same throughout and its approval answered once.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ ok, bad, eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  /* The status bar lines of a hand-over are short enough for the status bar of a window about 800px wide, which cuts a
     longer line with no ellipsis. */
  const statusLines = [...fs.readFileSync(path.join(root, 'src', 'agent-host', 'remote.js'), 'utf8').matchAll(/'(Agent Tower: [^']*)'/g)].map((m) => m[1]);
  eq([statusLines.length >= 4, statusLines.filter((t) => t.length > 48)], [true, []], 'each status bar line of a hand-over is 48 characters at most');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
  /* Polls f until it gives a truthy value, or gives its last value after `ms`: each condition is one the hosts reach on
     their own, and the bound only ends a run that hangs, also on a machine busy with other work. */
  const until = async (f, ms = 30000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };

  /* ── Which build is newer, and the claim ── */
  {
    const n = handoff.newer;
    eq([n({ build: 'b2', at: 50, installed: 2000, version: '1.0.0' }, { build: 'b1', at: 100, installed: 1000, version: '1.1.0' }),
      n({ build: 'b1', at: 900, installed: 1000, version: '1.1.0' }, { build: 'b2', at: 100, installed: 2000, version: '1.0.0' })],
    [true, false], 'of two builds VS Code installed, the one installed later is newer, whichever window loaded last and whatever the versions');
    eq([n({ build: 'b2', at: 50, version: '1.2.0' }, { build: 'b1', at: 100, installed: 1000, version: '1.1.0' }),
      n({ build: 'b1', at: 900, installed: 1000, version: '1.1.0' }, { build: 'b2', at: 100, version: '1.2.0' })],
    [true, false], 'with an install stamp on one side only, the higher version is newer, whichever window loaded last');
    eq([n({ build: 'b2', at: 200, version: 't' }, { build: 'b1', at: 100, version: 't' }), n({ build: 'b1', at: 50, version: 't' }, { build: 'b2', at: 100, version: 't' }),
      n({ build: 'b1', at: 300, installed: 3000 }, { build: 'b1', at: 100, installed: 1000 }), n({ build: '', at: 300, installed: 3000 }, { build: 'b1', at: 0 })],
    [false, false, false, false], 'with neither telling two builds apart, neither is newer, whichever window loaded later; the same build or an unknown one never is');
    const cd = dirs(tmp('claim'));
    eq([handoff.claim(cd, { build: 'b2', at: 100, main: '/m2', installed: 2000, version: 't' }), handoff.claim(cd, { build: 'b1', at: 900, main: '/m1', installed: 1000, version: 't' }), handoff.readClaim(cd)],
      [true, false, { build: 'b2', at: 100, main: '/m2', installed: 2000, version: 't' }], 'the later install\'s claim stands, and a window of the earlier install, loaded since, cannot claim over it');
    const mine = { build: 'b1', at: 900, installed: 1000, version: 't' };
    eq([handoff.claimedMain(cd, mine, () => true), handoff.claimedMain(cd, mine, () => false), handoff.claimedMain(cd, { build: 'b2', at: 100, installed: 2000, version: 't' }, () => true)],
      ['/m2', null, null], 'a window of an older build starts the claimed one when its copy is there, though it loaded later; the claiming build starts its own');
    const old = dirs(tmp('claim-old'));
    fs.mkdirSync(old.run, { recursive: true });
    fs.writeFileSync(path.join(old.run, handoff.FILE), JSON.stringify({ build: 'b0', at: 5000, main: '/m0' }));
    eq([handoff.claimedMain(old, { build: 'b1', at: 100, installed: 1000, version: '1.0.0' }, () => true), handoff.claim(old, { build: 'b1', at: 100, main: '/m1', installed: 1000, version: '1.0.0' })],
      [null, true], 'a claim from before builds were compared, with no install stamp or version, gives way to a versioned build');
  }

  /* ── A host and its windows, of two builds ── */
  const base = tmp('durable');
  const d = dirs(base);
  let fake = createFakeEngine();
  /* Each host's own engine over the one fake, as each host process has its own: closing it closes the conversations
     that host opened, and leaves those another host opened since, as two hosts run side by side while one hands its
     conversations over one at a time (host.js retire()). */
  const engineOf = (e) => {
    const mine = new Set();
    const keep = (c) => { mine.add(c); return c; };
    return { ...e, createSession: async (...a) => keep(await e.createSession(...a)), session: async (...a) => keep(await e.session(...a)),
      dispose: async () => { for (const c of mine) { try { c.dispose(); } catch (_) { /* gone */ } } } };
  };
  const logs = [];
  const hosts = [];
  const makeHost = (over = {}) => {
    /* stopsEarlier off: a newer host relays what the earlier one still has until it lets go of it, as before an update
       stopped the earlier host's conversations (host.js stopEarlier(), test/parts/98xt-agent-host-relay-upgrade.js). */
    const h = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, stopsEarlier: false,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engineOf(fake.engine) }) }),
      onExit: () => { h.exited = true; }, ...over });
    hosts.push(h);
    return h;
  };
  /* What each window's start() does here: a host of the build it would start, in this process. */
  const starts = [];
  const window = (build, loadedAt, over = {}) => remote.createBackend({ dirs: d, version: 't', build, loadedAt, reconnectMs: 100, connectMs: 5000, notice: (t) => notices.push(t),
    install: () => ({ main: path.join(base, `main-${build}.js`) }),
    start: () => {
      const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed: Number(over.installed) || 0, version: 't' }, () => true);
      const b = claimed ? path.basename(claimed).slice(5, -3) : build;
      starts.push(b);
      makeHost({ build: b, installed: claimed ? handoff.readClaim(d).installed : Number(over.installed) || 0 }).listen();
    },
    engines: { opencode: { channels: () => [], storageDir: base } }, ...over });
  const notices = [];

  /* The builds b0 to b7 are told apart by their install stamps, each installed in the order of its number. */
  const h1 = makeHost({ build: 'b1', installed: 100 });
  await h1.listen();
  const w1 = window('b1', 100, { installed: 100 });
  const c1 = await w1.createSession(base, {});
  await c1.history();
  const seen1 = [];
  c1.on((ev) => seen1.push(ev));
  await c1.send('hello');
  eq(seen1.filter((e) => e.type === 'turnEnd').length, 1, 'a conversation runs on the host of build b1');

  /* A window of an older build connects: nothing changes. */
  const w0 = window('b0', 50, { installed: 50 });
  await w0.listSessions();
  await wait(100);
  eq([h1.exited || false, notices.length], [false, 0], 'a window of a build installed before the host\'s does not ask it to hand over');

  /* A window of a newer build connects while a turn runs: the host hands over once the turn is over. */
  /* A turn the engine holds until the check lets it go on (fake.release()). */
  const running = c1.send('hold');
  await until(() => fake.holding(c1.id));
  const w2 = window('b2', 200, { installed: 200 });
  await w2.listSessions();
  await until(() => notices.length > 0);
  eq([h1.exited || false, handoff.readClaim(d) && handoff.readClaim(d).build], [false, 'b2'], 'a window of a newer build claims it and the host waits while a turn runs');
  ok(`the status bar says: ${notices[0]}`);
  fake.release(c1.id);
  await running;
  await until(() => h1.exited);
  eq(h1.exited, true, 'once no conversation is busy the host hands over and exits');
  const h2 = await until(() => hosts.find((h) => h !== h1 && h.records && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))));
  eq(!!h2 && starts.includes('b2'), true, 'the newer window starts the next host right away, of its build');
  eq(starts.filter((b) => b !== 'b2'), [], 'no window started a host of an older build');
  const seenAfter = [];
  c1.on((ev) => seenAfter.push(ev));
  await c1.send('again');
  eq([seenAfter.filter((e) => e.type === 'turnEnd').length, !!h2.records.get(`opencode:${c1.id}`)], [1, true], 'the conversation of the first window opens again on the new host and goes on');
  await until(() => notices.length > 1);
  ok(`and the newer window says: ${notices[notices.length - 1]}`);
  await w0.listSessions();
  await wait(100);
  eq(h2.exited || false, false, 'a window of an older build connects to the newer host and leaves it running');

  /* The restart command: at once, with the turn that runs stopped after asking. */
  {
    const asked = [];
    const told = [];
    const askHost = (method, params) => remote.askHost(method, { d, params });
    const r = c1.send('hold');
    await until(() => fake.holding(c1.id));
    const done = await background.restartBackground({ confirm: async (m) => { asked.push(m); return true; }, tell: (t) => told.push(t), askHost });
    eq([done, asked.length, /busy/.test(asked[0] || '')], [true, 1, true], 'restarting while a turn runs asks first');
    await until(() => h2.exited);
    eq(h2.exited, true, 'and the host leaves at once');
    await r;
    const h3 = await until(() => hosts.find((h) => h !== h1 && h !== h2 && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))));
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
    const slow = cOld.send('hold');
    await until(() => fake.holding(cOld.id));
    const before = notices.length;
    const wNew = window('b3', 300, { oldHostCheckMs: 100, installed: 300 });
    await wNew.listSessions();
    /* The newer window has looked at the conversations and found one busy. */
    await until(() => notices.slice(before).some((n) => /once none is busy/.test(n)));
    eq(old.exited || false, false, 'a host without yield is left alone while a turn runs');
    fake.release(cOld.id);
    await slow;
    await until(() => old.exited);
    eq(old.exited, true, 'and stopped once every conversation it lists is stopped');
    const next = await until(() => hosts.find((h) => h !== old && !h.exited && h.instanceId && fs.existsSync(path.join(d.instances, h.instanceId, 'secret'))));
    eq(!!next && starts[starts.length - 1] === 'b3', true, 'the newer window starts the host of its build');
    await wOld.dispose(); await wNew.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }

  /* A newer window opens a conversation at once while the quiet host hands over to it: the reads go to the next host. */
  {
    const hq = makeHost({ build: 'b6', installed: 600 });
    await hq.listen();
    const wq = window('b6', 600, { installed: 600 });
    const cq = await wq.createSession(base, {});
    await cq.history();
    await cq.send('hello');
    const wn = window('b7', 700, { installed: 700 });
    let got = null;
    try { const again = await wn.session(cq.id); got = await again.history(); } catch (e) { got = e; }
    /* The quiet host lets go of the conversation a few seconds after its turn ended (host.js movesNow()), then exits. */
    await until(() => hq.exited, 15000);
    eq([Array.isArray(got) && got.some((e) => e.type === 'turnEnd'), hq.exited === true], [true, true],
      `a conversation the newer window opens while the host hands over reads whole on the next host${got instanceof Error ? `: ${got.message}` : ''}`);
    await wq.dispose(); await wn.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }

  /* Two builds VS Code installed: the one installed later keeps the host, whichever window loaded last. */
  {
    const NEW = 2000, OLD = 1000;
    const from = hosts.length;
    handoff.claim(d, { build: 'n1', at: 800, main: path.join(base, 'main-n1.js'), installed: NEW, version: 't' });
    const hn = makeHost({ build: 'n1', installed: NEW });
    await hn.listen();
    const wn = window('n1', 800, { installed: NEW });
    const cn = await wn.createSession(base, {});
    await cn.history();
    await cn.send('hello');
    /* A window of the build installed before, loaded after every window of the host's build: an editor that still has
       that build, reloaded. */
    const told = notices.length;
    const wo = window('o1', 900, { installed: OLD });
    await wo.listSessions();
    await wait(150);
    const refused = await remote.askHost('yield', { d, params: { build: 'o1', loadedAt: 900, installed: OLD, version: 't' } }).catch((e) => e);
    eq([hn.exited || false, handoff.readClaim(d).build, notices.length - told, refused && refused.refused], [false, 'n1', 0, 'notNewer'],
      'a window of the build installed earlier, reloaded after the host\'s windows, leaves the host where it is and claims nothing, and the host refuses it');
    eq(handoff.claimedMain(d, { build: 'o1', at: 900, installed: OLD, version: 't' }, () => true), path.join(base, 'main-n1.js'),
      'when that window starts a host, it starts the build installed later');
    /* A window of a build installed after the host's, loaded before any of the host's windows. */
    const wl = window('n2', 50, { installed: 3000 });
    await wl.listSessions();
    const next = await until(() => hn.exited && starts[starts.length - 1] === 'n2' && hosts.slice(from).find((h) => h !== hn && h.instanceId));
    eq([hn.exited || false, handoff.readClaim(d).build, starts[starts.length - 1]], [true, 'n2', 'n2'],
      'a window of a build installed later takes the host over once it is quiet, though it loaded before the host\'s windows');
    await wo.listSessions();
    await wait(150);
    eq([!!next, !!next && (next.exited || false)], [true, false], 'and the window of the earlier install leaves the next host running');
    await wo.dispose(); await wn.dispose(); await wl.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  }

  /* Stop Background Conversations: afterwards what the window reads by itself (its session list, the engine's program,
     its import into the session list) starts no host and gives what it read last, also a read the stop cut off; a conversation started then starts the next host, which the window
     lists from again. */
  {
    const sb = tmp('stopped');
    const sd = dirs(sb);
    const fs1 = createFakeEngine();
    fs1.engine.remoteCalls = ['importSessions'];
    fs1.engine.importSessions = async () => ({ archived: [], groups: [{ name: 'Kept', sessionIds: [] }], pinned: [], colors: {} });
    /* A list the host is asked for while `held` is set waits until it is let go. */
    const listAll = fs1.engine.listSessions;
    let held = null;
    let asked = 0;
    fs1.engine.listSessions = async (...a) => { asked += 1; if (held) await held.promise; return listAll(...a); };
    const made = [];
    const host = () => {
      const h = createHost({ d: sd, version: 't', log: () => {},
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fs1.engine }) }),
        onExit: () => { h.exited = true; } });
      made.push(h);
      return h.listen();
    };
    const win = () => remote.createBackend({ dirs: sd, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: host,
      engines: { opencode: { channels: () => [], storageDir: sb } } });
    const ws = win();
    const cs = await ws.createSession(sb, {});
    await cs.history();
    await cs.send('hello');
    const listed = (await ws.listSessions()).map((r) => r.id);
    const program = await ws.engine('opencode').program();
    const imported = await ws.engine('opencode').importSessions({ folders: [] });
    held = {};
    held.promise = new Promise((r) => { held.release = r; });
    const askedBefore = asked;
    const cutOff = ws.listSessions().then((rows) => rows.map((r) => r.id), (e) => e.message);
    await until(() => asked > askedBefore);
    const stopped = await background.stopBackground({ confirm: async () => true, tell: () => {}, askHost: (m) => remote.askHost(m, { d: sd }) });
    await until(() => made[0] && made[0].exited);
    held.release();
    held = null;
    eq([asked > askedBefore, await cutOff, made.length], [true, listed, 1], 'a list read the host was still answering when it stopped gives what was read last, and starts no host');
    const after = [(await ws.listSessions()).map((r) => r.id), await ws.engine('opencode').program(), await ws.engine('opencode').importSessions({ folders: [] }), made.length];
    eq([stopped, !!(made[0] && made[0].exited), !!(imported && imported.groups.length), ...after], [true, true, true, listed, program, imported, 1],
      "after Stop Background Conversations the window's session list, the engine's program and its import are read as they were last, and no host is started for them");
    const other = win();
    const c2 = await other.createSession(sb, {});
    const seen = (await ws.listSessions()).map((r) => r.id);
    eq([made.length, seen.includes(c2.id), seen.includes(cs.id)], [2, true, true],
      'a conversation started afterwards starts the next host, and the window that saw the stop lists from it again');
    await ws.dispose(); await other.dispose();
    for (const h of made) if (!h.exited) await h.close();
  }

  /* The restart command while a turn waits, a window's message in it not answered yet: the message reaches the
     engine once. An engine that cannot suspend has its conversation opened anew on the next host, which answers the
     window's second try as over and taken; one that suspends has it taken on, and the second try gets the end of its turn. */
  for (const suspends of [false, true]) {
    const what = suspends ? 'an engine that suspends' : 'an engine that cannot suspend';
    const rb = tmp(suspends ? 'resend-kept' : 'resend');
    const rd = dirs(rb);
    const fr = createFakeEngine();
    const sent = [];
    /* Each conversation object counts what it is sent. Without suspend its abort() reaches no program: the host goes
       before the turn it stops ends, as Codex's ends only once its program says so. */
    const counted = (conv) => {
      if (conv.counted) return conv;
      conv.counted = true;
      const send = conv.send;
      conv.send = (...a) => { sent.push(a[0]); return send(...a); };
      if (!suspends) conv.abort = () => {};
      return conv;
    };
    const create = fr.engine.createSession;
    fr.engine.createSession = async (...a) => counted(await create(...a));
    const reopen = fr.engine.session;
    fr.engine.session = async (...a) => counted(await reopen(...a));
    if (suspends) {
      fr.engine.suspend = async () => {};
      fr.engine.adopt = async () => ({ conversations: [...fr.live.values()].map((conv) => ({ conv })), start() {} });
    }
    const made = [];
    const host = () => {
      const h = createHost({ d: rd, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fr.engine }) }),
        onExit: () => { h.exited = true; } });
      made.push(h);
      return h.listen();
    };
    const wr = remote.createBackend({ dirs: rd, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: host,
      engines: { opencode: { channels: () => [], storageDir: rb } } });
    const seen = [];
    const redraws = [];
    wr.onDidReset((e) => redraws.push({ ...e, at: seen.length }));
    const cr = await wr.createSession(rb, {});
    await cr.history();
    cr.on((ev) => seen.push(ev));
    let answered = null;
    cr.send('ask').then((end) => { answered = { end }; });
    const perm = await until(() => seen.find((e) => e.type === 'permission'));
    const restarted = await background.restartBackground({ confirm: async () => true, tell: () => {}, askHost: (method, params) => remote.askHost(method, { d: rd, params }) });
    await until(() => made[0].exited);
    const key = `opencode:${cr.id}`;
    const rec2 = await until(() => made[1] && made[1].records.get(key));
    if (suspends) {
      /* The second try waits on the turn the next host took on; then the permission is answered there. */
      await until(() => rec2 && rec2.endWaiters.length > 0);
      cr.respondPermission(perm && perm.requestId, 'allowOnce');
    }
    await until(() => answered || sent.length > 1);
    const last = redraws.filter((r) => r.id === cr.id).pop();
    const shown = last ? [...last.events, ...seen.slice(last.at)] : seen;
    const users = shown.filter((e) => e.type === 'userMessage').length;
    const end = answered && answered.end;
    if (suspends) {
      eq([restarted, !!rec2, rec2 && rec2.conv === [...fr.live.values()][0], sent, end && end.type, users], [true, true, true, ['ask'], 'turnEnd', 1],
        `restarting while a turn waits, ${what}: the next host takes the conversation on, the message reaches the engine once, and the window's second try gets the end of its turn`);
    } else {
      /* Over with no end, and taken: the send resolves to nothing, which a delivery receipt counts as sent. */
      const second = !answered ? 'not answered' : answered.end === undefined ? 'taken, no end' : answered.end;
      eq([restarted, !!rec2, sent, second, users], [true, true, ['ask'], 'taken, no end', 1],
        `restarting while a turn waits, ${what}: the next host opens the conversation anew, the message reaches the engine once, the window shows it once, and its second try is answered as over and taken`);
    }
    await wr.dispose();
    for (const h of made) if (!h.exited) await h.close();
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
    const h = createHost({ d: ad, version: 't', log: () => {},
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
    await until(() => fired > 0);
    eq([fired, e.accountInfo('ses_a')], [1, { rows: [{ label: 'Plan', value: 'Free' }], conversation: { title: 'ses_a', rows: [] } }], "once the host answers the change event fires and the engine's answer is there, for that conversation");
    plan = 'Pro';
    for (const fn of changed) fn();
    await until(() => fired > 1);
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
    const h = createHost({ d: ed, version: 't', log: () => {},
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

  /* ── The journal: numbers that run on, turns trimmed whole, a turn cut to be told again ── */
  {
    const { createJournal } = H('journal.js');
    const jd = tmp('journal');
    const j = createJournal({ dir: jd, maxBytes: 3000 });
    const w = j.start('opencode:ses_j', { engine: 'opencode', id: 'ses_j', cwd: '/w', epoch: 'e1', base: [{ type: 'userMessage', text: 'old' }] });
    let seq = 0;
    for (let t = 1; t <= 6; t++) {
      w.append(++seq, { type: 'turnStart', turnId: `t${t}` });
      for (let i = 0; i < 5; i++) w.append(++seq, { type: 'text', delta: 'x'.repeat(200) });
      if (t === 6) w.append(++seq, { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'bash', summary: 'ls' } });
      else w.append(++seq, { type: 'turnEnd', turnId: `t${t}`, reason: 'endTurn' });
    }
    w.noteOp('op-1');
    w.close();
    const folder = j.list()[0];
    const back = j.load(folder);
    eq([back.meta.epoch, back.base.length > 1, back.events[back.events.length - 1].seq, back.start + back.events.length], ['e1', true, seq, seq],
      'read back, the trimmed turns are in the history and the numbers run on to the last event');
    eq(back.base.length - 1 + back.events.length, seq, 'no event is lost or doubled between the history and the log');
    eq([back.writer().pending().open.map((e) => e.requestId), back.writer().hasOp('op-1')], [['p1'], true], 'the open request and the message sent are kept');
    const cut = j.load(folder, { cutAt: 't6', epoch: 'e2' });
    eq([cut.meta.epoch, cut.events.some((x) => x.ev.turnId === 't6'), cut.start], ['e2', false, back.start],
      'cut at the turn that ran, the log keeps what came before it, under a new epoch');
    /* Cut after a checkpoint's mark ({ epoch, seq }, host.js markOf()). */
    const mj = createJournal({ dir: tmp('journal-mark') });
    const mw = mj.start('opencode:ses_m', { engine: 'opencode', id: 'ses_m', cwd: '/w', epoch: 'm1', base: [] });
    for (let i = 1; i <= 6; i++) mw.append(i, { type: 'text', delta: `d${i}`, messageId: `m${i}` });
    mw.close();
    const mf = mj.list()[0];
    const atEnd = mj.load(mf, { cutAfter: { epoch: 'm1', seq: 6 }, epoch: 'm2' });
    const other = mj.load(mf, { cutAfter: { epoch: 'x', seq: 3 }, epoch: 'm2' });
    const past = mj.load(mf, { cutAfter: { epoch: 'm1', seq: 9 }, epoch: 'm2' });
    eq([atEnd.meta.epoch, atEnd.events.length, !!atEnd.cut, !!atEnd.unplaced], ['m1', 6, false, false], 'a mark where the log ends leaves it as it is, under its epoch');
    eq([other.meta.epoch, other.events.length, !!other.unplaced, past.meta.epoch, past.events.length, !!past.unplaced], ['m1', 6, true, 'm1', 6, true],
      'a mark of another epoch, or past the last event, does not place: the log stays as it is');
    const after = mj.load(mf, { cutAfter: { epoch: 'm1', seq: 4 }, epoch: 'm2' });
    eq([after.meta.epoch, after.events.map((x) => x.seq), !!after.cut, after.start], ['m2', [1, 2, 3, 4], true, 0], 'a mark inside the log cuts the events after it, under a new epoch');
    const again = mj.load(mf);
    eq([again.meta.epoch, again.events.map((x) => x.ev.delta)], ['m2', ['d1', 'd2', 'd3', 'd4']], 'and the cut log is what a host after that reads');
  }

  /* ── A new host waits for the runners an earlier one left; one with no checkpoint is stopped ── */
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
    const h = createHost({ d: rd, version: 't', log: () => {}, runners: createRunners({ d: rd }),
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => f2.engine }) }) });
    await h.listen();
    const w = remote.createBackend({ dirs: rd, version: 't', build: '', start: () => {}, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: rb } } });
    const t0 = Date.now();
    const c = await w.createSession(rb, {});
    eq([goneAtCreate, !!c.id], [true, true], `a new conversation waits until the program an earlier host left with no checkpoint has stopped (${Date.now() - t0} ms)`);
    await w.dispose();
    await h.close();
  }

  /* ── A host that ended without handing over: what its engine checkpointed goes on in the next ── */
  if (process.platform === 'win32') note('the runner checks use sh and run on Linux and macOS');
  else {
    const { createRunners } = H('runners.js');
    const { createJournal } = H('journal.js');
    const cb = tmp('crash');
    const cd = dirs(cb);
    const loop = ['-c', 'while :; do sleep 0.1; done'];
    /* The earlier host: its stamp names a process that has ended. */
    const before = createRunners({ d: cd });
    before.setWriter({ instance: 'earlier', pid: cp.spawnSync('true').pid, start: null, build: 'b0', version: 't', installed: 0 });
    const started = async () => { const c = before.spawn('sh', loop, { cwd: cd.base, env: process.env }); await new Promise((r) => c.on('spawn', r)); return c; };
    const j = createJournal({ dir: cd.conversations });
    const store = { records: new Map(), n: 0 };
    const ev = (type, x = {}) => ({ type, at: 1, ...x });
    /* Conversation one runs a turn: the engine checkpointed as it wrote the second message (seq 6), and the earlier host
       logged two deltas after that before it ended. */
    const one = 'ses_crash0001';
    const w1 = j.start(`opencode:${one}`, { engine: 'opencode', id: one, cwd: cb, epoch: 'e1', base: [] });
    const logged1 = [ev('turnStart', { turnId: 't1' }), ev('userMessage', { text: 'one' }), ev('text', { delta: 'one', messageId: 'a1' }), ev('turnEnd', { turnId: 't1', reason: 'endTurn' }),
      ev('turnStart', { turnId: 't2' }), ev('userMessage', { text: 'two' }), ev('text', { delta: 'tw', messageId: 'a2' }), ev('text', { delta: 'o', messageId: 'a3' })];
    logged1.forEach((e, i) => w1.append(i + 1, e));
    w1.close();
    const p1 = await started();
    p1.checkpoint({ engine: 'opencode', id: one, mark: { epoch: 'e1', seq: 6 } });
    /* Conversation two was handed over: its journal ends at its mark, and its runner was let go of. */
    const two = 'ses_crash0002';
    const w2 = j.start(`opencode:${two}`, { engine: 'opencode', id: two, cwd: cb, epoch: 'e2', base: [] });
    [ev('turnStart', { turnId: 't3' }), ev('userMessage', { text: 'three' }), ev('turnEnd', { turnId: 't3', reason: 'endTurn' })].forEach((e, i) => w2.append(i + 1, e));
    w2.close();
    const p2 = await started();
    p2.checkpoint({ engine: 'opencode', id: two, mark: { epoch: 'e2', seq: 3 } });
    p2.detach();
    /* Conversation three's checkpoint is from before its journal began again: its mark does not place. */
    const three = 'ses_crash0003';
    const w3 = j.start(`opencode:${three}`, { engine: 'opencode', id: three, cwd: cb, epoch: 'e3', base: [] });
    [ev('userMessage', { text: 'four' }), ev('text', { delta: 'four', messageId: 'a4' })].forEach((e, i) => w3.append(i + 1, e));
    w3.close();
    const p3 = await started();
    p3.checkpoint({ engine: 'opencode', id: three, mark: { epoch: 'e0', seq: 2 } });
    /* A program of an engine this host does not run, and one with no checkpoint. */
    const stray = await started();
    stray.checkpoint({ engine: 'nobody' });
    const bare = await started();
    for (const id of [one, two, three]) store.records.set(id, { cwd: cb, title: id, events: [] });
    const pids = { p1: p1.pid, p2: p2.pid, p3: p3.pid, stray: stray.pid, bare: bare.pid };
    /* The earlier host ends: its connections close, the programs go on. */
    for (const c of [p1, p3, stray, bare]) c.conn.sock.destroy();

    const fe = createFakeEngine({ store });
    const given = [];
    const engine = { ...fe.engine,
      adopt: async (children) => {
        const out = [];
        for (const child of children) {
          given.push({ id: child.kept.id, handedOver: child.handedOver });
          const conv = await fe.engine.session(child.kept.id);
          if (child.kept.id === one) conv.status = 'working';
          out.push({ conv, resumesAt: child.kept.mark, child });
        }
        return { conversations: out.map(({ conv, resumesAt }) => ({ conv, resumesAt })),
          /* The engine tells what its program said after the checkpoint again, then goes on. */
          start: () => {
            fe.emitTo(one, ev('text', { delta: 'tw', messageId: 'a2' }));
            fe.emitTo(one, ev('text', { delta: 'o', messageId: 'a3' }));
            const c1 = out.find((x) => x.conv.id === one).conv;
            c1.status = 'idle';
            fe.emitTo(one, ev('turnEnd', { turnId: 't2', reason: 'endTurn' }));
          },
          children: out.map((x) => x.child) };
      } };
    let taken = null;
    const adoptOf = engine.adopt;
    engine.adopt = async (children) => { taken = await adoptOf(children); return taken; };
    const hlogs = [];
    const next = createRunners({ d: cd, log: (l) => hlogs.push(l) });
    const h = createHost({ d: cd, version: 't', log: (l) => hlogs.push(l), runners: next,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }) });
    await h.listen();
    const w = remote.createBackend({ dirs: cd, version: 't', build: '', start: () => {}, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: cb } } });
    await w.listSessions();
    await h.leftStopped;
    given.sort((a, b) => a.id.localeCompare(b.id));
    eq(given, [{ id: one, handedOver: false }, { id: two, handedOver: true }, { id: three, handedOver: false }],
      'the engine is given each program it checkpointed, handed over or not, and told which');
    await until(() => gone(pids.stray) && gone(pids.bare), 15000);
    eq([gone(pids.p1), gone(pids.p2), gone(pids.p3), gone(pids.stray), gone(pids.bare)], [false, false, false, true, true],
      'the programs the engine took on go on; the one of an engine this host does not run and the one with no checkpoint are stopped');
    const r1 = h.records.get(`opencode:${one}`);
    const r2 = h.records.get(`opencode:${two}`);
    const r3 = h.records.get(`opencode:${three}`);
    const reread = createJournal({ dir: cd.conversations });
    const logOf = (id) => { const f = reread.list().find((x) => { try { return JSON.parse(fs.readFileSync(path.join(cd.conversations, x, 'meta.json'), 'utf8')).id === id; } catch (_) { return false; } }); return f ? reread.load(f) : null; };
    const l1 = logOf(one);
    eq([r1.epoch !== 'e1', l1.meta.epoch === r1.epoch, l1.events.filter((x) => x.ev.type === 'text').map((x) => x.ev.delta), l1.events.map((x) => x.seq)],
      [true, true, ['one', 'tw', 'o'], [1, 2, 3, 4, 5, 6, 7, 8, 9]],
      'the conversation whose host ended goes on under a new epoch: what the earlier host logged after the checkpoint is dropped and told again once, and its turn ends there');
    eq([r2.epoch, logOf(two).events.length, r3.epoch, logOf(three).events.length], ['e2', 3, 'e3', 2],
      'one handed over at its mark goes on under its epoch; one whose mark does not place keeps its journal as it was');
    eq(hlogs.some((l) => l.includes('does not place')), true, 'the host log says that a mark did not place');
    const ev1 = await w.session(one);
    const shown = await ev1.history();
    eq(shown.filter((x) => x.type === 'text').map((x) => x.delta).join(''), 'onetwo', 'a window that opens it reads each reply once');
    await w.dispose();
    await h.close();
    for (const c of (taken && taken.children) || []) { try { c.stop(300); } catch (_) { /* gone */ } }
    await until(() => gone(pids.p1) && gone(pids.p2) && gone(pids.p3), 15000);
  }

  /* ── Real hosts on a stand-in OpenCode: killed, restarted, and the program taken on each time ── */
  if (process.platform === 'win32') note('the real hosts run on Linux and macOS here');
  else {
    const rb = tmp('real');
    const rd = dirs(path.join(rb, 'agent-tower'));
    const chatHome = path.join(rb, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    const agentLog = path.join(rb, 'agent.log');
    /* The stand-in's sessions, which one started again loads. */
    const agentSessions = path.join(rb, 'sessions.json');
    const exe = path.join(rb, 'opencode');
    /* An empty module of this run that each stand-in loads, so that its command line names this run: another run of
       the same checkout at the same time starts stand-ins of its own, which agents() leaves out. */
    const mark = path.join(rb, 'this-run.js');
    fs.writeFileSync(mark, '');
    fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" --require "${mark}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
    const env = { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions, AGENT_TOWER_CHAT_TEST_BACKEND: '' };
    delete env.AGENT_TOWER_CHAT_TEST_BACKEND;
    const started = [];
    const spawnHost = () => {
      const c = cp.spawn(process.execPath, [path.join(root, 'src', 'agent-host', 'main.js'), '--home', rd.base], { detached: true, stdio: 'ignore', env, cwd: rb });
      c.unref();
      started.push(c.pid);
      return c.pid;
    };
    const alive = (pid) => !gone(pid);
    /* The host that holds the lock: a window may start one more that finds it there and leaves. */
    const holder = () => { try { const pid = JSON.parse(fs.readFileSync(path.join(rd.lock, 'instance.json'), 'utf8')).pid; return started.includes(pid) && alive(pid) ? pid : 0; } catch (_) { return 0; } };
    const agents = () => String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n')
      .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-opencode.js acp') && m[2].includes(mark)).map((m) => Number(m[1]));
    const resets = [];
    const w = remote.createBackend({ dirs: rd, version: 't', build: '', start: spawnHost, reconnectMs: 100, connectMs: 15000, env: { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions },
      engines: { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ binaryPath: exe, root: chatHome, permissions: true }) } } });
    let seen = [];
    /* Each read again, with where the window's events stood then: what comes after follows it. */
    w.onDidReset((e) => resets.push({ ...e, at: seen.length }));
    const nowOf = (r) => [...r.events, ...seen.slice(r.at)];
    const before = agents();
    try {
      const c = await w.createSession(chatHome, {});
      await c.history();
      c.on((ev) => seen.push(ev));
      /* A turn waits on a permission request; its host is killed. */
      const asked = c.send('ask');
      const perm = await until(() => seen.find((e) => e.type === 'permission'));
      if (perm) ok(`the turn waits on permission ${perm.requestId}`); else bad('no permission request came');
      const program = agents().filter((x) => !before.includes(x));
      eq(program.length, 1, 'one stand-in OpenCode runs, in a runner');
      const h1 = await until(holder);
      process.kill(h1, 'SIGKILL');
      await until(() => !alive(h1));
      const redrawn = await until(() => resets.find((r) => r.id === c.id));
      eq(!!redrawn && started.length >= 2, true, 'a second host starts and the window reads the conversation again');
      const again = redrawn ? await until(() => nowOf(redrawn).find((e) => e.type === 'permission')) : null;
      /* The conversation's status comes in a snapshot of its own after the events read again. */
      if (again) await until(() => c.status === 'waiting');
      eq([again && again.requestId, redrawn && !nowOf(redrawn).some((e) => e.type === 'permissionSettled'), c.status], [perm && perm.requestId, true, 'waiting'],
        'the request is open again with its id: the turn was told again from its start');
      eq(c.respondPermission(perm.requestId, 'allowOnce'), true, 'and the window answers it there');
      await asked;
      const ended = await until(() => seen.slice(seen.indexOf(again) >= 0 ? 0 : 0).find((e) => e.type === 'turnEnd'));
      const said = seen.filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq([!!ended, said.includes('allowed')], [true, true], 'OpenCode gets the answer and the turn ends allowed');
      const replies = readJsonLines(agentLog).filter((m) => m.result && m.result.outcome);
      eq(replies.length, 1, 'OpenCode was answered once');
      eq(agents().filter((x) => !before.includes(x)), program, 'the same program ran on, taken on by the second host');

      /* A reply under way; its host is killed in the middle. */
      resets.length = 0;
      seen = [];
      const streaming = c.send('stream 30 60');
      await until(() => seen.filter((e) => e.type === 'text').length >= 5);
      const h2 = await until(() => { const x = holder(); return x && x !== h1 ? x : 0; });
      process.kill(h2, 'SIGKILL');
      await until(() => !alive(h2));
      const redrawn2 = await until(() => resets.find((r) => r.id === c.id));
      eq(!!redrawn2, true, 'a third host starts and the window reads the conversation again');
      await streaming;
      await until(() => seen.some((e) => e.type === 'turnEnd' && e.turnId === (redrawn2.events.filter((x) => x.type === 'turnStart').pop() || {}).turnId));
      await wait(300);
      const all2 = nowOf(redrawn2);
      const text = all2.slice(all2.map((e) => e.type).lastIndexOf('turnStart')).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq(text, Array.from({ length: 30 }, (_, i) => `${i},`).join(''), 'the reply comes whole after the kill, each part once, with what OpenCode said while no host read it');
      eq(agents().filter((x) => !before.includes(x)).join(), program.join(), 'still the same program');

      /* The restart command while a reply runs: the turn goes on. */
      resets.length = 0;
      seen = [];
      const third = c.send('stream 20 60');
      await until(() => seen.filter((e) => e.type === 'text').length >= 3);
      const asks = [];
      const h3 = await until(() => { const x = holder(); return x && x !== h2 ? x : 0; });
      const restarted = await background.restartBackground({ confirm: async (m) => { asks.push(m); return true; }, tell: () => {}, askHost: (method, params) => remote.askHost(method, { d: rd, params }) });
      eq([restarted, asks.length], [true, 0], 'restarting while OpenCode replies asks nothing: the program stays');
      await until(() => !alive(h3));
      await third;
      const redrawn3 = await until(() => resets.find((r) => r.id === c.id));
      await until(() => seen.some((e) => e.type === 'turnEnd') || (redrawn3 && redrawn3.events.slice(-1)[0].type === 'turnEnd'));
      await wait(300);
      const all3 = redrawn3 ? nowOf(redrawn3) : seen;
      const last3 = all3.map((e) => e.type).lastIndexOf('turnStart');
      const text3 = all3.slice(last3).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq([!alive(h3), !!redrawn3, text3, agents().filter((x) => !before.includes(x)).join()], [true, true, Array.from({ length: 20 }, (_, i) => `${i},`).join(''), program.join()],
        'the host restarts, the reply comes whole, each part once, and the same program runs on');

      /* New settings start OpenCode again under the host that took it on: the next program's reply reaches the window,
         and the conversation's history, which a tab opened again reads, has it. */
      seen = [];
      await w.restart({ binaryPath: exe, root: chatHome, permissions: true });
      await until(() => program.every((pid) => !alive(pid)));
      const fourth = await c.send('stream 5 0');
      await until(() => seen.some((e) => e.type === 'turnEnd'));
      const textOf = (evs) => evs.slice(evs.map((e) => e.type).lastIndexOf('turnStart')).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      const live4 = textOf(seen);
      const told4 = textOf(await c.history());
      eq([fourth && fourth.reason, program.every((pid) => !alive(pid)), agents().filter((x) => !before.includes(x)).length, live4, told4],
        ['endTurn', true, 1, '0,1,2,3,4,', '0,1,2,3,4,'],
        'new settings start OpenCode again under the host that took it on: its reply reaches the window and is in the history read again');
    } catch (e) {
      ok(`(the real hosts check stopped: ${(e && e.stack) || e})`);
      eq(true, false, 'the real hosts check ran to its end');
    }
    await remote.askHost('stop', { d: rd }).catch(() => null);
    await w.dispose();
    await until(() => started.every((pid) => !alive(pid)) && !agents().filter((x) => !before.includes(x)).length);
    eq([started.filter(alive), agents().filter((x) => !before.includes(x))], [[], []], 'after Stop no host and no stand-in OpenCode is left');
    try { ok(`host log: ${fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').split('\n').filter((l) => /took on|stopped|handing|restart|found the runner|leave|suspend|could not/.test(l)).map((l) => l.replace(/^\S+ /, '')).join(' | ').slice(0, 2500)}`); } catch (_) { /* no log */ }
  }

  /* ── Real hosts on a stand-in Codex app-server: killed, restarted, and the app-server taken on each time ── */
  if (process.platform === 'win32') note('the real hosts with Codex run on Linux and macOS here');
  else {
    const rb = tmp('real-codex');
    const rd = dirs(path.join(rb, 'agent-tower'));
    const chatHome = path.join(rb, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    const agentLog = path.join(rb, 'codex.log');
    const convState = path.join(rb, 'conv-state.json');
    fs.writeFileSync(convState, '{}');
    fs.writeFileSync(agentLog, '');
    /* As for OpenCode above: a module of this run on each stand-in's command line, which agents() looks for. */
    const mark = path.join(rb, 'this-run.js');
    fs.writeFileSync(mark, '');
    const fakeCodex = path.join(root, 'test', 'fake-codex-app-server.js');
    const extras = [path.join(root, 'test', 'fake-codex', 'adopt.js'), path.join(root, 'test', 'fake-codex', 'conv.js')].join(path.delimiter);
    const channels = () => [{ name: 'Test', program: process.execPath, args: ['--require', mark, fakeCodex],
      env: { FAKE_CODEX_EXTRA: extras, FAKE_CONV_STATE: convState, FAKE_CODEX_LOG: agentLog } }];
    const started = [];
    const spawnHost = () => {
      const c = cp.spawn(process.execPath, [path.join(root, 'src', 'agent-host', 'main.js'), '--home', rd.base], { detached: true, stdio: 'ignore', env: process.env, cwd: rb });
      c.unref();
      started.push(c.pid);
      return c.pid;
    };
    const alive = (pid) => !gone(pid);
    const holder = () => { try { const pid = JSON.parse(fs.readFileSync(path.join(rd.lock, 'instance.json'), 'utf8')).pid; return started.includes(pid) && alive(pid) ? pid : 0; } catch (_) { return 0; } };
    const agents = () => String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n')
      .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-codex-app-server.js') && m[2].includes(mark)).map((m) => Number(m[1]));
    const logged = () => readJsonLines(agentLog);
    const resets = [];
    const w = remote.createBackend({ dirs: rd, version: 't', build: '', start: spawnHost, reconnectMs: 100, connectMs: 15000,
      engines: { codex: { channels, storageDir: chatHome } } });
    let seen = [];
    w.onDidReset((e) => resets.push({ ...e, at: seen.length }));
    const nowOf = (r) => [...r.events, ...seen.slice(r.at)];
    const textOf = (evs) => evs.slice(evs.map((e) => e.type).lastIndexOf('turnStart')).filter((e) => e.type === 'text').map((e) => e.delta).join('');
    /* The last turn of `evs` in short, for a check that fails: each event's type and its text, turn or reason. */
    const shape = (evs) => evs.slice(Math.max(0, evs.map((e) => e.type).lastIndexOf('turnStart') - 2)).map((e) => `${e.type}:${e.delta || e.turnId || e.reason || ''}`).join(' ');
    /* For a check that fails: the host log from the last time an app-server was taken on, the host's record of
       conversation `id` as it ends, and the last lines the stand-ins logged. */
    const evidence = (id) => {
      const parts = [];
      try {
        const lines = fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').split('\n').filter(Boolean);
        let i = lines.length - 1;
        while (i > 0 && !/took on the app-server/.test(lines[i])) i -= 1;
        parts.push(`host log: ${lines.slice(Math.max(0, i - 2)).map((l) => l.replace(/^\S+ /, '')).join(' | ').slice(0, 3000)}`);
      } catch (_) { parts.push('host log: none'); }
      try {
        const folder = fs.readdirSync(rd.conversations).map((f) => path.join(rd.conversations, f))
          .find((f) => { try { return JSON.parse(fs.readFileSync(path.join(f, 'meta.json'), 'utf8')).key === `codex:${id}`; } catch (_) { return false; } });
        const meta = JSON.parse(fs.readFileSync(path.join(folder, 'meta.json'), 'utf8'));
        const file = fs.readdirSync(folder).filter((f) => /^events-.*\.jsonl$/.test(f)).map((f) => path.join(folder, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
        const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        parts.push(`the host's record (epoch ${meta.epoch}) ends: ${rows.slice(-30).map((l) => `${l.s} ${l.e.type}:${l.e.delta || l.e.turnId || l.e.reason || ''}`).join(' ')}`);
      } catch (e) { parts.push(`the host's record: ${(e && e.message) || e}`); }
      try { parts.push(`the stand-ins logged last: ${logged().slice(-8).map((l) => l.method || `answer ${l.answer}`).join(', ')}`); } catch (_) { /* no log */ }
      return parts;
    };
    try {
      const c = await w.createSession(chatHome, {});
      await c.history();
      c.on((ev) => seen.push(ev));
      /* A turn waits on an approval; its host is killed. */
      const asked = c.send('ask approval');
      const perm = await until(() => seen.find((e) => e.type === 'permission'));
      if (perm) ok(`the Codex turn waits on approval ${perm.requestId}`); else bad('no approval request came from Codex');
      const program = await until(() => { const x = agents(); return x.length ? x : null; });
      eq((program || []).length, 1, 'one stand-in Codex app-server runs, in a runner');
      const h1 = await until(holder);
      process.kill(h1, 'SIGKILL');
      await until(() => !alive(h1));
      const redrawn = await until(() => resets.find((r) => r.id === c.id));
      eq(!!redrawn && started.length >= 2, true, 'a second host starts and the window reads the Codex conversation again');
      const again = redrawn ? await until(() => nowOf(redrawn).find((e) => e.type === 'permission')) : null;
      if (again) await until(() => c.status === 'waiting');
      eq([again && again.requestId, redrawn && !nowOf(redrawn).some((e) => e.type === 'permissionSettled'), c.status], [perm && perm.requestId, true, 'waiting'],
        'the approval is open again with its id: the turn was told again from its start');
      eq(c.respondPermission(perm.requestId, 'allowOnce'), true, 'and the window answers it there');
      await asked;
      await until(() => seen.some((e) => e.type === 'turnEnd'));
      eq(textOf(redrawn ? nowOf(redrawn) : seen), 'approved: accept', 'Codex gets the answer and the turn ends approved');
      /* On a busy machine the approval was once found settled after the kill and the message run again as a turn of
         Codex's queue ("Done: ask approval", test/fake-codex/conv.js): what the window saw, the second host's log and
         record, and what the stand-ins were asked, for the next time it fails. */
      if (textOf(redrawn ? nowOf(redrawn) : seen) !== 'approved: accept') {
        ok(`the window's last turn: ${shape(redrawn ? nowOf(redrawn) : seen)}`);
        for (const line of evidence(c.id)) ok(line);
      }
      eq(logged().filter((l) => l.answer === Number(perm.requestId)).length, 1, 'Codex was answered once');
      eq(agents(), program, 'the same app-server ran on, taken on by the second host, with no initialize sent again');
      /* test/fake-codex/adopt.js writes each initialize with the pid of the stand-in that got it, and any stand-in this
         channel starts writes to the same log: the count is of the app-server's own. */
      const inits = logged().filter((l) => l.method === 'initialize').map((l) => l.pid);
      eq(inits.filter((pid) => (program || []).includes(pid)).length, 1,
        `it was sent initialize once, by the first host (the app-server ${JSON.stringify(program)}; every stand-in that got one: ${JSON.stringify(inits)})`);

      /* A reply under way; its host is killed in the middle. */
      resets.length = 0;
      seen = [];
      const streaming = c.send('stream 30 60');
      await until(() => seen.filter((e) => e.type === 'text').length >= 5);
      /* The turn of this message, which the next host tells again from its start under the same id: as on the restart
         below, it is the end of this turn that is waited for. */
      const turn2 = String((seen.filter((e) => e.type === 'turnStart').pop() || {}).turnId || '');
      const h2 = await until(() => { const x = holder(); return x && x !== h1 ? x : 0; });
      process.kill(h2, 'SIGKILL');
      await until(() => !alive(h2));
      const redrawn2 = await until(() => resets.find((r) => r.id === c.id));
      eq(!!redrawn2, true, 'a third host starts and the window reads the Codex conversation again');
      await streaming;
      const latest2 = () => { const r = resets.filter((x) => x.id === c.id).pop(); return r ? nowOf(r) : seen; };
      const ended2 = () => !!turn2 && latest2().some((e) => e.type === 'turnEnd' && e.turnId === turn2);
      await until(ended2);
      await wait(300);
      const told2 = redrawn2 ? textOf(latest2()) : '';
      if (told2 === Array.from({ length: 30 }, (_, i) => `${i},`).join('') && ended2()) ok('the reply comes whole after the kill, each part once, with what Codex said while no host read it');
      else {
        bad(`the reply after the kill is ${JSON.stringify(told2)}, its turn ${turn2 || '(none seen)'} ${ended2() ? 'ended' : 'not ended'}, after ${resets.filter((r) => r.id === c.id).length} reading(s) again: ${shape(latest2())}`);
        for (const line of evidence(c.id)) ok(line);
      }
      eq(agents(), program, 'still the same app-server');

      /* The restart command while a reply runs: the turn goes on. */
      resets.length = 0;
      seen = [];
      const third = c.send('stream 20 60');
      await until(() => seen.filter((e) => e.type === 'text').length >= 3);
      /* The turn of this message: the next host tells it again from its start, under the same id. */
      const turn3 = String((seen.filter((e) => e.type === 'turnStart').pop() || {}).turnId || '');
      const asks = [];
      const h3 = await until(() => { const x = holder(); return x && x !== h2 ? x : 0; });
      const restarted = await background.restartBackground({ confirm: async (m) => { asks.push(m); return true; }, tell: () => {}, askHost: (method, params) => remote.askHost(method, { d: rd, params }) });
      eq([restarted, asks.length], [true, 0], 'restarting while Codex replies asks nothing: the app-server stays');
      await until(() => !alive(h3));
      await third;
      const redrawn3 = await until(() => resets.find((r) => r.id === c.id));
      /* The window may read the conversation again more than once as the next host takes it on: the last reading and
         what came after it are the conversation as it stands. That host reads its record back cut before this turn
         (src/agent-host/journal.js load() cutAt) and tells the turn again only as it reads the app-server's output on,
         so a reading may hold the message and not yet the turn, whose last turn is then the one before, which ended:
         it is the end of this turn that is waited for. */
      const latest = () => { const r = resets.filter((x) => x.id === c.id).pop(); return r ? nowOf(r) : seen; };
      const ended3 = () => !!turn3 && latest().some((e) => e.type === 'turnEnd' && e.turnId === turn3);
      const waitedFrom = Date.now();
      await until(ended3);
      const waited = Date.now() - waitedFrom;
      await wait(300);
      const told3 = textOf(latest());
      const whole3 = Array.from({ length: 20 }, (_, i) => `${i},`).join('');
      eq([!alive(h3), !!redrawn3, agents()], [true, true, program], 'the host restarts, and the same app-server runs on');
      if (told3 === whole3 && ended3()) ok('the reply comes whole after the restart, each part once');
      else {
        bad(`the reply after the restart is ${JSON.stringify(told3)}, its turn ${turn3 || '(none seen)'} ${ended3() ? 'ended' : 'not ended'} after ${waited} ms, after ${resets.filter((r) => r.id === c.id).length} reading(s) again: ${shape(latest())}`);
        for (const line of evidence(c.id)) ok(line);
      }

      /* Between turns, after the host's last checkpoint, Codex sends a token count: an event the host logs and the engine
         writes no checkpoint for. The host is killed then. The next host is given the mark of that checkpoint
         (resumesAt), cuts its journal there, and the engine tells the count again as it reads the output on: it shows
         once, and nothing else is lost. */
      resets.length = 0;
      seen = [];
      const checkpointNow = () => {
        for (const id of fs.existsSync(rd.runners) ? fs.readdirSync(rd.runners) : []) {
          try { const k = JSON.parse(fs.readFileSync(path.join(rd.runners, id, 'checkpoint.json'), 'utf8')); if (k && k.state && k.state.engine === 'codex') return k; } catch (_) { /* none */ }
        }
        return null;
      };
      const TOKENS = 4242;
      const counts = (evs) => evs.filter((e) => e.type === 'usage' && e.lastTotal === TOKENS).length;
      const h4 = await until(() => { const x = holder(); return x && x !== h3 ? x : 0; });
      /* The number the host's journal of conversation `id` gives the token count, 0 before it has it. */
      const countSeq = (id) => {
        try {
          const folder = fs.readdirSync(rd.conversations).map((f) => path.join(rd.conversations, f))
            .find((f) => { try { return JSON.parse(fs.readFileSync(path.join(f, 'meta.json'), 'utf8')).key === `codex:${id}`; } catch (_) { return false; } });
          const file = fs.readdirSync(folder).filter((f) => /^events-.*\.jsonl$/.test(f)).map((f) => path.join(folder, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
          const row = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.e && l.e.type === 'usage' && l.e.lastTotal === TOKENS);
          return row ? row.s : 0;
        } catch (_) { return 0; }
      };
      const fourth = await c.send(`tokens ${TOKENS} after 1500`);
      await until(() => counts(seen) === 1);
      const atCount = checkpointNow();
      /* Past the half second in which the engine writes again what changes between turns. */
      await wait(700);
      const last = checkpointNow();
      const t4 = last && last.state.threads && last.state.threads[c.id];
      const at4 = countSeq(c.id);
      eq([fourth && fourth.reason, textOf(seen), counts(seen), !!atCount && !!last && last.at === atCount.at && !!t4 && !t4.turn, at4 > 0 && (!t4 || !t4.mark || t4.mark.seq < at4)],
        ['endTurn', 'counted', 1, true, true],
        `a turn ends, and the token count Codex sends after it is logged (number ${at4}) with no checkpoint written after it: the last one, of no turn running, has ${t4 && t4.mark ? `the mark ${t4.mark.seq}` : 'no mark'} of the journal`);
      const logAt = (() => { try { return fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').length; } catch (_) { return 0; } })();
      process.kill(h4, 'SIGKILL');
      await until(() => !alive(h4));
      const redrawn4 = await until(() => resets.find((r) => r.id === c.id));
      const latest4 = () => { const r = resets.filter((x) => x.id === c.id).pop(); return r ? nowOf(r) : seen; };
      await until(() => counts(latest4()) >= 1);
      await until(() => { try { return /read up to where the earlier host left it/.test(fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').slice(logAt)); } catch (_) { return false; } });
      await wait(1000);
      const after4 = latest4();
      const cutLogged = (() => { try { return /logged events after its program was last checkpointed; they are dropped/.test(fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').slice(logAt)); } catch (_) { return false; } })();
      eq([!!redrawn4, counts(after4), textOf(after4), after4.filter((e) => e.type === 'turnEnd').length >= 1, cutLogged, agents()], [true, 1, 'counted', true, true, program],
        `after the kill the count shows once and the turn before it is whole, the next host having cut its journal at the checkpoint's mark, the same app-server running on (${shape(after4)})`);
      if (counts(after4) !== 1 || !cutLogged) for (const line of evidence(c.id)) ok(line);
    } catch (e) {
      ok(`(the real hosts check with Codex stopped: ${(e && e.stack) || e})`);
      eq(true, false, 'the real hosts check with Codex ran to its end');
    }
    await remote.askHost('stop', { d: rd }).catch(() => null);
    await w.dispose();
    await until(() => started.every((pid) => !alive(pid)) && !agents().length);
    eq([started.filter(alive), agents()], [[], []], 'after Stop no host and no stand-in Codex app-server is left');
    try { ok(`host log: ${fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8').split('\n').filter((l) => /took on|stopped|handing|restart|found the runner|left running|could not|read up to/.test(l)).map((l) => l.replace(/^\S+ /, '')).join(' | ').slice(0, 2500)}`); } catch (_) { /* no log */ }
  }
};
