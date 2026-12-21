// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's app-servers left running for the next conversation host and taken on there
 * (src/engines/codex/index.js suspend() and adopt()): the byte places and request ids of the line protocol, a handle
 * taken on without initialize, and, against the stand-in app-server (test/fake-codex-app-server.js) behind stand-in
 * runners (test/lib/fake-runner.js), the checkpoint and two engines handing a program from one to the other.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');

module.exports = async ({ eq, ok, bad, note, wait, root, tmp }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createRpc, NO_ANSWER } = require(path.join(dir, 'rpc.js'));
  const { adoptAppServer } = require(path.join(dir, 'app-server.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { createFakeRunners } = require(path.join(root, 'test', 'lib', 'fake-runner.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const convFake = path.join(root, 'test', 'fake-codex', 'conv.js');
  /* Polls `fn` every 10 ms until it holds; one that still does not after `n` polls fails its section. */
  const until = async (fn, n = 1000) => {
    for (let i = 0; i < n; i++) { if (fn()) return true; await wait(10); }
    if (fn()) return true;
    throw new Error(`timed out waiting for ${String(fn).replace(/\s+/g, ' ').slice(0, 300)}`);
  };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  /* An engine whose app-servers run in the stand-in runners `runners`, as in the conversation host. */
  const engineIn = (runners, { env = {}, home = tmp('codex-adopt-home'), dataDir = tmp('codex-adopt-data'), extra = {} } = {}) => createEngine({ home, dataDir,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: process.env, spawn: runners.spawn, serverIdleMs: 0, ...extra });
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  /* A child whose standard input lines are kept as JSON and whose standard output is written by the check. */
  const pipeChild = (extra = {}) => {
    const child = new EventEmitter();
    const sent = [];
    let ends = 0;
    let buf = '';
    child.stdin = new Writable({
      write(chunk, enc, cb) { buf += Buffer.from(chunk, enc).toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { sent.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } cb(); },
      final(cb) { ends += 1; cb(); },
    });
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    Object.assign(child, extra);
    return { child, sent, ends: () => ends };
  };

  /* ── byte places, ids and answers of an earlier connection ── */
  {
    const { child } = pipeChild({ outputStart: 100 });
    const seen = [];
    const rpc = createRpc(child, { onNotification: (m, p) => seen.push([m, p.n, rpc.lineStart, rpc.offset]) });
    eq([rpc.offset, rpc.lineStart], [100, 100], 'the byte place starts where the child\'s output starts');
    const line1 = '{"method":"a","params":{"n":"é"}}\n';
    const b = Buffer.from(line1, 'utf8');
    const split = b.indexOf(0xc3) + 1;
    child.stdout.write(b.subarray(0, split));
    child.stdout.write(b.subarray(split));
    child.stdout.write(Buffer.from('{"method":"b","params":{"n":2}}\r\n'));
    await until(() => seen.length === 2);
    eq(seen, [['a', 'é', 100, 100 + b.length], ['b', 2, 100 + b.length, 100 + b.length + 33]],
      'each line is counted in bytes, a character split between two chunks and a carriage return among them, and its start is known while it is taken');
  }
  {
    const { child, sent } = pipeChild();
    const rpc = createRpc(child, { nextId: 5000 });
    let heard = 0;
    const a = rpc.request('thread/read', {}, { onId: (id) => { heard = id; } });
    await until(() => sent.length === 1);
    eq([heard, sent[0].id, rpc.nextId], [5000, 5000, 5001], 'requests are numbered from nextId, and onId hears the id before it is written');
    const earlier = rpc.expect(7, 'turn/start');
    child.stdout.write('{"id":7,"result":{"turn":{"id":"turn-1"}}}\n{"id":8,"result":{"late":true}}\n{"id":5000,"result":{"mine":1}}\n');
    eq([await earlier, await a], [{ turn: { id: 'turn-1' } }, { mine: 1 }],
      'expect() gets the answer to a request an earlier connection sent, and an answer to one nothing waits for does not land on a request of this one');
  }
  {
    const { child, sent } = pipeChild();
    let later = null;
    createRpc(child, { onRequest: (m, p, id) => { later = id; return NO_ANSWER; } });
    child.stdout.write('{"id":42,"method":"item/commandExecution/requestApproval","params":{}}\n');
    await until(() => later !== null);
    eq([later, sent.length], [42, 0], 'a request onRequest leaves with NO_ANSWER gets no answer at once');
  }
  {
    const { child, sent } = pipeChild();
    const rpc = createRpc(child, {});
    rpc.reply(42, { decision: 'accept' });
    rpc.replyError(43, { code: -32601, message: 'no' });
    await until(() => sent.length === 2);
    eq(sent, [{ id: 42, result: { decision: 'accept' } }, { id: 43, error: { code: -32601, message: 'no' } }], 'reply() and replyError() answer a request by its id');
  }
  {
    const { child, sent } = pipeChild();
    let exited = 0;
    const seen = [];
    const rpc = createRpc(child, { onExit: () => { exited++; }, onNotification: (m) => seen.push(m) });
    const p = rpc.request('thread/read', {}, { timeoutMs: 50 });
    let settled = false;
    p.then(() => { settled = true; }, () => { settled = true; });
    rpc.detach();
    child.stdout.write('{"method":"after"}\n');
    rpc.notify('x');
    child.emit('exit', 0, null);
    /* Longer than the request's 50 ms: its timer, set first, would fire before this one if it were still set. */
    await wait(80);
    eq([rpc.closed, settled, exited, seen, sent.length], [true, false, 0, [], 1],
      'once let go of, nothing more is read or written, a request waiting gets no answer, and the program\'s exit is not reported');
  }

  /* ── a handle taken on without initialize ── */
  {
    const { child, sent, ends } = pipeChild({ pid: 4242 });
    let state = null;
    let detached = 0;
    child.checkpoint = (s) => { state = s; return true; };
    child.detach = () => { detached++; };
    child.kill = (sig) => { child.emit('exit', null, sig); return true; };
    const notes = [];
    const h = adoptAppServer(child, { offset: 300, nextId: 1000007, info: { userAgent: 'kept/1' }, onNotification: (m) => notes.push([m, h.rpc.lineStart]) });
    await wait(5);
    eq([sent.length, h.pid, h.info.userAgent, h.durable], [0, 4242, 'kept/1', true], 'a handle taken on sends no initialize, and keeps the earlier host\'s answer to it');
    child.stdout.write('{"method":"turn/started","params":{}}\n');
    await until(() => notes.length === 1);
    eq(notes, [['turn/started', 300]], 'its lines are placed from the byte it was taken on at');
    const r = h.request('thread/read', {});
    await until(() => sent.length === 1);
    eq(sent[0] && sent[0].id, 1000007, 'its requests are numbered from the id it was given');
    child.stdout.write('{"id":1000007,"result":{}}\n');
    await r;
    eq([h.checkpoint({ engine: 'codex' }), state], [true, { engine: 'codex' }], 'checkpoint() keeps the state with the runner');
    h.detach();
    await h.stop();
    eq([detached, ends(), h.checkpoint({ engine: 'codex', late: true }), h.durable], [1, 0, false, false],
      'detach() lets go of the runner with the program\'s input open, and nothing is kept or stopped after');
  }
  {
    const { child, ends } = pipeChild({ pid: 4243 });
    let killed = '';
    child.kill = (sig) => { killed = sig; setImmediate(() => child.emit('exit', null, sig)); return true; };
    const h = adoptAppServer(child, { offset: 0, nextId: 1, info: {} });
    await h.stop();
    eq([ends(), killed, h.durable], [1, 'SIGTERM', false], 'stop() of a handle taken on closes the program\'s input and stops it, as for one started here');
  }

  /* ── the checkpoint ── */
  await section('the checkpoint of a turn that asks for approval', async () => {
    const runners = createFakeRunners();
    const engine = engineIn(runners);
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const prog = runners.programs[0];
      const ending = conv.send('approve');
      await until(() => evs.some((e) => e.type === 'permission'));
      const at = prog.lines.findIndex((l) => /"method":"turn\/start"/.test(l));
      const before = at >= 0 && prog.kept[at] > 0 ? prog.states[prog.kept[at] - 1] : null;
      const t0 = before && before.threads[conv.id];
      eq(!!t0 && t0.reqs.map((r) => [r.method, r.answeredAt]), [['turn/start', null]], 'the checkpoint written just before turn/start goes out has it as a request on its way');
      const st = prog.state;
      const t = st.threads[conv.id];
      const start = evs.find((e) => e.type === 'turnStart');
      eq([st.engine, st.format, st.channel, st.info.userAgent, st.suspended, st.offset > 0, st.nextId > 1, st.hostPid === process.pid],
        ['codex', 1, 'Test', 'fake/0.0.1', false, true, true, true], 'it names the engine, its format, the channel, the answer to initialize, where the output was read to and the next request id');
      eq([t.thread.id, 'turns' in t.thread, 'preview' in t.thread, t.turn && t.turn.turnId, t.turn && t.turn.asked, t.turnFrom > 0 && t.turnFrom < st.offset],
        [conv.id, false, false, start.turnId, true, true], 'the conversation keeps its thread without its turns or words, the turn that runs, asked for by this conversation, and the byte it began at');
      const ask = t.asks[0] || {};
      eq([t.asks.length, ask.method, ask.settled, !!ask.params, ask.at >= t.turnFrom], [1, 'item/commandExecution/requestApproval', null, true, true],
        'the approval asked in that turn is kept open with its parameters');
      const baseThen = JSON.stringify(t.base);
      const req = evs.find((e) => e.type === 'permission');
      /* What the program says after the answer is held until a checkpoint has been kept after it: the stand-in answers
         within a moment, and the end of its turn, read before the checkpoint the answer asks for (saveAfter), would
         leave none written while the turn runs. */
      runners.hold(prog);
      const keptBefore = prog.states.length;
      conv.respondPermission(req.requestId, 'allowOnce');
      try { await until(() => prog.states.length > keptBefore); } finally { runners.release(prog); }
      const end = await ending;
      await until(() => prog.state.threads[conv.id].turn === null);
      const mid = prog.states.filter((x) => x.threads[conv.id] && x.threads[conv.id].turn);
      eq([mid.every((x) => JSON.stringify(x.threads[conv.id].base) === baseThen), mid.some((x) => (x.threads[conv.id].asks[0] || {}).settled)],
        [true, true], 'while the turn runs its starting state stays as it was, and the answer is kept once given');
      const settled = mid.map((x) => x.threads[conv.id].asks[0]).filter((a) => a && a.settled).pop();
      eq(settled && settled.settled, { type: 'permissionSettled', decision: 'allowOnce' }, 'the answer is kept as the event that settled it');
      const last = prog.state.threads[conv.id];
      eq([end.reason, last.turn, last.asks, last.reqs, last.turnFrom === prog.state.offset], ['endTurn', null, [], [], true],
        'once the turn is over nothing of it is kept, and the conversation reads on from the end of the output');
    } finally { await engine.dispose(); runners.stopAll(); }
  });
  await section('the checkpoint follows the queue between turns', async () => {
    const runners = createFakeRunners();
    const state = path.join(tmp('codex-adopt-state'), 'state.json');
    require('fs').writeFileSync(state, '{}');
    const engine = engineIn(runners, { env: { FAKE_CODEX_EXTRA: convFake, FAKE_CONV_STATE: state } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const prog = runners.programs[0];
      const holding = conv.send('hold');
      /* The turn runs, as the checkpoint has it, from its turn/started on, which may come after Codex has answered
         turn/start: a message queued in between is checked below, with that line held back. */
      await until(() => evs.some((e) => e.type === 'turnStart'));
      const n = prog.states.length;
      const queued = conv.send('later');
      await until(() => evs.some((e) => e.type === 'queue' && e.items.length === 1));
      await until(() => prog.states.length > n && prog.state.threads[conv.id].reqs.some((r) => r.method === 'thread/queue/add' && r.answeredAt !== null));
      const t = prog.state.threads[conv.id];
      eq(t.reqs.map((r) => [r.method, r.answeredAt !== null && r.answeredAt >= t.turnFrom]), [['thread/queue/add', true]],
        'a message queued while the turn runs is kept as a request answered in that turn, which a later host reads again');
      eq(t.base.mine, [], 'and the state the turn began with does not have it');
      await conv._server.request('fake/release', {});
      await holding;
      await queued;
      await until(() => !prog.state.threads[conv.id].turn && prog.state.threads[conv.id].base.mine.length === 0);
      eq(prog.state.threads[conv.id].reqs, [], 'once the queued message has had its turn, nothing of it is kept');
    } finally { await engine.dispose(); runners.stopAll(); }
  });
  /* ── the hand-over of conversations with no turn running ── */
  const adoptFake = path.join(root, 'test', 'fake-codex', 'adopt.js');
  const { readJsonLines } = require(path.join(root, 'test', 'lib', 'jsonl.js'));
  await section('conversations with nothing running in a turn go on in the next host', async () => {
    const runners = createFakeRunners();
    const fs = require('fs');
    const log = path.join(tmp('codex-adopt-log'), 'requests.jsonl');
    const state = path.join(tmp('codex-adopt-state3'), 'state.json');
    fs.writeFileSync(state, '{}');
    fs.writeFileSync(log, '');
    const env = { FAKE_CODEX_EXTRA: [adoptFake, convFake].join(path.delimiter), FAKE_CONV_STATE: state, FAKE_CODEX_LOG: log };
    const channels = () => [{ name: 'Test', program: process.execPath, args: [fake], env }, { name: 'Idle', program: process.execPath, args: [fake], env: { ...env, FAKE_CODEX_IDLE: '1' } }];
    const dataDir = tmp('codex-adopt-data3');
    const engineA = createEngine({ home: tmp('codex-adopt-home3'), dataDir, channels, env: process.env, spawn: runners.spawn, serverIdleMs: 0 });
    let engineB = null;
    try {
      const x = await engineA.createSession('/w', { model: 'codex/gpt-test', channel: 'Test' });
      const xa = watch(x);
      const holding = x.send('hold');
      await until(() => x.status === 'working');
      x.send('later');
      await until(() => xa.some((e) => e.type === 'queue' && e.items.length === 1));
      await x.abort();
      await holding;
      await until(() => xa.some((e) => e.type === 'queue' && e.paused === 'interrupted'));
      const y = await engineA.createSession('/w', { model: 'codex/gpt-test', channel: 'Test' });
      await y.send('hi');
      const ya = watch(y);
      const formId = (await y._server.request('fake/ask', { threadId: y.id, kind: 'form' })).id;
      const countId = (await y._server.request('fake/ask', { threadId: y.id, kind: 'countdown', ms: 5000 })).id;
      await until(() => ya.filter((e) => e.type === 'question').length === 2);
      const z = await engineA.createSession('/w', { model: 'codex/gpt-test', channel: 'Idle' });
      await z.send('hi');
      const [busy, idle] = runners.programs;
      await engineA.suspend();
      await until(() => !!idle.exited || idle.stops > 0 || idle.ends > 0);
      eq([busy.state.suspended, busy.ends, busy.exited, !!idle.exited || idle.stops > 0 || idle.ends > 0], [true, 0, null, true],
        'the app-server with something going is left running with a last checkpoint, its input open, and the one with nothing going is stopped');
      eq(readJsonLines(log).filter((r) => r.method === 'thread/unsubscribe').length, 0, 'Codex is not told to let the conversations go');
      const t = busy.state.threads[y.id];
      const open = t.asks.filter((a) => !a.settled);
      eq([open.length, open.every((a) => a.params && a.at < t.turnFrom)], [2, true], 'the two requests asked between turns are kept with their parameters, being before where the next host reads from');

      /* The next host: the countdown is taken as started 4.9 s before. */
      const child = runners.takeOver(busy);
      child.kept.threads[y.id].asks.forEach((a) => { if (String(a.rpcId) === String(countId)) a.askedAt = Date.now() - 4900; });
      engineB = engineIn(runners, { env, dataDir, extra: { channels } });
      const r = await engineB.adopt([child]);
      const back = new Map(r.conversations.map((c) => [c.conv.id, c]));
      eq([back.size, back.has(x.id), back.has(y.id), back.has(z.id), r.conversations.every((c) => c.replaysTurn === '')], [2, true, true, false, true],
        'the next host takes on each conversation of the app-server left running, none with a turn to tell again');
      const x2 = back.get(x.id).conv;
      const y2 = back.get(y.id).conv;
      const xb = watch(x2);
      const yb = watch(y2);
      r.start();
      await until(() => xb.some((e) => e.type === 'queue'));
      const q = xb.filter((e) => e.type === 'queue').pop();
      eq([q.items.length, q.paused, x2.queued().items[0] && x2.queued().items[0].mine], [1, 'interrupted', true], 'Codex\'s queue is read again: the message left in it, the queue paused by the stop, and queued from here');
      await until(() => readJsonLines(log).some((l) => l.answer === countId));
      const answers = readJsonLines(log).filter((l) => l.answer === countId);
      eq([answers.length, answers[0] && answers[0].result && answers[0].result.action, yb.filter((e) => e.type === 'question').length],
        [1, 'decline', 0], 'a request with a countdown is answered when its time is up, counted from when it was first asked, and not shown again');
      const settled = yb.filter((e) => e.type === 'questionSettled');
      eq(settled.map((e) => [e.requestId, e.action, e.timedOut]), [[String(countId), 'decline', true]], 'and its settling is told as it would have been');
      eq(y2.respondQuestion(String(formId), { action: 'accept', content: { name: 'Ann' } }), true, 'the form still open is answered here');
      await until(() => readJsonLines(log).some((l) => l.answer === formId));
      eq(readJsonLines(log).filter((l) => l.answer === formId).map((l) => l.result), [{ action: 'accept', content: { name: 'Ann' }, _meta: null }],
        'its answer goes to the app-server once, under the id it was asked with');
      const end = await x2.send('go on');
      eq([end.reason, busy.lines.filter((l) => /"method":"initialize"/.test(l)).length, x2._server.pid, busy.exited], ['endTurn', 1, busy.proc.pid, null],
        'a message sent then starts its turn in the same app-server, which is not sent initialize again');
      eq(engineB.appServers().map((a) => a.pid), [busy.proc.pid], 'and the app-server is the channel\'s own in the next host');
    } finally {
      await engineA.dispose().catch(() => {});
      if (engineB) await engineB.dispose().catch(() => {});
      runners.stopAll();
    }
  });
  /* ── a turn running as the host hands over ── */
  /* Events as two hosts tell them alike: without their times and the bookkeeping a host gives as it reads on (the slash
     commands, the options, the queue), with their fields in one order. */
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const noAt = (evs) => evs.filter((e) => !['commands', 'options', 'queue'].includes(e.type)).map((e) => { const { at, ...rest } = e; return sorted(rest); });
  const answersTo = (log, id) => readJsonLines(log).filter((l) => l.answer === id);
  const users = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => e.text);
  const logged = (log, method) => readJsonLines(log).filter((l) => l.method === method).length;
  /* Two engines on the stand-in with Codex's queue (conv.js) and requests asked at will (adopt.js), the second taking
     over from the first through `runners`. */
  const pair = () => {
    const fs = require('fs');
    const runners = createFakeRunners();
    const log = path.join(tmp('codex-adopt-log4'), 'requests.jsonl');
    const state = path.join(tmp('codex-adopt-state4'), 'state.json');
    fs.writeFileSync(state, '{}');
    fs.writeFileSync(log, '');
    const env = { FAKE_CODEX_EXTRA: [adoptFake, convFake].join(path.delimiter), FAKE_CONV_STATE: state, FAKE_CODEX_LOG: log };
    const dataDir = tmp('codex-adopt-data4');
    const make = (e = env, extra = {}) => engineIn(runners, { env: e, dataDir, extra });
    return { runners, log, env, make };
  };
  /* Every line the app-server wrote before it answers this request has been read once the answer comes. */
  const readOn = (conv) => conv._server.request('fake/pid', {});
  await section('a turn running with requests answered and open is told again from its start in the next host', async () => {
    const { runners, log, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      const holding = x.send('hold');
      await until(() => x.status === 'working');
      const ask1 = (await x._server.request('fake/ask', { threadId: x.id, kind: 'form' })).id;
      await until(() => xa.some((e) => e.type === 'question' && e.requestId === String(ask1)));
      x.respondQuestion(String(ask1), { action: 'accept', content: { name: 'Ann' } });
      await until(() => answersTo(log, ask1).length === 1);
      const ask2 = (await x._server.request('fake/ask', { threadId: x.id, kind: 'form' })).id;
      await until(() => xa.some((e) => e.type === 'question' && e.requestId === String(ask2)));
      const prog = runners.programs[0];
      await a.suspend();
      eq(await Promise.race([holding, wait(500).then(() => 'still')]), null, 'the send() of the running turn ends with nothing as the host hands over');
      const fromStart = xa.slice(xa.findIndex((e) => e.type === 'turnStart'));
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      eq([r.conversations.length, r.conversations[0].replaysTurn, x2.turnRunning], [1, fromStart[0].turnId, true],
        'the next host is told which turn runs, and the conversation is running before anything is read');
      const xb = watch(x2);
      r.start();
      await until(() => noAt(xb).length >= noAt(fromStart).length);
      eq(noAt(xb), noAt(fromStart), 'the turn is told again from its first event, event for event as the earlier host told it');
      eq(fromStart[0].unsolicited, undefined, 'its turnStart is the user\'s, as it was');
      eq(answersTo(log, ask1).length, 1, 'the request answered before is shown answered, and not answered again');
      eq(x2.respondQuestion(String(ask2), { action: 'accept', content: { name: 'Bo' } }), true, 'the one still open is answered in the next host');
      await until(() => answersTo(log, ask2).length === 1);
      eq(answersTo(log, ask2).map((l) => l.result.content), [{ name: 'Bo' }], 'its answer goes under the id Codex asked it with');
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      eq([xb.filter((e) => e.type === 'turnEnd').length, x2.turnRunning, prog.lines.filter((l) => /"method":"initialize"/.test(l)).length, prog.exited],
        [1, false, 1, null], 'the turn ends once in the same app-server, which was not sent initialize again');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a message steered into the running turn and one queued behind it', async () => {
    const { runners, log, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => xa.some((e) => e.type === 'turnStart'));
      const steered = x.send('steer this', { followUp: 'steer' });
      await until(() => xa.some((e) => e.type === 'userMessageTaken'));
      const queued = x.send('queued after');
      await until(() => xa.some((e) => e.type === 'queue' && e.items.length === 1));
      const prog = runners.programs[0];
      await a.suspend();
      eq([await Promise.race([steered, wait(300).then(() => 'still')]), await Promise.race([queued, wait(300).then(() => 'still')])], [null, null],
        'the send() of a message steered and of one in Codex\'s queue end with nothing: Codex has both');
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      r.start();
      await until(() => xb.some((e) => e.type === 'queue' && e.items.length === 1) && users(xb).length > 0);
      await readOn(x2);
      eq([users(xb), xb.filter((e) => e.type === 'userMessageTaken').length], [['steer this'], 1], 'the steered message is told again once, as taken into the turn');
      eq(x2.queued().items.map((i) => i.mine), [true], 'and the one in Codex\'s queue is listed as queued from here, as the earlier host listed it');
      await x2._server.request('fake/release', {});
      await until(() => xb.filter((e) => e.type === 'turnEnd').length === 2);
      eq([users(xb), readJsonLines(log).filter((l) => l.method === 'turn/start').length, readJsonLines(log).filter((l) => l.method === 'thread/queue/add').length],
        [['steer this', 'queued after'], 1, 1], 'the queued message starts its own turn once the turn ends, shown once, and nothing is sent to Codex again');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  /* Codex may answer turn/start before it says the turn has begun (turn/started). The stand-in holds that line back
     until a request of FAKE_CONV_STARTED_AFTER comes, so that a message is sent, or the host hands over, in between. */
  await section('a message steered after Codex answers turn/start and before the turn\'s start is read', async () => {
    const { runners, log, env, make } = pair();
    const a = make({ ...env, FAKE_CONV_STARTED_AFTER: 'turn/steer' });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working');
      eq(xa.some((e) => e.type === 'turnStart'), false, 'Codex has answered turn/start, and the turn\'s start is not read yet');
      const steered = x.send('steer this', { followUp: 'steer' });
      await until(() => xa.some((e) => e.type === 'userMessageTaken'));
      const at = (type, text) => xa.findIndex((e) => e.type === type && (text === undefined || e.text === text));
      eq([at('userMessage', 'steer this') >= 0, at('userMessage', 'steer this') < at('turnStart')], [true, true],
        'the earlier host told the message before the turn\'s start, where what it told stays as the next host tells the turn again');
      const prog = runners.programs[0];
      await a.suspend();
      eq(await Promise.race([steered, wait(300).then(() => 'still')]), null, 'its send() ends with nothing as the host hands over');
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      r.start();
      await until(() => xb.some((e) => e.type === 'userMessageTaken'));
      await readOn(x2);
      eq([users(xb), xb.filter((e) => e.type === 'userMessageTaken').length], [[], 1], 'the next host tells it as taken into the turn, once, and does not tell the message again');
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      eq([users(xb), logged(log, 'turn/steer'), logged(log, 'turn/start')], [[], 1, 1], 'nor as the turn ends, and nothing is sent to Codex again');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a message queued after Codex answers turn/start and before the turn\'s start is read', async () => {
    const { runners, log, env, make } = pair();
    const a = make({ ...env, FAKE_CONV_STARTED_AFTER: 'thread/queue/add' });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working');
      eq(xa.some((e) => e.type === 'turnStart'), false, 'Codex has answered turn/start, and the turn\'s start is not read yet');
      const queued = x.send('queued after');
      await until(() => xa.some((e) => e.type === 'turnStart') && xa.some((e) => e.type === 'queue' && e.items.length === 1));
      const prog = runners.programs[0];
      const add = prog.lines.map((l) => JSON.parse(l)).find((l) => l.method === 'thread/queue/add');
      eq(prog.state.threads[x.id].base.mine, [add.params.clientUserMessageId], 'the state the turn began with has it as queued from here, as it was queued before the turn\'s start was read');
      await a.suspend();
      eq(await Promise.race([queued, wait(300).then(() => 'still')]), null, 'its send() ends with nothing: Codex has it');
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      r.start();
      await until(() => xb.some((e) => e.type === 'queue' && e.items.length === 1));
      eq(x2.queued().items.map((i) => i.mine), [true], 'the next host lists it as queued from here');
      await x2._server.request('fake/release', {});
      await until(() => xb.filter((e) => e.type === 'turnEnd').length === 2);
      eq([users(xb), logged(log, 'turn/start'), logged(log, 'thread/queue/add')], [['queued after'], 1, 1],
        'it starts its own turn once the turn ends, shown once, and nothing is sent to Codex again');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a message held here behind the running turn is left to whoever sends it again', async () => {
    const runners = createFakeRunners();
    const fs = require('fs');
    const log = path.join(tmp('codex-adopt-log5'), 'requests.jsonl');
    fs.writeFileSync(log, '');
    const a = engineIn(runners, { env: { FAKE_CODEX_LOG: log } });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      x.send('wait');
      await until(() => x.status === 'working');
      const second = x.send('second');
      /* Codex refused to queue it: only then is it held here. */
      await until(() => readJsonLines(log).some((l) => l.method === 'thread/queue/add'));
      await until(() => x.unsent().length === 1 && x.queued().items.length === 0);
      const prog = runners.programs[0];
      await a.suspend();
      eq([x.unsent().map((u) => u.text), await Promise.race([second, wait(300).then(() => 'still')])], [['second'], 'still'],
        'a message this conversation held, as Codex has no queue, is listed as never sent, and its send() is not answered');
      b = engineIn(runners, { env: { FAKE_CODEX_LOG: log } });
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      r.start();
      await x2.abort();
      await until(() => !x2.turnRunning);
      eq(readJsonLines(log).filter((l) => l.method === 'turn/start').length, 1, 'and the next host does not send it');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a host that stopped without handing over, its checkpoint written as a turn/start went out', async () => {
    const { runners, log, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working' && xa.some((e) => e.type === 'turnStart'));
      const prog = runners.programs[0];
      const at = prog.lines.findIndex((l) => /"method":"turn\/start"/.test(l));
      const child = runners.takeOver(prog);
      child.kept = JSON.parse(JSON.stringify(prog.states[prog.kept[at] - 1]));
      b = make();
      const r = await b.adopt([child]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      eq([r.conversations[0].replaysTurn, x2.turnRunning], ['', false], 'a turn/start on its way has no turn to tell again');
      r.start();
      await until(() => xb.some((e) => e.type === 'turnStart'));
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      await readOn(x2);
      const start = xb.find((e) => e.type === 'turnStart');
      eq([start.unsolicited, xb.filter((e) => e.type === 'turnEnd').length, readJsonLines(log).filter((l) => l.method === 'turn/start').length, x2.turnRunning],
        [undefined, 1, 1, false], 'its answer and its turn are read as they come: the turn is the user\'s, ends once, and the message is not sent again');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('requests the host before sent after its last checkpoint', async () => {
    const { runners, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      await x.send('hi');
      const prog = runners.programs[0];
      /* The checkpoint as it is now; then the host before asks Codex 300 more things and has them answered, more than the
         next host asks as it opens the conversation. */
      const child = runners.takeOver(prog);
      await Promise.all(Array.from({ length: 300 }, () => x._server.request('thread/read', { threadId: x.id, includeTurns: false })));
      b = make();
      const r = await b.adopt([child]);
      const x2 = r.conversations[0].conv;
      /* Asked before the output is read again, as the parts of the next host ask as they open the conversation. */
      const asking = Promise.all(Array.from({ length: 10 }, () => x2._server.request('fake/pid', {})));
      r.start();
      const mine = await asking;
      eq(mine.map((m) => m && m.pid), Array.from({ length: 10 }, () => prog.proc.pid),
        'the next host numbers its requests past those, so that none of its own takes an answer the app-server gave the host before');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a message for Codex\'s queue that the host before never wrote', async () => {
    const { runners, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      await x.send('hi');
      const prog = runners.programs[0];
      /* Its checkpoint as written just before the request went out, the host before stopping then: under an id neither
         that host nor the next one numbers a request of its own with. */
      const child = runners.takeOver(prog);
      const t = child.kept.threads[x.id];
      t.reqs.push({ id: child.kept.nextId + 500000, method: 'thread/queue/add', clientId: 'never-written', answeredAt: null });
      t.base.mine.push('never-written');
      b = make(undefined, { recoverMs: 50 });
      const r = await b.adopt([child]);
      const x2 = r.conversations[0].conv;
      eq(x2._runsHere(), true, 'the message counts as queued from here while its answer may still come');
      r.start();
      await until(() => !x2._runsHere());
      eq([x2.queued().items, x2.turnRunning], [[], false], 'once none comes, it is no longer taken as queued from here, and nothing of it keeps the app-server going');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('the start of the running turn is no longer kept with the output', async () => {
    const { runners, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => xa.some((e) => e.type === 'turnStart'));
      const prog = runners.programs[0];
      await a.suspend();
      runners.keepFrom(prog, prog.out.length);
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      r.start();
      await until(() => xb.some((e) => e.type === 'turnStart'));
      eq([xb.some((e) => e.type === 'userMessage' && e.text === 'hold'), xb.some((e) => e.type === 'toast'), prog.exited, prog.stops],
        [true, true, null, 0], 'the turn is told from Codex\'s record as far as it has gone, and the app-server is not stopped');
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      eq([xb.filter((e) => e.type === 'turnEnd').length, x2.turnRunning], [1, false], 'and it ends there once');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a turn whose start is not read yet as the host hands over', async () => {
    const { runners, env, make } = pair();
    const a = make({ ...env, FAKE_CONV_STARTED_AFTER: 'fake/started' });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working');
      eq(xa.some((e) => e.type === 'turnStart'), false, 'Codex has answered turn/start, and the turn\'s start is not read yet');
      const prog = runners.programs[0];
      await a.suspend();
      const t = prog.state.threads[x.id];
      eq([!!t.turn, t.turn && t.turn.asked, t.turnFrom === prog.state.offset], [true, true, true],
        'the last checkpoint keeps the turn as the one that runs, asked for here, from where the host read to');
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      eq([r.conversations[0].replaysTurn === (t.turn && t.turn.turnId), x2.turnRunning], [true, true], 'the next host is told the turn runs, and the conversation is running');
      const xb = watch(x2);
      r.start();
      await x2._server.request('fake/started', {});
      await until(() => xb.some((e) => e.type === 'turnStart'));
      eq(xb.find((e) => e.type === 'turnStart').unsolicited, undefined, 'the turn\'s start, read in the next host, is of the turn the user asked for');
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      await readOn(x2);
      eq([xb.filter((e) => e.type === 'turnEnd').length, x2.turnRunning, prog.exited], [1, false, null], 'and it ends there once');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('a turn whose start is not read yet as the host hands over, and no longer kept with the output', async () => {
    const { runners, env, make } = pair();
    const a = make({ ...env, FAKE_CONV_STARTED_AFTER: 'fake/started' });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working');
      eq(xa.some((e) => e.type === 'turnStart'), false, 'Codex has answered turn/start, and the turn\'s start is not read yet');
      const prog = runners.programs[0];
      await a.suspend();
      /* Codex says the turn has begun while no host reads its output, and the runner drops that line. */
      prog.proc.stdin.write(`${JSON.stringify({ id: 990001, method: 'fake/started', params: {} })}\n`);
      await until(() => prog.out.includes('"id":990001'));
      runners.keepFrom(prog, prog.out.length);
      b = make();
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      const xb = watch(x2);
      r.start();
      await until(() => xb.some((e) => e.type === 'turnStart'));
      eq([xb.some((e) => e.type === 'userMessage' && e.text === 'hold'), xb.some((e) => e.type === 'toast'), !xb.find((e) => e.type === 'turnStart').unsolicited, prog.exited, prog.stops],
        [true, true, true, null, 0], 'the turn is told from Codex\'s record as the user\'s, and the app-server is not stopped');
      await x2._server.request('fake/release', {});
      await until(() => xb.some((e) => e.type === 'turnEnd'));
      await readOn(x2);
      eq([xb.filter((e) => e.type === 'turnEnd').length, x2.turnRunning], [1, false], 'and it ends there once');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('the channel starts Codex otherwise in the next host', async () => {
    const { runners, log, env, make } = pair();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      await x.send('hi');
      const xa = watch(x);
      const ask = (await x._server.request('fake/ask', { threadId: x.id, kind: 'form' })).id;
      await until(() => xa.some((e) => e.type === 'question' && e.requestId === String(ask)));
      const prog = runners.programs[0];
      await a.suspend();
      b = make({ ...env, FAKE_CODEX_OTHER: '1' });
      const r = await b.adopt([runners.takeOver(prog)]);
      const x2 = r.conversations[0].conv;
      r.start();
      await until(() => !x2._replaying());
      await readOn(x2);
      eq([b.appServers().length, x2._server.pid, prog.exited], [0, prog.proc.pid, null], 'the app-server taken on takes no new turn, and the conversation waits there while its request is open');
      x2.respondQuestion(String(ask), { action: 'accept', content: { name: 'Cy' } });
      await until(() => runners.programs.length === 2 && x2._server.pid === runners.programs[1].proc.pid);
      await until(() => !!prog.exited);
      eq([answersTo(log, ask).length, x2._server.pid === runners.programs[1].proc.pid, !!prog.exited], [1, true, true],
        'once answered, the conversation goes on in the app-server the channel starts now, and the old one stops');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  /* ── who holds a conversation of an app-server taken on ── */
  await section('the host that took an app-server on holds its conversations', async () => {
    const fs = require('fs');
    const H = require(path.join(dir, 'holders.js'));
    const proc = tmp('codex-adopt-proc');
    const hosts = tmp('codex-adopt-hosts');
    const put = (pid, ppid, argv, env = null) => {
      fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
      fs.writeFileSync(path.join(proc, String(pid), 'cmdline'), `${argv.join('\0')}\0`);
      fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (x) S ${ppid} 0 0`);
      if (env) fs.writeFileSync(path.join(proc, String(pid), 'environ'), `${env.join('\0')}\0`);
    };
    const A = '01a2abcd-0000-7000-8000-0000000000aa';
    const B = '01a2abcd-0000-7000-8000-0000000000bb';
    /* Host 89, which started app-server 91, is gone; host 90 took it on. */
    put(90, 1, ['/usr/bin/node', '/home/u/.agent-tower/host/1.0.1-abc/src/agent-host/main.js']);
    put(91, 1, ['/usr/bin/codex', 'app-server'], [`${H.HOST_ENV}=89`]);
    const kind = (threadId, hostPid = 10) => H.holderKind(91, { proc, hostPid, hosts, threadId });
    eq(kind(A), 'agentTowerGone', 'with no host naming it, an app-server whose host is gone is letting go');
    H.writeHostRecord(hosts, { pid: 90, open: [A], closed: { [B]: Date.now() - 1000 }, servers: [91] });
    eq([kind(A), kind(B), kind(A, 90)], ['agentTowerBackground', 'agentTowerBackgroundLeaving', 'agentTowerHere'],
      'once a running host\'s record names it among its app-servers, it is that host\'s: keeping a conversation open, letting one go, and its own to that host');
    const hs = H.holdersOfThread(A, { proc, hostPid: 10, hosts, text: `1: FLOCK ADVISORY WRITE 91 08:01:123 0 EOF`, stat: () => ({ dev: 0x801n, ino: 123n }) });
    eq(hs.map((h) => [h.pid, h.kind, h.leaving]), [[91, 'agentTowerBackground', false]], 'and the list of its holders has it kept open in the background process, not let go of');
  });
  await section('the host records as an app-server is taken on', async () => {
    const H = require(path.join(dir, 'holders.js'));
    const runners = createFakeRunners();
    const dataDir = tmp('codex-adopt-data6');
    const hosts = path.join(dataDir, H.HOSTS_DIR);
    const a = engineIn(runners, { dataDir, extra: { hostPid: 2147480001 } });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const y = await a.createSession('/w', { model: 'codex/gpt-test' });
      x.send('wait');
      await until(() => x.status === 'working');
      await y.send('hi');
      const prog = runners.programs[0];
      await a.suspend();
      const before = H.readHostRecord(hosts, 2147480001);
      eq([!!before && before.stopping, before && before.open.sort(), before && before.servers], [false, [x.id, y.id].map((v) => v.toLowerCase()).sort(), [prog.proc.pid]],
        'a host that hands over leaves its record as it was, its conversations open and not stopping');
      b = engineIn(runners, { dataDir, extra: { hostPid: 2147480002 } });
      const r = await b.adopt([runners.takeOver(prog)]);
      r.start();
      await until(() => !!H.readHostRecord(hosts, 2147480002) && !H.readHostRecord(hosts, 2147480001));
      const mine = H.readHostRecord(hosts, 2147480002);
      eq([H.readHostRecord(hosts, 2147480001), mine && mine.open.sort(), mine && mine.servers], [null, [x.id, y.id].map((v) => v.toLowerCase()).sort(), [prog.proc.pid]],
        'the host that takes the app-server on names it and its conversations in its own record, and the record of the host before, which names nothing more, goes');
      await r.conversations.find((c) => c.conv.id === x.id).conv.abort();
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
  /* ── a real codex app-server, AGENT_TOWER_REAL_CODEX naming its program ── */
  const realCodex = process.env.AGENT_TOWER_REAL_CODEX || '';
  if (!realCodex) note('the real codex app-server is checked where AGENT_TOWER_REAL_CODEX names its program');
  else {
    await section('a real codex app-server left to the next host and taken on there', async () => {
      const runners = createFakeRunners();
      const codexHome = tmp('codex-adopt-real-home');
      const work = tmp('codex-adopt-real-work');
      const channels = () => [{ name: 'Real', program: realCodex, args: [], env: { CODEX_HOME: codexHome } }];
      const a = createEngine({ home: tmp('codex-adopt-real-h'), dataDir: tmp('codex-adopt-real-d'), channels, env: process.env, spawn: runners.spawn, serverIdleMs: 0, initTimeoutMs: 60000 });
      let b = null;
      try {
        const x = await a.createSession(work, {});
        const prog = runners.programs[0];
        /* Nothing runs a turn without a model: the conversation is taken as having something going. */
        x._runsHere = () => true;
        await a.suspend();
        eq([prog.state && prog.state.suspended, prog.ends, prog.exited], [true, 0, null], 'the real app-server is left running for the next host, its input open');
        b = createEngine({ home: tmp('codex-adopt-real-h2'), dataDir: tmp('codex-adopt-real-d2'), channels, env: process.env, spawn: runners.spawn, serverIdleMs: 0 });
        const r = await b.adopt([runners.takeOver(prog)]);
        r.start();
        const x2 = r.conversations[0] && r.conversations[0].conv;
        eq([r.conversations.length, x2 && x2.id], [1, x.id], 'the next host takes its conversation on');
        let again = null;
        try { await x2._server.request('initialize', { clientInfo: { name: 'agent_tower', title: null, version: '0' }, capabilities: { experimentalApi: true } }); } catch (e) { again = e; }
        eq([again && again.code, again && again.message], [-32600, 'Already initialized'], 'Codex refuses a second initialize on the connection it has, which is why a host taking it on sends none');
        x2._server.rpc.reply(987654321, { decision: 'accept' });
        x2._server.rpc.reply('not-asked', null);
        const read = await x2._server.request('thread/read', { threadId: x.id, includeTurns: false });
        eq([read && read.thread && read.thread.id, prog.exited, x2._server.pid], [x.id, null, prog.proc.pid],
          'an answer to a request Codex is not waiting for is passed over: the app-server goes on and answers the next request, the same process');
      } finally {
        await a.dispose().catch(() => {});
        if (b) await b.dispose().catch(() => {});
        runners.stopAll();
      }
    });
  }
  await section('a checkpoint the engine cannot take on', async () => {
    const runners = createFakeRunners();
    const engine = engineIn(runners);
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('hello');
      const prog = runners.programs[0];
      const child = runners.takeOver(prog);
      child.kept.format = 99;
      const engineB = engineIn(runners);
      const r = await engineB.adopt([child]);
      await until(() => prog.stops > 0);
      eq([r.conversations.length, prog.stops > 0], [0, true], 'a checkpoint of a format the engine does not know is not taken on: its program is stopped, and no conversation comes back');
      await engineB.dispose();
    } finally { await engine.dispose().catch(() => {}); runners.stopAll(); }
  });
  await section('an engine whose app-server keeps no checkpoint', async () => {
    const engine = createEngine({ home: tmp('codex-adopt-home2'), channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: {} }], env: process.env });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const end = await conv.send('hello');
      eq([end.reason, conv._server.durable], ['endTurn', false], 'a conversation of an app-server started without a runner runs as before, and keeps nothing');
    } finally { await engine.dispose(); }
  });
};
