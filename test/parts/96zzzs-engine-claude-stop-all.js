// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's stopInfo() and stopAll(), the session list's Stop... (chat/src/host/conversation-stop.js):
 * what stopping would stop (the program's pid, the messages that wait to go in), and the stop itself. With the messages
 * discarded they are taken back and no program starts again; kept, they are taken back from the program and written to
 * the next one once it has gone. The background items named are stopped through stopBackground(), and the program is
 * ended. The program is a stand-in in this process; ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '6f5e4d3c-2b1a-4f9e-8d7c-6b5a49382717';
const T0 = Date.parse('2026-12-26T07:00:00.000Z');
const MODEL = 'claude-fake-1';

/* Stand-in programs: a message while no turn runs begins one that calls Bash and waits, one sent while a turn runs is
   queued; an interrupt ends the turn and begins the next with what is queued. `kids` are the processes started. */
function standIn() {
  const st = { kids: [], got: [], cancels: [], interrupts: 0 };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64100 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `msg-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } },
        parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const k = { waiting: [], current: null, child: c };
    const begin = (batch) => {
      const last = batch[batch.length - 1];
      k.current = batch;
      life(last.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1'] });
      out({ type: 'user', message: { role: 'user', content: batch.flatMap((m) => m.message.content) }, session_id: SID, parent_tool_use_id: null, uuid: last.uuid,
        timestamp: new Date(T0).toISOString(), isReplay: true });
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content));
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
        else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req && req.subtype === 'cancel_async_message') {
          st.cancels.push(req.message_uuid);
          const was = k.waiting.some((x) => x.uuid === req.message_uuid);
          k.waiting = k.waiting.filter((x) => x.uuid !== req.message_uuid);
          answer(m.request_id, { cancelled: was, message_uuid: req.message_uuid });
        } else if (req && req.subtype === 'interrupt') {
          st.interrupts++;
          answer(m.request_id, {});
          out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
          for (const x of k.current || []) life(x.uuid, 'cancelled');
          k.current = null;
          const left = k.waiting.splice(0);
          if (left.length) begin(left);
        } else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          st.got.push({ uuid: m.uuid, text: words(m), pid: c.pid });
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

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-stopall-config');
  const cwd = tmp('claude-stopall-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const open = (fake) => {
    const logs = [];
    const c = C.createConversation({
      ctx: { env, log: (l) => logs.push(l), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0, exitWaitMs: 200,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    return { c, evs, logs };
  };
  const withdrawn = (evs) => evs.filter((e) => e.type === 'userMessageWithdrawn').map((e) => e.reason);

  /* ---------- what it would stop ---------- */
  {
    const fake = standIn();
    const { c } = open(fake);
    eq(c.stopInfo(), { pid: 0, left: [], held: [] }, 'with no program and no message there is nothing to stop');
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Then this.');
    const p3 = c.send('And that.');
    await wait(60);
    const info = c.stopInfo();
    eq([info.pid, info.left, info.held.map((h) => h.text), info.held.map((h) => h.messageId)],
      [64100, [], ['Then this.', 'And that.'], fake.got.slice(1).map((g) => g.uuid)],
      'its program\'s pid, and the messages no turn has taken up, in the order sent, under the ids the program got them with');
    c.dispose();
    await withTimeout(Promise.all([p1, p2, p3]), 5000, 'the sends, once the conversation is let go');
  }

  /* ---------- stopped with the messages discarded ---------- */
  {
    const fake = standIn();
    const { c, evs, logs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Then this.');
    const p3 = c.send('And that.');
    await wait(60);
    const asked = [];
    c.stopBackground = async (id) => { asked.push(id); return id === 'gone-1' ? { ok: false, said: 'It has already ended.' } : { ok: true, said: '' }; };
    const r = await withTimeout(c.stopAll({ discard: true, work: ['task-1', 'agent-2', 'gone-1', 7] }), 15000, 'the stop');
    eq([await p2, await p3], [null, null], 'the send() of each message taken back resolves with nothing');
    eq([withdrawn(evs), fake.cancels.length, fake.interrupts], [['takenBack', 'takenBack'], 2, 1],
      'each waiting message is taken back from the program first, then the turn is stopped');
    eq(asked, ['task-1', 'agent-2', 'gone-1'], 'each background item named by its event id is stopped through stopBackground(); anything that is not an id is left out');
    eq(r, { ok: false, said: 'It has already ended.' }, 'a stop that did not go is said, and the answer is not ok');
    await withTimeout(p1, 5000, 'the first turn');
    await wait(150);
    eq([fake.kids.length, c.running(), c.stopInfo().pid], [1, false, 0], 'its program is ended, and none starts again');
    eq(logs.some((l) => l.includes('the engine stops it: the user stopped it from the session list')), true, 'the log says why its program was stopped');
    c.dispose();
  }

  /* ---------- stopped with the messages kept ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Then this.');
    await wait(60);
    const id2 = fake.got[1].uuid;
    const r = await withTimeout(c.stopAll({ discard: false }), 15000, 'the stop');
    eq(r, { ok: true, said: '' }, 'everything stopped');
    await withTimeout(p1, 5000, 'the first turn');
    await wait(200);
    eq([fake.cancels, fake.interrupts, withdrawn(evs)], [[id2], 1, []], 'the waiting message is taken back from the program before its turn is stopped, and not withdrawn');
    eq([fake.kids.length, fake.got.filter((g) => g.text === 'Then this.').map((g) => [g.uuid === id2, g.pid])], [2, [[true, 64100], [true, 64101]]],
      'once the program has gone, a new one starts with the kept message, under the same id');
    c.abort();
    await withTimeout(p2, 5000, 'the kept message\'s turn');
    c.dispose();
  }

  /* ---------- nothing running ---------- */
  {
    const fake = standIn();
    const { c } = open(fake);
    eq(await withTimeout(c.stopAll({ discard: true }), 5000, 'the stop'), { ok: true, said: '' }, 'a conversation with nothing running stops at once');
    eq(fake.kids.length, 0, 'and no program is started for it');
    c.dispose();
  }
};
