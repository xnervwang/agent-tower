// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A lead hears of a `claude --bg` session or a `claude -p` worker its conversation started that ended without
 * finishing: the conversation host follows them in the conversations' events
 * (src/supervisors/turn-ends.js) and gives them to the notices as the row's `endedWork`; one the conversation stopped
 * itself (`claude stop <id>`, or a loop over the ids, `for j in …; do "$CC" rm $j; done`), one that finished and one
 * already ended when first heard of are not told. A worker ended without finishing when its transcript does not end on
 * a reply without a tool call, which the engine says in the worker's end (src/engines/claude/left-running.js
 * `finished`). The lead is told of it, in the line that says the conversation's background work ended and no turn
 * ran since, only once UNWOKEN_GRACE_MS has passed with no turn of the conversation's own: one that ran a turn while its
 * background work was counted running, as for the engine's own notice of that work, is told neither. The window cases
 * shorten the grace with the window tests' AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS.
 *
 * While the conversation host does not carry the supervisors out, the window that shows the lead tells it: of a
 * conversation the host runs, from the host's state file (src/agent-host/host.js, alive.js); of one this window's chat
 * pages run, from their events (src/views.js); of one another window's chat pages run, from that window's attention
 * file (src/attention.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');
const { withScansHere } = require('../lib/scan-here');

const M = '64000000-0000-4000-8000-0000000000f1', SUP = '64000000-0000-4000-8000-0000000000f2';

const checks = async ({ eq, tmp, root, wait }) => {
  const { createTurnEnds } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  /* The sessions as the events give them. */
  const listeners = new Set();
  const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => 5000 });
  const emit = (ev) => { for (const fn of listeners) fn({ key: 'k1', ev }); };
  const bgEv = (id, status, outcome, title) => Object.assign({ type: 'background', kind: 'session', id, title, status }, outcome ? { outcome } : {});
  const annotated = () => ends.annotate([{ sourceId: 's', sessionId: 'x' }], () => 'k1')[0].endedWork;
  emit(bgEv('8ad5c2bf', 'running', '', 'sleep-900'));
  emit(bgEv('8ad5c2bf', 'done', 'stopped', 'sleep-900'));
  eq(annotated(), [{ key: 'job:8ad5c2bf', running: false, why: 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped' }],
    'a session another program stopped is a session that ended without finishing');
  emit({ type: 'toolCall', name: 'Bash', input: { command: 'claude stop 6bc98583' } });
  emit(bgEv('6bc98583', 'running', '', 'own'));
  emit(bgEv('6bc98583', 'done', 'stopped', 'own'));
  emit({ type: 'toolCall', name: 'PowerShell', input: { command: "& 'C:\\Users\\u\\.local\\bin\\claude.exe' stop 7cd98583" } });
  emit(bgEv('7cd98583', 'running', '', 'own from PowerShell'));
  emit(bgEv('7cd98583', 'done', 'stopped', 'own from PowerShell'));
  emit(bgEv('1a2b3c4d', 'running', '', 'fine'));
  emit(bgEv('1a2b3c4d', 'done', 'done', 'fine'));
  emit(bgEv('0f0f0f0f', 'done', 'failed', 'replayed'));
  emit(bgEv('9e9e9e9e', 'running', '', ''));
  emit(bgEv('9e9e9e9e', 'done', 'died', ''));
  eq(annotated().map((w) => w.why), ['background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped',
    'background session (9e9e9e9e) ended without finishing: its process is gone'],
  'not one it stopped itself, one that finished or one already ended when first heard of; one whose process went is');
  ends.dispose();

  /* The notices a lead gets of it. */
  let clock = 1.8e12;
  const dir = tmp('sup-bg-ended');
  const sent = [];
  const row = { key: M, title: 'Night build', activity: 'working', running: true, open: true, lastActiveAt: clock, endedAt: 0 };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
  const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: clock - 1000 }),
    send: async (k, text) => { sent.push([k, text]); return true; } });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const told = () => sent.filter(([k]) => k === SUP).map(([, t]) => t).join('\n');
  table.setManaged(SUP, [M], { [M]: 'Night build' }, { dir, title: 'Lead', now: clock });
  await step(0);
  await step(3000);
  /* Its turn ends with a --bg session left running. */
  row.activity = 'background'; row.endedAt = clock + 1000;
  await step(3000); await step(3000); await step(61000);
  /* The session is stopped by another program; the engine tells the conversation, which runs a short turn the passes
     do not see, and then it is idle. */
  row.endedWork = [{ key: 'job:8ad5c2bf', running: false, why: 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped' }];
  row.endedAt = clock + 1500;
  await step(3000);
  row.activity = 'stopped';
  await step(3000); await step(3000); await step(61000); await step(6 * 61000);
  eq([/8ad5c2bf/.test(told()), /has not seen how that work ended/.test(told())], [false, false],
    'a conversation that ran a turn after its session ended without finishing: the lead is told neither of the session nor that no turn ran');

  /* Without a turn meanwhile it is told the work's end went unseen, naming the job that ended without finishing. */
  row.activity = 'background'; row.endedAt = clock + 1000;
  await step(3000); await step(3000); await step(61000);
  row.endedWork = row.endedWork.concat({ key: 'job:9be6d3c0', running: false, why: 'background session "lint" (9be6d3c0) ended without finishing: its state is failed' });
  row.activity = 'stopped';
  await step(3000); await step(3000); await step(61000);
  eq(/has not seen how that work ended/.test(told()), false, 'one that ran no turn after its background work ended is not told within the grace');
  await step(5 * 61000);
  eq([(told().match(/has not seen how that work ended\. Of that work, its background session "lint" \(9be6d3c0\) ended without finishing: its state is failed\./g) || []).length,
    /8ad5c2bf/.test(told())], [1, false], 'and is told so once the grace has passed, in one line that names the job that ended without finishing');

  /* ── A `claude -p` worker, and a loop that stops sessions ── */
  const WK = '5b5b5b5b-1111-4222-8333-444455556666', WK2 = '6c6c6c6c-1111-4222-8333-444455556666', WK3 = '7d7d7d7d-1111-4222-8333-444455556666';
  {
    const ends2 = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => 5000 });
    const wkEv = (sid, status, extra) => Object.assign({ type: 'background', kind: 'worker', id: `worker:${sid}`, title: 'w', sessionId: sid, status }, extra || {});
    emit(wkEv(WK, 'running', { state: 'busy' }));
    emit(wkEv(WK, 'done', { outcome: 'ended', finished: false }));
    emit(wkEv(WK2, 'running', { state: 'busy' }));
    emit(wkEv(WK2, 'done', { outcome: 'ended', finished: true }));
    emit(wkEv(WK3, 'running', { state: 'busy' }));
    emit(wkEv(WK3, 'done', { outcome: 'ended' }));
    emit(wkEv('8e8e8e8e-1111-4222-8333-444455556666', 'done', { outcome: 'ended', finished: false }));
    const work = () => ends2.annotate([{}], () => 'k1')[0].endedWork || [];
    eq(work(), [{ key: `worker:${WK}`, running: false, why: '`claude -p` worker (5b5b5b5b) ended in the middle of a turn' }],
      'a worker seen running that ended in the middle of a turn ended without finishing; not one that finished, '
      + 'one whose end does not say, or one already ended when first heard of');
    emit({ type: 'toolCall', name: 'Bash', input: { command: 'CC=claude\nfor j in 2a2a2a2a 3b3b3b3b; do "$CC" rm $j; done\nfor id in 4c4c4c4c; do "$CC" stop "${id}"; done' } });
    emit({ type: 'toolCall', name: 'Bash', input: { command: 'for j in 5d5d5d5d; do echo $j; done' } });
    for (const id of ['2a2a2a2a', '3b3b3b3b', '4c4c4c4c', '5d5d5d5d']) { emit(bgEv(id, 'running', '', id)); emit(bgEv(id, 'done', 'stopped', id)); }
    eq(work().map((w) => w.key), [`worker:${WK}`, 'job:5d5d5d5d'],
      'sessions the conversation stopped or removed itself in a loop over their ids are not told; one a loop only names is');
    ends2.dispose();
  }

  /* ── The engine's end of a worker says whether it finished ── */
  {
    const L = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
    const dir = tmp('worker-ends');
    const S = '0a0a0a0a-1111-4222-8333-444455556666';
    const line = (type, content) => JSON.stringify({ type, isSidechain: false, message: { role: type, content } });
    const files = {
      [WK]: [line('user', 'Run the suite.'), line('assistant', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'make test' } }])],
      [WK2]: [line('user', 'Run the suite.'), line('assistant', [{ type: 'text', text: 'All 40 pass.' }]),
        JSON.stringify({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'tool_use', id: 't2', name: 'Read', input: {} }] } })],
    };
    for (const [id, lines] of Object.entries(files)) fs.writeFileSync(path.join(dir, `${id}.jsonl`), lines.join('\n') + '\n');
    let workers = [WK, WK2, WK3].map((id, i) => ({ id, launcher: S, pid: 4000000 + i, name: `w${i}`, command: `claude -p go --session-id ${id}`, start: 1, startedAt: 1000, status: 'busy', procStart: 1 }));
    const t = L.createTracker({ sessionId: S, home: dir, platform: 'linux', proc: tmp('no-proc'), transcript: (id) => path.join(dir, `${id}.jsonl`),
      scan: () => Promise.resolve({ jobs: [], workers }) });
    const scan = async () => { t.kick(0); t.check(); await t.settled(); return t.check(); };
    eq((await scan()).map((e) => [e.sessionId, e.status, 'finished' in e]), [[WK, 'running', false], [WK2, 'running', false], [WK3, 'running', false]], 'the workers run');
    workers = [];
    eq((await scan()).map((e) => [e.sessionId, e.status, e.finished]), [[WK, 'done', false], [WK2, 'done', true], [WK3, 'done', undefined]],
      'a worker\'s end says it did not finish when its last message is a tool call, that it did when it is a reply, a subagent\'s left aside, and nothing without a transcript');
  }

  /* ── The conversation host's state file ── */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
    const base = tmp('host-ended');
    const d = dirs(base);
    const fake = createFakeEngine();
    let api = null;
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, runsUnasked: () => false,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { api = a; return { dispose() {} }; }] });
    eq(await host.listen(), { listening: true }, 'the host listens');
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    await w.listSessions();
    await w.dispose();
    await until(() => api.windows() === 0);
    const rowOf = (id) => {
      try {
        const file = fs.readdirSync(d.instances).map((n) => path.join(d.instances, n, 'state.json')).find((f) => fs.existsSync(f));
        return JSON.parse(fs.readFileSync(file, 'utf8')).conversations[`opencode:${id}`] || null;
      } catch (_) { return null; }
    };
    try {
      const A = (await api.create(base, {})).id;
      await api.send(`opencode:${A}`, 'first');
      await until(() => { const r = rowOf(A); return r && r.state === 'stopped'; });
      fake.emitTo(A, { type: 'background', kind: 'session', id: '8ad5c2bf', title: 'sleep-900', status: 'running', at: Date.now() });
      fake.emitTo(A, { type: 'background', kind: 'session', id: '8ad5c2bf', title: 'sleep-900', status: 'done', outcome: 'stopped', at: Date.now() });
      const row = await until(() => { const r = rowOf(A); return r && Array.isArray(r.endedWork) ? r : null; }, 3000);
      eq(row && row.endedWork, [{ key: 'job:8ad5c2bf', running: false, why: 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped' }],
        'the host\'s state file gives the background work a conversation started that ended without finishing');
      const { createAlive } = H('alive.js');
      const listed = createAlive({ instancesDir: d.instances }).list().find((r) => r.sessionId === A);
      eq(listed && listed.endedWork && listed.endedWork.map((x) => x.key), ['job:8ad5c2bf'], 'and a window reads it there');
    } finally { await host.close({}); }
  }

  /* ── A window that carries the supervisors out ── */
  const LEAD = 'Sup0064', MAN = 'Conv0064', LK = `codex:${LEAD}`, MK = `codex:${MAN}`;
  const conv = (sessionId, over = {}) => Object.assign({ sessionId, title: sessionId, cwd: '/w', state: 'idle', activity: 'stopped', unseen: false,
    running: true, lastActiveAt: 4321, lastReplyAt: 4321 }, over);
  const inWindow = async (body) => {
    const env = { AGENT_TOWER_CHAT_TEST_CONTROL: process.env.AGENT_TOWER_CHAT_TEST_CONTROL, AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS: process.env.AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS };
    process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1'; process.env.AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS = '0';
    try { return await inWindowWith(body); } finally {
      for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
  };
  const inWindowWith = async (body) => {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const changed = new fake.EventEmitter();
    const delivered = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(LEAD, { title: 'Lead' }), conv(MAN, { title: 'Night build' })], onDidChangeConversations: changed.event,
      shows: () => true, canDeliver: () => true, madeRequest: () => true,
      deliverAnswer: async (id, text) => { delivered.push([id, text]); return { outcome: 'submitted' }; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const until = async (fn, tries = 250) => { for (let i = 0; i < tries && !(await fn()); i++) await wait(20); return fn(); };
    try {
      const svcOf = () => views && views._parts.supervisors() && views._parts.supervisors().service();
      await until(() => svcOf() && svcOf().sessions().length === 2);
      const svc = svcOf();
      require(path.join(root, 'src', 'supervisors', 'table.js')).setManaged(LK, [MK], { [MK]: 'Night build' }, { dir: svc.dir, title: 'Lead', now: Date.now() });
      await svc.pass();
      const rowOf = () => { svc.refresh(); return svc.sessions().find((c) => c.key === MK) || {}; };
      const heard = () => delivered.filter(([to]) => to === LEAD).map(([, t]) => t).join('\n');
      return await body({ b, svc, rowOf, heard, until, changed, views: views });
    } finally {
      listen.dispose();
      b.close();
    }
  };
  const STOPPED = 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped';
  /* Of a conversation this window's chat pages run, from their events. */
  await inWindow(async ({ b, svc, rowOf, heard, until, changed }) => {
    const windowEvents = require(path.join(root, 'src', 'supervisors', 'window-events.js'));
    const send = (ev) => windowEvents.emit({ key: MK, ev });
    send({ type: 'toolCall', name: 'Bash', input: { command: 'for j in 2a2a2a2a; do "$CC" rm $j; done' } });
    for (const id of ['8ad5c2bf', '2a2a2a2a']) {
      send({ type: 'background', kind: 'session', id, title: id === '8ad5c2bf' ? 'sleep-900' : 'own', status: 'running', at: Date.now() });
      send({ type: 'background', kind: 'session', id, title: id === '8ad5c2bf' ? 'sleep-900' : 'own', status: 'done', outcome: 'stopped', at: Date.now() });
    }
    send({ type: 'background', kind: 'worker', id: `worker:${WK}`, sessionId: WK, title: 'w', status: 'running', at: Date.now() });
    send({ type: 'background', kind: 'worker', id: `worker:${WK}`, sessionId: WK, title: 'w', status: 'done', outcome: 'ended', finished: false, at: Date.now() });
    eq((rowOf().endedWork || []).map((w) => w.why), [STOPPED, '`claude -p` worker (5b5b5b5b) ended in the middle of a turn'],
      'a window\'s session table has the background work its chat pages\' conversation started that ended without finishing, not what it stopped itself in a loop');
    await until(async () => { await svc.pass(); return /ended in the middle of a turn/.test(heard()); }, 100);
    eq([(heard().match(/its background session "sleep-900" \(8ad5c2bf\) ended without finishing: its state is stopped[.;]/g) || []).length,
      (heard().match(/its `claude -p` worker \(5b5b5b5b\) ended in the middle of a turn[.;]/g) || []).length, /\(2a2a2a2a\)/.test(heard())], [1, 1, false],
    'and the window tells the lead of each once');
    /* The window's report carries it for the other windows. */
    changed.fire();
    const attention = require(path.join(root, 'src', 'attention.js'));
    const reported = await until(() => { const it = attention.readAll(path.join(b.home, attention.ATTENTION_DIR), Date.now()).merged.get(attention.keyOf('codex', MAN)); return it && it.endedWork.length === 2 ? it : null; });
    eq(reported && reported.endedWork.map((w) => w.key), ['job:8ad5c2bf', `worker:${WK}`], 'and the window\'s attention file carries it for the other windows');
  });
  /* Of a conversation another window's chat pages run, from that window's attention file. */
  await inWindow(async ({ b, svc, rowOf, heard, until }) => {
    const attention = require(path.join(root, 'src', 'attention.js'));
    const items = attention.itemsOf([{ sourceId: 'codex', label: 'Codex', conversations: [conv(MAN, { title: 'Night build',
      endedWork: [{ key: 'job:8ad5c2bf', running: false, why: STOPPED }] })] }], () => true);
    fs.writeFileSync(path.join(b.home, attention.ATTENTION_DIR, 'w9-0000000c.json'), JSON.stringify({ format: attention.FORMAT, at: Date.now(), items }));
    eq((rowOf().endedWork || []).map((w) => w.why), [STOPPED], 'a window\'s session table has what another window\'s chat pages heard of');
    await until(async () => { await svc.pass(); return /8ad5c2bf/.test(heard()); }, 100);
    eq((heard().match(/its background session "sleep-900" \(8ad5c2bf\) ended without finishing: its state is stopped[.;]/g) || []).length, 1, 'and tells the lead of it');
  });
  /* Of a conversation the host runs, from its state file. */
  {
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const base = tmp('ended-host-home');
    const instances = dirs(base).instances;
    fs.mkdirSync(path.join(instances, 'live'), { recursive: true });
    fs.writeFileSync(path.join(instances, 'live', 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, version: '0', protocol: 1, startedAt: 100, at: 100,
      conversations: { [`codex:${MAN}`]: { engine: 'codex', id: MAN, state: 'stopped', title: 'Night build', cwd: '/w', attached: 0, lastActiveAt: 5,
        endedWork: [{ key: 'job:8ad5c2bf', running: false, why: STOPPED }] } } }));
    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    try {
      await inWindow(async ({ svc, rowOf, heard, until }) => {
        await until(() => (rowOf().endedWork || []).length > 0);
        eq((rowOf().endedWork || []).map((w) => w.why), [STOPPED], 'a window\'s session table has what the conversation host heard of a conversation it runs');
        await until(async () => { await svc.pass(); return /8ad5c2bf/.test(heard()); }, 100);
        eq((heard().match(/its background session "sleep-900" \(8ad5c2bf\) ended without finishing: its state is stopped[.;]/g) || []).length, 1, 'and tells the lead of it');
      });
    } finally { if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was; }
  }
};

module.exports = withScansHere(checks, ['sessions']);
