// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two builds of Agent Tower on one machine, with the hosts and windows in this process on folders of their own:
 *
 *   - the record of who carries the supervisors' requests out (src/agent-host/owner.js), of a newer format than this
 *     build reads: it says a host carries them out while the process it names lives, and this build's holder(), take()
 *     and give() leave it as it is, byte for byte, over 20 rounds; the record keeps the format the released builds read;
 *   - carried.json of a newer format: take() leaves it as it is over 20 rounds;
 *   - the claim of the newest build (handoff.js): an older and a newer build claiming in turn 20 times, the newer claim
 *     is written once and stands, and the older build's windows start the newer build; two builds nothing tells apart
 *     (one version, no install stamp) claiming in turn, the first claim stands as written, whichever window loaded later;
 *   - a host that starts removes the copies it does not run from, but not the claimed build's (main.js);
 *   - a window that starts a host of its own build because the claimed newer build's copy is gone leaves word for that
 *     build's windows, and one of them with no conversation open has the host hand over to its build at once, also when
 *     the first look it takes at that word on another thread comes only once the word is there; every
 *     host started after it is the claimed build's, also the one the older window starts when the host turns a request
 *     of it away as it hands over, and once one listens it is the one host that does;
 *   - a host asked to hand over reads what the next build's host takes on from that build's copy (its manifest): a
 *     Codex conversation's program is left running for the next host only where that host takes Codex's programs on,
 *     and otherwise the host waits until the conversation is idle; where the next host does not read carried.json, a
 *     message no turn has answered keeps the host waiting for its turn.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const owner = H('owner.js');
  const handoff = H('handoff.js');
  const install = H('install.js');
  const carried = H('carried.js');
  const remote = H('remote.js');
  const { createClient } = H('client.js');
  const { createHost } = H('host.js');
  const { startOf } = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createQueueCase, HOLD: QUEUE_HOLD } = require(path.join(root, 'test', 'fake-host-queue.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
  /* A stand-in copy of build `hash` at `dir` that is whole (install.js wholeCopy()): its MANIFEST.json, written as
     `manifest` says, and every file it lists, main.js among them. */
  const fakeCopy = (dir, hash, manifest = {}) => {
    const files = manifest.files || ['src/agent-host/main.js'];
    for (const f of [...files, 'src/agent-host/main.js']) {
      const at = path.join(dir, ...f.split('/'));
      fs.mkdirSync(path.dirname(at), { recursive: true });
      if (!fs.existsSync(at)) fs.writeFileSync(at, '');
    }
    fs.writeFileSync(path.join(dir, install.MANIFEST), JSON.stringify({ version: 't', hash, files, ...manifest }));
    return path.join(dir, 'src', 'agent-host', 'main.js');
  };
  const ROUNDS = 20;
  const OLD = 1000;
  const NEW = 2000;

  /* ── The host record of a newer format ── */
  try {
    const home = tmp('owner-newer');
    const file = owner.fileOf(home);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const self = { pid: process.pid, instanceId: 'a1a1a1a1a1a1a1a1' };
    const newer = (pid) => `${JSON.stringify({ format: owner.FORMAT + 1, by: 'host', pid, start: startOf(pid), domain: ownDomain(), instanceId: 'b2b2b2b2b2b2b2b2', at: Date.now(), parts: ['supervisors'] })}\n`;
    const live = newer(process.pid);
    fs.writeFileSync(file, live);
    let held = 0, took = 0, gave = 0;
    for (let i = 0; i < ROUNDS; i++) {
      if (owner.holder(file)) held += 1;
      if (owner.take(file, self)) took += 1;
      if (owner.give(file, self)) gave += 1;
    }
    eq([held, took, gave, read(file) === live], [ROUNDS, 0, 0, true],
      'a record of a newer format whose process lives says a host carries the requests out; this build neither takes it over nor removes it, and leaves it byte for byte');
    const gone = cp.spawnSync(process.execPath, ['-e', '']).pid;
    const dead = newer(gone);
    fs.writeFileSync(file, dead);
    held = 0; took = 0;
    for (let i = 0; i < ROUNDS; i++) {
      if (owner.holder(file)) held += 1;
      if (owner.take(file, self)) took += 1;
      owner.give(file, self);
    }
    eq([held, took, read(file) === dead], [0, 0, true], 'one whose process is gone holds nothing, and this build still neither writes over it nor removes it');
    eq(owner.FORMAT, 1, 'the record keeps the format the released builds read: they take any other for no host at all, so a new format goes into a file of another name');
  } catch (e) { bad(`the host record of a newer format: ${(e && e.stack) || e}`); }

  /* ── carried.json of a newer format ── */
  try {
    const d = { run: tmp('carried-newer') };
    const file = path.join(d.run, carried.FILE);
    const bytes = `${JSON.stringify({ format: carried.FORMAT + 1, at: Date.now(), from: 'b9', to: 'b1', conversations: [{ key: 'codex:x', engine: 'codex', id: 'x', cwd: '/w', messages: [{ text: 'a', at: Date.now() }] }] })}\n`;
    fs.writeFileSync(file, bytes);
    let got = 0;
    for (let i = 0; i < ROUNDS; i++) if (carried.take(d, Date.now())) got += 1;
    eq([got, read(file) === bytes], [0, true], 'carried.json of a newer format: take() gives nothing and leaves the file as it is, byte for byte');
  } catch (e) { bad(`carried.json of a newer format: ${(e && e.stack) || e}`); }

  /* ── The claim: an older and a newer build in turn ── */
  try {
    const d = dirs(tmp('claim-rounds'));
    const file = path.join(d.run, handoff.FILE);
    const mainOf = (b) => path.join(d.host, `t-${b}`, 'src', 'agent-host', 'main.js');
    const older = { build: 'b1', at: 900, installed: OLD, version: 't', main: mainOf('b1') };
    const newer = { build: 'b2', at: 100, installed: NEW, version: 't', main: mainOf('b2') };
    let writes = 0;
    let last = read(file);
    const look = () => { const s = read(file); if (s !== last) { writes += 1; last = s; } };
    handoff.claim(d, older); look();
    handoff.claim(d, newer); look();
    const first = writes;
    let olderStood = 0, startsNewer = 0;
    for (let i = 0; i < ROUNDS; i++) {
      if (handoff.claim(d, older)) olderStood += 1;
      look();
      handoff.claim(d, newer);
      look();
      if (handoff.claimedMain(d, older, () => true) === newer.main) startsNewer += 1;
    }
    eq([writes - first <= 1, olderStood, startsNewer, handoff.readClaim(d).build], [true, 0, ROUNDS, 'b2'],
      'an older and a newer build claiming in turn: once the newer claim is written it is written at most once more, the older build never claims over it, and its windows start the newer build');
  } catch (e) { bad(`the claim of an older and a newer build: ${(e && e.stack) || e}`); }

  /* ── The claim: two builds nothing tells apart ── */
  try {
    const d = dirs(tmp('claim-tie'));
    const file = path.join(d.run, handoff.FILE);
    const mainOf = (b) => path.join(d.host, `1.5.0-${b}`, 'src', 'agent-host', 'main.js');
    const a = { build: 'a1', at: 100, installed: 0, version: '1.5.0', main: mainOf('a1') };
    const b = { build: 'a2', at: 200, installed: 0, version: '1.5.0', main: mainOf('a2') };
    eq([handoff.newer(a, b), handoff.newer(b, a)], [false, false], 'two builds of one version that VS Code did not install: neither is newer, though one window loaded later');
    handoff.claim(d, a);
    const first = read(file);
    let bStood = 0, started = 0;
    for (let i = 0; i < ROUNDS; i++) {
      if (handoff.claim(d, b)) bStood += 1;
      handoff.claim(d, a);
      if (handoff.claimedMain(d, b, () => true) || handoff.claimedMain(d, a, () => true)) started += 1;
    }
    eq([read(file) === first, bStood, started], [true, 0, 0],
      'claiming in turn, the first claim stands as written: the window that loaded later does not claim over it, and neither window starts the other\'s build');
  } catch (e) { bad(`the claim of two builds nothing tells apart: ${(e && e.stack) || e}`); }

  /* ── The copies a host removes as it starts ── */
  try {
    const main = H('main.js');
    const d = dirs(tmp('prune'));
    const names = ['t-aaaaaaaaaaaa', 't-bbbbbbbbbbbb', 't-cccccccccccc'];
    for (const n of names) fs.mkdirSync(path.join(d.host, n, 'src', 'agent-host'), { recursive: true });
    handoff.claim(d, { build: 'bbbbbbbbbbbb', at: 1, installed: NEW, version: 't', main: path.join(d.host, names[1], 'src', 'agent-host', 'main.js') });
    const said = [];
    main.pruneHosts(d, names[0], (l) => said.push(l), { young: -Infinity });
    eq([fs.readdirSync(d.host).sort(), said.length], [names.slice(0, 2), 1],
      'a host that starts removes the copies it does not run from, and keeps the claimed build\'s, which the windows start next');
  } catch (e) { bad(`the copies a starting host removes: ${(e && e.stack) || e}`); }

  /* ── The claimed newer build's copy gone: the older window starts its own host, and the newer one hears of it ── */
  /*
   * Once the newer window has that host hand over, the windows start the next host: the newer window at once, and the
   * older one too where a request of its own is turned away by the host as it hands over, sent again (remote.js
   * onward()) and answered by no host yet (client.js ensure()). Every host started after the first is the claimed
   * build's: the newer window writes its copy again before it asks the host to hand over (install.js install()), and
   * install() here writes the copy's main.js as that does. A host started while another one runs finds the lock taken
   * and leaves (host.js takeLock()), so once a host of the newer build listens it is the one host that does. Which
   * window starts the next host goes by which of the two looks first; `turnedAway` sets it: the newer window reaches
   * the host only once the older one has, the older window's listing goes only once the host was asked to hand over,
   * and the newer window starts a host only once that listing is answered, so the older window starts the next host.
   */
  for (const [name, turnedAway] of [['behind', false], ['behind-turned-away', true]]) {
    const base = tmp(name);
    const d = dirs(base);
    /* The older window leaves its note in behind.json a few milliseconds after the newer window is made. A look the
       newer window takes at that file on another thread, as fs.watchFile's first stat and fs.stat are, can come later
       than that on a busy machine, and a first look that finds the note already there takes it for the file as it
       was. Here each such look at behind.json waits until the note is written, so that it always comes after. */
    const behindFile = handoff.behindOf(d);
    const heldLooks = [];
    let noted = false;
    const later = (look) => { if (noted) look(); else heldLooks.push(look); };
    const isBehind = (f) => typeof f === 'string' && path.resolve(f) === behindFile;
    const real = { noteBehind: handoff.noteBehind, watchFile: fs.watchFile, stat: fs.stat, promisesStat: fs.promises.stat };
    const holdLooks = () => {
      handoff.noteBehind = (...a) => { const r = real.noteBehind(...a); noted = true; for (const look of heldLooks.splice(0)) look(); return r; };
      fs.watchFile = (f, ...rest) => { if (!isBehind(f)) return real.watchFile.call(fs, f, ...rest); later(() => real.watchFile.call(fs, f, ...rest)); return undefined; };
      fs.stat = (f, ...rest) => { if (!isBehind(f)) return real.stat.call(fs, f, ...rest); later(() => real.stat.call(fs, f, ...rest)); return undefined; };
      fs.promises.stat = (f, ...rest) => (isBehind(f) ? new Promise((go) => later(go)) : Promise.resolve()).then(() => real.promisesStat.call(fs.promises, f, ...rest));
    };
    const logs = [];
    const hosts = [];
    const windows = [];
    const fake = createFakeEngine();
    const makeHost = (build, installed) => {
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
        onExit: () => { h.exited = true; } });
      h.build = build;
      /* Whether this host listens: false for one that found another answering. */
      h.listened = h.listen().then((r) => { h.listening = !!(r && r.listening); return h.listening; },
        (e) => { h.listening = false; logs.push(`${build}: listen() failed: ${(e && e.message) || e}`); return false; });
      hosts.push(h);
      return h;
    };
    const mainOf = (b) => path.join(d.host, `t-${b}`, 'src', 'agent-host', 'main.js');
    const installOf = (build) => () => {
      const main = mainOf(build);
      if (!fs.existsSync(main)) fakeCopy(path.join(d.host, `t-${build}`), build);
      return { main };
    };
    const win = (build, loadedAt, installed, more) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {}, behindCheckMs: 100,
        install: installOf(build), engines: { opencode: { channels: () => [], storageDir: base } }, ...more });
      windows.push(w);
      return w;
    };
    const asked = () => logs.some((l) => /^b1: a window of build b2 asks the host to hand/.test(l));
    const label = turnedAway ? 'with the older window\'s listing turned away as the host hands over: ' : '';
    try {
      holdLooks();
      handoff.claim(d, { build: 'b2', at: 200, installed: NEW, version: 't', main: mainOf('b2') });
      const launched = [];
      let olderReached = () => {};
      const reached = new Promise((r) => { olderReached = r; });
      let olderListed = () => {};
      const listedGate = new Promise((r) => { olderListed = r; });
      win('b2', 200, NEW, {
        start: () => (turnedAway ? listedGate : Promise.resolve()).then(() => makeHost('b2', NEW).listened),
        ...(turnedAway ? { makeClient: (deps) => { const c = createClient(deps); const ensure = c.ensure; c.ensure = () => reached.then(() => ensure()); return c; } } : {}),
      });
      const w1 = win('b1', 100, OLD, {
        launch: ({ main }) => { launched.push(main); const next = main === mainOf('b2'); makeHost(next ? 'b2' : 'b1', next ? NEW : OLD); return 0; },
        ...(turnedAway ? { makeClient: (deps) => {
          const c = createClient(deps);
          const request = c.request;
          let held = true;
          c.request = async (method, params) => {
            if (held && method === 'listSessions') { held = false; await c.ensure(); olderReached(); await until(asked, 5000, 5); }
            return request(method, params);
          };
          return c;
        } } : {}),
      });
      let listed;
      try { listed = await w1.listSessions(); } finally { olderListed(); }
      const h1 = hosts.find((h) => h.build === 'b1');
      if (h1) await h1.listened;
      eq([launched[0], !!h1 && h1.listening], [mainOf('b1'), true], `${label}with the claimed newer build's copy gone, a window of an older build starts a host of its own build`);
      await until(() => h1 && h1.exited, 5000);
      eq([!!h1 && h1.exited === true, asked()], [true, true],
        `${label}a window of the claimed build with no conversation open hears of it at once, and has that host hand over to its build`);
      await until(() => hosts.some((h) => h.build === 'b2' && h.listening === true), 5000);
      await Promise.all(hosts.map((h) => h.listened));
      eq([launched.slice(1).filter((m) => m !== mainOf('b2')), hosts.filter((h) => h.listening && !h.exited).map((h) => h.build)], [[], ['b2']],
        `${label}every host started after that one is the claimed build's, whose copy its window wrote again, and once one listens it is the one host that does`);
      if (turnedAway) {
        eq([Array.isArray(listed), launched], [true, [mainOf('b1'), mainOf('b2')]],
          'the listing the host turned away goes to the next host, which the older window starts from the claimed build\'s copy, not its own');
      }
    } catch (e) {
      bad(`${label}a host started while the claimed copy is gone: ${(e && e.stack) || e}; host log: ${logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally {
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
      handoff.noteBehind = real.noteBehind;
      fs.watchFile = real.watchFile;
      fs.stat = real.stat;
      fs.promises.stat = real.promisesStat;
    }
  }

  /* What a host of this build writes into its copy's manifest, and reads back from the copy of a build. */
  try {
    const d = dirs(tmp('takes'));
    const copy = install.install({ root, hostDir: d.host, version: 't' });
    const m = JSON.parse(fs.readFileSync(path.join(copy.dir, install.MANIFEST), 'utf8'));
    handoff.claim(d, { build: copy.build, at: 1, installed: NEW, version: 't', main: copy.main });
    const sorted = (x) => [...(x || [])].sort();
    eq([m.takes && sorted(m.takes.programs), m.takes && m.takes.carried, sorted(handoff.takesOf(d, copy.build).programs), handoff.takesOf(d, copy.build).carried],
      [sorted(remote.HOST_ENGINES), carried.FORMAT, sorted(remote.HOST_ENGINES), carried.FORMAT],
      'a copy\'s manifest says its host takes on the programs of every engine that runs in the host and reads carried.json of this format, and that is what a host reads back');
  } catch (e) { bad(`what a copy's manifest says its host takes on: ${(e && e.stack) || e}`); }

  /* ── Handing over, the next build's copy saying what its host takes on ── */
  const HOLD = 'hold';
  /* The files of a copy of a build whose host takes no Codex program on and reads no carried.json, as the first
     releases, and of one that takes both on. */
  const EARLY = ['package.json', 'src/agent-host/host.js', 'src/agent-host/main.js', 'src/engines/codex/index.js'];
  const LATER = [...EARLY, 'src/agent-host/carried.js', 'src/engines/codex/checkpoint.js'].sort();

  /* A copy whose manifest says nothing of what its host takes on: its host takes on Antigravity's programs only where
     the copy has the Antigravity engine, which no build from before that list had. */
  try {
    const d = dirs(tmp('takes-by-file'));
    const copyOf = (build, files) => {
      fakeCopy(path.join(d.host, `t-${build}`), build, { files });
    };
    copyOf('bnoagy', LATER);
    copyOf('bagy', [...LATER, 'src/engines/antigravity/index.js'].sort());
    const takes = (build) => [...handoff.takesOf(d, build).programs].sort();
    eq([takes('bnoagy'), takes('bagy')], [['claude', 'codex', 'opencode'], ['antigravity', 'claude', 'codex', 'opencode']],
      'a copy with no Antigravity engine takes no Antigravity program on; one with it does');
  } catch (e) { bad(`what a copy from before the manifest's list takes on: ${(e && e.stack) || e}`); }
  /* A host of build b1 whose engine acts as Codex's, with suspend(): a message HOLD begins a turn that runs until
     release() ends it, and suspend() or dispose() lets go of it. `manifest` is that of the copy of build b2, claimed;
     none, and nothing is claimed. */
  function codexCase(name, manifest) {
    const base = tmp(name);
    const d = dirs(base);
    const fake = createFakeEngine();
    const holds = [];
    const counts = { suspended: 0, ends: [] };
    const wrapped = new Map();
    const wrap = (conv) => {
      if (wrapped.has(conv)) return wrapped.get(conv);
      const w = Object.create(conv);
      w.engine = 'codex';
      const emit = (ev) => fake.emitTo(conv.id, ev);
      w.send = (text, extra) => {
        if (text !== HOLD) return conv.send(text, extra);
        const turnId = `hold${holds.length + 1}`;
        conv.status = 'working';
        /* As Codex's: the message, then the turn it begins (src/delivery-receipt.js 'started'). */
        emit({ type: 'userMessage', text, at: Date.now() });
        emit({ type: 'turnStart', turnId, at: Date.now() });
        emit({ type: 'text', delta: 'working on it' });
        return new Promise((resolve) => holds.push((letGo) => {
          conv.status = 'idle';
          if (letGo) { counts.ends.push('let go'); resolve(null); return; }
          const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
          counts.ends.push('ended');
          emit(end);
          resolve(end);
        }));
      };
      wrapped.set(conv, w);
      return w;
    };
    const engine = { ...fake.engine, id: 'codex', label: 'Codex',
      createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
      session: async (id) => wrap(await fake.engine.session(id)),
      suspend: async () => { counts.suspended += 1; for (const end of holds.splice(0)) end(true); },
      dispose: async () => { for (const end of holds.splice(0)) end(true); await fake.engine.dispose(); } };
    const release = () => { for (const end of holds.splice(0)) end(false); };
    const logs = [];
    const hosts = [];
    const makeHost = (build, installed) => {
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000,
        makeBackend: () => createRouter({ engines: { codex: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const windows = [];
    const window = (build, loadedAt, installed) => {
      const mine = { build, at: loadedAt, installed, version: 't' };
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => { const c = handoff.claimedMain(d, mine, () => true) ? handoff.readClaim(d) : null; return makeHost(c ? c.build : build, c ? c.installed : installed).listen(); },
        engines: { codex: { channels: () => [], storageDir: base, codexSettings: () => ({}) } } });
      windows.push(w);
      return w;
    };
    if (manifest) {
      const main = fakeCopy(path.join(d.host, 't-b2'), 'b2', manifest);
      handoff.claim(d, { build: 'b2', at: 200, installed: NEW, version: 't', main });
    }
    const askOver = () => remote.askHost('yield', { d, params: { build: 'b2', loadedAt: 200, installed: NEW, version: 't' } });
    const tearDown = async () => {
      release();
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, counts, release, logs, makeHost, window, askOver, tearDown };
  }
  /* A Codex conversation of host h1 with its turn running. */
  async function codexTurn(k) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c = await w1.createSession(k.base, {});
    await c.history();
    const sending = c.send(HOLD);
    await until(() => h1.busy(`codex:${c.id}`));
    return { h1, c, sending };
  }

  for (const [name, manifest, why] of [
    ['codex-to-early', { files: EARLY }, 'a build whose copy has no Codex checkpoint, as the first releases'],
    ['codex-takes-not', { files: LATER, takes: { programs: ['claude', 'opencode'], carried: carried.FORMAT } }, 'a build whose manifest says its host takes no Codex program on'],
  ]) {
    const k = codexCase(name, manifest);
    try {
      const s = await codexTurn(k);
      eq([await k.askOver(), k.counts.suspended], [{ yielding: false }, 0], `asked to hand over to ${why} while a Codex turn runs, the host waits and leaves Codex's programs as they are`);
      k.release();
      const end = await s.sending;
      await until(() => s.h1.exited, 5000);
      eq([end && end.reason, s.h1.exited === true, k.counts.suspended, k.counts.ends], ['endTurn', true, 0, ['ended']],
        'the turn ends as it would have, and then the host hands over with Codex\'s programs stopped as they are idle, not left for a host that cannot take them on');
      eq(k.logs.some((l) => /^b1: .*build b2.*does not take .*codex/i.test(l)), true, 'the host logs that the next build does not take Codex\'s programs on');
    } catch (e) {
      bad(`a hand-over to ${why}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  for (const [name, manifest, why] of [
    ['codex-to-later', { files: LATER }, 'a build whose copy has the Codex checkpoint and carried.js, as the later releases'],
    ['codex-takes', { files: EARLY, takes: { programs: ['claude', 'codex', 'opencode'], carried: carried.FORMAT } }, 'a build whose manifest says its host takes Codex\'s programs on'],
    ['codex-no-copy', null, 'a build of which no copy is found'],
  ]) {
    const k = codexCase(name, manifest);
    try {
      const s = await codexTurn(k);
      eq(await k.askOver(), { yielding: true }, `asked to hand over to ${why} while a Codex turn runs, the host hands over at once`);
      await until(() => s.h1.exited, 5000);
      eq([s.h1.exited === true, k.counts.suspended, k.counts.ends], [true, 1, ['let go']], 'its Codex programs left running for the next host (suspend())');
    } catch (e) {
      bad(`a hand-over to ${why}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A message no turn answered, the next host reading carried.json or not ── */
  for (const [name, files, reads] of [['carry-unread', EARLY, false], ['carry-read', LATER, true]]) {
    const k = createQueueCase({ root, tmp, wait }, name, { noStart: true, turnDueMs: 300 });
    try {
      const main = fakeCopy(path.join(k.d.host, 't-b2'), 'b2', { files });
      handoff.claim(k.d, { build: 'b2', at: 200, installed: NEW, version: 't', main });
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const c = await w1.createSession(k.base, {});
      await c.history();
      c.send(QUEUE_HOLD);
      await until(() => h1.busy(`opencode:${c.id}`));
      c.send('the queued words');
      await until(() => k.logs.some((l) => /took a message \(queued\)/.test(l)));
      eq(await k.askOver(), { yielding: false }, `${name}: while the turn runs the host waits`);
      k.convOf(h1, c.id).endHeld();
      if (reads) {
        await until(() => h1.exited, 5000);
        eq([h1.exited === true, k.logs.some((l) => /left 1 message\(s\) of 1 conversation\(s\) that no turn had answered/.test(l))], [true, true],
          'where the next host reads carried.json, the host hands over once the queued message\'s turn is overdue, and carries the message');
      } else {
        await wait(1500);
        eq([h1.exited || false, k.logs.some((l) => /that no turn had answered/.test(l)), carried.exists(k.d)], [false, false, false],
          'where the next host reads no carried.json, the host goes on waiting for the queued message\'s turn, long past its due time, and carries nothing');
      }
    } catch (e) {
      bad(`${name}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-12).join(' | ').slice(0, 2000)}`);
    } finally { await k.tearDown(); }
  }
};
