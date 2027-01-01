// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity in the conversation host (src/agent-host/): a window's Antigravity context crosses the line with its
 * channels as they are, and a later configure with other channels reaches the engine; its conversations have the
 * source id 'antigravity' in the host's modules, its state file and its checks; a copy of the host's files loads the
 * engine; the window's view of the host's engine has none of the calls only OpenCode answers, and through a host in this
 * process it gives Show Status agy's program and process lines (src/engine-status.js) and Account & usage the quota
 * `agy usage --json` reports (src/agent-host/remote.js accountView). Then real hosts, each a
 * process of its own, running the Antigravity engine on test/fake-agy.js through runners: one is killed while a turn
 * waits on a permission request and the next takes agy on, the request still open; the restart command leaves a turn
 * running, and a message sent after it joins that turn; agy is the same process throughout.
 */
const cp = require('child_process');
const fs = require('fs');
const { readJsonLines } = require('../lib/jsonl');
const path = require('path');

module.exports = async ({ ok, bad, eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const remote = H('remote.js');
  const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
  const fakeAgy = path.join(root, 'test', 'fake-agy.js');
  /* Polls f until it gives a truthy value, or gives its last value after `ms`: each condition is one the hosts reach on
     their own, and the bound only ends a run that hangs, also on a machine busy with other work. */
  const until = async (f, ms = 30000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (_) { return true; } };
  const AG = '7e1c2a40-5b3d-4c6e-9f80-1a2b3c4d5e6f';
  /* A program that runs the stand-in agy, with a module of this run on its command line so that agents() finds the
     stand-ins of this run alone. */
  const standIn = (dir) => {
    const mark = path.join(dir, 'this-run.js');
    fs.writeFileSync(mark, '');
    const exe = path.join(dir, 'agy');
    fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" --require "${mark}" "${fakeAgy}" "$@"\n`, { mode: 0o755 });
    return { exe, mark };
  };

  /* ── A window's Antigravity context in the host ── */
  {
    const { pack, createContexts } = H('context.js');
    const channels = [{ name: 'Personal' }, { name: 'Vertex', program: '/opt/agy/bin/agy', args: ['--verbose'], env: { GOOGLE_CLOUD_PROJECT: 'example-project' } }];
    const packed = pack({ antigravity: { channels: () => channels, storageDir: '/s/antigravity', log: () => {} } });
    eq(packed, { antigravity: { channels, storageDir: '/s/antigravity' } }, "a window's Antigravity context crosses the line with its channels as they are");
    const d = dirs(tmp('agy-contexts'));
    const ctx = createContexts({ d });
    ctx.update({ engines: packed, env: { WINDOW: 'A' } });
    const c = ctx.contexts();
    eq([Object.keys(c), c.antigravity && c.antigravity.channels().map((x) => [x.name, x.program, x.args, x.env])],
      [['antigravity'], [['Personal', '', [], {}], ['Vertex', '/opt/agy/bin/agy', ['--verbose'], { GOOGLE_CLOUD_PROJECT: 'example-project' }]]],
      "the host's Antigravity engine gets those channels");
    eq(c.antigravity && [c.antigravity.storageDir, c.antigravity.dataDir], ['/s/antigravity', path.join(d.base, 'engines', 'antigravity')], 'and its storage folder, and the data folder of its own the host gives each engine');
    let heard = 0;
    if (c.antigravity) c.antigravity.onDidChangeChannels(() => { heard += 1; });
    const moved = ctx.update({ engines: { antigravity: { channels: [{ name: 'Personal', program: '/home/u/.local/bin/agy' }], storageDir: '/s/antigravity' } }, env: { WINDOW: 'A' } });
    eq([moved, heard, c.antigravity && c.antigravity.channels()[0].program], [['antigravity'], 1, '/home/u/.local/bin/agy'],
      'a later configure with other channels reaches the engine, which starts agy again with them');
  }

  /* ── Its source id in the host's modules, its state file and its checks ── */
  {
    const api = H('module-api.js');
    eq([api.sourceIdOf('antigravity'), api.engineOfSource('antigravity')], ['antigravity', 'antigravity'], "an Antigravity conversation's source id is 'antigravity', and that source's engine is Antigravity");
    const rec = { key: `antigravity:${AG}`, id: AG, engine: 'antigravity', conv: { status: 'idle', title: 'Fix the failing test', cwd: '/work' }, clients: new Set(), ring: { all: () => [] } };
    const { api: modules } = api.createModuleApi({ records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', send: () => Promise.resolve(),
      actions: { run: async () => ({ outcome: 'noWindow' }) }, runsUnasked: () => false, log: () => {} });
    const row = modules.sessions().find((r) => r.sessionId === AG);
    eq(row ? [row.key, row.sourceId, row.engine, row.label, row.title] : null, [`antigravity:${AG}`, 'antigravity', 'antigravity', 'Antigravity', 'Fix the failing test'],
      "the host's modules list an Antigravity conversation the host has open, under its own source and label");

    const alive = H('alive.js');
    const conversations = { [`antigravity:${AG}`]: { id: AG, engine: 'antigravity', state: 'working', title: 'Fix the failing test', cwd: '/work', attached: 1, lastActiveAt: 5 } };
    const a = alive.createAlive({ instancesDir: 'unused', readStates: () => [{ pid: process.pid, conversations }], alive: () => true });
    eq([alive.sourceIdOf('antigravity'), a.has('antigravity', AG), a.has('codex', AG), a.engineOf(AG), a.list().map((r) => [r.sourceId, r.engine, r.state])],
      ['antigravity', true, false, 'antigravity', [['antigravity', 'antigravity', 'working']]],
      "the host's state file names an Antigravity conversation it has open, under its own source alone");

    const { createChecks } = H('checks.js');
    const checks = createChecks({ onEvent: () => ({ dispose() {} }), conversations: () => [], sourceIdOf: api.sourceIdOf, engineOfSource: api.engineOfSource,
      record: () => null, deliver: async () => ({ outcome: 'notReceived', reason: '' }) }, { engines: ['opencode', 'antigravity'], codexHome: () => tmp('agy-codex-home') });
    const source = checks.registry.get('antigravity');
    eq(source ? [source.id, source.label] : null, ['antigravity', 'Antigravity'], "the host's checks give the Antigravity source");
    eq(checks.registry.list().map((x) => x.id).includes('antigravity'), true, 'and list it with the others');
    eq([source && source.features, checks.registry.get(require(path.join(root, 'src', 'source-ids.js')).opencodeId()).features], [['messages'], ['messages', 'supervise']],
      'with messages alone while Antigravity holds no work plan plugin to make a supervisor\'s requests, as in a window; OpenCode keeps both');
    checks.dispose();
  }

  /* ── A copy of the host's files loads the engine ── */
  if (process.platform === 'win32') note('the stand-in agy runs as a shell script, on Linux and macOS here');
  else {
    const { install, COPIED } = H('install.js');
    eq(COPIED.includes('chat/src/antigravity'), true, "the host's copy has the Antigravity engine's folder");
    const base = tmp('agy-copy');
    const { dir } = install({ root, hostDir: path.join(base, 'host'), version: 't' });
    const { exe } = standIn(base);
    const code = [
      "const path = require('path');",
      'const [dir, exe, home] = process.argv.slice(1);',
      "const { createContexts } = require(path.join(dir, 'src', 'agent-host', 'context.js'));",
      "const { dirs } = require(path.join(dir, 'src', 'agent-host', 'dirs.js'));",
      "const { createBackend } = require(path.join(dir, 'src', 'engines', 'index.js'));",
      'const lines = [];',
      'const contexts = createContexts({ log: (l) => lines.push(l), d: dirs(home) });',
      "contexts.update({ engines: { antigravity: { channels: [{ name: 'Antigravity', program: exe, env: { FAKE_AGY_SESSIONS: '2' } }], storageDir: '' } }, env: process.env });",
      'const b = createBackend({ engines: contexts.contexts(), log: (l) => lines.push(l) });',
      '(async () => {',
      '  let rows = [];',
      '  try { rows = await b.listSessions({}); } catch (e) { lines.push(String((e && e.message) || e)); }',
      '  process.stdout.write(JSON.stringify({ engines: b.engines().map((x) => x.id), rows: rows.map((r) => r.engine), lines }));',
      '  await b.dispose();',
      '  process.exit(0);',
      '})();',
    ].join('\n');
    const r = cp.spawnSync(process.execPath, ['-e', code, dir, exe, path.join(base, 'home')], { cwd: base, encoding: 'utf8', timeout: 60000 });
    let got = null;
    try { got = JSON.parse(r.stdout); } catch (_) { got = { engines: [], rows: [], lines: [String(r.stdout || ''), String(r.stderr || '')] }; }
    eq([got.engines, got.rows], [['antigravity'], ['antigravity', 'antigravity']], `the copy loads the Antigravity engine, which lists agy's conversations (${got.lines.join(' | ').slice(0, 300)})`);
  }

  /* ── The window's view of the host's Antigravity engine ── */
  {
    eq(remote.HOST_ENGINES.includes('antigravity'), true, 'Antigravity runs in the conversation host');
    const w = remote.createBackend({ dirs: dirs(tmp('agy-view')), version: 't', start: () => {}, connectMs: 50, reconnectMs: 600000,
      engines: { opencode: { channels: () => [], storageDir: '' }, antigravity: { channels: () => [], storageDir: '' } } });
    try {
      const ag = w.engine('antigravity');
      const oc = w.engine('opencode');
      const OPENCODE_ONLY = ['bedrockStatus', 'detect', 'mcpList', 'savedData', 'dataPaths', 'credentials', 'sessionStore', 'info', 'restart'];
      eq(!!ag && typeof ag.connect === 'function', true, "the window's Antigravity engine is a view of the host's");
      eq(ag ? OPENCODE_ONLY.filter((n) => typeof ag[n] === 'function') : null, [], 'which has none of the calls only OpenCode answers');
      eq(oc ? OPENCODE_ONLY.filter((n) => typeof oc[n] === 'function') : null, OPENCODE_ONLY, "OpenCode's view keeps them");
      eq(ag ? ['renameSession', 'forkSession', 'userMessages', 'keepSupervisorChoice'].filter((n) => typeof ag[n] === 'function') : null,
        ['renameSession', 'forkSession', 'userMessages', 'keepSupervisorChoice'], "and the calls that go by a conversation's engine stay on Antigravity's view");
    } finally { await w.dispose(); }
  }

  /* ── Show Status through the host: the window's view of the engine gives agy's own lines ── */
  if (process.platform === 'win32') note('the stand-in agy runs as a shell script, on Linux and macOS here');
  else {
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const { createContexts } = H('context.js');
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const engineStatus = require(path.join(root, 'src', 'engine-status.js'));
    const base = tmp('agy-status');
    const d = dirs(base);
    const hostLines = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLines.push(l) });
    const contexts = createContexts({ log: (l) => hostLines.push(l), spawn: runners.spawn, d });
    let router = null;
    const host = createHost({ d, version: 't', log: (l) => hostLines.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => { router = createRouter({ engines: contexts.contexts(), log: (l) => hostLines.push(l) }); return router; },
      onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    eq(await host.listen(), { listening: true }, 'a host with the Antigravity engine listens');
    const { exe } = standIn(base);
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 5000,
      engines: { antigravity: { channels: () => [{ name: 'Status', program: exe }], storageDir: base } } });
    /* Show Status's part as the chat pages hand it over with the setting on (chat/src/host/backend.js statusEngine). */
    const part = { engine: (id) => (id === 'antigravity' ? w.engine(id) : null), started: () => true };
    const agyLines = async () => (await engineStatus.engineLines(part, { waitMs: 10000 })).filter((l) => l.startsWith('Antigravity'));
    try {
      eq(await w.engine('antigravity').connect(), true, 'the window reaches the host');
      eq(await agyLines(), [`Antigravity program: ${exe}, version 1.5.32`, 'Antigravity agy acp: not running in this window'],
        "Show Status gives the program the host's engine runs and that no agy runs yet, from the window's view of that engine");
      /* Account & usage through the host: the window's view asks the host's engine, which reads `agy usage --json`
         and tells the window once it has, so that the view asks again. */
      const view = w.engine('antigravity');
      let heard = 0;
      const sub = view.onDidChangeAccountInfo(() => { heard += 1; });
      const first = view.accountInfo('');
      const usage = await until(() => { const p = view.accountInfo(''); return p && Array.isArray(p.bars) && p.bars.length ? p : null; }, 20000, 50);
      sub.dispose();
      eq([first, usage && usage.bars.map((b) => [b.label, b.percent, b.level, b.resetsAt > Date.now()]), heard > 0], [null, [['Weekly Limit Remaining', 100, 'normal', true]], true],
        "Account & usage through the host: nothing at first, then the window's view of the engine has the quota agy usage --json reports, and was told of it");
      const c = await w.createSession(base, { engine: 'antigravity' });
      await c.history();
      const info = router && router.engine('antigravity') ? router.engine('antigravity').info() : null;
      eq([!!info, await agyLines()], [true, [`Antigravity program: ${exe}, version 1.5.32`, `Antigravity agy acp: running as process ${info && info.pid}, channel Status`]],
        'once a conversation started agy in the host, Show Status names its process and channel');
      c.dispose();
    } finally {
      await w.dispose();
      await host.close({});
    }
  }

  /* ── Real hosts on a stand-in agy: killed, restarted, and agy taken on each time ── */
  if (process.platform === 'win32') { note('the real hosts run on Linux and macOS here'); return; }
  const rb = tmp('agy-real');
  const rd = dirs(path.join(rb, 'agent-tower'));
  const chatHome = path.join(rb, 'chat');
  fs.mkdirSync(chatHome, { recursive: true });
  const agentLog = path.join(rb, 'agent.log');
  const { exe, mark } = standIn(rb);
  const env = { ...process.env };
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
    .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-agy.js acp') && m[2].includes(mark)).map((m) => Number(m[1]));
  const parentOf = (pid) => Number(String(cp.spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).stdout || '').trim()) || 0;
  const told = () => { try { return readJsonLines(agentLog); } catch (_) { return []; } };
  const hostLog = () => { try { return fs.readFileSync(path.join(rd.run, 'host.log'), 'utf8'); } catch (_) { return ''; } };
  const resets = [];
  const w = remote.createBackend({ dirs: rd, version: 't', build: '', start: spawnHost, reconnectMs: 100, connectMs: 15000, env,
    engines: { antigravity: { channels: () => [{ name: 'Antigravity', program: exe, env: { FAKE_AGY_LOG: agentLog } }], storageDir: chatHome } } });
  let seen = [];
  /* Each read again, with where the window's events stood then: what comes after follows it. */
  w.onDidReset((e) => resets.push({ ...e, at: seen.length }));
  const nowOf = (r) => [...r.events, ...seen.slice(r.at)];
  const textOfLastTurn = (evs) => evs.slice(evs.map((e) => e.type).lastIndexOf('turnStart')).filter((e) => e.type === 'text').map((e) => e.delta);
  const before = agents();
  try {
    const c = await w.createSession(chatHome, {});
    await c.history();
    c.on((ev) => seen.push(ev));
    const listed = await remote.askHost('conversations', { d: rd });
    eq((listed || []).map((x) => [x.key, x.engine]), [[`antigravity:${c.id}`, 'antigravity']], 'the conversation runs in the host, as an Antigravity one');

    /* A turn waits on a permission request; its host is killed. */
    const asked = c.send('permission to run');
    const perm = await until(() => seen.find((e) => e.type === 'permission'));
    if (perm) ok(`the turn waits on permission ${perm.requestId}`); else bad('no permission request came');
    const program = agents().filter((x) => !before.includes(x));
    eq([program.length, program.length === 1 && parentOf(program[0]) !== process.pid], [1, true], 'one stand-in agy runs, in a runner');
    const h1 = await until(holder);
    if (!h1) throw new Error('no host of this run holds the lock');
    process.kill(h1, 'SIGKILL');
    await until(() => !alive(h1));
    const redrawn = await until(() => resets.find((r) => r.id === c.id));
    eq(!!redrawn && started.length >= 2, true, 'a second host starts and the window reads the conversation again');
    const again = redrawn ? await until(() => nowOf(redrawn).find((e) => e.type === 'permission')) : null;
    if (again) await until(() => c.status === 'waiting');
    eq([again && again.requestId, redrawn && !nowOf(redrawn).some((e) => e.type === 'permissionSettled'), c.status], [perm && perm.requestId, true, 'waiting'],
      'the request is open again with its id: the turn was told again from its start');
    eq(/antigravity took on 1 conversation\(s\) and 1 program\(s\)/.test(hostLog()), true, 'the second host took agy and the conversation on');
    eq(c.respondPermission(perm.requestId, 'allowOnce'), true, 'and the window answers it there');
    await until(() => seen.some((e) => e.type === 'turnEnd'));
    await asked;
    eq(textOfLastTurn(nowOf(redrawn)), ['allowed'], 'agy gets the answer and the turn ends allowed');
    eq(told().filter((m) => m.result && m.result.outcome).length, 1, 'agy was answered once');
    eq(agents().filter((x) => !before.includes(x)), program, 'the same agy ran on, taken on by the second host');

    /* The restart command while a turn runs: the turn goes on, and a message sent after it joins that turn. */
    resets.length = 0;
    seen = [];
    const steering = c.send('steer this');
    await until(() => seen.some((e) => e.type === 'text' && e.delta === 'working.'));
    const asks = [];
    const h2 = await until(() => { const x = holder(); return x && x !== h1 ? x : 0; });
    if (!h2) throw new Error('no second host of this run holds the lock');
    const restarted = await background.restartBackground({ confirm: async (m) => { asks.push(m); return true; }, tell: () => {}, askHost: (method, params) => remote.askHost(method, { d: rd, params }) });
    eq([restarted, asks.length], [true, 0], 'restarting while agy works asks nothing: agy stays');
    await until(() => !alive(h2));
    const redrawn2 = await until(() => resets.find((r) => r.id === c.id));
    eq(!!redrawn2, true, 'a third host starts and the window reads the conversation again');
    const joined = c.send('and this');
    await until(() => seen.some((e) => e.type === 'turnEnd'));
    await steering;
    await joined;
    const all2 = redrawn2 ? nowOf(redrawn2) : seen;
    eq(textOfLastTurn(all2), ['working.', 'noted: and this'], 'the turn that ran through the restart takes the message sent after it, and ends');
    eq(told().filter((m) => m.method === 'session/prompt' && m.params && m.params.prompt && m.params.prompt[0] && m.params.prompt[0].text === 'and this').length, 1,
      'that message reached agy once');
    eq(agents().filter((x) => !before.includes(x)), program, 'still the same agy');
  } catch (e) {
    ok(`(the real hosts check stopped: ${(e && e.stack) || e})`);
    eq(true, false, 'the real hosts check ran to its end');
  }
  await remote.askHost('stop', { d: rd }).catch(() => null);
  await w.dispose();
  await until(() => started.every((pid) => !alive(pid)) && !agents().filter((x) => !before.includes(x)).length);
  eq([started.filter(alive), agents().filter((x) => !before.includes(x))], [[], []], 'after Stop no host and no stand-in agy is left');
  ok(`host log: ${hostLog().split('\n').filter((l) => /took on|stopped|handing|restart|leave|suspend|could not|antigravity/i.test(l)).map((l) => l.replace(/^\S+ /, '')).join(' | ').slice(0, 2500)}`);
};
