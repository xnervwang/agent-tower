// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands a Codex conversation's sub-agents run, counted and stopped as background work of the conversation
 * itself (src/engines/codex/subagent-work.js), which the background pill counts ("1 agent · 1 terminal"): each command
 * a sub-agent at any depth runs through unified exec, from its item/started to its item/completed, as a background event
 * of the conversation and a row of backgroundWork(); stopBackground() and stopAllBackground() stop them on the
 * sub-agent's thread; checkBackground() settles what Codex no longer lists and finds what it lists; a conversation
 * opened again finds its sub-agents' commands; the commands its sub-agents left running outside Codex are its
 * detached() too, and stopAllLeftRunning() stops them. Against the stand-in app-server with
 * test/fake-codex/subagent-work.js, and a /proc folder of the check's own.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'subagent-work.js');
  const log = path.join(tmp('codex-subagent-work'), 'requests.jsonl');
  const until = async (test) => { for (let i = 0; i < 300 && !test(); i++) await wait(10); return test(); };
  const within = (p) => Promise.race([p, wait(3000).then(() => null)]);

  const proc = tmp('codex-subagent-work-proc');
  /* The processes in it are made up (test/lib/fake-pids.js): a stop leaves this process, its parent and the app-servers
     alone, so a made-up process with the id of one of those would not be stopped. */
  const FP = fakePid;
  fs.writeFileSync(path.join(proc, 'stat'), 'cpu 0 0 0\nbtime 1797000000\n');
  const put = (pid, { comm, ppid = 1, start = 100, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const killed = [];
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, proc, codexSettings: () => ({ detachedEndNotices: false }),
    timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} },
    kill: (pid, sig) => { killed.push(`${pid}:${sig}`); if (sig === 'SIGTERM') drop(Math.abs(pid)); }, wait: async () => {},
  });
  const open = async (text = 'agent work: spawn') => {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const sent = conv.send(text);
    await until(() => events.some((e) => e.type === 'subagent' && e.childId));
    const child = events.find((e) => e.type === 'subagent' && e.childId).childId;
    if (text === 'agent work: spawn') await within(sent);
    return { conv, events, child, sent };
  };
  const bg = (events, id) => events.filter((e) => e.type === 'background' && e.id === id).map((e) => e.status);
  const key = (thread, item) => `subagent:${thread}:${item}`;
  const ask = (conv, method, params) => conv._server.request(method, { parent: conv.id, ...params });
  const settle = async (conv) => { await conv._server.request('thread/read', { threadId: conv.id }).catch(() => null); await wait(80); };
  try {
    /* ── a sub-agent's command, from its start to its end ── */
    const one = await open();
    await ask(one.conv, 'test/workCommand', { item: 'k0', command: 'echo classic', source: 'agent' });
    await ask(one.conv, 'test/workCommand', { item: 'k1', command: 'sleep 62', processId: 'p1' });
    await until(() => bg(one.events, key(one.child, 'k1')).length > 0);
    await settle(one.conv);
    const ev = one.events.find((e) => e.type === 'background' && e.id === key(one.child, 'k1')) || {};
    eq([ev.kind, ev.title, ev.status, ev.subagent, bg(one.events, key(one.child, 'k0')), one.conv.backgroundWork()],
      ['shell', 'sleep 62', 'running', { childId: one.child, title: 'Cx sleeper' }, [],
        [{ id: key(one.child, 'k1'), command: 'sleep 62', cwd: '/w', processId: 'p1', startedMs: 1797000400000, threadId: one.child, subagent: 'Cx sleeper' }]],
      'a command the sub-agent runs through unified exec is background work of the conversation that started the sub-agent, named for the sub-agent, as the pill counts it; one of another source is not');
    await ask(one.conv, 'test/workEnd', { item: 'k1' });
    await until(() => bg(one.events, key(one.child, 'k1')).includes('done'));
    eq([bg(one.events, key(one.child, 'k1')), one.conv.backgroundWork()], [['running', 'done'], []], 'its end, item/completed in the sub-agent\'s thread, ends it');

    /* ── another conversation's sub-agent ── */
    const other = await open();
    await ask(other.conv, 'test/workCommand', { item: 'x1', command: 'sleep 70', processId: 'px' });
    await until(() => bg(other.events, key(other.child, 'x1')).length > 0);
    await settle(one.conv);
    eq([bg(other.events, key(other.child, 'x1')), one.events.filter((e) => e.type === 'background' && e.id === key(other.child, 'x1')).length, one.conv.backgroundWork().length],
      [['running'], 0, 0], 'a command of another conversation\'s sub-agent counts for that conversation only');

    /* ── one stopped ── */
    await ask(one.conv, 'test/workCommand', { item: 'k2', command: 'sleep 63', processId: 'p2' });
    await ask(one.conv, 'test/workCommand', { item: 'k2b', command: 'sleep 64' });
    await until(() => one.conv.backgroundWork().length === 2);
    const stopped = await one.conv.stopBackground(key(one.child, 'k2'));
    await until(() => bg(one.events, key(one.child, 'k2')).includes('done'));
    const nameless = await one.conv.stopBackground(key(one.child, 'k2b'));
    const terminates = (await one.conv._server.request('test/workLog', {})).requests.filter((r) => r[0] === 'thread/backgroundTerminals/terminate');
    eq([stopped, bg(one.events, key(one.child, 'k2')), terminates, nameless],
      [{ ok: true, said: '' }, ['running', 'done'], [['thread/backgroundTerminals/terminate', one.child, 'p2']],
        { ok: false, said: 'Codex named no process for this command, so it cannot be stopped from here.' }],
      'stopBackground() of a sub-agent\'s command stops it with thread/backgroundTerminals/terminate on the sub-agent\'s thread; one Codex named no process for is said to be out of reach');
    await ask(one.conv, 'test/workEnd', { item: 'k2b' });
    await until(() => one.conv.backgroundWork().length === 0);

    /* ── all at once, a sub-agent's own sub-agent's too ── */
    const grand = (await ask(one.conv, 'test/workGrand', {})).id;
    await settle(one.conv);
    await ask(one.conv, 'test/workCommand', { item: 'k3', command: 'sleep 65', processId: 'p3' });
    await ask(one.conv, 'test/workCommand', { grand: true, item: 'g1', command: 'sleep 66', processId: 'p4' });
    await until(() => one.conv.backgroundWork().length === 2);
    const g = one.events.find((e) => e.type === 'background' && e.id === key(grand, 'g1')) || {};
    eq([g.status, g.subagent], ['running', { childId: grand, title: 'Cx helper' }], 'a command of a sub-agent\'s own sub-agent counts too, named for the one that runs it');
    const all = await one.conv.stopAllBackground();
    await until(() => bg(one.events, key(grand, 'g1')).includes('done') && bg(one.events, key(one.child, 'k3')).includes('done'));
    const cleans = (await one.conv._server.request('test/workLog', {})).requests.filter((r) => r[0] === 'thread/backgroundTerminals/clean').map((r) => r[1]);
    eq([all, one.conv.backgroundWork(), [one.conv.id, one.child, grand].every((t) => cleans.includes(t))],
      [{ ok: true, said: '' }, [], true],
      'stopAllBackground(), the page\'s "Stop all background terminals", stops the conversation\'s own commands and each sub-agent\'s, with thread/backgroundTerminals/clean of each thread');

    /* ── what Codex lists, read again ── */
    await ask(one.conv, 'test/workCommand', { item: 'k5', command: 'sleep 67', processId: 'p5' });
    await until(() => one.conv.backgroundWork().length === 1);
    await ask(one.conv, 'test/workEnd', { item: 'k5', quiet: true });
    await ask(one.conv, 'test/workCommand', { item: 'k6', command: 'sleep 68', processId: 'p6', quiet: true });
    await one.conv.checkBackground();
    await until(() => bg(one.events, key(one.child, 'k6')).length > 0);
    eq([bg(one.events, key(one.child, 'k5')), one.conv.backgroundWork().map((w) => [w.id, w.command, w.processId])],
      [['running', 'done'], [[key(one.child, 'k6'), 'sleep 68', 'p6']]],
      'checkBackground() reads what Codex lists for each sub-agent with commands: one whose end never came ends, one this window never heard of starts');
    await ask(one.conv, 'test/workEnd', { item: 'k6' });
    await until(() => one.conv.backgroundWork().length === 0);

    /* ── the sub-agent stopped with its parent's turn ── */
    const held = await open('agent work: hold');
    await ask(held.conv, 'test/workCommand', { item: 'h1', command: 'sleep 61', processId: 'ph' });
    await until(() => held.conv.backgroundWork().length === 1);
    await held.conv.abort();
    await within(held.sent);
    await until(() => bg(held.events, key(held.child, 'h1')).includes('done'));
    eq([bg(held.events, key(held.child, 'h1')), held.conv.backgroundWork()], [['running', 'done'], []],
      'a sub-agent stopped with the turn that started it stops its command, and the conversation\'s count goes with it');

    /* ── a conversation opened again ── */
    const P = '01a2bbbb-0000-7000-8000-000000000001';
    const C = '01a2bbbb-0000-7000-8000-000000000002';
    await one.conv._server.request('test/workSeed', { parent: P, child: C, terms: [{ item: 's1', command: 'sleep 69', processId: 'p9' }] });
    const again = await engine.session(P, { cwd: '/w' });
    const seen = [];
    again.on((e) => seen.push(e));
    await until(() => again.backgroundWork().length === 1);
    eq([again.backgroundWork().map((w) => [w.id, w.command, w.threadId, w.subagent]), bg(seen, key(C, 's1'))],
      [[[key(C, 's1'), 'sleep 69', C, 'Boyle']], ['running']],
      'a conversation opened with turns behind it finds the commands its sub-agents still run, from the sub-agents Codex lists under it');

    /* ── what its sub-agents left running outside Codex ── */
    const id = { CODEX_THREAD_ID: one.conv.id };
    put(FP(40), { comm: 'bash', argv: ['/bin/bash', '-c', 'npm run dev'], env: { CODEX_THREAD_ID: one.child }, start: 400 });
    put(FP(41), { comm: 'bash', argv: ['/bin/bash', 'serve.sh'], env: id, start: 410 });
    put(FP(42), { comm: 'codex', argv: ['/usr/bin/codex', 'exec', 'check it'], env: { CODEX_THREAD_ID: grand }, start: 420 });
    await engine.scanLeftRunning();
    const found = await one.conv.detached();
    eq([found.detached.map((d) => [d.pid, d.threadId || '']).sort(), found.codexExec.map((d) => [d.pid, d.threadId || ''])],
      [[[FP(40), one.child], [FP(41), '']], [[FP(42), grand]]],
      'detached() lists the commands its sub-agents left running outside Codex with its own, each with the sub-agent\'s thread');
    const left = await one.conv.stopAllLeftRunning();
    eq([left, killed.slice().sort(), fs.existsSync(path.join(proc, String(FP(42))))], [{ ok: true, said: '' }, [`-${FP(40)}:SIGTERM`, `-${FP(41)}:SIGTERM`], true],
      'stopAllLeftRunning() stops those as its own, each by its process group; a codex exec a sub-agent started goes on');

    for (const c of [one.conv, other.conv, held.conv, again]) c.dispose();
    if (!fs.existsSync(log)) bad('the stand-in wrote no request log');
  } catch (e) {
    bad(`a Codex sub-agent's commands as its parent's work: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }
};
