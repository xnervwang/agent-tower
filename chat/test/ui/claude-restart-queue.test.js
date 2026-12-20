// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Restart (the conversation's restartProgram(), which the Plugins dialog's Restart calls) while messages sent during a
 * turn wait in the program's queue: the page keeps them as the held rows at the end of the log, with their Remove from
 * queue, while the program is restarted; the old program gives them back and runs none of them, and the new one gets
 * them in the order sent, their images with them, each then taken up once. One removed from the queue meanwhile goes
 * nowhere. A program that keeps one it will not give back is not restarted, and keeps them all in the order sent. The
 * engine's own events, from stand-in programs in this process, go through the view model as the panel passes them. Ids
 * and words are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const vm = require('../../src/ui/view-model.js');
const C = require('../../../src/engines/claude/conversation.js');
const EX = require('../../../src/engines/claude/extras.js');

const SID = '7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d';
const MODEL = 'claude-fake-1';
const IMAGE = { mediaType: 'image/png', data: 'AAA', name: 'dot.png' };

/* Stand-in programs that keep a queue, as Claude Code does: a message while no turn runs begins one that calls Bash and
   waits; one while a turn runs is queued (command_lifecycle `queued`). cancel_async_message gives one back, saying
   `cancelled` before it answers, except the one whose words are `st.keep`, which it keeps. An interrupt ends the turn
   and begins the next with the messages still queued; at the end of its input it begins one with them too before it
   exits. kid() is the newest, with toolDone() (the call ends and the queued messages are taken into the turn), `begun`
   (the words of each turn's messages) and `cancelled` (the words of those given back). */
function standIn() {
  const st = { kids: [], keep: '' };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64700 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, timestamp: new Date().toISOString(), isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `m-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } }, parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content));
    const k = { waiting: [], current: null, got: [], begun: [], cancelled: [] };
    const finish = (t) => {
      say([{ type: 'text', text: t }], 'end_turn');
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      for (const m of k.current || []) life(m.uuid, 'completed');
      k.current = null;
      if (k.waiting.length) begin(k.waiting.splice(0));
    };
    const begin = (batch) => {
      const last = batch[batch.length - 1];
      k.current = batch;
      k.begun.push(batch.map(words));
      life(last.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      replay(last.uuid, batch.flatMap((m) => m.message.content));
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    k.toolDone = () => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}-${seq}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}-${seq}` });
      const taken = k.waiting.splice(0);
      for (const m of taken) { life(m.uuid, 'started'); replay(m.uuid, m.message.content); }
      k.current = [...(k.current || []), ...taken];
      finish('Done.');
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
        else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req && req.subtype === 'cancel_async_message') {
          const was = k.waiting.find((x) => x.uuid === req.message_uuid && words(x) !== st.keep);
          if (was) {
            k.waiting = k.waiting.filter((x) => x !== was);
            k.cancelled.push(words(was));
            life(was.uuid, 'cancelled');
          }
          answer(m.request_id, { cancelled: !!was, message_uuid: req.message_uuid });
        } else if (req && req.subtype === 'interrupt') {
          answer(m.request_id, {});
          out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
          for (const x of k.current || []) life(x.uuid, 'cancelled');
          k.current = null;
          if (k.waiting.length) begin(k.waiting.splice(0));
        } else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          k.got.push({ text: words(m), images: m.message.content.filter((b) => b.type === 'image').length });
          if (k.current) { k.waiting.push(m); life(m.uuid, 'queued'); } else begin([m]);
        }
      }
    });
    c.stdin.on('finish', () => {
      if (k.waiting.length) begin(k.waiting.splice(0));
      c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null));
    });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    st.kids.push(k);
    return c;
  };
  return st;
}

/* A conversation over the stand-in with the engine's extras (restartProgram()), and the view the panel builds from its
   events (the `queue` events as the panel passes them on). */
function open(t, fake) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-claude-restart-queue-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(root, 'config') };
  const ex = EX.createExtras({});
  let c = null;
  c = C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
    cwd: root, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...ex.wire(() => c),
  });
  ex.attach(c);
  const evs = [];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  c.on((ev) => {
    evs.push(ev);
    s = vm.reduce(s, ev.type === 'queue' && Array.isArray(ev.messageIds) ? { type: 'ui.heldActions', messageIds: ev.messageIds, sendNow: true } : ev, Date.now());
  });
  t.after(() => c.dispose());
  return { c, evs, view: () => s };
}
const users = (s) => s.items.filter((it) => it.kind === 'user' && !it.hidden).map((it) => it.text);
const held = (s) => vm.head(s).held.map((x) => x.text);
const actions = (s) => (vm.head(s).heldActions ? vm.head(s).heldActions.ids.length : 0);
const why = (p) => p.then(() => '', (e) => `${(e && e.code) || ''}: ${(e && e.message) || e}`);
/* `p`, or a rejection naming `what` once `ms` have passed without it settling. */
const settle = (p, what, ms = 5000) => {
  let t = null;
  const late = new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`${what}: not settled after ${ms} ms`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(t));
};
/* Resolves once fn() holds, looked at every few milliseconds, or rejects after `ms`. */
const until = async (fn, what, ms = 5000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error(`${what}: not after ${ms} ms`);
    await new Promise((r) => setTimeout(r, 5));
  }
};
/* A turn whose Bash call runs, with two messages sent during it that the program queued, the second with an image. */
async function queuedTwo(t, fake) {
  const o = open(t, fake);
  o.p1 = o.c.send('Run the check.');
  await until(() => o.view().items.some((it) => it.kind === 'tool'), 'the turn\'s call');
  o.p2 = o.c.send('Also look at the logs.');
  o.p3 = o.c.send('Then summarize.', { images: [IMAGE] });
  await until(() => actions(o.view()) === 2, 'the program\'s queue');
  o.ids = vm.head(o.view()).held.map((x) => x.messageId);
  return o;
}
const ofIds = (evs, ids, fn) => ids.map((id) => evs.filter((e) => e.messageId === id && fn(e)).length);

test('Restart with two messages queued restarts at once: the rows stay as they were meanwhile, the new program gets them in order, the image with its message, and each is taken up once', async (t) => {
  const fake = standIn();
  const o = await queuedTwo(t, fake);
  assert.deepEqual([users(o.view()), held(o.view())], [['Run the check.'], ['Also look at the logs.', 'Then summarize.']]);
  let during = null;
  o.c.on((ev) => { if (!during && ev.type === 'turnEnd' && ev.reason === 'aborted') during = { held: held(o.view()), actions: actions(o.view()), kids: fake.kids.length }; });
  const refused = await settle(why(o.c.restartProgram()), 'the restart');
  /* A refused restart leaves the turn running: it is stopped here, so that the checks below say what went wrong. */
  if (refused) o.c.abort();
  const first = await settle(o.p1, 'the turn Restart stopped');
  assert.deepEqual([refused, first && first.reason, fake.kids.length], ['', 'aborted', 2], 'the turn stops as Stop stops it and a new program starts');
  assert.deepEqual(during, { held: ['Also look at the logs.', 'Then summarize.'], actions: 2, kids: 1 },
    'while the old program is stopped the two rows stay, each with its Remove from queue');
  assert.deepEqual([fake.kids[0].cancelled.slice().sort(), fake.kids[0].begun], [['Also look at the logs.', 'Then summarize.'], [['Run the check.']]],
    'the old program gave both back and ran neither');
  assert.deepEqual(fake.kid().got, [{ text: 'Also look at the logs.', images: 0 }, { text: 'Then summarize.', images: 1 }],
    'the new program got them in the order sent, the image with its message');
  await until(() => actions(o.view()) === 1, 'the new program\'s queue');
  assert.deepEqual([users(o.view()), held(o.view())], [['Run the check.', 'Also look at the logs.'], ['Then summarize.']],
    'the first begins the new program\'s turn and the second waits in its queue');
  fake.kid().toolDone();
  const ends = await settle(Promise.all([o.p2, o.p3]), 'the two messages\' turn');
  assert.deepEqual([ends.map((e) => e && e.reason), users(o.view()), held(o.view())],
    [['endTurn', 'endTurn'], ['Run the check.', 'Also look at the logs.', 'Then summarize.'], []], 'both are answered, each once in the log');
  const item = o.view().items.find((it) => it.kind === 'user' && it.text === 'Then summarize.');
  assert.equal((item.attachments || []).length, 1, 'the image is shown with its message');
  assert.deepEqual([ofIds(o.evs, o.ids, (e) => e.type === 'userMessage' && e.held), ofIds(o.evs, o.ids, (e) => e.type === 'userMessage' && !e.held),
    ofIds(o.evs, o.ids, (e) => e.type === 'userMessageWithdrawn')], [[1, 1], [1, 1], [0, 0]], 'each is given held once and taken up once, and none is withdrawn');
});

test('a message removed from the queue while the program is restarted goes to no program, and the other goes on', async (t) => {
  const fake = standIn();
  const o = await queuedTwo(t, fake);
  let removed = null;
  o.c.on((ev) => { if (!removed && ev.type === 'turnEnd' && ev.reason === 'aborted') removed = o.c.takeBack(o.ids[1]); });
  const refused = await settle(why(o.c.restartProgram()), 'the restart');
  if (refused) o.c.abort();
  assert.deepEqual([refused, await settle(Promise.resolve(removed), 'the removal'), await settle(o.p3, 'the removed message')], ['', true, null],
    'it is taken back, and its send ends with nothing');
  assert.deepEqual([fake.kids.length, fake.kid().got.map((g) => g.text), held(o.view())], [2, ['Also look at the logs.'], []],
    'the new program gets only the other, and the removed row goes');
  fake.kid().toolDone();
  assert.equal((await settle(o.p2, 'the other message')).reason, 'endTurn');
  assert.deepEqual([users(o.view()), ofIds(o.evs, [o.ids[1]], (e) => e.type === 'userMessageWithdrawn' && e.reason === 'takenBack')],
    [['Run the check.', 'Also look at the logs.'], [1]]);
});

test('a program that keeps a queued message it will not give back is not restarted, and keeps both in the order sent', async (t) => {
  const fake = standIn();
  fake.keep = 'Also look at the logs.';
  const o = await queuedTwo(t, fake);
  const refused = await settle(why(o.c.restartProgram()), 'the restart');
  assert.ok(/^busy: .*messages? you sent/.test(refused), `refused, saying why: ${refused}`);
  assert.deepEqual([fake.kids.length, held(o.view()), actions(o.view()), o.c.status], [1, ['Also look at the logs.', 'Then summarize.'], 2, 'working'],
    'the rows stay as they were and the turn goes on');
  assert.deepEqual(fake.kid().waiting.map((m) => m.message.content.find((b) => b.type === 'text').text), ['Also look at the logs.', 'Then summarize.'],
    'the program holds both again, in the order sent');
  fake.kid().toolDone();
  const ends = await settle(Promise.all([o.p1, o.p2, o.p3]), 'the turn and the two messages');
  assert.deepEqual([ends.map((e) => e && e.reason), users(o.view()), held(o.view())],
    [['endTurn', 'endTurn', 'endTurn'], ['Run the check.', 'Also look at the logs.', 'Then summarize.'], []], 'the program they were sent to answers them, each once');
  assert.deepEqual(ofIds(o.evs, o.ids, (e) => e.type === 'userMessageWithdrawn'), [0, 0]);
});
