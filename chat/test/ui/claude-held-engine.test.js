// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat view over Claude Code's engine for the messages sent while a turn runs: the engine's own events, from a
 * stand-in program in this process, go through the view model as the panel passes them. A message written during a
 * turn is a held row at the end, the turn's rows come above it, and once the program takes it up it is one user item
 * at the end of the log; taken back, dropped after a stop or never written, its row goes; a stop or the program's exit
 * leaves it held until a program takes it up. Ids and words are made up.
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

const SID = '0f1e2d3c-4b5a-4968-8776-655443322110';
const MODEL = 'claude-fake-1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Stand-in programs: a message while no turn runs begins one that calls Bash and waits (one with QUICK ends at once);
   one while a turn runs is queued. kid() is the newest, with toolDone() (the call ends and the waiting messages are
   taken into the turn), exit(), and `onInterrupt` 'next' (the waiting ones begin the next turn) or 'discard'. */
function standIn() {
  const st = { kids: [], got: [], onInterrupt: 'next', holdInit: false, release: null };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64100 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, timestamp: new Date().toISOString(), isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `m-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } }, parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const k = { waiting: [], current: null };
    const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content));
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
      life(last.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      replay(last.uuid, batch.flatMap((m) => m.message.content));
      if (batch.some((m) => words(m).includes('QUICK'))) { finish('Done.'); return; }
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    k.toolDone = () => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}-${seq}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}-${seq}` });
      const taken = k.waiting.splice(0);
      for (const m of taken) { life(m.uuid, 'started'); replay(m.uuid, m.message.content); }
      k.current = [...(k.current || []), ...taken];
      finish('Both.');
    };
    k.exit = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 1, null)); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') {
          const go = () => answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
          if (st.holdInit) st.release = go; else go();
        } else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req && req.subtype === 'cancel_async_message') {
          const was = k.waiting.some((x) => x.uuid === req.message_uuid);
          k.waiting = k.waiting.filter((x) => x.uuid !== req.message_uuid);
          answer(m.request_id, { cancelled: was, message_uuid: req.message_uuid });
        } else if (req && req.subtype === 'interrupt') {
          answer(m.request_id, {});
          out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
          for (const x of k.current || []) life(x.uuid, 'cancelled');
          k.current = null;
          const left = k.waiting.splice(0);
          if (st.onInterrupt === 'discard') for (const x of left) life(x.uuid, 'discarded');
          else if (left.length) begin(left);
        } else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          st.got.push({ uuid: m.uuid, text: words(m) });
          if (k.current) { k.waiting.push(m); life(m.uuid, 'queued'); } else begin([m]);
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    st.kids.push(k);
    return c;
  };
  return st;
}

/* A conversation over the stand-in, with the view the panel builds from its events (the `queue` events as the panel
   passes them on). */
function open(t, fake) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-claude-held-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(root, 'config') };
  const c = C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
    cwd: root, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null,
  });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  c.on((ev) => { s = vm.reduce(s, ev.type === 'queue' && Array.isArray(ev.messageIds) ? { type: 'ui.heldActions', messageIds: ev.messageIds, sendNow: true } : ev, Date.now()); });
  t.after(() => c.dispose());
  return { c, view: () => s, ui: (ev) => { s = vm.reduce(s, ev, Date.now()); } };
}
const users = (s) => s.items.filter((it) => it.kind === 'user' && !it.hidden).map((it) => it.text);
const held = (s) => vm.head(s).held.map((x) => x.text);

test('two messages sent while a tool runs are held rows at the end, and taken up they are two items after the turn\'s rows', async (t) => {
  const fake = standIn();
  const { c, view } = open(t, fake);
  const p1 = c.send('Run the check.');
  await wait(80);
  const p2 = c.send('Also look at the logs.');
  const p3 = c.send('Then summarize.');
  await wait(60);
  assert.deepEqual([users(view()), held(view())], [['Run the check.'], ['Also look at the logs.', 'Then summarize.']]);
  assert.deepEqual(view().heldActions.ids, fake.got.slice(1).map((g) => g.uuid), 'the buttons go by the program\'s queue');
  const toolAt = view().items.findIndex((it) => it.kind === 'tool');
  assert.ok(toolAt > 0, 'the call came before them');
  fake.kid().toolDone();
  await Promise.all([p1, p2, p3]);
  const s = view();
  assert.deepEqual([users(s), held(s)], [['Run the check.', 'Also look at the logs.', 'Then summarize.'], []]);
  const at = (text) => s.items.findIndex((it) => it.kind === 'user' && it.text === text);
  assert.ok(at('Also look at the logs.') > toolAt && at('Then summarize.') > at('Also look at the logs.'), 'each where it waited, after the call');
  assert.deepEqual(s.items.filter((it) => it.kind === 'user').map((it) => it.messageId), fake.got.map((g) => g.uuid), 'each once, by the id the program got it with');
});

test('a held message taken back leaves no row; one the program drops after a stop neither', async (t) => {
  const fake = standIn();
  const { c, view } = open(t, fake);
  c.send('Run the check.');
  await wait(80);
  const p2 = c.send('Never mind this.');
  await wait(40);
  assert.deepEqual(held(view()), ['Never mind this.']);
  assert.equal(await c.takeBack(fake.got[1].uuid), true);
  await wait(20);
  assert.deepEqual(held(view()), []);
  assert.equal(await p2, null);
  fake.onInterrupt = 'discard';
  c.send('And this.');
  await wait(40);
  assert.deepEqual(held(view()), ['And this.']);
  c.abort();
  await wait(80);
  assert.deepEqual([held(view()), users(view())], [[], ['Run the check.']], 'dropped, it is no message of the conversation');
});

test('a stop leaves the held message held, and the turn the program starts with it takes it up', async (t) => {
  const fake = standIn();
  const { c, view } = open(t, fake);
  const p1 = c.send('Run the check.');
  await wait(80);
  const p2 = c.send('QUICK then this.');
  await wait(40);
  c.abort();
  await Promise.all([p1, p2]);
  const s = view();
  assert.deepEqual([held(s), users(s)], [[], ['Run the check.', 'QUICK then this.']]);
  const turns = s.items.filter((it) => it.kind === 'user').map((it) => it.turn);
  assert.notEqual(turns[0], turns[1], 'in a turn of its own');
});

test('a held message stays when the program exits, and the next program takes it up in a turn of its own', async (t) => {
  const fake = standIn();
  const { c, view } = open(t, fake);
  /* The held rows each time the view changes, from the exit on. */
  const seen = [];
  const p1 = c.send('Run the check.');
  await wait(80);
  const p2 = c.send('Then this.');
  await wait(40);
  c.on((ev) => { seen.push([ev.type, held(view()).length, users(view()).length]); });
  fake.kid().exit();
  await p1;
  await wait(80);
  fake.kid().toolDone();
  await p2;
  const pickedAt = seen.findIndex(([type, rows]) => type === 'userMessage' && rows === 0);
  assert.ok(pickedAt > 0 && seen.slice(0, pickedAt).every(([type, rows]) => rows === 1 && type !== 'userMessageWithdrawn'),
    'held, with no event for it, until the next program takes it up', seen);
  assert.equal(fake.kids.length, 2);
  const s = view();
  assert.deepEqual([held(s), users(s)], [[], ['Run the check.', 'Then this.']]);
  const turns = s.items.filter((it) => it.kind === 'user').map((it) => it.turn);
  assert.notEqual(turns[0], turns[1], 'in a turn of its own');
});

test('a message let go before it was written takes away the row the page showed as it sent it', async (t) => {
  const fake = standIn();
  fake.holdInit = true;
  const { c, view, ui } = open(t, fake);
  ui({ type: 'ui.sending', text: 'Run the check.' });
  const p1 = c.send('Run the check.');
  assert.deepEqual(users(view()), ['Run the check.']);
  const w = vm.withdrawnOf(view(), { messageId: 'any', reason: 'unsent' });
  assert.deepEqual([w.kind, w.text], ['sending', 'Run the check.'], 'the words the panel gives back');
  c.dispose();
  assert.equal(await p1, null);
  assert.deepEqual(users(view()), [], 'withdrawn as unsent, its row goes');
});
