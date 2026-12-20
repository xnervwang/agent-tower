// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server (test/fake-codex-app-server.js) takes each line after the one before it, as Codex does: a
 * line read together with the answer to one of its requests is handled once the module that asked has gone on from that
 * answer. In each section the answers and the line that depends on them reach the stand-in in one read
 * (test/lib/joined-reads.js); the section checks first that they did, in the order they were sent, and then what that
 * line found. Three sections talk to the stand-in directly, through the requests its modules give the checks; two go
 * through the Codex engine, with the lines it sends right after an answer: the words of a denial, and a stop.
 */
const path = require('path');
const cp = require('child_process');
const { readJsonLines } = require('../lib/jsonl');

/* How long a section waits for what it waits on. A working stand-in answers in well under a second; this only turns a
   stand-in that never answers into a failure. */
const LIMIT_MS = 20000;
const LATE = Symbol('late');
const WORDS = 'Use the staging table instead';

/* What `promise` gives, or LATE once LIMIT_MS has passed. */
const within = (promise) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(LATE), LIMIT_MS);
  Promise.resolve(promise).then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve(LATE); });
});

/* From the first read in `file` (JOINED_READS_LOG) that has kinds[0], its lines that are among `kinds`, in order. */
function joinedIn(file, kinds) {
  const batch = readJsonLines(file).find((r) => r.lines.includes(kinds[0]));
  return batch ? batch.lines.filter((l) => kinds.includes(l)) : [];
}

/* A stand-in started on its own with the modules `extra` (FAKE_CODEX_EXTRA), its answers held until a line with method
   `until` (JOINED_READS_UNTIL). next(pred) is the first line it wrote that `pred` takes and no earlier next() took. */
function standIn(root, dir, extra, until) {
  const reads = path.join(dir, 'reads.jsonl');
  const child = cp.spawn(process.execPath, ['-r', path.join(root, 'test', 'lib', 'joined-reads.js'), path.join(root, 'test', 'fake-codex-app-server.js'), 'app-server'],
    { env: { ...process.env, FAKE_CODEX_EXTRA: extra, JOINED_READS_UNTIL: until, JOINED_READS_LOG: reads }, stdio: ['pipe', 'pipe', 'inherit'] });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  const seen = [];
  const taken = new Set();
  const looks = new Set();
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      seen.push(JSON.parse(line));
      for (const look of [...looks]) look();
    }
  });
  const next = (pred) => within(new Promise((resolve) => {
    const look = () => {
      const m = seen.find((x) => !taken.has(x) && pred(x));
      if (!m) return false;
      taken.add(m);
      looks.delete(look);
      resolve(m);
      return true;
    };
    if (!look()) looks.add(look);
  }));
  let n = 0;
  const write = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  return {
    write,
    /* Sends a request and gives its id. */
    request: (method, params) => { const id = `check-${++n}`; write({ id, method, params }); return id; },
    answerTo: (id) => next((m) => m.id === id && !m.method),
    /* The next request the stand-in sends itself, `method` or any. */
    asked: (method) => next((m) => typeof m.id === 'number' && !!m.method && (!method || m.method === method)),
    joined: (...kinds) => joinedIn(reads, kinds),
    stop: async () => { child.stdin.end(); if ((await within(exited)) === LATE) child.kill(); },
  };
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const mod = (...names) => names.map((f) => path.join(root, 'test', 'fake-codex', f)).join(path.delimiter);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const got = (v, what) => { if (!v || v === LATE) throw new Error(`no ${what} within ${LIMIT_MS} ms`); return v; };

  await section('bgturn', async () => {
    const s = standIn(root, tmp('fake-order-bgturn'), mod('bgturn.js'), 'test/answers');
    try {
      got(await s.answerTo(s.request('turn/start', { threadId: 'thread-bgturn', input: [{ type: 'text', text: 'bgturn countdown' }] })), 'answer to turn/start');
      const first = got(await s.asked('mcpServer/elicitation/request'), 'first request');
      const second = got(await s.asked('mcpServer/elicitation/request'), 'second request');
      s.write({ id: first.id, result: { action: 'accept', content: {}, _meta: null } });
      s.write({ id: second.id, result: { action: 'decline', content: null, _meta: null } });
      const log = got(await s.answerTo(s.request('test/answers', {})), 'answer to test/answers');
      eq(s.joined(`answer ${first.id}`, `answer ${second.id}`, 'test/answers'), [`answer ${first.id}`, `answer ${second.id}`, 'test/answers'],
        'bgturn: the two answers and test/answers reach the stand-in in one read, in that order');
      eq(((log.result && log.result.answers) || []).map((a) => a && a.action), ['accept', 'decline'], 'bgturn: test/answers, read with them, has both answers');
    } finally { await s.stop(); }
  });

  await section('cxbgstop', async () => {
    const s = standIn(root, tmp('fake-order-cxbgstop'), mod('cxbgstop.js'), 'test/bgLog');
    try {
      got(await s.answerTo(s.request('turn/start', { threadId: 'thread-kid', input: [{ type: 'text', text: 'bgask spawn' }] })), 'answer to turn/start');
      got(await s.answerTo(s.request('test/bgAsk', { threadId: 'thread-kid' })), 'answer to test/bgAsk');
      const q = got(await s.asked('item/commandExecution/requestApproval'), 'request of the sub-agent');
      s.write({ id: q.id, result: { decision: 'accept' } });
      const list = s.request('thread/list', { ancestorThreadId: 'thread-kid' });
      const log = s.request('test/bgLog', {});
      const listed = got(await s.answerTo(list), 'answer to thread/list');
      const logged = got(await s.answerTo(log), 'answer to test/bgLog');
      eq(s.joined(`answer ${q.id}`, 'thread/list', 'test/bgLog'), [`answer ${q.id}`, 'thread/list', 'test/bgLog'],
        'cxbgstop: the approval, thread/list and test/bgLog reach the stand-in in one read, in that order');
      eq(listed.result && listed.result.data && listed.result.data[0] && listed.result.data[0].status, { type: 'active', activeFlags: [] },
        'cxbgstop: thread/list, read with the approval, gives the sub-agent as no longer waiting on it');
      eq(logged.result && logged.result.answers, ['accept'], 'cxbgstop: test/bgLog, read with it, has the answer');
    } finally { await s.stop(); }
  });

  await section('stop', async () => {
    const s = standIn(root, tmp('fake-order-stop'), mod('stop.js'), 'test/stopLog');
    try {
      const start = got(await s.answerTo(s.request('turn/start', { threadId: 'thread-stop', input: [{ type: 'text', text: 'stop: requests' }] })), 'answer to turn/start');
      const turnId = start.result.turn.id;
      const asks = [];
      for (let i = 0; i < 4; i++) asks.push(got(await s.asked(), `request ${i + 1} of 4`));
      const RESULTS = { 'item/commandExecution/requestApproval': { decision: 'decline' }, 'item/permissions/requestApproval': { permissions: {}, scope: 'turn' },
        'item/tool/requestUserInput': { answers: {} }, 'mcpServer/elicitation/request': { action: 'decline', content: null, _meta: null } };
      for (const a of asks) s.write({ id: a.id, result: RESULTS[a.method] || null });
      const stopped = s.request('turn/interrupt', { threadId: 'thread-stop', turnId });
      const log = s.request('test/stopLog', {});
      got(await s.answerTo(stopped), 'answer to turn/interrupt');
      const logged = got(await s.answerTo(log), 'answer to test/stopLog');
      const kinds = [...asks.map((a) => `answer ${a.id}`), 'turn/interrupt', 'test/stopLog'];
      eq(s.joined(...kinds), kinds, 'stop: the four answers, turn/interrupt and test/stopLog reach the stand-in in one read, in that order');
      eq(((logged.result && logged.result.order) || []).map((e) => e.answer || (e.interrupt ? 'interrupt' : JSON.stringify(e))), [...asks.map((a) => a.method), 'interrupt'],
        'stop: test/stopLog, read with them, has the four answers and then the stop');
    } finally { await s.stop(); }
  });

  /* A Codex engine whose stand-in has the deny-words turns (test/fake-codex/deny-words.js) and holds an answer until a
     line with method `until`. */
  const denying = async (name, until, fn) => section(name, async () => {
    const dir = tmp('fake-order-deny');
    const reads = path.join(dir, 'reads.jsonl');
    const engine = createEngine({ env: process.env, channels: () => [{ name: 'Test', program: process.execPath, args: ['-r', path.join(root, 'test', 'lib', 'joined-reads.js'), fake],
      env: { FAKE_CODEX_EXTRA: mod('deny-words.js', 'approvals.js'), FAKE_CODEX_LOG: path.join(dir, 'requests.jsonl'), JOINED_READS_UNTIL: until, JOINED_READS_LOG: reads } }] });
    try {
      const conv = await engine.createSession('/w');
      const evs = [];
      const looks = new Set();
      conv.on((ev) => { evs.push(ev); for (const look of [...looks]) look(); });
      const when = (pred) => within(new Promise((resolve) => {
        const look = () => { const v = pred(); if (!v) return false; looks.delete(look); resolve(v); return true; };
        if (!look()) looks.add(look);
      }));
      const end = conv.send('deny command');
      const ask = got(await when(() => evs.find((e) => e.type === 'permission')), 'request for "deny command"');
      const replied = () => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
      try {
        await fn({ conv, ask, end, replied, when, joined: (...kinds) => joinedIn(reads, kinds) });
      } finally { conv.dispose(); }
    } finally { await engine.dispose(); }
  });

  await denying('deny-words: a denial with words', 'turn/steer', async ({ conv, ask, end, replied, when, joined }) => {
    if (conv.respondPermission(ask.requestId, 'decline', WORDS) !== true) throw new Error('the request was not answered');
    const ended = await within(end);
    await when(() => replied().includes(`Instead: ${WORDS}`));
    eq(joined(`answer ${ask.requestId}`, 'turn/steer'), [`answer ${ask.requestId}`, 'turn/steer'],
      'deny-words: the denial and the turn/steer with its words reach the stand-in in one read, in that order');
    eq(ended === LATE ? 'still running' : ended && ended.reason, 'endTurn', 'deny-words: the turn the words were steered into ends');
    eq(replied().includes(`Instead: ${WORDS}`), true, 'deny-words: the model reads the words in that turn');
  });

  await denying('deny-words: a denial and a stop right after it', 'turn/interrupt', async ({ conv, ask, end, replied, joined }) => {
    if (conv.respondPermission(ask.requestId, 'decline') !== true) throw new Error('the request was not answered');
    /* The answer goes out through promise callbacks (src/engines/codex/rpc.js); these turns of the event loop have
       them all run, so that the stop is written after it. */
    for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
    const stopping = conv.abort();
    const ended = await within(end);
    await within(stopping);
    eq(joined(`answer ${ask.requestId}`, 'turn/interrupt'), [`answer ${ask.requestId}`, 'turn/interrupt'],
      'deny-words: the denial and the stop\'s turn/interrupt reach the stand-in in one read, in that order');
    eq(ended === LATE ? 'still running' : ended && ended.reason, 'aborted', 'deny-words: the stop ends the turn as interrupted');
    eq(replied().includes('was denied'), false, 'deny-words: the turn does not go on to a reply of its own');
  });
};
