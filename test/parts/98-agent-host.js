// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host (src/agent-host/): its event ring, leases and handshake; a host with the fake engine of
 * test/fake-host-engine.js and windows that reach it through remote.js, in temporary folders: a conversation started,
 * answered, left with a permission request open while no window shows it, caught up after its connection drops, closed
 * when idle only once nothing is pending, the host stopped and a second one refused; the runner holding a program; a
 * host that a stand-in extension host starts with launch.js going on after the stand-in server that forked it exits;
 * and a copy installed by install.js started apart from this process with launch.js, driving the chat's fake backend.
 */
const cp = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

module.exports = async ({ ok, bad, eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createRing } = H('ring.js');
  const { settle } = H('wire.js');
  const { dirs, instanceDirs } = H('dirs.js');
  const { createLeases } = H('leases.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* ── The ring ── */
  {
    const r = createRing({ maxBytes: 400, base: [{ type: 'userMessage', text: 'old' }] });
    r.push({ type: 'turnStart', turnId: 't' });
    r.push({ type: 'text', delta: 'ab' });
    r.push({ type: 'text', delta: 'cd' });
    r.push({ type: 'text', delta: 'ef' });
    eq([r.seq, r.length], [4, 2], 'four events, the deltas kept as one entry');
    eq(r.since(2), [{ seq: 4, ev: { type: 'text', delta: 'cdef' } }], 'since() inside a run gives the rest of its text');
    eq(r.all().map((e) => e.type), ['userMessage', 'turnStart', 'text'], 'all() is the history followed by the entries');
    for (let i = 0; i < 20; i++) r.push({ type: 'toolCall', id: `c${i}`, name: 'bash', input: { command: 'x'.repeat(20) } });
    eq([r.since(1), r.all().length], [null, 23], 'past maxBytes the oldest entries move into the history, and since() an older number says to read everything');
  }
  eq([settle({ min: 1, max: 3 }, { min: 2, max: 5 }), settle({ min: 1, max: 1 }, { min: 2, max: 2 })], [3, 0], 'the protocol is the highest in both ranges, or none');

  /* ── Leases ── */
  {
    const dir = tmp('leases');
    const a = createLeases({ dir, self: { instanceId: 'aaaa', pid: process.pid } });
    const b = createLeases({ dir, self: { instanceId: 'bbbb', pid: process.pid } });
    eq((await a.acquire('opencode', 'ses_1')).ok, true, 'a host takes a free lease');
    eq((await a.acquire('opencode', 'ses_1')).ok, true, 'and again, being its holder');
    eq(path.basename(a.fileOf('opencode', 'ses_1')).startsWith('opencode-') && !a.fileOf('opencode', 'ses_1').includes('ses_1'), true, "the lease's file is named after a hash of the id");
    eq([(await b.acquire('opencode', 'ses_1')).ok, b.holder('opencode', 'ses_1').instanceId], [true, 'bbbb'], "another instance's lease is one left over (one host runs at a time) and is taken over");
    a.release('opencode', 'ses_1');
    eq(!!b.holder('opencode', 'ses_1'), true, 'a host that no longer holds a lease does not remove it');
    b.releaseAll();
    eq(b.holder('opencode', 'ses_1'), null, 'releaseAll removes the leases a host holds');
  }

  /* ── A host and its windows ── */
  const base = tmp('host');
  const d = dirs(base);
  let fake = createFakeEngine();
  let exited = 0;
  const logs = [];
  const makeHost = (over = {}) => createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 300, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => { exited++; }, ...over });
  const window = (over = {}) => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } }, ...over });
  let host = makeHost();
  eq(await host.listen(), { listening: true }, 'the host listens on its entry');
  eq(fs.existsSync(d.lock) && fs.existsSync(instanceDirs(d, host.instanceId).secret), true, 'it holds the lock and its instance folder has its secret');
  if (process.platform !== 'win32') eq((fs.statSync(instanceDirs(d, host.instanceId).secret).mode & 0o777).toString(8), '600', 'only the user can read the secret');
  eq(await makeHost().listen(), { listening: false }, 'a second host finds the first answering and does not start');

  /* A connection without the secret is turned away. */
  {
    const answer = await new Promise((resolve) => {
      const s = net.connect(d.socket);
      let buf = '';
      s.setEncoding('utf8');
      s.on('data', (x) => {
        buf += x;
        const lines = buf.split('\n').filter(Boolean).map((l) => JSON.parse(l));
        if (lines.length === 1) s.write(`${JSON.stringify({ id: 0, method: 'hello', params: { proof: 'not it', nonce: 'n', protocols: { min: 1, max: 1 } } })}\n`);
        if (lines.length === 2) { s.destroy(); resolve(lines[1]); }
      });
      s.on('error', () => resolve(null));
    });
    eq(answer && answer.error && answer.error.code, 'denied', 'a hello whose proof is not the HMAC of the challenge is refused');
  }

  const w1 = window();
  const c1 = await w1.createSession(base, {});
  eq([c1.engine, (await c1.history()).length], ['opencode', 0], 'a new conversation through the host, with no history');
  const seen1 = [];
  c1.on((ev) => seen1.push(ev));
  const end = await c1.send('hello');
  await until(() => seen1.some((e) => e.type === 'turnEnd'));
  eq([end && end.type, seen1.map((e) => e.type).join(' ')], ['turnEnd', 'turnStart userMessage title text turnEnd'], "send resolves with the turnEnd, and each event comes once, in order");
  eq([c1.title, c1.status, c1.getModel(), w1.engineOf(c1.id), w1.canRename(c1.id)], ['hello', 'idle', 'fake/model', 'opencode', true], "the conversation's fields, its engine and its engine's abilities are read without asking");
  eq((await w1.listSessions()).map((r) => [r.id, r.engine]), [[c1.id, 'opencode']], 'the list comes through the host with each row\'s engine');

  /* A permission request waits with no window, and a window that comes later answers it. */
  const asked = c1.send('ask');
  await until(() => seen1.some((e) => e.type === 'permission'));
  c1.dispose();
  await wait(100);
  const stateFile = instanceDirs(d, host.instanceId).state;
  const row = await until(() => { try { const s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); const r = s.conversations[`opencode:${c1.id}`]; return r && r.state === 'waiting' && r.attached === 0 ? r : null; } catch (_) { return null; } }, 3000);
  eq(row && row.waitingFor, { kind: 'permission', tool: 'bash' }, "with no window attached, state.json says the conversation waits on the permission request");
  const w2 = window();
  const c2 = await w2.session(c1.id);
  const h2 = await c2.history();
  const permission = h2.find((e) => e.type === 'permission');
  eq([h2.filter((e) => e.type === 'turnEnd').length, !!permission, c2.status], [1, true, 'waiting'], 'a window that opens it later gets the first turn, the open request and the waiting status');
  const seen2 = [];
  c2.on((ev) => seen2.push(ev));
  eq(c2.respondPermission(permission.requestId, 'allowOnce'), true, 'and answers the request');
  await asked;
  await until(() => seen2.some((e) => e.type === 'turnEnd'));
  eq([fake.answers.length, seen2.map((e) => e.type).join(' ')], [1, 'permissionSettled text turnEnd'], 'the engine gets the answer once, and the turn ends in the window that answered');
  eq(c2.respondPermission(permission.requestId, 'deny'), false, 'a request already answered is not answered again');

  /* A window starts a conversation's program before its first message where the engine's conversation can. */
  {
    const before = fake.live.get(c2.id).started;
    eq(typeof c2.start, 'function', "the window's conversation offers start() where the engine's has it");
    await c2.start();
    eq(fake.live.get(c2.id).started - before, 1, "and start() reaches the engine's conversation in the host");
  }

  /* A plan to review is said as one, in the window's fields, in state.json and in the host's list. */
  {
    const seenP = [];
    const offP = c2.on((ev) => seenP.push(ev));
    const planned = c2.send('askplan');
    const asking = await until(() => seenP.find((e) => e.type === 'permission'));
    await until(() => c2.waitingKind === 'plan', 2000);
    const rowP = await until(() => { try { const s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); const r = s.conversations[`opencode:${c2.id}`]; return r && r.state === 'waiting' && r.waitingFor && r.waitingFor.tool === 'ExitPlanMode' ? r : null; } catch (_) { return null; } }, 3000);
    const api = host.moduleApi();
    const listed = api.conversations().find((r) => r.id === c2.id);
    const tabled = api.sessions().find((r) => r.sessionId === c2.id);
    eq([c2.status, c2.waitingKind, rowP && rowP.waitingFor, listed && listed.waitingFor, tabled && tabled.waitingFor],
      ['waiting', 'plan', { kind: 'plan', tool: 'ExitPlanMode' }, { kind: 'plan', tool: 'ExitPlanMode' }, { kind: 'plan' }],
      'a conversation that waits for its plan to be reviewed says so through the host, not as a permission');
    c2.respondPermission(asking.requestId, 'allowOnce');
    await planned;
    offP();
  }

  /* Allowing in the project with a place chosen for the grant takes that place to the engine's conversation. */
  {
    const seenG = [];
    const offG = c2.on((ev) => seenG.push(ev));
    const granted = c2.send('ask');
    const asking = await until(() => seenG.find((e) => e.type === 'permission'));
    c2.respondPermission(asking.requestId, 'allowSession', { destination: 'userSettings' });
    await granted;
    const last = fake.answers[fake.answers.length - 1];
    eq([last && last.decision, last && last.opts], ['allowSession', { destination: 'userSettings' }], 'the place a grant is kept in goes through the host with the answer');
    offG();
  }

  /* An allow given once the user read the request to its end (a claude.ai tool's approval) says so to the engine. */
  {
    const seenR = [];
    const offR = c2.on((ev) => seenR.push(ev));
    const read = c2.send('ask');
    const asking = await until(() => seenR.find((e) => e.type === 'permission'));
    c2.respondPermission(asking.requestId, 'allowOnce', { readToEnd: true });
    await read;
    const last = fake.answers[fake.answers.length - 1];
    eq([last && last.decision, last && last.opts], ['allowOnce', { readToEnd: true }], 'that the request was read to its end goes through the host with the answer');
    offR();
  }

  /* The connection drops in the middle of a reply: the window connects again and gets the rest, nothing twice. */
  {
    const seen = [];
    const off = c2.on((ev) => { if (ev.type === 'text') seen.push(ev.delta); });
    const running = c2.send('stream 30');
    await until(() => seen.length >= 5);
    const rec = host.records.get(`opencode:${c2.id}`);
    for (const c of rec.clients) c.sock.destroy();
    await running;
    await until(() => seen.join('').split(',').filter(Boolean).length >= 30, 5000);
    const want = Array.from({ length: 30 }, (_, i) => `${i},`).join('');
    eq(seen.join(''), want, 'after the connection dropped mid-reply, the reply comes whole: no delta lost, none twice');
    off();
  }

  /* Closing when idle: only once the engine has said nothing is pending, and no window shows it. */
  {
    const c3 = await w2.createSession(base, {});
    await c3.history();
    await c3.send('pend');
    c3.dispose();
    await wait(900);
    eq(host.records.has(`opencode:${c3.id}`), true, 'a conversation with a pending timer stays open past the idle time');
    const c3b = await w2.session(c3.id);
    await c3b.history();
    eq(c3b.workLeft().map((e) => [e.type, (e.items || []).length]), [['pending', 1]],
      "a window that opens it again gets the work it left as the host keeps it: here its latest pending event");
    await c3b.send('leave');
    /* Reading the whole history attaches again, as a reloaded window does. */
    await c3b.history();
    eq(c3b.workLeft().map((e) => (e.type === 'background' ? `${e.kind}:${e.status}` : e.type)), ['pending', 'detached:running'],
      'and the latest event of each piece still running, not of one that ended');
    await c3b.send('unleave');
    await c3b.send('unpend');
    c3b.dispose();
    const closed = await until(() => !host.records.has(`opencode:${c3.id}`), 3000);
    eq(!!closed, true, 'once its pending list is empty and no window shows it, it is closed after the idle time');
    eq(fake.live.has(c3.id), false, 'closing it disposes the engine\'s conversation');
    const c3c = await w2.session(c3.id);
    eq((await c3c.history()).filter((e) => e.type === 'turnEnd').length, 4, 'and it opens again from the engine\'s record, all four turns');
    c3c.dispose();
  }
  /* What ended with something for the agent map: a claude --bg session, and a subagent with its report. The host keeps
     them for a window that attaches again, the twenty latest, and a record made again from the engine's history has
     them too. */
  {
    const c6 = await w2.createSession(base, {});
    await c6.history();
    const ends = [
      { type: 'background', id: 'aa11bb22', kind: 'session', title: 'bg one', status: 'running', state: 'working' },
      { type: 'background', id: 'aa11bb22', kind: 'session', title: 'bg one', status: 'done', state: 'done', costPending: true },
      { type: 'subagent', childId: 'toolu_1', title: 'Look', status: 'running' },
      { type: 'subagent', childId: 'toolu_1', title: 'Look', status: 'done', summary: 'REPORT-OK' },
      { type: 'subagent', childId: 'toolu_1', title: 'Look', status: 'done' },
      { type: 'subagent', childId: 'toolu_2', title: 'Count', status: 'running' },
      { type: 'subagent', childId: 'toolu_2', title: 'Count', status: 'done' },
      { type: 'background', id: 'call_7', kind: 'shell', title: 'npm test', status: 'running' },
      { type: 'background', id: 'call_7', kind: 'shell', title: 'npm test', status: 'done' },
    ];
    await c6.send(`emit ${JSON.stringify(ends)}`);
    await c6.history();
    const said = (e) => [e.type, e.kind || e.childId, e.status, e.summary || ''].join(':');
    eq(c6.workLeft().map(said), ['background:session:done:', 'subagent:toolu_1:done:REPORT-OK'],
      'a window that attaches again gets the claude --bg session that ended and the subagent that handed back a report, even after a later end without one; '
      + 'a subagent without a report and a command that ended are gone');
    eq(c6.workLeft()[0].costPending, true, 'the session\'s end comes whole, as the engine gave it');
    const late = { type: 'toolResult', id: 'call_9', content: 'User rejected tool use', isError: true };
    await c6.send(`emit ${JSON.stringify([
      { type: 'subagent', childId: 'toolu_3', title: 'Sleep', status: 'running' },
      { type: 'subagent', childId: 'toolu_3', title: 'Sleep', status: 'stopped', summary: 'Sleep' },
      { type: 'subagent', childId: 'toolu_3', title: 'Sleep', status: 'running', event: late },
      { type: 'subagent', childId: 'toolu_4', title: 'Wait', status: 'running' },
      { type: 'subagent', childId: 'toolu_4', title: 'Wait', status: 'stopped' },
      { type: 'subagent', childId: 'toolu_4', title: 'Wait', status: 'running', event: late },
    ])}`);
    await c6.history();
    const rec6 = host.records.get(`opencode:${c6.id}`);
    eq([c6.workLeft().map(said), [...rec6.background.keys()].filter((k) => k.startsWith('subagent:'))],
      [['background:session:done:', 'subagent:toolu_1:done:REPORT-OK', 'subagent:toolu_3:stopped:Sleep'], []],
      'a step a stopped subagent sends after its end leaves it ended, with its report or without one');
    await c6.send(`emit ${JSON.stringify([{ type: 'subagent', childId: 'toolu_4', title: 'Wait', status: 'running' }])}`);
    await c6.history();
    eq([...rec6.background.keys()].filter((k) => k.startsWith('subagent:')), ['subagent:toolu_4'], 'an event of the subagent itself starts it again');
    await c6.send(`emit ${JSON.stringify([{ type: 'subagent', childId: 'toolu_4', title: 'Wait', sent: true }])}`);
    await c6.history();
    eq([...rec6.background.keys()].filter((k) => k.startsWith('subagent:')), ['subagent:toolu_4'], 'a message the conversation sent it (Codex\'s sent) leaves it running');
    await c6.send(`emit ${JSON.stringify([{ type: 'subagent', childId: 'toolu_4', title: 'Wait', status: 'done' }])}`);
    await c6.send(`emit ${JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ type: 'background', id: `s${i}`, kind: 'session', title: `s${i}`, status: 'done', state: 'done' })))}`);
    await c6.history();
    const left = c6.workLeft();
    eq([left.length, left[0].id, left[19].id], [20, 's5', 's24'], 'at most the twenty latest ends are kept, the oldest first');
    await c6.send('unpend');
    c6.dispose();
    await until(() => !host.records.has(`opencode:${c6.id}`), 3000);
    const c6b = await w2.session(c6.id);
    await c6b.history();
    const again = c6b.workLeft().filter((e) => e.type === 'background');
    eq([again.length, again[0].id, again[19].id], [20, 's5', 's24'], 'a record made again from the engine\'s history keeps them the same way, as after the host starts again');
    c6b.dispose();
  }
  {
    fake.engine.reportsPending = false;
    const c4 = await w2.createSession(base, {});
    await c4.history();
    await c4.send('x');
    c4.dispose();
    await wait(900);
    eq(host.records.has(`opencode:${c4.id}`), true, 'a conversation of an engine that does not report pending is never closed on its own');
    fake.engine.reportsPending = true;
  }
  {
    const c5 = await w2.createSession(base, {});
    await c5.history();
    const ended = await c5.send('askreply');
    await until(() => c5.turnRunning === false, 2000);
    eq([ended && ended.waitingFor, c5.status, c5.waitingKind, c5.turnRunning], ['question', 'waiting', 'question', false],
      "a turn whose reply left a question: the window reads that it waits for the answer with no turn running");
    const stateFile5 = instanceDirs(d, host.instanceId).state;
    c5.dispose();
    const row5 = await until(() => { try { const s = JSON.parse(fs.readFileSync(stateFile5, 'utf8')); const r = s.conversations[`opencode:${c5.id}`]; return r && r.attached === 0 ? r : null; } catch (_) { return null; } }, 3000);
    eq(row5 && row5.waitingFor, { kind: 'question', tool: 'question', afterTurn: true }, 'state.json says it waits for the answer after its turn');
    const closed5 = await until(() => !host.records.has(`opencode:${c5.id}`), 3000);
    eq(!!closed5, true, 'with nothing pending and no window showing it, a conversation that waits only for that answer is closed after the idle time');
  }
  {
    fake.engine.takenSignal = true;
    const c7 = await w2.createSession(base, {});
    fake.engine.takenSignal = false;
    const c8 = await w2.createSession(base, {});
    eq([c7.takenSignal, c8.takenSignal], [true, false], "a window reads the conversation's takenSignal as the engine's conversation has it");
    c7.dispose();
    c8.dispose();
  }

  /* Stopping, from a window that does not use the host, starting none. */
  {
    /* A window connected to the host that counts the hosts it starts; it has listed the conversations once. */
    let starts = 0;
    let next = null;
    const w3 = window({ start: () => { starts += 1; next = makeHost(); return next.listen(); } });
    const listed = await w3.listSessions();
    /* A turn that waits for a permission when the host is stopped: it is stopped, and its conversation let go of only
       once the turn has ended, so that the engine stops what the turn runs while its program is still there. */
    const c7 = await w2.createSession(base, {});
    await c7.history();
    c7.send('ask');
    const rec7 = await until(() => { const r = host.records.get(`opencode:${c7.id}`); return r && r.conv.status === 'waiting' ? r : null; }, 3000);
    const atDispose = [];
    if (rec7) { const own = rec7.conv.dispose; rec7.conv.dispose = function dispose(...a) { atDispose.push(this.status); return own.apply(this, a); }; }
    /* What conversations left running in the background is stopped with them: each command its events reported, where
       its engine stops them one by one, and all at once where its engine can; a `claude --bg` session goes on. */
    const c8 = await w2.createSession(base, {});
    await c8.history();
    await c8.send('leave');
    await c8.send(`emit ${JSON.stringify([{ type: 'background', id: 'job1', kind: 'session', title: 'claude --bg', status: 'running' }])}`);
    const rec8 = host.records.get(`opencode:${c8.id}`);
    const leftStopped = [];
    let allStopped = 0;
    if (rec8) rec8.conv.stopBackground = async (id) => { leftStopped.push(id); return { ok: true, said: '' }; };
    if (rec7) rec7.conv.stopAllBackground = async () => { allStopped++; return { ok: true, said: '' }; };
    /* One whose engine stops what left the agent too (Codex's stopAllLeftRunning) is asked for that in its place. */
    const c9 = await w2.createSession(base, {});
    await c9.history();
    const rec9 = host.records.get(`opencode:${c9.id}`);
    const nine = [];
    if (rec9) {
      rec9.conv.stopAllLeftRunning = async () => { nine.push('stopAllLeftRunning'); return { ok: true, said: '' }; };
      rec9.conv.stopAllBackground = async () => { nine.push('stopAllBackground'); return { ok: true, said: '' }; };
    }
    const list = await remote.askHost('conversations', { d });
    eq(Array.isArray(list) && list.length >= 2 && list.every((x) => x.key && x.state), true, 'the host lists its conversations to any window');
    /* Stop Background Conversations, as the command runs it. */
    const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
    const told = [];
    const command = { confirm: async () => true, tell: (t) => told.push(t), askHost: (m) => remote.askHost(m, { d }),
      markStopped: () => remote.markStopped(d), unmark: () => remote.unmarkStopped(d) };
    eq([await background.stopBackground(command), told[told.length - 1]], [true, `Stopped ${list.length} background conversations.`],
      'Stop Background Conversations stops them all');
    await until(() => exited === 1, 8000);
    eq(atDispose, ['idle'], 'a turn running when the host stops is stopped, and its conversation let go of once the turn has ended');
    eq([leftStopped, allStopped], [['detached:901:1'], 1],
      'the command a conversation left running is stopped through its engine before the host goes, and all of them at once where the engine can; its claude --bg session is not');
    eq(nine, ['stopAllLeftRunning'], 'where the engine stops what left the agent too, the host asks for that, once, and not for the background commands alone');
    eq([exited, fs.existsSync(instanceDirs(d, host.instanceId).dir), fs.existsSync(d.lock), fs.readdirSync(d.leases).length], [1, false, false, 0],
      'the host exits and removes its instance folder, its lock and its leases');
    eq(await remote.askHost('conversations', { d }), null, 'after that nothing answers, and asking starts no host');
    eq(fs.existsSync(d.stopped), true, 'and marks that the user stopped the host (stopped.js)');
    /* The user stopped it: what a window reads by itself starts no other host, and the session list keeps its rows. */
    const t0 = Date.now();
    const again = await w3.listSessions().catch((e) => e);
    eq([Array.isArray(again) && again.map((r) => r.id).join(), starts], [listed.map((r) => r.id).join(), 0],
      "after the user stopped the host, a window's session list starts no other host and keeps the conversations it listed");
    ok(`and answers at once (${Date.now() - t0} ms)`);
    const asked = await w3.userMessages('nothing-asked-before').catch((e) => e);
    eq([asked && asked.code, starts], ['notRunning', 0], 'a request it had not made before, not one of what the user does, finds no host and starts none');
    /* A window opened since, which never heard the host stop, starts none either: the mark says the user stopped it. It
       lists the conversations the windows that heard the stop last listed, which the mark keeps (stopped.js keep()). */
    let starts4 = 0;
    const w4 = window({ start: () => { starts4 += 1; } });
    const fresh = await w4.listSessions().catch((e) => e);
    eq([Array.isArray(fresh) && fresh.map((r) => r.id).join(), starts4], [listed.map((r) => r.id).join(), 0],
      'a window opened after the user stopped the host lists the conversations the windows last listed, and starts none');
    eq([Array.isArray(fresh) && fresh.every((r) => !('live' in r) && (!r.status || r.status === 'idle'))], [true], 'none of them live or running');
    const asked4 = await w4.userMessages('nothing-asked-before').catch((e) => e);
    eq([asked4 && asked4.code, starts4], ['notRunning', 0], 'what else it asks finds no host, as before');
    const made = await w3.createSession(base, {}).catch((e) => e);
    eq([starts, !!(made && made.id)], [1, true], 'what the user does next, a new conversation, starts a host again');
    eq(fs.existsSync(d.stopped), false, 'and removes the mark, so that every window may start one again');
    const seen4 = await w4.listSessions().catch((e) => e);
    eq([Array.isArray(seen4), starts4], [true, 0], 'the window opened since reads through the host the user started, starting none itself');
    /* The command again: it stops the host the user started again and leaves the mark; with no host running it leaves
       the mark too. */
    eq(await background.stopBackground(command), true, 'Stop Background Conversations stops the host the user started again');
    await until(() => exited === 2, 8000);
    eq([exited, fs.existsSync(d.stopped)], [2, true], 'the host exits, and the mark is there again');
    H('stopped.js').clear(d);
    eq([await background.stopBackground(command), told[told.length - 1], fs.existsSync(d.stopped)], [false, 'No conversations run in the background.', true],
      'with no host running, it says so and still marks that the user stopped the host');
    H('stopped.js').clear(d);
    const refused = await background.stopBackground({ ...command, askHost: async (m) => { if (m === 'conversations') return []; throw new Error('the host went away'); } });
    eq([refused, fs.existsSync(d.stopped)], [false, false], 'a stop that does not go through takes the mark away again');
    await w3.dispose();
    await w4.dispose();
    if (next) await next.close();
    await w1.dispose();
    await w2.dispose();
  }

  /* A client that may not start a host fails at once when none answers, and starts none. */
  {
    let calls = 0;
    const cl = H('client.js').createClient({ d, version: 't', start: () => { calls += 1; }, mayStart: () => false, connectMs: 3000 });
    const t0 = Date.now();
    const e = await cl.request('conversations').catch((x) => x);
    cl.close();
    eq([e && e.code, calls], ['notRunning', 0], "with mayStart() saying no, a request finds no host and is refused with 'notRunning', starting none");
    ok(`without waiting out connectMs (${Date.now() - t0} ms)`);
  }

  /* A host left by a crash: its lock is taken over once its process is gone. */
  {
    fs.mkdirSync(d.lock, { recursive: true });
    fs.writeFileSync(path.join(d.lock, 'instance.json'), JSON.stringify({ instanceId: 'dead', pid: 2 ** 22 + 12345, at: Date.now() }));
    const t0 = Date.now();
    host = makeHost();
    eq(await host.listen(), { listening: true }, "a lock whose host does not answer and whose process is gone is taken over");
    ok(`it waited ${Math.round((Date.now() - t0) / 1000)} s for the old host to answer first`);
    await host.close();
  }

  /* The chat's fake OpenCode backend, which the window tests and the long run use, says what each conversation waits
     for as OpenCode does: a conversation of it that no window shows is closed after the idle time, and one that left a
     command in the background is kept. */
  {
    const saved = { home: process.env.AGENT_TOWER_CHAT_HOME, backend: process.env.AGENT_TOWER_CHAT_TEST_BACKEND, plain: process.env.AGENT_TOWER_CHAT_FAKE_PLAIN };
    const chatHome = tmp('fake-backend-chat');
    Object.assign(process.env, { AGENT_TOWER_CHAT_HOME: chatHome, AGENT_TOWER_CHAT_TEST_BACKEND: path.join(root, 'chat', 'test', 'vscode', 'fake-backend.js'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1' });
    const fd = dirs(tmp('host-fake-backend'));
    const fh = createHost({ d: fd, version: 't', log: () => {}, idleConversationMs: 300, idleHostMs: 60000, makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } } }) });
    const fw = remote.createBackend({ dirs: fd, version: 't', start: () => {}, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: chatHome } } });
    try {
      eq(await fh.listen(), { listening: true }, 'a host whose OpenCode engine is the fake backend listens');
      const turn = async (text) => {
        const c = await fw.createSession(chatHome, {});
        await c.history();
        const types = [];
        c.on((ev) => types.push(ev.type));
        await c.send(text);
        await until(() => types.includes('turnEnd'), 5000);
        c.dispose();
        return c.id;
      };
      const kept = await turn('Demo: background');
      const said = await turn('Say: done');
      const closed = await until(() => !fh.records.has(`opencode:${said}`), 3000);
      eq(!!closed, true, 'once no window shows it, a conversation of the fake backend with nothing left running is closed after the idle time');
      await wait(600);
      eq(fh.records.has(`opencode:${kept}`), true, 'one that left a command running in the background stays open past it');
    } finally {
      await fw.dispose();
      await fh.close();
      for (const [k, v] of [['AGENT_TOWER_CHAT_HOME', saved.home], ['AGENT_TOWER_CHAT_TEST_BACKEND', saved.backend], ['AGENT_TOWER_CHAT_FAKE_PLAIN', saved.plain]]) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
    }
  }

  /* ── How a window starts the host (launch.js) ── */
  {
    const seen = [];
    let unrefed = false;
    const fakeSpawn = (command, args, options) => { seen.push({ command, args, options }); return { pid: 4242, on() {}, unref() { unrefed = true; } }; };
    const ld = dirs(tmp('launch'));
    const mainJs = path.join(ld.base, 'host', 'main.js');
    const pid = H('launch.js').launch({ main: mainJs, d: ld, env: { PATH: 'the-path', VSCODE_PID: '7', ELECTRON_RUN_AS_NODE: '1' }, spawn: fakeSpawn,
      node: { command: 'the-node', env: { ELECTRON_RUN_AS_NODE: '1' } } });
    const s0 = seen[0] || {};
    const o = s0.options || {};
    eq([pid, seen.length, s0.command, s0.args], [4242, 1, 'the-node', [mainJs, '--home', ld.base]], 'the host starts with the Node node.js picks, on its main.js and its folder');
    eq([o.detached, o.windowsHide, o.stdio && o.stdio[0], o.cwd, unrefed], [true, true, 'ignore', ld.base, true],
      "apart from the window: detached, which on Windows keeps it out of the job that ends the extension host's own children with it, with no window and no input, and not waited for");
    eq([o.env && o.env.PATH, o.env && o.env.VSCODE_PID, o.env && o.env.ELECTRON_RUN_AS_NODE], ['the-path', undefined, '1'],
      "with the window's environment less the extension host's own variables, and what its Node needs");
  }

  /* ── The host outlives the server whose extension host started it ── */
  {
    /* A stand-in of VS Code's server forks a stand-in extension host, as the server does, and exits once that one has
       started a stand-in host through launch(). On Windows the fork is in the Job Object libuv ends the server's
       children with, so the server's exit ends the extension host there. */
    const { processAlive } = H('files.js');
    const td = dirs(tmp('launch-tree'));
    fs.mkdirSync(td.base, { recursive: true });
    const hostJs = path.join(td.base, 'stand-in-host.js');
    const extJs = path.join(td.base, 'stand-in-extension-host.js');
    const serverJs = path.join(td.base, 'stand-in-server.js');
    const pidsJson = path.join(td.base, 'pids.json');
    fs.writeFileSync(hostJs, 'setInterval(() => {}, 1000);\n');
    fs.writeFileSync(extJs, `
      const { launch } = require(${JSON.stringify(path.join(root, 'src', 'agent-host', 'launch.js'))});
      const { dirs } = require(${JSON.stringify(path.join(root, 'src', 'agent-host', 'dirs.js'))});
      const host = launch({ main: ${JSON.stringify(hostJs)}, d: dirs(${JSON.stringify(td.base)}), node: { command: process.execPath, env: {} } });
      process.send({ host, ext: process.pid });
      setInterval(() => {}, 1000);\n`);
    fs.writeFileSync(serverJs, `
      const c = require('child_process').fork(${JSON.stringify(extJs)}, [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      c.on('message', (m) => { require('fs').writeFileSync(${JSON.stringify(pidsJson)}, JSON.stringify(m)); process.exit(0); });\n`);
    const server = cp.spawnSync(process.execPath, [serverJs], { stdio: 'ignore', timeout: 20000 });
    let p = {};
    try { p = JSON.parse(fs.readFileSync(pidsJson, 'utf8')); } catch (_) { p = {}; }
    if (process.platform === 'win32') {
      await until(() => !processAlive(p.ext), 5000);
      eq(processAlive(p.ext), false, "on Windows the server's exit ends the extension host it forked, as VS Code's does");
    }
    await wait(500);
    eq([server.status, p.host > 0, processAlive(p.host)], [0, true, true], 'the host the extension host started goes on after the server that started the extension host has exited');
    for (const pid of [p.ext, p.host]) if (pid > 0) { try { process.kill(pid); } catch (_) { /* gone */ } }
  }

  /* ── The runner ── */
  if (process.platform === 'win32') note('the runner checks use sh and run on Linux and macOS');
  else {
    const { createRunners } = H('runners.js');
    const rd = dirs(tmp('runners'));
    const runners = createRunners({ d: rd });
    const child = runners.spawn('sh', ['-c', 'echo started; while read l; do echo "got $l"; done; echo bye'], { cwd: rd.base, env: process.env });
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    const exit = new Promise((r) => child.on('exit', (code, sig) => r([code, sig])));
    child.stdin.write('one\n');
    await until(() => out.includes('got one'), 5000);
    eq([runners.count(), child.pid > 0], [1, true], 'a program started through a runner has a process of its own');
    child.stdin.end();
    eq([await exit, out], [[0, null], 'started\ngot one\nbye\n'], 'its output comes through the runner, and closing its input ends it');
    await until(() => !fs.readdirSync(rd.runners).length, 3000);
    eq(fs.readdirSync(rd.runners), [], 'once its exit is taken, the runner removes its folder');

    const left = runners.spawn('sh', ['-c', 'sleep 60'], { cwd: rd.base, env: process.env });
    await new Promise((r) => left.on('spawn', r));
    const pid = left.pid;
    const after = createRunners({ d: rd });
    eq(await after.cleanup(), 1, 'a later host stops a runner an earlier one left');
    await until(() => { try { process.kill(pid, 0); return false; } catch (_) { return true; } }, 15000);
    let alive = true;
    try { process.kill(pid, 0); } catch (_) { alive = false; }
    eq(alive, false, 'and the program it held is gone');
  }

  /* ── A host started apart from this process, from its installed copy ── */
  if (process.platform === 'win32') note('the detached start runs on Linux and macOS here; the window test covers Windows');
  else {
    const { install, COPIED } = H('install.js');
    /* The home is reached through a link, as a home folder that is one: Node runs main.js from its real path. */
    const hbReal = tmp('apart');
    const hb = `${hbReal}-link`;
    fs.symlinkSync(hbReal, hb);
    const hd = dirs(hb);
    {
      const { folderUnder } = H('main.js');
      /* The host folder through the real path, and through the link. */
      const hostReal = path.join(hbReal, path.relative(hb, hd.host));
      fs.mkdirSync(path.join(hostReal, '9.9.9-0123456789ab', 'src'), { recursive: true });
      eq([folderUnder(hd.host, path.join(hostReal, '9.9.9-0123456789ab', 'src')), folderUnder(hostReal, path.join(hd.host, '9.9.9-0123456789ab')),
        folderUnder(hd.host, hbReal), folderUnder(hd.host, hd.host)], ['9.9.9-0123456789ab', '9.9.9-0123456789ab', '', ''],
      'main.js finds its own copy under the host folder with the links of either path resolved, and nothing outside it');
      fs.rmSync(hostReal, { recursive: true, force: true });
    }
    const { dir, main } = install({ hostDir: hd.host, version: '9.9.9' });
    eq(fs.existsSync(main) && path.basename(dir).startsWith('9.9.9-'), true, 'install.js copies the scripts into host/<version>-<hash>');
    eq(install({ hostDir: hd.host, version: '9.9.9' }).dir, dir, 'and a second install finds the same copy');
    const loaded = cp.spawnSync(process.execPath, ['-e', `
      require(${JSON.stringify(path.join(dir, 'src', 'agent-host', 'main.js'))});
      require(${JSON.stringify(path.join(dir, 'src', 'engines', 'index.js'))}).createBackend({ engines: { opencode: {}, claude: { channels: () => [] }, codex: { channels: () => [] } } });
      require(${JSON.stringify(path.join(dir, 'src', 'agent-host', 'remote.js'))});
      const outside = Object.keys(require.cache).filter((f) => !f.startsWith(${JSON.stringify(fs.realpathSync(dir))}));
      process.stdout.write(JSON.stringify(outside));`], { encoding: 'utf8', env: { ...process.env, AGENT_TOWER_CHAT_TEST_BACKEND: '' } });
    eq([loaded.status, loaded.stdout], [0, '[]'], `the copy loads the host and all three engines from itself alone (${COPIED.length} paths copied)${loaded.stderr ? `: ${loaded.stderr.slice(0, 300)}` : ''}`);

    const chatHome = tmp('apart-chat');
    const env = { ...process.env, AGENT_TOWER_CHAT_HOME: chatHome, AGENT_TOWER_CHAT_TEST_BACKEND: path.join(root, 'chat', 'test', 'vscode', 'fake-backend.js'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1' };
    /* The window that starts the host exits right after: the host must not go with it. */
    const starter = cp.spawnSync(process.execPath, ['-e', `
      const { launch } = require(${JSON.stringify(path.join(root, 'src', 'agent-host', 'launch.js'))});
      const { dirs } = require(${JSON.stringify(path.join(root, 'src', 'agent-host', 'dirs.js'))});
      process.stdout.write(String(launch({ main: ${JSON.stringify(main)}, d: dirs(${JSON.stringify(hb)}), node: { command: process.execPath, env: {} } })));`], { encoding: 'utf8', env });
    const hostPid = Number(starter.stdout);
    ok(`the starting process exited (${starter.status}) after starting the host as process ${hostPid}`);
    const w = remote.createBackend({ dirs: hd, version: '9.9.9', start: () => {}, connectMs: 10000, engines: { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ root: chatHome }) } } });
    try {
      const c = await w.createSession(chatHome, {});
      await c.history();
      const said = [];
      c.on((ev) => { if (ev.type === 'text') said.push(ev.delta); });
      await c.send('Say: from the host apart');
      await until(() => said.join('') === 'from the host apart', 5000);
      eq(said.join(''), 'from the host apart', "the host outlives the process that started it and runs the chat's fake backend from its copy");
      const st = JSON.parse(fs.readFileSync(path.join(hd.instances, fs.readdirSync(hd.instances)[0], 'state.json'), 'utf8'));
      eq(st.pid, hostPid, "state.json names the host's process");
      const cl = H('client.js').createClient({ d: hd, version: '9.9.9', connectMs: 5000 });
      const hello = await cl.ensure();
      cl.close();
      eq(hello.build, path.basename(dir).slice(-12), 'the host started through a link to its home knows the build of its copy, so a newer window can take it over');
    } catch (e) {
      bad(`the host started apart did not answer: ${(e && e.message) || e}; its log: ${(() => { try { return fs.readFileSync(path.join(hd.run, 'host.log'), 'utf8').slice(-800); } catch (_) { return 'none'; } })()}`);
    }
    await remote.askHost('stop', { d: hd }).catch(() => null);
    await w.dispose();
    await until(() => { try { process.kill(hostPid, 0); return false; } catch (_) { return true; } }, 5000);
    let alive = true;
    try { process.kill(hostPid, 0); } catch (_) { alive = false; }
    eq(alive, false, 'stopping it ends its process');
  }

  /* The engines' own settings in the host: a configure that brings other values tells the engine, as a window's
     settings change does where the engine runs in the window. */
  {
    const { createContexts } = H('context.js');
    const host = createContexts({});
    const engines = (claude, codex) => ({ claude: { channels: [], storageDir: '/s', claudeSettings: claude }, codex: { channels: [], storageDir: '/c', codexSettings: codex } });
    host.update({ engines: engines({ allowDangerouslySkipPermissions: false }, { wakeUps: true }) });
    const ctx = host.contexts();
    const heard = { claude: 0, codex: 0 };
    const subs = ['claude', 'codex'].map((id) => ctx[id].onDidChangeSettings(() => { heard[id]++; }));
    host.update({ engines: engines({ allowDangerouslySkipPermissions: false }, { wakeUps: true }) });
    eq([heard.claude, heard.codex], [0, 0], 'a configure with the same settings tells no engine');
    host.update({ engines: engines({ allowDangerouslySkipPermissions: true }, { wakeUps: true }) });
    eq([heard.claude, heard.codex, ctx.claude.claudeSettings().allowDangerouslySkipPermissions], [1, 0, true], 'one with other Claude Code settings tells the Claude engine once');
    host.update({ engines: engines({ allowDangerouslySkipPermissions: true }, { wakeUps: false }) });
    eq([heard.claude, heard.codex], [1, 1], 'and one with other Codex settings the Codex engine');
    for (const s of subs) s.dispose();
    host.update({ engines: engines({ allowDangerouslySkipPermissions: false }, { wakeUps: true }) });
    eq([heard.claude, heard.codex], [1, 1], 'a listener that went hears no more');
  }
};
