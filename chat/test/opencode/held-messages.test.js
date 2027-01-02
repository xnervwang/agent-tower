// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages sent while an OpenCode turn runs: each is held at once, a userMessage with `held` and an id of the
 * engine's own (`ownId`), with a `queue` event naming the held ones; its turn takes it up with a userMessage of the same
 * id. takeBack() withdraws one ('takenBack'), sendNow() (the page's Send all now) stops the running turn so that every
 * message held then goes next, all of them in one prompt, the earliest first, sendOne() (its Send now) so that one alone
 * goes next and the others after it in order, a stop drops them ('discarded') and letting the conversation go before
 * they went withdraws them as 'unsent'. The stand-in for
 * `opencode acp` keeps each prompt it is sent, answers session/prompt only when the test says so, and session/cancel
 * with a cancelled turn.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createOpenCode } = require('../../src/opencode');
const vm = require('../../src/ui/view-model');
const { receive } = require('../../../src/delivery-receipt');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 300; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function fakeAcp(n) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 71000 + n;
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const prompts = new Map();
  let sessions = 0;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code, signal) => {
    if (child.exitCode !== null) return;
    clearInterval(alive);
    child.exitCode = code === null ? 1 : code;
    child.signalCode = signal || null;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, signal || null); });
  };
  child.kill = (signal) => { exit(null, signal || 'SIGTERM'); return true; };
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      const p = msg.params || {};
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: `ses_heldTest${n}x${++sessions}`, configOptions: [] });
      else if (msg.method === 'session/prompt') prompts.set(p.sessionId, msg.id);
      else if (msg.method === 'session/cancel') { if (prompts.has(p.sessionId)) reply(prompts.get(p.sessionId), { stopReason: 'cancelled' }); }
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return {
    child,
    got,
    texts: (id) => got.filter((m) => m.method === 'session/prompt' && m.params.sessionId === id).map((m) => m.params.prompt.filter((b) => b.type === 'text').map((b) => b.text).join('')),
    cancelled: (id) => got.filter((m) => m.method === 'session/cancel' && m.params.sessionId === id).length,
    finish: (id) => reply(prompts.get(id), { stopReason: 'end_turn' }),
  };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-held-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: () => { const a = fakeAcp(agents.length); agents.push(a); return { child: a.child, stderrTail: () => '', args: ['acp'] }; },
    execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0,
    stopWaitMs: 2000,
    log: () => {},
  });
  t.after(() => oc.dispose());
  return { oc, agents };
}

/* A conversation with its events, and the chat view built from them. */
async function opened(oc) {
  const s = await oc.createSession('/w');
  const events = [];
  let state = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s.on((ev) => {
    events.push(ev);
    state = vm.reduce(state, ev.type === 'queue' ? { type: 'ui.heldActions', messageIds: ev.messageIds, sendNow: true } : ev, Date.now());
  });
  return { s, events, view: () => state };
}
const shown = (events) => events.filter((e) => e.type === 'userMessage' || e.type === 'userMessageWithdrawn' || e.type === 'queue' || e.type === 'turnEnd')
  .map((e) => (e.type === 'userMessage' ? [e.held ? 'held' : 'message', e.text, e.messageId || '']
    : e.type === 'userMessageWithdrawn' ? ['withdrawn', e.reason, e.messageId] : e.type === 'queue' ? ['queue', ...e.messageIds] : ['end', e.reason]));

test('a message sent while a turn runs is held at once, and its turn takes it up under the same id', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  const held = events.find((e) => e.type === 'userMessage' && e.held);
  assert.ok(held && held.ownId === true && /^held:/.test(held.messageId), 'held with an id of the engine\'s own');
  assert.deepEqual(view().held.map((x) => x.text), ['Second.']);
  assert.deepEqual(view().heldActions.ids, [held.messageId]);
  assert.deepEqual(s.queued(), [{ messageId: held.messageId, text: 'Second.', attachments: [] }]);
  assert.deepEqual(s.queueActions(), { takeBack: true, sendNow: true, sendOne: true });
  agents[0].finish(s.id);
  await first;
  await until(() => agents[0].texts(s.id).length === 2, 'the second prompt');
  agents[0].finish(s.id);
  await second;
  const firstId = events.find((e) => e.type === 'userMessage' && e.text === 'First.').messageId;
  assert.match(firstId, /^sent:/, 'the first, which begins its turn at once, has an id of the engine\'s own as well');
  assert.deepEqual(shown(events), [['message', 'First.', firstId], ['held', 'Second.', held.messageId], ['queue', held.messageId], ['end', 'endTurn'],
    ['message', 'Second.', held.messageId], ['queue'], ['end', 'endTurn']]);
  assert.deepEqual(view().held, []);
  assert.deepEqual(view().items.filter((it) => it.kind === 'user').map((it) => [it.text, it.messageId]), [['First.', undefined], ['Second.', undefined]],
    'one item each, the second at the end of the log');
});

test('a message relayed while the turn runs counts as taken at once, without waiting out the grace', async (t) => {
  const { oc, agents } = setup(t);
  const { s } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const text = 'Sent by the supervisor "Night" for the user:\nCheck the logs.';
  const r = receive(s, () => s.send(text), { engine: 'opencode', text, graceMs: 60000, waitMs: 60000 });
  const got = await Promise.race([r.result, new Promise((res) => setTimeout(() => res(null), 2000))]);
  /* Held, and named in the queue event that comes with it: either says so at once. */
  assert.ok(got && got.taken === true && ['held', 'queued'].includes(got.how), JSON.stringify(got));
  agents[0].finish(s.id);
  await first;
  await until(() => agents[0].texts(s.id).length === 2, 'the relayed prompt');
  agents[0].finish(s.id);
  await r.end;
});

test('takeBack() withdraws a held message, whose send() then resolves with nothing, and the rest go on in order', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  const third = s.send('Third.');
  const [a, b] = events.filter((e) => e.held).map((e) => e.messageId);
  assert.equal(await s.takeBack(a), true);
  assert.equal(await s.takeBack(a), false, 'only once');
  assert.equal(await s.takeBack('held:nothing'), false);
  assert.equal(await second, null);
  assert.deepEqual(view().held.map((x) => x.messageId), [b]);
  agents[0].finish(s.id);
  await first;
  await until(() => agents[0].texts(s.id).length === 2, 'the third prompt');
  agents[0].finish(s.id);
  await third;
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Third.'], 'the one taken back never goes to OpenCode');
  assert.deepEqual(shown(events).slice(1, 6), [['held', 'Second.', a], ['queue', a], ['held', 'Third.', b], ['queue', a, b], ['withdrawn', 'takenBack', a]]);
});

test('sendNow() stops the running turn, and the held messages go next', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  const id = events.find((e) => e.held).messageId;
  assert.equal(await s.sendNow('held:nothing'), false, 'not one it holds');
  assert.equal(agents[0].cancelled(s.id), 0);
  assert.equal(await s.sendNow(id), true);
  assert.equal(agents[0].cancelled(s.id), 1, 'the running turn is stopped');
  assert.equal((await first).reason, 'aborted');
  await until(() => agents[0].texts(s.id).length === 2, 'the second prompt');
  assert.deepEqual(view().held, [], 'taken up by its turn');
  agents[0].finish(s.id);
  assert.equal((await second).reason, 'endTurn');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Second.']);
});

test('Send all now, on the newest of three held messages, stops the running turn and sends all three next, in order, in one prompt', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const later = ['Second.', 'Third.', 'Fourth.'].map((w) => s.send(w));
  const ids = events.filter((e) => e.held).map((e) => e.messageId);
  assert.equal(ids.length, 3);
  assert.deepEqual(view().heldActions.ids, ids);
  assert.equal(await s.sendNow(ids[2]), true, 'pressed on the newest, where the page has Send all now');
  assert.equal((await first).reason, 'aborted');
  await until(() => agents[0].texts(s.id).length === 2, 'the next prompt');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Second.\n\nThird.\n\nFourth.'], 'the three go to OpenCode at once, the earliest first, a blank line between them');
  assert.deepEqual(view().held, [], 'none of them is left queued');
  agents[0].finish(s.id);
  const ends = await Promise.all(later);
  assert.deepEqual(ends.map((e) => e && e.reason), ['endTurn', 'endTurn', 'endTurn'], 'the send() of each resolves with the end of the turn that took them');
  await sleep(100);
  assert.equal(agents[0].texts(s.id).length, 2, 'none of them has a turn of its own after');
  assert.deepEqual(events.filter((e) => e.type === 'userMessageTaken').map((e) => e.messageId).filter((m) => ids.includes(m)), ids, 'each is taken, under its own id');
  assert.deepEqual(shown(events).filter((e) => e[0] === 'message').map((e) => e.slice(1)), [['First.', events.find((e) => e.text === 'First.').messageId],
    ['Second.', ids[0]], ['Third.', ids[1]], ['Fourth.', ids[2]]], 'each takes its held row\'s place, in the order sent');
  assert.deepEqual(view().items.filter((it) => it.kind === 'user').map((it) => it.text), ['First.', 'Second.', 'Third.', 'Fourth.'], 'one item each in the log, in order');
});

test('Send now on one held message stops the running turn and sends that one alone; the others go after it, each in its turn, in the order sent', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const later = ['Second.', 'Third.', 'Fourth.'].map((w) => s.send(w));
  const ids = events.filter((e) => e.held).map((e) => e.messageId);
  assert.deepEqual(s.queueActions(), { takeBack: true, sendNow: true, sendOne: true });
  assert.equal(await s.sendOne('held:nothing'), false, 'not one it holds');
  assert.equal(await s.sendOne(ids[1]), true, 'pressed on the middle one');
  assert.equal((await first).reason, 'aborted');
  await until(() => agents[0].texts(s.id).length === 2, 'the next prompt');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Third.'], 'that one alone');
  assert.deepEqual(view().held.map((x) => x.messageId), [ids[0], ids[2]], 'the others still queued, in the order sent');
  agents[0].finish(s.id);
  assert.equal((await later[1]).reason, 'endTurn');
  await until(() => agents[0].texts(s.id).length === 3, 'the one after');
  agents[0].finish(s.id);
  assert.equal((await later[0]).reason, 'endTurn');
  await until(() => agents[0].texts(s.id).length === 4, 'the last');
  agents[0].finish(s.id);
  assert.equal((await later[2]).reason, 'endTurn');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Third.', 'Second.', 'Fourth.']);
  assert.deepEqual(view().items.filter((it) => it.kind === 'user').map((it) => it.text), ['First.', 'Third.', 'Second.', 'Fourth.'], 'each at the end of the log as its turn takes it');
});

test('a message sent after Send all now was pressed goes after the ones it sent, in a turn of its own; one taken back before they go does not go', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const later = ['Second.', 'Third.', 'Fourth.'].map((w) => s.send(w));
  /* Stopped, the held messages wait for the next message or Send now (interrupt() below). */
  s.interrupt();
  await first;
  const ids = events.filter((e) => e.held).map((e) => e.messageId);
  assert.equal(await s.takeBack(ids[1]), true);
  assert.equal(await later[1], null, 'the one taken back');
  assert.equal(await s.sendNow(ids[2]), true);
  await until(() => agents[0].texts(s.id).length === 2, 'the prompt of the ones sent at once');
  const fifth = s.send('Fifth.');
  const late = events.filter((e) => e.held).pop().messageId;
  assert.deepEqual(view().held.map((x) => x.messageId), [late], 'only the one sent since is queued');
  agents[0].finish(s.id);
  assert.deepEqual((await Promise.all([later[0], later[2]])).map((e) => e.reason), ['endTurn', 'endTurn']);
  await until(() => agents[0].texts(s.id).length === 3, 'the last prompt');
  agents[0].finish(s.id);
  assert.equal((await fifth).reason, 'endTurn');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Second.\n\nFourth.', 'Fifth.']);
});

test('interrupt() stops the running turn and holds the messages queued behind it, as OpenCode does: none goes until another message is sent, when they go first and in order', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  const third = s.send('Third.');
  s.interrupt();
  assert.equal((await first).reason, 'aborted');
  await sleep(300);
  assert.deepEqual([agents[0].texts(s.id), shown(events).filter((e) => e[0] === 'withdrawn'), view().held.length], [['First.'], [], 2],
    'the queued messages stay queued, nothing is withdrawn, and none is sent');
  const fourth = s.send('Fourth.');
  await until(() => agents[0].texts(s.id).length === 2, 'the second prompt');
  agents[0].finish(s.id);
  assert.equal((await second).reason, 'endTurn');
  await until(() => agents[0].texts(s.id).length === 3, 'the third prompt');
  agents[0].finish(s.id);
  assert.equal((await third).reason, 'endTurn');
  await until(() => agents[0].texts(s.id).length === 4, 'the fourth prompt');
  agents[0].finish(s.id);
  assert.equal((await fourth).reason, 'endTurn');
  assert.deepEqual(agents[0].texts(s.id), ['First.', 'Second.', 'Third.', 'Fourth.'], 'the held messages go first, then the one sent after the interrupt');
});

test('after interrupt(), sendNow() lets the held messages go at once', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  s.interrupt();
  await first;
  await sleep(200);
  assert.deepEqual(agents[0].texts(s.id), ['First.'], 'held');
  assert.equal(await s.sendNow(events.find((e) => e.held).messageId), true);
  await until(() => agents[0].texts(s.id).length === 2, 'the second prompt');
  agents[0].finish(s.id);
  assert.equal((await second).reason, 'endTurn');
});

test('stopping the turn drops the held messages as discarded, and letting the conversation go withdraws them as unsent', async (t) => {
  const { oc, agents } = setup(t);
  const { s, events, view } = await opened(oc);
  const first = s.send('First.');
  await until(() => agents[0].texts(s.id).length === 1, 'the first prompt');
  const second = s.send('Second.');
  s.abort();
  assert.equal(await second, null);
  assert.equal((await first).reason, 'aborted');
  const id = events.find((e) => e.held).messageId;
  assert.deepEqual(shown(events).filter((e) => e[0] === 'withdrawn'), [['withdrawn', 'discarded', id]]);
  assert.deepEqual(view().held, []);
  const third = s.send('Third.');
  await until(() => agents[0].texts(s.id).length === 2, 'the third prompt');
  const fourth = s.send('Fourth.');
  const late = events.filter((e) => e.held).pop().messageId;
  s.dispose();
  assert.equal(await fourth, null);
  await third;
  assert.deepEqual(shown(events).filter((e) => e[0] === 'withdrawn').pop(), ['withdrawn', 'unsent', late]);
});
