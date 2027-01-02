// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn that ends before OpenCode has named its conversation: the title is read again a little later, once or twice,
 * so that OpenCode's title replaces the stand-in soon after OpenCode writes it (OpenCode names a conversation in a model
 * call of its own, which can end after the turn, and says nothing over ACP when it does). The test holds the clock: each
 * later read waits on a timer the test fires.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter, loadScript } = require('./fake-agent');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const ID = 'ses_df3c30000ffeFakeSession031';
const DEFAULT = 'New session - 2026-11-24T06:26:35.573Z';

/* The recording of a first turn on OpenCode 2.4.1, whose session/list answers with the title `listed.title` has when it
   is asked. */
function setup(t) {
  const lines = loadScript('v2-run.jsonl').filter((l) => l.on !== 'session/list');
  const prompt = lines.findIndex((l) => l.on === 'session/prompt');
  const listed = { sessionId: ID, cwd: CWD, title: DEFAULT, updatedAt: '2026-11-24T06:26:35.573Z' };
  const script = [...lines.slice(0, prompt + 1), { on: 'session/list', reply: { sessions: [listed] } }];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-oc-title-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script);
  const timers = [];
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: starter.start,
    idleStopMs: 0,
    later: (fn, ms) => { const x = { fn, ms, cancelled: false }; timers.push(x); return () => { x.cancelled = true; }; },
  });
  t.after(() => oc.dispose());
  const lists = () => starter.agents.reduce((n, a) => n + a.methods().filter((m) => m === 'session/list').length, 0);
  return { oc, listed, timers, lists };
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
/* The recorded turn asks to run a command: it is allowed, as the recording had it. */
const allowing = (s) => s.on((e) => { if (e.type === 'permission') setImmediate(() => s.respondPermission(e.requestId, 'allowOnce')); });
const titles = (evs) => evs.filter((e) => e.type === 'title').map((e) => e.title);

test('a turn that ends before OpenCode names the conversation reads the title again, and takes it once OpenCode has written it', async (t) => {
  const { oc, listed, timers, lists } = setup(t);
  const s = await oc.createSession(CWD);
  assert.equal(s.id, ID);
  allowing(s);
  const evs = [];
  s.on((e) => evs.push(e));
  const end = await s.send('Run ls -la and count the entries.');
  assert.equal(end.reason, 'endTurn');
  await settle();
  assert.deepEqual(titles(evs), [], 'at the end of the turn OpenCode still had its default title');
  assert.equal(timers.length, 1, 'a later read of the title is set');
  assert.ok(timers[0].ms > 0);
  listed.title = 'Counting ls -la entries';
  const before = lists();
  timers[0].fn();
  await settle();
  assert.equal(lists(), before + 1, 'the title is read again');
  assert.deepEqual(titles(evs), ['Counting ls -la entries'], 'OpenCode\'s title is the conversation\'s');
  assert.equal(timers.length, 1, 'and nothing more is set once it has one');
});

test('the title is read again twice at most, then no more', async (t) => {
  const { oc, timers, lists } = setup(t);
  const s = await oc.createSession(CWD);
  allowing(s);
  const evs = [];
  s.on((e) => evs.push(e));
  await s.send('Run ls -la and count the entries.');
  await settle();
  const before = lists();
  assert.equal(timers.length, 1);
  timers[0].fn();
  await settle();
  assert.equal(timers.length, 2, 'still no title: one more read is set');
  assert.ok(timers[1].ms >= timers[0].ms, 'no sooner than the first');
  timers[1].fn();
  await settle();
  assert.equal(lists(), before + 2, 'each set read read the list once');
  assert.equal(timers.length, 2, 'after the second, none');
  assert.deepEqual(titles(evs), [], 'OpenCode never named it, so the conversation keeps no title of OpenCode\'s');
});

test('a turn that ends with OpenCode\'s title already written sets no later read, and closing the conversation cancels one', async (t) => {
  const a = setup(t);
  a.listed.title = 'Counting ls -la entries';
  const s = await a.oc.createSession(CWD);
  allowing(s);
  const evs = [];
  s.on((e) => evs.push(e));
  await s.send('Run ls -la and count the entries.');
  await settle();
  assert.deepEqual([titles(evs), a.timers.length], [['Counting ls -la entries'], 0]);

  const b = setup(t);
  const s2 = await b.oc.createSession(CWD);
  allowing(s2);
  await s2.send('Run ls -la and count the entries.');
  await settle();
  assert.equal(b.timers.length, 1);
  s2.dispose();
  await settle();
  assert.equal(b.timers[0].cancelled, true, 'closed, it reads nothing more');
});
