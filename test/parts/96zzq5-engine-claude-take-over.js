// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code program that a conversation host hands over as it runs, and the conversation of the next host that
 * takes it on (conversation.js leaveRunning(), takeOver(), goOn()), with the protocol's part of it (protocol.js
 * position, freeze(), `replay`, skipTo(), resume()).
 *
 * The first conversation's program has a command running in the background, a permission it was given, one it waits
 * for, and a message queued behind its turn. Handed over, its input stays open and its runner keeps a checkpoint of the
 * byte the conversation read its output to and of the requests not answered. The next conversation reads the same
 * output again up to that byte, telling its listeners nothing, and then has what the first one had: the turn in
 * progress under the same id, the prompt open (answered from there, under its id), the permission given not answered a
 * second time, the command in the background and the message queued; what the program said after that byte follows
 * once it goes on, and so do the turn's end and the command's. The programs are stand-ins in this process; ids and
 * words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5b4a3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
const MODEL = 'claude-fake-1';

/*
 * The program as the test speaks for it: say(m) writes a line of its output, which is kept (`bytes`) as a runner keeps
 * it; the first child is the program as the first host started it, with checkpoint() and detach(); taken() gives the
 * child a later host gets from a runner, whose follow(from) writes the output kept from `from` on and then what the
 * program says after. Each child answers the control requests written to it, and keeps what it was written (`input`).
 */
function program() {
  const st = { bytes: Buffer.alloc(0), kids: [], kept: [], detached: false, ended: false };
  let reader = null;
  const kid = (pid) => {
    const c = new EventEmitter();
    c.pid = pid; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = [];
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        c.input.push(m);
        if (m.type === 'control_request') {
          const sub = m.request && m.request.subtype;
          const response = sub === 'initialize' ? { commands: [{ name: 'fake', description: 'A command' }], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
            : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
          st.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
        }
      }
    });
    c.stdin.on('finish', () => { st.ended = true; });
    c.kill = () => {};
    st.kids.push(c);
    return c;
  };
  st.say = (m) => {
    const line = Buffer.from(`${JSON.stringify(m)}\n`, 'utf8');
    st.bytes = Buffer.concat([st.bytes, line]);
    if (reader && !st.detached) reader.stdout.write(line);
    else if (reader && reader.following) reader.stdout.write(line);
  };
  st.spawn = () => {
    const c = kid(71000);
    c.checkpoint = (state) => { st.kept.push(state); return true; };
    c.detach = () => { st.detached = true; };
    reader = c;
    return c;
  };
  st.taken = () => {
    const c = kid(71000);
    c.kept = st.kept[st.kept.length - 1];
    c.follow = (from) => {
      c.following = true;
      reader = c;
      c.stdout.write(st.bytes.subarray(Math.max(0, Number(from) || 0)));
    };
    c.stop = () => {};
    return c;
  };
  return st;
}

module.exports = async ({ eq, ok, tmp, root, wait }) => {
  const P = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));

  /* ---------- the protocol: positions, freezing, reading again ---------- */
  {
    const output = new PassThrough();
    const input = new PassThrough();
    const written = [];
    input.on('data', (d) => written.push(String(d)));
    const got = [];
    const p = P.createProtocol({ output, input, onMessage: (m) => got.push(m.n) });
    p.handle('can_use_tool', () => new Promise(() => {}));
    const lines = [{ type: 'user', n: 'é' }, { type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool' } }];
    const text = lines.map((m) => `${JSON.stringify(m)}\n`).join('');
    output.write(text.slice(0, 7));
    output.write(text.slice(7));
    output.write('{"type":"user","n":"par');
    await wait(10);
    eq([p.position, got, p.openRequests()], [Buffer.byteLength(text), ['é'], ['r1']], 'the position is the byte after the last whole line handled, counted in bytes, and the request served is open');
    /* A request of the host's own with no answer yet as it freezes. */
    const inFlight = p.request('get_context_usage', { detail: 'summary' }, { timeout: 300 }).then(() => 'answered', (e) => e.code);
    const sent = written.length;
    const cut = p.freeze();
    output.write('tial"}\n{"type":"user","n":"after"}\n');
    await wait(10);
    const asked = await p.request('get_settings').then(() => 'answered', (e) => e.code);
    eq([cut, p.position, got, asked, written.length - sent], [Buffer.byteLength(text), Buffer.byteLength(text), ['é'], 'closed', 0],
      'frozen, it handles nothing more and writes nothing, and says where it stopped');
    eq(await Promise.race([inFlight, wait(800).then(() => 'still waiting')]), 'handedOver',
      'a request sent from here and not answered yet is rejected as handed over, nothing written for it, rather than left waiting for ever');

    /* Read again up to the cut: the request still open is served again, an answered one is not, a response is not
       settled, and what follows waits for resume(). */
    const in2 = new PassThrough();
    const written2 = [];
    in2.on('data', (d) => written2.push(JSON.parse(String(d))));
    const got2 = [];
    let doneAt = -1;
    const served = [];
    const before = [{ type: 'control_request', request_id: 'a1', request: { subtype: 'can_use_tool' } }, { type: 'control_response', response: { subtype: 'success', request_id: 'req_x_1', response: {} } },
      { type: 'user', n: 'one' }, { type: 'control_request', request_id: 'a2', request: { subtype: 'can_use_tool' } }];
    const bytes = before.map((m) => `${JSON.stringify(m)}\n`).join('');
    const out3 = new PassThrough();
    const r = P.createProtocol({ output: out3, input: in2, onMessage: (m) => got2.push(m.n), replay: { to: Buffer.byteLength(bytes), open: ['a2'], done: () => { doneAt = r.position; } } });
    r.handle('can_use_tool', (req, { requestId }) => { served.push(requestId); return { behavior: 'allow' }; });
    out3.write(bytes + '{"type":"user","n":"two"}\n');
    await wait(10);
    eq([doneAt, served, got2, written2.map((m) => m.response && m.response.request_id)], [Buffer.byteLength(bytes), ['a2'], ['one'], ['a2']],
      'read again, only the request still open is served and answered; what came after the cut waits');
    r.resume();
    await wait(10);
    eq(got2, ['one', 'two'], 'resume() hands on what waited');
    const out4 = new PassThrough();
    let gapDone = false;
    const g = P.createProtocol({ output: out4, input: null, onMessage: (m) => got2.push(m.n), replay: { to: 50, open: [], done: () => { gapDone = true; } } });
    g.skipTo(80);
    eq([gapDone, g.position], [true, 80], 'output the runner no longer keeps is skipped, and past the cut the reading again is over');
  }

  /* ---------- a conversation handed over as its program runs, and the one that takes it on ---------- */
  const config = tmp('take-over-config');
  const cwd = tmp('take-over-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const make = (prog, opts = {}) => C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
    cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...opts,
  });
  const prog = program();
  const say = prog.say;
  const sys = (subtype, more) => say({ type: 'system', subtype, session_id: SID, ...more });
  const life = (uuid, state) => say({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
  const init = () => sys('init', { model: MODEL, permissionMode: 'default', tools: [], cwd, capabilities: ['lifecycle_idle_v1'] });
  let n = 0;
  const assistant = (content) => say({ type: 'assistant', message: { model: MODEL, id: `m${++n}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID, uuid: `00000000-0000-4000-8000-0000000000${String(++n).padStart(2, '0')}` });
  const toolResult = (id, content, meta) => say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, parent_tool_use_id: null, session_id: SID,
    uuid: `00000000-0000-4000-8000-0000000001${String(++n).padStart(2, '0')}`, ...(meta ? { tool_use_result: meta } : {}) });
  const result = () => say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
  const userLines = (kid) => kid.input.filter((m) => m.type === 'user');

  const a = make(prog);
  const aEvents = [];
  a.on((ev) => aEvents.push(ev));
  /* The first turn starts a command in the background and ends. */
  const firstEnd = a.send('Start the watcher.');
  await wait(60);
  const m1 = userLines(prog.kids[0])[0];
  life(m1.uuid, 'started'); init();
  say({ type: 'user', message: m1.message, parent_tool_use_id: null, session_id: SID, uuid: m1.uuid, isReplay: true });
  assistant([{ type: 'tool_use', id: 'tu-bg', name: 'Bash', input: { command: 'tail -f log', run_in_background: true, description: 'Watch the log' } }]);
  sys('background_tasks_changed', { tasks: [{ task_id: 'bg1', task_type: 'local_bash', description: 'Watch the log' }] });
  sys('task_started', { task_id: 'bg1', tool_use_id: 'tu-bg', task_type: 'local_bash', description: 'Watch the log', is_backgrounded: true });
  toolResult('tu-bg', 'Command running in background with ID: bg1', { backgroundTaskId: 'bg1' });
  assistant([{ type: 'text', text: 'Watching.' }]);
  result(); life(m1.uuid, 'completed');
  await firstEnd;
  /* The second turn is given a permission, then waits for another; a third message is queued behind it. */
  a.send('Clean up.');
  await wait(40);
  const m2 = userLines(prog.kids[0])[1];
  life(m2.uuid, 'started'); init();
  say({ type: 'user', message: m2.message, parent_tool_use_id: null, session_id: SID, uuid: m2.uuid, isReplay: true });
  assistant([{ type: 'tool_use', id: 'tu-rm', name: 'Bash', input: { command: 'rm old.txt' } }]);
  say({ type: 'control_request', request_id: 'perm-1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'rm old.txt' }, tool_use_id: 'tu-rm', permission_suggestions: [] } });
  await wait(30);
  eq(a.respondPermission('perm-1', 'allowOnce'), true, 'the first host answers the first permission');
  await wait(20);
  toolResult('tu-rm', 'removed');
  assistant([{ type: 'tool_use', id: 'tu-ls', name: 'Bash', input: { command: 'ls' } }]);
  say({ type: 'control_request', request_id: 'perm-2', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' }, tool_use_id: 'tu-ls', permission_suggestions: [] } });
  await wait(30);
  a.send('And then this.');
  await wait(40);
  const m3 = userLines(prog.kids[0])[2];
  life(m3.uuid, 'queued');
  await wait(30);
  const turnA = aEvents.filter((e) => e.type === 'turnStart').pop().turnId;
  eq([a.status, a.queued().map((q) => q.text)], ['waiting', ['And then this.']], 'the first conversation waits for the second permission, a message queued behind the turn');

  const before = prog.kept.length;
  const left = await a.leaveRunning();
  /* The checkpoints before it are of format 2, kept while the program ran (conversation.js saveLive()). */
  const kept = prog.kept[prog.kept.length - 1] || {};
  const readTo = prog.bytes.length;
  eq([left, prog.ended, prog.detached, kept.live, kept.cut, kept.open, kept.sessionId, prog.kept.length === before + 1, prog.kept.slice(0, before).every((k) => k.live === 2)],
    [true, false, true, 1, readTo, ['perm-2'], SID, true, true],
    'handed over, the program is kept with its input open, the checkpoint naming the byte read to and the permission not answered');
  /* What the program says after the first host let go of it. */
  assistant([{ type: 'text', text: 'Waiting for you.' }]);

  const b = make(prog);
  const bEvents = [];
  b.on((ev) => bEvents.push(ev));
  const child = prog.taken();
  const took = await b.takeOver(child, child.kept);
  await wait(30);
  const answeredOnB = () => child.input.filter((m) => m.type === 'control_response').map((m) => m.response.request_id);
  eq([took, bEvents.length, b.status, b.pid(), answeredOnB()], [true, 0, 'waiting', 71000, []],
    'the next conversation reads the output again up to there and tells nothing; it waits for the permission, on the same program, and answers none of what was answered');
  b.goOn();
  await wait(30);
  eq(bEvents.filter((e) => e.type === 'text').map((e) => e.delta || e.text), ['Waiting for you.'], 'once it goes on, what the program said after the hand-over follows');
  const pending = bEvents.filter((e) => e.type === 'pending').pop();
  eq([pending && pending.items.map((x) => `${x.kind} ${x.label}`), b.queued().map((q) => q.text)], [['command Watch the log'], ['And then this.']],
    'it has the command left in the background and the message queued, as the first one had them');
  eq(b.respondPermission('perm-2', 'allowOnce'), true, 'the permission open at the hand-over is answered from the next conversation');
  await wait(20);
  eq(answeredOnB(), ['perm-2'], 'its answer goes to the program under the request\'s id, and the one answered before is not answered again');
  toolResult('tu-ls', 'old.txt');
  assistant([{ type: 'text', text: 'Clean.' }]);
  result(); life(m2.uuid, 'completed');
  await wait(30);
  const ends = bEvents.filter((e) => e.type === 'turnEnd');
  eq(ends.map((e) => [e.turnId, e.reason]), [[turnA, 'endTurn']], 'the turn ends there under the id the first host gave it');
  life(m3.uuid, 'started'); init();
  say({ type: 'user', message: m3.message, parent_tool_use_id: null, session_id: SID, uuid: m3.uuid, isReplay: true });
  await wait(30);
  eq(bEvents.filter((e) => e.type === 'userMessage').map((e) => [e.messageId, e.text, !!e.held]), [[m3.uuid, 'And then this.', false]],
    'the queued message is taken up there as the message it was');
  sys('task_notification', { task_id: 'bg1', tool_use_id: 'tu-bg', status: 'completed', summary: 'The log was watched' });
  sys('background_tasks_changed', { tasks: [] });
  await wait(30);
  eq(bEvents.filter((e) => e.type === 'background' && e.id === 'tu-bg').map((e) => e.status).pop(), 'done', 'the command in the background ends there');
  const next = b.send('One more.');
  await wait(30);
  eq(userLines(child).map((m) => m.message.content.map((x) => x.text).join('')), ['One more.'], 'a new message is written to the same program');
  assistant([{ type: 'text', text: 'Done.' }]);
  result();
  void next;
  ok('the take-over checks ran');
};
