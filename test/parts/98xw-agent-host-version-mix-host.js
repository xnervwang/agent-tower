// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's own files and its switch when two builds of Agent Tower, or two machines, share them:
 *
 *   - the runner script (runners.js installRunner): two builds installing theirs in turn 20 times each get a file of
 *     their own, named after its content, written once; the one a build installed keeps that build's bytes;
 *   - the copies of the extension and of Node (main.js pruneHosts, pruneRuntimes): two machines sharing a home folder
 *     keep theirs apart (dirs.js run/<machine>/), and a host that starts removes neither the other machine's nor any
 *     while another host of this machine runs, as an earlier one that hands its conversations over one at a time does;
 *     the folders builds before this layout shared are removed only while no other machine has used the home folder;
 *   - which window the host listens to for taking the supervisors' requests over (modules.js 'modules.run'): with a
 *     window of a newer build connected, an older build's window neither has it hand back nor take over; two windows of
 *     one build that judge differently, asking in turn 10 times each, leave it handed back once, not switching;
 *   - a window's own judgment (src/supervisors/window.js): one that changes with the conversations is asked only once
 *     the next judgment, confirmMs later, agrees, so a judgment that flips and flips back asks nothing.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const until = async (f, ms = 8000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const stamp = (p) => { try { const st = fs.statSync(p); return `${st.ino}:${st.mtimeMs}:${st.size}`; } catch (_) { return ''; } };

  /* ── The runner script of two builds ── */
  try {
    const runners = H('runners.js');
    const d = dirs(tmp('runner-two'));
    const src = tmp('runner-src');
    const a = path.join(src, 'a.js'), b = path.join(src, 'b.js');
    fs.writeFileSync(a, '// the runner of build a\n');
    fs.writeFileSync(b, '// the runner of build b, longer\n');
    const pa = runners.installRunner(d, a);
    const first = stamp(pa);
    let pb = '', mixed = 0;
    for (let i = 0; i < 20; i++) {
      pb = runners.installRunner(d, b);
      if (fs.readFileSync(pa, 'utf8') !== fs.readFileSync(a, 'utf8')) mixed++;
      if (runners.installRunner(d, a) !== pa) mixed++;
      if (fs.readFileSync(pb, 'utf8') !== fs.readFileSync(b, 'utf8')) mixed++;
    }
    eq([pa !== pb, mixed, stamp(pa) === first, path.dirname(path.dirname(pa)) === d.runner],
      [true, 0, true, true],
      'two builds installing their runner scripts in turn get one file each, named after its content under the runner protocol\'s folder, written once: neither rewrites the other\'s');
  } catch (e) { bad(`the runner script of two builds: ${(e && e.stack) || e}`); }

  /* ── Two machines sharing a home folder: the copies of the extension and of Node ── */
  try {
    const main = H('main.js');
    const base = tmp('two-machines');
    const dA = dirs(base, process.platform, 'machine-a');
    const dB = dirs(base, process.platform, 'machine-b');
    const copyOf = (d, n) => { const p = path.join(d.host, n, 'src', 'agent-host'); fs.mkdirSync(p, { recursive: true }); return p; };
    const nodeOf = (d, n) => { const p = path.join(d.runtime, n); fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'node'), 'n'); return p; };
    copyOf(dA, 't-aaaaaaaaaaaa');
    copyOf(dB, 't-bbbbbbbbbbbb');
    copyOf(dB, 't-cccccccccccc');
    nodeOf(dA, 'aaaaaaaaaaaaaaaa');
    nodeOf(dB, 'bbbbbbbbbbbbbbbb');
    nodeOf(dB, 'cccccccccccccccc');
    const said = [];
    main.pruneHosts(dB, 't-bbbbbbbbbbbb', (l) => said.push(l), { young: -Infinity });
    if (typeof main.pruneRuntimes === 'function') main.pruneRuntimes(dB, ['bbbbbbbbbbbbbbbb'], (l) => said.push(l), { young: -Infinity });
    eq([fs.existsSync(path.join(dA.host, 't-aaaaaaaaaaaa')), fs.existsSync(path.join(dB.host, 't-cccccccccccc')),
      fs.existsSync(path.join(dA.runtime, 'aaaaaaaaaaaaaaaa')), fs.existsSync(path.join(dB.runtime, 'cccccccccccccccc')), dA.host !== dB.host],
    [true, false, true, false, true],
    'two machines on one home folder keep their copies of the extension and of Node apart: the host of one removes its own others, not those the other machine runs from');
  } catch (e) { bad(`two machines sharing a home folder: ${(e && e.stack) || e}`); }

  /* ── Another host of this machine runs: nothing is removed until it is gone ── */
  {
    const main = H('main.js');
    const d = dirs(tmp('prune-busy'));
    const names = ['t-aaaaaaaaaaaa', 't-bbbbbbbbbbbb'];
    for (const n of names) fs.mkdirSync(path.join(d.host, n, 'src', 'agent-host'), { recursive: true });
    fs.mkdirSync(path.join(d.runtime, 'bbbbbbbbbbbbbbbb'), { recursive: true });
    const other = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    try {
      await until(() => other.pid > 0);
      const inst = path.join(d.instances, 'earlier-host');
      fs.mkdirSync(inst, { recursive: true });
      fs.writeFileSync(path.join(inst, 'state.json'), JSON.stringify({ format: 1, instanceId: 'earlier-host', pid: other.pid, startedAt: 1, at: 1, conversations: {} }));
      const said = [];
      const r1 = main.pruneHosts(d, names[0], (l) => said.push(l), { young: -Infinity });
      const r2 = typeof main.pruneRuntimes === 'function' ? main.pruneRuntimes(d, ['aaaaaaaaaaaaaaaa'], (l) => said.push(l), { young: -Infinity }) : true;
      const kept = [fs.readdirSync(d.host).sort(), fs.readdirSync(d.runtime), r1, r2];
      other.kill();
      await until(() => { try { process.kill(other.pid, 0); return false; } catch (_) { return true; } });
      const r3 = main.pruneHosts(d, names[0], (l) => said.push(l), { young: -Infinity });
      const r4 = typeof main.pruneRuntimes === 'function' ? main.pruneRuntimes(d, ['aaaaaaaaaaaaaaaa'], (l) => said.push(l), { young: -Infinity }) : false;
      eq([kept, fs.readdirSync(d.host), fs.readdirSync(d.runtime), r3, r4],
        [[names, ['bbbbbbbbbbbbbbbb'], false, false], [names[0]], [], true, true],
        'while another host of this machine runs (one that hands over one at a time goes on beside the next), a host that starts removes no copy and no Node, and says to try again; once it is gone, it removes them');
    } catch (e) { bad(`removing copies while another host runs: ${(e && e.stack) || e}`); } finally { try { other.kill(); } catch (_) { /* gone */ } }
  }

  /* ── The folders that builds before this layout shared between machines ── */
  try {
    const main = H('main.js');
    const base = tmp('prune-legacy');
    const d = dirs(base, process.platform, 'machine-a');
    const legacyHost = path.join(base, 'host'), legacyRuntime = path.join(base, 'runtime');
    const put = () => {
      for (const n of ['1.4.1-aaaaaaaaaaaa', '1.4.1-bbbbbbbbbbbb']) fs.mkdirSync(path.join(legacyHost, n, 'src', 'agent-host'), { recursive: true });
      fs.mkdirSync(path.join(legacyRuntime, 'aaaaaaaaaaaaaaaa'), { recursive: true });
      fs.writeFileSync(path.join(legacyRuntime, 'index.json'), '{}');
    };
    put();
    fs.mkdirSync(path.join(d.host, 't-cccccccccccc'), { recursive: true });
    fs.mkdirSync(path.join(base, 'run', 'machine-b'), { recursive: true });
    main.pruneHosts(d, 't-cccccccccccc', () => {}, { young: -Infinity });
    if (typeof main.pruneRuntimes === 'function') main.pruneRuntimes(d, [], () => {}, { young: -Infinity });
    const shared = [fs.readdirSync(legacyHost).sort(), fs.readdirSync(legacyRuntime).sort()];
    fs.rmSync(path.join(base, 'run', 'machine-b'), { recursive: true, force: true });
    require(path.join(root, 'src', 'agent-host', 'handoff.js')).claim(d, { build: 'bbbbbbbbbbbb', at: 1, installed: 5, version: '1.4.1',
      main: path.join(legacyHost, '1.4.1-bbbbbbbbbbbb', 'src', 'agent-host', 'main.js') });
    main.pruneHosts(d, 't-cccccccccccc', () => {}, { young: -Infinity });
    if (typeof main.pruneRuntimes === 'function') main.pruneRuntimes(d, [], () => {}, { young: -Infinity });
    eq([shared, fs.readdirSync(legacyHost), fs.readdirSync(legacyRuntime)],
      [[['1.4.1-aaaaaaaaaaaa', '1.4.1-bbbbbbbbbbbb'], ['aaaaaaaaaaaaaaaa', 'index.json']], ['1.4.1-bbbbbbbbbbbb'], ['index.json']],
      'the copies earlier builds kept in the folders all machines shared stay while another machine has used the home folder; with none, a host removes them, but the claimed build\'s');
  } catch (e) { bad(`the folders earlier builds shared: ${(e && e.stack) || e}`); }

  /* ── Which window the host listens to for taking the supervisors' requests over ── */
  {
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const modules = H('modules.js');
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const base = tmp('host-switch-builds');
    const shared = tmp('shared-switch-builds');
    const d = dirs(base);
    const fake = createFakeEngine();
    const said = [];
    let api = null, mods = null;
    const make = modules.create({ engines: ['opencode'], shared, confirmMs: 3000, pollMs: 50, passMs: 150, claimLaterMs: 0, verifyMs: 4000, messagePollMs: 100, log: (l) => said.push(l) });
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 1000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { api = a; mods = make(a); return mods; }], runsUnasked: () => false });
    /* Two installed copies of the extension: the newer one installed later. */
    const copyAt = (n, installed, text) => {
      const dir = path.join(tmp('extensions'), `xnervwang.agent-tower-${n}`);
      fs.mkdirSync(path.join(dir, 'src', 'agent-host'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'agent-tower', publisher: 'xnervwang', version: '1.5.0', __metadata: { installedTimestamp: installed } }));
      fs.writeFileSync(path.join(dir, 'src', 'agent-host', 'x.js'), text);
      return dir;
    };
    const OLD = copyAt('old', 1000, '// old\n'), NEW = copyAt('new', 2000, '// new\n');
    const links = [];
    const link = (dir) => { const l = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, extensionDir: dir }); links.push(l); return l; };
    const switches = () => said.filter((l) => /carries out the supervisors|handed back to the windows/.test(l)).length;
    const ask = async (l, on) => { const r = await l.module('modules.run', { on }); return !!(r && r.running); };
    try {
      await host.listen();
      const n1 = link(NEW), o1 = link(OLD);
      const takes = await ask(n1, true);
      const oldBack = await ask(o1, false);
      const afterBack = mods.running();
      await ask(n1, false);
      const oldTakes = await ask(o1, true);
      eq([takes, oldBack, afterBack, oldTakes, mods.running()], [true, true, true, false, false],
        'with a window of a newer build connected, an older build\'s window has the host neither hand back nor take over: the newer build\'s window decides');

      const before = switches();
      for (let i = 0; i < 10; i++) { await ask(o1, i % 2 === 0); await ask(n1, false); }
      eq([switches() - before, mods.running()], [0, false], 'the older window asking in turn 10 times each way switches nothing');

      /* Two windows of one build that judge differently. */
      const n2 = link(NEW);
      await ask(n1, true);
      const one = switches();
      const second = await ask(n2, false);
      for (let i = 0; i < 10; i++) { await ask(n1, true); await ask(n2, false); }
      eq([second, switches() - one, mods.running()], [false, 1, false],
        'two windows of one build that judge differently, asking in turn 10 times each: the host hands back once, as one of them asks, and switches no more');

      n2.dispose();
      await until(() => api.windows() === 2);
      eq(await ask(n1, true), true, 'once the window that asked it to hand back is gone, the other has it take over');

      n1.dispose();
      await until(() => api.windows() === 1);
      eq(await ask(o1, false), false, 'with no window of a newer build left, the older build\'s window has it hand back');
    } catch (e) { bad(`which window the host listens to: ${(e && e.stack) || e}`); } finally {
      for (const l of links) { try { l.dispose(); } catch (_) { /* gone */ } }
      await host.close({});
    }
  }

  /* ── A window's judgment: asked only once the next one agrees ── */
  {
    const owner = H('owner.js');
    const SID = 'opencode', S = 'ses_lead00000001', C = 'ses_work00000001';
    const shared = tmp('shared-window-judge');
    let core = null;
    const b = boot(root, tmp, { home: shared, config: { 'agentTower.notifications.enabled': false, 'agentTower.chat.runInBackground': true },
      views: (host, o) => { core = host; return require(path.join(root, 'src', 'views.js')).create(host, { ...o, supervisors: false }); },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const conv = (sessionId, title) => ({ sessionId, title, cwd: shared, lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });
    b.api.registerSource({ protocol: 1, id: SID, label: 'OpenCode', extensionId: 'xnervwang.agent-tower', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(S, 'Lead'), conv(C, 'Worker')], shows: () => true, canDeliver: () => true,
      messaging: { generic: true, channels: [] }, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const self = { pid: process.pid, instanceId: 'stand-in host' };
    const asked = [];
    const link = () => ({
      connected: true,
      running: async () => true,
      async module(name, args) {
        if (name !== 'modules.run') return null;
        asked.push(!!(args && args.on));
        if (args && args.on) owner.take(owner.fileOf(shared), self); else owner.give(owner.fileOf(shared), self);
        return { running: !!(args && args.on) };
      },
      dispose() {},
    });
    /* The window's clock, which stands still while a judgment changes and changes back below, so that the change has not
       lasted confirmMs by that clock however slow this machine is. */
    let frozen = null;
    const clock = () => (frozen !== null ? frozen : Date.now());
    const win = require(path.join(root, 'src', 'supervisors', 'window.js')).create({ vscode: b.vscode, host: core, showsHere: () => true, home: shared,
      front: () => ({ sourceId: SID, sessionId: S }), link, hostEngines: ['opencode'], confirmMs: 400, now: clock });
    const foreign = () => b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', extensionId: 'xnervwang.codex-plus', features: ['messages', 'shows'],
      listConversations: async () => [conv('cx-other', 'Codex conversation')], shows: () => true, canDeliver: () => true,
      messaging: { generic: true, channels: [] }, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listed = (n) => until(() => { try { return (core.api.allConversations() || []).length === n; } catch (_) { return false; } });
    try {
      await until(() => win.service() && win.service().sessions().length === 2);
      await win.step();
      await until(() => win.hostKeeps());
      eq([asked, win.hostKeeps()], [[true], true], 'a window\'s first judgment is asked at once');

      const r1 = foreign();
      await listed(3);
      frozen = Date.now();
      await win.step();
      const meanwhile = asked.slice();
      r1.registration.dispose();
      await listed(2);
      await win.step();
      frozen = null;
      await wait(1500);
      eq([meanwhile, asked, win.hostKeeps()], [[true], [true], true],
        'a judgment that changes with the conversations and changes back before the next one asks nothing');

      const r2 = foreign();
      await listed(3);
      await win.step();
      const right = asked.slice();
      await until(() => !win.hostKeeps(), 5000);
      eq([right, asked, win.hostKeeps()], [[true], [true, false], false], 'one that stays is asked once the next judgment agrees');
      r2.registration.dispose();
    } catch (e) { bad(`a window's judgment: ${(e && e.stack) || e}`); } finally {
      listen.dispose();
      win.dispose();
      b.close();
      owner.give(owner.fileOf(shared), self);
    }
  }
};
