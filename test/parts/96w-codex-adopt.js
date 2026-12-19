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

module.exports = async ({ eq, ok, bad, wait, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createRpc, NO_ANSWER } = require(path.join(dir, 'rpc.js'));
  const { adoptAppServer } = require(path.join(dir, 'app-server.js'));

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
    await wait(5);
    eq(seen, [['a', 'é', 100, 100 + b.length], ['b', 2, 100 + b.length, 100 + b.length + 33]],
      'each line is counted in bytes, a character split between two chunks and a carriage return among them, and its start is known while it is taken');
  }
  {
    const { child, sent } = pipeChild();
    const rpc = createRpc(child, { nextId: 5000 });
    let heard = 0;
    const a = rpc.request('thread/read', {}, { onId: (id) => { heard = id; } });
    await wait(5);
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
    await wait(5);
    eq([later, sent.length], [42, 0], 'a request onRequest leaves with NO_ANSWER gets no answer at once');
  }
  {
    const { child, sent } = pipeChild();
    const rpc = createRpc(child, {});
    rpc.reply(42, { decision: 'accept' });
    rpc.replyError(43, { code: -32601, message: 'no' });
    await wait(5);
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
    await wait(5);
    eq(notes, [['turn/started', 300]], 'its lines are placed from the byte it was taken on at');
    const r = h.request('thread/read', {});
    await wait(5);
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
};
