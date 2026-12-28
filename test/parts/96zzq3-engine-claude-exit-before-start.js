// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What becomes of a message to a Claude Code conversation when its program goes before it takes the message up, and
 * when the conversation host hands the program over (the engine's suspend(), adopt(), and the conversation's
 * unsent()).
 *
 * A message that begins a turn is given once, as it is written, and is the program's once it says it started on it
 * (command_lifecycle `started`) or replays it. A program that exits before that has not got it: the turn goes on, and
 * the message is written again, under the same id, to the next process, which runs it; one that exits after it started
 * on the message ends the turn as before, and nothing is sent again. Two processes in a row that exit without taking it
 * end the turn. A message sent while the program's output has ended and it has not exited yet waits for the next one.
 *
 * suspend() leaves each program that has answered initialize and has something going as it runs, for the next host:
 * its input open, its runner kept with a checkpoint and let go of, nothing withdrawn (what the next host does with it is
 * 96zzq5's); an idle one and one still starting are stopped. The next host's adopt() takes a runner kept finishing (by a host that closed its input) on and
 * lets it run to its end. A conversation's unsent() lists the messages never written to its program. The program here
 * is a stand-in in this process; ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const T0 = Date.parse('2026-12-15T09:00:00.000Z');
const MODEL = 'claude-fake-1';

/*
 * A spawn that starts stand-in programs in this process, as Claude Code 2.1.347 answers stream-json: a message that
 * comes while no turn runs is queued and started at once, then a line of the reply, then its replay; one whose words
 * hold QUICK ends its turn there, any other calls Bash and waits (toolDone()). One that comes while a turn runs is
 * queued and runs after it. At the end of its input it finishes what it runs and what waits, then exits.
 *
 * `plan` says, for each process in the order started, what it does with the first message it reads: 'die' exits
 * without a word, 'startThenDie' says it started and exits, 'replayThenDie' replays it (as a program without the
 * lifecycle does) and exits, 'answerThenDie' replies without either and exits, 'silent' says nothing of it nor of any
 * after it; past the plan, it runs it. `got` lists each message a
 * process read, `ran` each it began on. A child has checkpoint(state) and detach() as a runner's has (calls in `kept`):
 * once detached, what the program writes reaches no one.
 */
function standIn() {
  const st = { kids: [], got: [], ran: [], plan: [], holdInit: [], release: null, kept: [] };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    const n = st.kids.length;
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 64100 + n;
    let detached = false, exited = false;
    const out = (m) => { if (!detached && !c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, timestamp: new Date(T0).toISOString(), isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `msg-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } },
        parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const text = (t) => say([{ type: 'text', text: t }], 'end_turn');
    const result = () => out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    const k = { waiting: [], current: null, child: c, ended: false };
    const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content));
    const exit = (code, signal) => { if (exited) return; exited = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    const begin = (batch) => {
      const last = batch[batch.length - 1];
      k.current = batch;
      for (const m of batch) st.ran.push({ uuid: m.uuid, text: words(m), pid: c.pid });
      life(last.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      text(`Reading ${batch.length}.`);
      replay(last.uuid, batch.flatMap((m) => m.message.content));
      if (batch.some((m) => words(m).includes('QUICK'))) { finish('Done.'); return; }
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    const finish = (t) => {
      text(t);
      result();
      for (const m of k.current || []) life(m.uuid, 'completed');
      k.current = null;
      if (k.waiting.length) { begin(k.waiting.splice(0)); return; }
      if (k.ended) exit(0, null);
    };
    k.toolDone = () => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}-${seq}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}-${seq}` });
      finish('Checked.');
    };
    k.exit = () => exit(1, null);
    /* The program's output ends at once and the process `ms` later, as a killed program's does. */
    k.closeOutput = (ms) => { if (exited) return; exited = true; c.stdout.end(); c.stderr.end(); setTimeout(() => c.emit('exit', null, 'SIGKILL'), ms); };
    let buf = '';
    let first = true;
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (exited) continue;
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') {
          const go = () => answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
          if (st.holdInit[n]) st.release = go; else go();
        } else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          st.got.push({ uuid: m.uuid, text: words(m), pid: c.pid });
          const step = first || st.plan[n] === 'silent' ? st.plan[n] : '';
          first = false;
          if (step === 'die') { exit(1, null); continue; }
          if (step === 'startThenDie') { life(m.uuid, 'queued'); life(m.uuid, 'started'); exit(1, null); continue; }
          if (step === 'replayThenDie') { replay(m.uuid, m.message.content); exit(1, null); continue; }
          if (step === 'answerThenDie') { text('Looking.'); exit(1, null); continue; }
          if (step === 'silent') continue;
          life(m.uuid, 'queued');
          if (k.current) k.waiting.push(m); else begin([m]);
        }
      }
    });
    c.stdin.on('finish', () => { k.ended = true; if (!k.current && !exited) exit(0, null); });
    c.kill = () => exit(null, 'SIGTERM');
    c.checkpoint = (state) => { st.kept.push({ pid: c.pid, call: 'checkpoint', state, inputEnded: k.ended }); return true; };
    c.detach = () => { st.kept.push({ pid: c.pid, call: 'detach', inputEnded: k.ended }); detached = true; };
    st.kids.push(k);
    return c;
  };
  return st;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-exit-config');
  const cwd = tmp('claude-exit-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const open = (fake) => {
    const c = C.createConversation({
      ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => T0,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    return { c, evs };
  };
  const shape = (evs) => {
    const names = new Map();
    const name = (id) => { if (!names.has(id)) names.set(id, `#${names.size + 1}`); return names.get(id); };
    return evs.filter((e) => ['turnStart', 'turnEnd', 'userMessage', 'userMessageWithdrawn', 'queue', 'text'].includes(e.type)).map((e) => {
      if (e.type === 'turnStart') return 'start';
      if (e.type === 'turnEnd') return `end ${e.reason}${e.error ? ` ${e.error.kind}` : ''}`;
      if (e.type === 'text') return `text ${e.delta}`;
      if (e.type === 'queue') return `queue [${(e.messageIds || []).map(name).join(',')}]`;
      if (e.type === 'userMessageWithdrawn') return `withdrawn ${name(e.messageId)} ${e.reason}`;
      return `user ${name(e.messageId)} ${e.text}${e.held ? ' held' : ''}`;
    });
  };
  const pids = (list, text) => list.filter((g) => g.text === text).map((g) => g.pid);
  const ids = (list, text) => [...new Set(list.filter((g) => g.text === text).map((g) => g.uuid))].length;

  /* ---------- sent while idle; the program exits before it says it started ---------- */
  {
    const fake = standIn();
    fake.plan = ['die'];
    const { c, evs } = open(fake);
    const end = await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
    eq(shape(evs), ['start', 'user #1 QUICK hello.', 'text Reading 1.', 'text \n\nDone.', 'end endTurn'],
      'a message whose program exits before it starts on it stays in its turn: given once as it was written, then answered by the next process in that same turn');
    eq([end && end.type, end && end.reason], ['turnEnd', 'endTurn'], 'its send() resolves with the turn the next process ran');
    eq([pids(fake.got, 'QUICK hello.'), ids(fake.got, 'QUICK hello.'), pids(fake.ran, 'QUICK hello.'), fake.kids.length], [[64100, 64101], 1, [64101], 2],
      'both processes got it under one id, and only the next one ran it');
    eq(evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId), [`turn-${fake.got[0].uuid}`], 'one turn, named after the message');
    c.dispose();
  }

  /* ---------- it started, then exited: not sent again ---------- */
  {
    const fake = standIn();
    fake.plan = ['startThenDie'];
    const { c, evs } = open(fake);
    const end = await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
    await wait(80);
    eq(shape(evs), ['start', 'user #1 QUICK hello.', 'end error exited'], 'a program that exits after it said it started on the message ends the turn as its exit');
    eq([end && end.reason, pids(fake.got, 'QUICK hello.'), fake.kids.length], ['error', [64100], 1], 'the message is not written again and no other process starts');
    c.dispose();
  }

  /* ---------- replayed (a program without the lifecycle), then exited: not sent again ---------- */
  {
    const fake = standIn();
    fake.plan = ['replayThenDie'];
    const { c, evs } = open(fake);
    await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
    await wait(80);
    eq([shape(evs), pids(fake.got, 'QUICK hello.'), fake.kids.length], [['start', 'user #1 QUICK hello.', 'end error exited'], [64100], 1],
      'its replay takes it up as well: the exit after it ends the turn, and nothing is sent again');
    c.dispose();
  }

  /* ---------- answered without a word of the lifecycle or a replay, then exited: not sent again ---------- */
  {
    const fake = standIn();
    fake.plan = ['answerThenDie'];
    const { c, evs } = open(fake);
    await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
    await wait(80);
    eq([shape(evs), pids(fake.got, 'QUICK hello.'), fake.kids.length], [['start', 'user #1 QUICK hello.', 'text Looking.', 'end error exited'], [64100], 1],
      'a program that replies in the turn has the message, whatever it said of it: its exit ends the turn, and nothing is sent again');
    c.dispose();
  }

  /* ---------- two processes in a row exit without taking it ---------- */
  {
    const fake = standIn();
    fake.plan = ['die', 'die'];
    const { c, evs } = open(fake);
    const end = await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
    await wait(80);
    eq([shape(evs), end && end.reason, pids(fake.got, 'QUICK hello.'), fake.kids.length], [['start', 'user #1 QUICK hello.', 'end error exited'], 'error', [64100, 64101], 2],
      'when the next process too exits without taking it, the turn ends as its exit, and no third one starts');
    c.dispose();
  }

  /* ---------- a message written behind it goes to the next process too ---------- */
  {
    const fake = standIn();
    fake.plan = ['silent'];
    const { c, evs } = open(fake);
    const p1 = c.send('QUICK first.');
    await wait(80);
    const p2 = c.send('QUICK second.');
    await wait(60);
    eq(shape(evs), ['start', 'user #1 QUICK first.', 'user #2 QUICK second. held'], 'the message sent after it, while the program says nothing, is given held');
    fake.kid().exit();
    const [e1, e2] = await withTimeout(Promise.all([p1, p2]), 5000, 'the turns');
    const u = evs.filter((e) => e.type === 'userMessage');
    eq([e1 && e1.reason, e2 && e2.reason, evs.filter((e) => e.type === 'turnStart').length], ['endTurn', 'endTurn', 2],
      'the next process runs the first in the turn it began and the second in a turn of its own');
    eq([u.filter((e) => e.text === 'QUICK first.').map((e) => !!e.held), u.filter((e) => e.text === 'QUICK second.').map((e) => !!e.held)], [[false], [true, false]],
      'the first is given once; the second held once and taken once');
    eq([pids(fake.got, 'QUICK first.'), pids(fake.got, 'QUICK second.'), pids(fake.ran, 'QUICK first.'), pids(fake.ran, 'QUICK second.')],
      [[64100, 64101], [64100, 64101], [64101], [64101]], 'both went to both processes, and the next one ran each once');
    eq(evs.filter((e) => e.type === 'userMessageWithdrawn').length, 0, 'nothing is withdrawn');
    c.dispose();
  }

  /* ---------- the program taking the message that begins a turn is said, once, by the process that takes it ---------- */
  {
    const taken = (evs) => evs.filter((e) => e.type === 'userMessageTaken').map((e) => e.messageId);
    const after = (evs, type) => { const i = evs.findIndex((e) => e.type === 'userMessageTaken'); return i >= 0 && evs.slice(0, i).some((e) => e.type === type); };
    const runs = {};
    for (const plan of [[], ['die'], ['startThenDie'], ['replayThenDie'], ['answerThenDie'], ['die', 'die']]) {
      const fake = standIn();
      fake.plan = plan;
      const { c, evs } = open(fake);
      const end = await withTimeout(c.send('QUICK hello.'), 5000, 'the turn');
      await wait(80);
      const id = (evs.find((e) => e.type === 'userMessage') || {}).messageId;
      runs[plan.join('+') || 'none'] = [end && end.reason, taken(evs).length, taken(evs).every((m) => m === id), after(evs, 'userMessage')];
      if (plan[0] === 'die' && plan.length === 1) {
        const second = evs.findIndex((e) => e.type === 'userMessageTaken');
        eq([fake.kids.length, evs.slice(0, second).some((e) => e.type === 'text')], [2, false], 'after the first process exits without taking it, the next one says it is taken before it replies');
      }
      c.dispose();
    }
    eq(runs, {
      none: ['endTurn', 1, true, true],
      die: ['endTurn', 1, true, true],
      startThenDie: ['error', 1, true, true],
      replayThenDie: ['error', 1, true, true],
      answerThenDie: ['error', 1, true, true],
      'die+die': ['error', 0, true, false],
    }, 'a message that begins a turn has one userMessageTaken, of its id and after its userMessage, once a process starts on it, replays it or replies to it, and none when two processes in a row exit without taking it');

    const fake = standIn();
    fake.plan = ['silent'];
    const { c, evs } = open(fake);
    const p1 = c.send('QUICK first.');
    await wait(80);
    const p2 = c.send('QUICK second.');
    await wait(60);
    fake.kid().exit();
    await withTimeout(Promise.all([p1, p2]), 5000, 'the turns');
    const idOf = (text) => (evs.find((e) => e.type === 'userMessage' && e.text === text) || {}).messageId;
    const seqOf = (mid) => evs.filter((e) => (e.type === 'userMessage' || e.type === 'userMessageTaken') && e.messageId === mid)
      .map((e) => (e.type === 'userMessageTaken' ? 'taken' : e.held ? 'held' : 'given'));
    const second = seqOf(idOf('QUICK second.'));
    eq([seqOf(idOf('QUICK first.')), second.slice(0, 2), second.every((x, i) => x !== 'taken' || second[i - 1] === 'given')], [['given', 'taken'], ['held', 'given'], true],
      'a message has a userMessageTaken only after it was given without held: none while it is held, whose userMessage without held says it is taken');
    let wrote = true;
    try { c.takenSignal = false; } catch (_) { wrote = false; }
    eq([c.takenSignal, wrote], [true, false], 'the conversation says it gives userMessageTaken, and that cannot be changed');
    c.dispose();
  }

  /* ---------- stopped while the next process starts ---------- */
  {
    const fake = standIn();
    fake.plan = ['die'];
    fake.holdInit = [false, true];
    const { c, evs } = open(fake);
    const p = c.send('QUICK hello.');
    await wait(120);
    eq(fake.kids.length, 2, 'the next process is starting');
    c.abort();
    if (fake.release) fake.release();
    const end = await withTimeout(p, 5000, 'the turn');
    await wait(60);
    eq([shape(evs), end && end.reason, pids(fake.got, 'QUICK hello.')], [['start', 'user #1 QUICK hello.', 'end aborted'], 'aborted', [64100]],
      'a turn stopped while its message waits for the next process ends as stopped, and the message is not written to it');
    c.dispose();
  }

  /* ---------- sent while the program's output has ended and it has not exited yet ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    await withTimeout(c.send('QUICK one.'), 5000, 'the first turn');
    fake.kid().closeOutput(200);
    await wait(30);
    const before = evs.length;
    const end = await withTimeout(c.send('QUICK two.'), 5000, 'the second turn');
    eq([shape(evs.slice(before)), end && end.reason, pids(fake.got, 'QUICK two.'), pids(fake.ran, 'QUICK two.')],
      [['start', 'user #1 QUICK two.', 'text Reading 1.', 'text \n\nDone.', 'end endTurn'], 'endTurn', [64101], [64101]],
    'a message sent while the program goes waits for its exit and is written to the next process');
    c.dispose();
  }

  /* ---------- the window lets go of a conversation: what it never wrote is listed by unsent() ---------- */
  {
    const fake = standIn();
    fake.holdInit = [true];
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    const p2 = c.send('Then this.', { images: [] });
    await wait(80);
    eq(typeof c.unsent === 'function' ? c.unsent() : null, [{ text: 'Run the check.', running: true }, { text: 'Then this.', extra: { images: [] } }],
      'unsent() lists the messages not written to the program, the first marked as the one its turn began for, each as it was sent');
    c.dispose();
    eq([await p1, await p2, shape(evs)], [null, null, ['withdrawn #1 unsent', 'withdrawn #2 unsent']], 'let go, they are withdrawn as before');
  }

  /* ---------- the engine hands its programs over (suspend) ---------- */
  {
    const fake = standIn();
    const store = tmp('claude-exit-store');
    const engine = createEngine({ env, storageDir: store, channels: () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, log: () => {} });
    const busy = await engine.createSession(cwd, {});
    const evs = [];
    busy.on((ev) => evs.push(ev));
    const p1 = busy.send('Run the check.');
    await wait(150);
    const p2 = busy.send('QUICK then this.');
    await wait(60);
    const idle = await engine.createSession(cwd, {});
    await withTimeout(idle.send('QUICK hello.'), 5000, 'the idle conversation\'s turn');
    const starting = await engine.createSession(cwd, {});
    fake.holdInit[fake.kids.length] = true;
    let unwrittenDone = false;
    starting.send('Not written yet.').then(() => { unwrittenDone = true; });
    await wait(120);
    eq(typeof engine.suspend, 'function', 'the engine can suspend()');
    if (typeof engine.suspend === 'function') await withTimeout(engine.suspend(), 5000, 'suspend()');
    await wait(40);
    const [busyKid, idleKid, startKid] = fake.kids;
    /* What the hand-over kept: the checkpoints of format 2, kept while each program ran (conversation.js saveLive()),
       are left out. */
    const keptOf = (kid) => fake.kept.filter((k) => k.pid === kid.child.pid && !(k.state && k.state.live === 2)).map((k) => [k.call, k.inputEnded, k.state ? [k.state.engine, k.state.sessionId, k.state.live, typeof k.state.cut, k.state.open] : null]);
    eq(keptOf(busyKid), [['checkpoint', false, ['claude', busy.id, 1, 'number', []]], ['detach', false, null]],
      'the program that runs a turn is kept as it runs, with a checkpoint, its input open, then its runner let go of');
    eq([keptOf(idleKid), idleKid.ended, keptOf(startKid), startKid.ended], [[], true, [], true],
      'an idle program and one still starting are not kept: their input is closed, as they stop');
    eq([evs.filter((e) => e.type === 'userMessageWithdrawn').length, typeof busy.unsent === 'function' ? busy.unsent() : null], [0, []],
      'the message written while the turn ran is not withdrawn, nor listed as unsent: the program has it');
    eq(typeof starting.unsent === 'function' ? starting.unsent() : null, [{ text: 'Not written yet.', running: true }], 'the one never written is listed by unsent(), for the next host');
    eq([await withTimeout(p1, 1000, 'the first send()'), await withTimeout(p2, 1000, 'the second send()'), unwrittenDone], [null, null, false],
      'the send() of each message the program has resolves with nothing as it is let go of; the one never written stays unresolved');
    busyKid.toolDone();
    await wait(60);
    eq([pids(fake.ran, 'Run the check.'), pids(fake.ran, 'QUICK then this.'), busyKid.ended], [[64100], [64100], false],
      'the program goes on with its turn, then runs the message that waited, its input still open');
    eq([evs.filter((e) => e.type === 'turnEnd').length, evs.filter((e) => e.type === 'userMessageWithdrawn').length], [0, 0], 'the conversation tells nothing more once its program is let go of');

    /* The next host takes the kept runner on and lets it run to its end; another it did not keep is stopped. */
    const followed = [], stopped = [];
    const child = (kept) => Object.assign(new EventEmitter(), { pid: 64300 + followed.length + stopped.length, kept,
      stdin: { writableEnded: false, end() { this.writableEnded = true; } }, follow: (from) => followed.push(from), stop: (ms) => stopped.push(ms) });
    const next = createEngine({ env, storageDir: store, channels: () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, log: () => {} });
    const left = child({ engine: 'claude', sessionId: busy.id, finishing: true });
    const other = child({ engine: 'claude', sessionId: idle.id });
    const r = typeof next.adopt === 'function' ? await next.adopt([left, other]) : null;
    eq([r && Array.isArray(r.conversations) ? r.conversations.length : null, followed, stopped.length, left.stdin.writableEnded, other.stdin.writableEnded],
      [0, [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER], 0, false, true],
      'adopt() takes the program left finishing a turn and reads none of its output; the program adopt() did not keep is not killed but has its input closed, so that it finishes by itself');
    if (r && typeof r.start === 'function') r.start();
    await next.dispose();
  }
};
