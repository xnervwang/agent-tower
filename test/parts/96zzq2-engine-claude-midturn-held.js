// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The userMessage of each message sent to a Claude Code conversation, given the moment the engine writes the message to
 * the program: one that begins a turn is given once, then; one written while a turn runs is given `held` (the program
 * has it and has not taken it into a turn), and given again with the same messageId and no `held` once the program
 * takes it up, at its command_lifecycle `started` or its replay, whichever comes first, together with every message
 * sent before it that waited. A message that never reaches the program, or that the program gives back or drops, is
 * withdrawn (userMessageWithdrawn) instead: taken back, discarded after an interrupt, or unsent when the conversation is
 * let go first. The program here is a stand-in in this process; ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e4d3c2b-1a09-4f8e-9d7c-6b5a49382716';
const T0 = Date.parse('2026-12-15T07:00:00.000Z');
const REPLAY_AT = T0 + 5000;
const MODEL = 'claude-fake-1';

/*
 * A spawn that starts stand-in programs in this process. A message that comes while no turn runs begins one: started,
 * then a line of the reply before the message's replay (so that a userMessage given at the replay comes after it), then
 * the replay; a message whose words hold QUICK ends its turn there, any other calls Bash and waits. A message that comes
 * while a turn runs is queued. `kid()` is the newest process, with the steps a check takes on it.
 */
function standIn() {
  const st = { kids: [], got: [], holdInit: false, release: null, onInterrupt: 'next', lifeOnCancel: false };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63200 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, timestamp: new Date(REPLAY_AT).toISOString(), isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `msg-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } },
        parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const text = (t) => say([{ type: 'text', text: t }], 'end_turn');
    const result = (o) => out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID, ...o });
    const k = { waiting: [], current: null, child: c };
    const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content));
    /* A turn for `batch`, the messages that waited (the last one names the replay, which carries all their words). */
    const begin = (batch) => {
      const last = batch[batch.length - 1];
      k.current = batch;
      life(last.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      text(`Reading ${batch.length}.`);
      replay(last.uuid, batch.flatMap((m) => m.message.content));
      if (batch.some((m) => words(m).includes('QUICK'))) { finish('Done.'); return; }
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    const finish = (t) => {
      text(t);
      result({});
      for (const m of k.current || []) life(m.uuid, 'completed');
      k.current = null;
      if (k.waiting.length) { const next = k.waiting.splice(0); begin(next); }
    };
    const toolResult = () => out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}-${seq}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}-${seq}` });
    /* The call ends and the program takes the waiting messages into the turn after its result, each started and
       replayed in the order asked. */
    k.toolDone = ({ replayFirst = false } = {}) => {
      toolResult();
      const taken = k.waiting.splice(0);
      for (const m of taken) {
        if (replayFirst) { replay(m.uuid, m.message.content); life(m.uuid, 'started'); } else { life(m.uuid, 'started'); replay(m.uuid, m.message.content); }
      }
      k.current = [...k.current, ...taken];
      finish('Both.');
    };
    /* The turn ends with the call's result; the messages that waited begin the next turn together. */
    k.endThenNext = () => { toolResult(); finish('First done.'); };
    k.cancelFromProgram = (uuid) => { k.waiting = k.waiting.filter((m) => m.uuid !== uuid); life(uuid, 'cancelled'); };
    k.refuse = (uuid) => { k.waiting = k.waiting.filter((m) => m.uuid !== uuid); life(uuid, 'refused'); };
    k.exit = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 1, null)); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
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
          if (was && st.lifeOnCancel) life(req.message_uuid, 'cancelled');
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
  const config = tmp('claude-held-config');
  const cwd = tmp('claude-held-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const open = (fake) => {
    const c = C.createConversation({
      ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    return { c, evs };
  };
  /* The events that say what became of the messages, as lines; each message is named by the order its id first
     appears (#1, #2, ...). */
  const shape = (evs) => {
    const names = new Map();
    const name = (id) => { if (!names.has(id)) names.set(id, `#${names.size + 1}`); return names.get(id); };
    return evs.filter((e) => ['turnStart', 'turnEnd', 'userMessage', 'userMessageWithdrawn', 'queue', 'text'].includes(e.type)).map((e) => {
      if (e.type === 'turnStart') return 'start';
      if (e.type === 'turnEnd') return `end ${e.reason}`;
      if (e.type === 'text') return `text ${e.delta}`;
      if (e.type === 'queue') return `queue [${(e.messageIds || []).map(name).join(',')}]`;
      if (e.type === 'userMessageWithdrawn') return `withdrawn ${name(e.messageId)} ${e.reason}`;
      return `user ${name(e.messageId)} ${e.text}${e.held ? ' held' : ''}`;
    });
  };
  const users = (evs) => evs.filter((e) => e.type === 'userMessage');

  /* ---------- sent while the program starts, then two while its turn runs: taken at the call's result, started first ---------- */
  {
    const fake = standIn();
    fake.holdInit = true;
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    eq([users(evs).length, fake.got.length], [0, 0], 'a message sent while the program starts is not given yet: the engine has not written it');
    fake.release();
    await wait(80);
    eq(shape(evs), ['start', 'user #1 Run the check.', 'text Reading 1.'],
      'once the program is ready the message is written and given at once, before anything the program says of it; its replay gives nothing more');
    eq([fake.got.length, users(evs)[0].messageId === fake.got[0].uuid, users(evs)[0].held], [1, true, undefined],
      'it is the message the program got, by its id, and not held: it begins the turn');
    const before = evs.length;
    const p2 = c.send('Also look at the logs.');
    const p3 = c.send('Then summarize.');
    await wait(60);
    eq(shape(evs.slice(before)), ['user #1 Also look at the logs. held', 'queue [#1]', 'user #2 Then summarize. held', 'queue [#1,#2]'],
      'two messages sent while the turn runs are each given held as they are written, in the order sent, each before the program\'s queue names it');
    eq(users(evs).slice(1).map((e) => e.at), [T0, T0], 'a held message is given at the time it was written');
    fake.kid().toolDone({ replayFirst: false });
    await withTimeout(Promise.all([p1, p2, p3]), 5000, 'the turn');
    eq(shape(evs.slice(before)), ['user #1 Also look at the logs. held', 'queue [#1]', 'user #2 Then summarize. held', 'queue [#1,#2]',
      'user #1 Also look at the logs.', 'queue [#2]', 'user #2 Then summarize.', 'queue []', 'text Both.', 'end endTurn'],
    'each is given again, not held, as the program starts on it, in the order sent; the replay that follows gives nothing more');
    const [g2, g3] = [fake.got[1].uuid, fake.got[2].uuid];
    eq(users(evs).slice(1).map((e) => [e.messageId, !!e.held]), [[g2, true], [g3, true], [g2, false], [g3, false]],
      'the held message and the taken one carry the id the program got the message with');
    c.dispose();
  }

  /* ---------- the replay before started; at the time of the replay ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Also look at the logs.');
    await wait(40);
    const before = evs.length;
    fake.kid().toolDone({ replayFirst: true });
    await withTimeout(Promise.all([p1, p2]), 5000, 'the turn');
    eq(shape(evs.slice(before)), ['user #1 Also look at the logs.', 'queue []', 'text Both.', 'end endTurn'],
      'a replay that comes before its started takes the message up: it is given once, and its started gives nothing more');
    eq(users(evs).map((e) => [e.at, !!e.held]), [[T0, false], [T0, true], [REPLAY_AT, false]],
      'the message the turn began with is given at the time it was written; the taken one at the time of its replay');
    c.dispose();
  }

  /* ---------- sent while the program waits for nothing ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    await withTimeout(c.send('QUICK hello.'), 5000, 'the first turn');
    const before = evs.length;
    await withTimeout(c.send('QUICK again.'), 5000, 'the second turn');
    eq(shape(evs.slice(before)), ['start', 'user #1 QUICK again.', 'text Reading 1.', 'text \n\nDone.', 'end endTurn'],
      'a message sent while no turn runs begins one and is given as it is written, before the program says anything of it, and once');
    c.dispose();
  }

  /* ---------- two that wait for the turn's end begin the next turn together ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Also look at the logs.');
    const p3 = c.send('QUICK then summarize.');
    await wait(40);
    const before = evs.length;
    fake.kid().endThenNext();
    await withTimeout(Promise.all([p1, p2, p3]), 5000, 'the turns');
    eq(shape(evs.slice(before)), ['text First done.', 'end endTurn', 'start', 'user #1 Also look at the logs.', 'user #2 QUICK then summarize.', 'queue []', 'text Reading 2.', 'text \n\nDone.', 'end endTurn'],
      'when the program begins the next turn with both, naming the last, the turn begins and each is given, not held, in the order sent');
    const turn = evs.slice(before).find((e) => e.type === 'turnStart');
    eq(turn.turnId, `turn-${fake.got[1].uuid}`, 'the turn is named after the first of them');
    c.dispose();
  }

  /* ---------- taken back, by the program's answer and by its own word; refused ---------- */
  {
    const fake = standIn();
    fake.lifeOnCancel = true;
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Never mind this.');
    const p3 = c.send('Nor this.');
    const p4 = c.send('Nor that.');
    await wait(40);
    const before = evs.length;
    const [id2, id3, id4] = fake.got.slice(1).map((g) => g.uuid);
    eq(await c.takeBack(id2), true, 'the program takes the first back');
    fake.kid().cancelFromProgram(id3);
    await wait(40);
    fake.kid().refuse(id4);
    await wait(40);
    eq(shape(evs.slice(before)), ['withdrawn #1 takenBack', 'queue [#2,#3]', 'withdrawn #2 takenBack', 'queue [#3]', 'user #3 Nor that.', 'queue []'],
      'a message taken back is withdrawn once, whether the program says so as well or alone, and the queue follows; one the program refuses is taken up, as Claude Code\'s panel shows it');
    eq([await p2, await p3], [null, null], 'the send() of a message taken back resolves with nothing');
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p4]), 5000, 'the turn');
    eq(users(evs).filter((e) => e.messageId === id2 || e.messageId === id3).map((e) => !!e.held), [true, true], 'nothing more of them after the turn');
    c.dispose();
  }

  /* ---------- stopped: the program runs the waiting message next, or drops it ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('QUICK then this.');
    await wait(40);
    const before = evs.length;
    c.abort();
    await withTimeout(Promise.all([p1, p2]), 5000, 'the turns');
    eq(shape(evs.slice(before)), ['end aborted', 'start', 'user #1 QUICK then this.', 'queue []', 'text Reading 1.', 'text \n\nDone.', 'end endTurn'],
      'stopping the turn gives nothing for the message that waits; the program runs it next, and it is given, not held, in the turn it begins');
    c.dispose();
  }
  {
    const fake = standIn();
    fake.onInterrupt = 'discard';
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Then this.');
    await wait(40);
    const before = evs.length;
    c.abort();
    const [r1, r2] = await withTimeout(Promise.all([p1, p2]), 5000, 'the turn');
    eq(shape(evs.slice(before)), ['end aborted', 'withdrawn #1 discarded', 'queue []'],
      'a message the program drops after the interrupt is withdrawn as discarded');
    eq([r1 && r1.type, r2], ['turnEnd', null], 'its send() resolves with nothing');
    c.dispose();
  }

  /* ---------- the program exits with the message waiting: the next process gets it ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Then this.');
    await wait(40);
    const before = evs.length;
    fake.kid().exit();
    await withTimeout(p1, 5000, 'the first turn');
    await wait(80);
    fake.kid().toolDone();
    await withTimeout(p2, 5000, 'the next turn');
    eq(shape(evs.slice(before)), ['end error', 'queue []', 'start', 'user #1 Then this.', 'text Reading 1.', 'text Both.', 'end endTurn'],
      'the exit gives nothing for the message that waited; written again to the next process, it begins a turn and is given there, not held');
    eq([fake.kids.length, fake.got.filter((g) => g.text === 'Then this.').map((g) => g.pid)], [2, [63200, 63201]], 'both processes got it, under one id');
    eq(users(evs).filter((e) => e.text === 'Then this.').map((e) => !!e.held), [true, false], 'given held once and taken once');
    c.dispose();
  }

  /* ---------- let go before the message was written ---------- */
  {
    const fake = standIn();
    fake.holdInit = true;
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    c.dispose();
    eq(shape(evs), ['withdrawn #1 unsent'], 'a message the conversation is let go before writing is withdrawn as unsent, and not given');
    eq(await withTimeout(p1, 5000, 'the send'), null, 'its send() resolves with nothing');
    if (fake.release) fake.release();
    await wait(80);
    eq(fake.got.length, 0, 'the program never gets it');
  }
};
