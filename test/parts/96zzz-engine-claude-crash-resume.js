// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code program whose conversation keeps its checkpoint up to date while it runs (conversation.js, the
 * checkpoint of format 2), so that the next conversation host takes it on whether the one before handed it over or
 * stopped without doing so, and the engine's adopt() for the checkpoints of each format (index.js).
 *
 * The conversation writes a checkpoint of format 2 as it writes a message to the program, when a turn begins and ends,
 * when the program asks for a permission and once the answer is written, when work in the background begins and ends,
 * and after an event of its own; for anything else, such as the words of a reply, within 500 ms; and after a reload,
 * not during it. Each holds the byte its output was read to and the host's mark (ctx.journalMark) taken at the same
 * moment, which the stand-in host gives as the count of events its listener had then; without journalMark the mark is
 * null. A runner that does not keep one is logged once and asked again the next time. A hand-over keeps format 1, with
 * the mark. A conversation that takes the program on from a checkpoint behind its output, as a host that stopped
 * without handing over leaves it, tells again what came after that checkpoint and nothing before it; a permission
 * that host answered after its checkpoint is taken as answered once the call's result comes, and not answered again.
 * A running checkpoint keeps no content of the messages the program has taken up; a hand-over's does. The engine takes
 * on the programs of both formats and gives the conversation back with the checkpoint's mark (resumesAt), and leaves a
 * program of a later format to finish. The programs are stand-ins in this process; ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough, Writable } = require('stream');

const SID = '7c6b5a49-3827-4d16-a5f4-e3d2c1b0a987';
const MODEL = 'claude-fake-1';

/*
 * The program as the checks speak for it: say(m) writes a line of its output, kept (`bytes`) as a runner keeps it; it
 * answers each control request written to it, and keeps what it was written (`input`) as it is written. spawn() gives
 * the child the first host starts, taken({ kept, handedOver }) the one a later host gets from the runner, whose
 * follow(from) writes the output kept from `from` on and what the program says after. Each child's checkpoint() keeps
 * the state with how many events the conversation had told (`heard()`), how many lines had been written to the program
 * and how many bytes it had said by then, and refuses it while `refuse` is set. crash() is the host gone: its child
 * hears nothing more and writes nothing.
 */
function program(pid, sid = SID) {
  const st = { pid, sid, bytes: Buffer.alloc(0), input: [], kept: [], refuse: false, heard: () => -1, reader: null };
  st.say = (m) => {
    const line = Buffer.from(`${JSON.stringify({ session_id: st.sid, ...m })}\n`, 'utf8');
    st.bytes = Buffer.concat([st.bytes, line]);
    const r = st.reader;
    if (r && !r.dead && r.following) r.stdout.write(line);
  };
  const answer = (m) => {
    const sub = m.request && m.request.subtype;
    const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
      : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
    st.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
  };
  const kid = () => {
    const c = new EventEmitter();
    c.pid = st.pid; c.stdout = new PassThrough(); c.stderr = new PassThrough();
    c.exitCode = null; c.signalCode = null; c.stops = []; c.dead = false; c.detached = false; c.following = false;
    let buf = '';
    c.stdin = new Writable({
      write(chunk, enc, cb) {
        if (!c.dead && !c.detached) {
          buf += Buffer.from(chunk, enc).toString('utf8');
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const m = JSON.parse(buf.slice(0, i));
            buf = buf.slice(i + 1);
            st.input.push(m);
            if (m.type === 'control_request') answer(m);
          }
        }
        cb();
      },
      final(cb) { c.inputEnded = true; cb(); },
    });
    c.checkpoint = (state) => {
      const ok = !st.refuse && !c.dead && !c.detached;
      st.kept.push({ by: c, ok, state: JSON.parse(JSON.stringify(state)), heard: st.heard(), inputs: st.input.length, said: st.bytes.length });
      return ok;
    };
    c.detach = () => { c.detached = true; };
    c.kill = () => true;
    c.stop = (ms) => { c.stops.push(ms); };
    return c;
  };
  st.spawn = () => { const c = kid(); c.following = true; st.reader = c; return c; };
  st.taken = ({ kept, handedOver }) => {
    const c = kid();
    c.kept = kept;
    c.handedOver = handedOver;
    c.follow = (from) => {
      c.following = true;
      c.from = from;
      st.reader = c;
      const at = Math.min(Math.max(0, Number(from) || 0), st.bytes.length);
      if (at < st.bytes.length) c.stdout.write(st.bytes.subarray(at));
    };
    return c;
  };
  st.crash = () => { if (st.reader) st.reader.dead = true; st.reader = null; };
  return st;
}

module.exports = async ({ eq, ok, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const tick = () => new Promise((r) => setImmediate(r));
  const until = async (cond, what, ms = 5000) => {
    const end = Date.now() + ms;
    while (!cond()) { if (Date.now() > end) throw new Error(`${what}: not reached in ${ms} ms`); await wait(5); }
  };
  const config = tmp('crash-config');
  const cwd = tmp('crash-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];

  /* A conversation on `prog` as a conversation host runs it: its events heard by the host's listener, the host's mark
     the count of them under `epoch` (none with mark: false), its saves for later run by the check (`timers`). */
  const make = (prog, { mark = true, epoch = 'e1' } = {}) => {
    const events = [], logs = [], timers = [];
    const ctx = { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}), log: (l) => logs.push(String(l)) };
    if (mark) ctx.journalMark = (cid) => (cid === prog.sid ? { epoch, seq: events.length } : null);
    const c = C.createConversation({ ctx, cwd, sessionId: prog.sid, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null,
      saveLater: (fn, ms) => { const t = { fn, ms, off: false }; timers.push(t); return () => { t.off = true; }; } });
    c.on((ev) => events.push(ev));
    prog.heard = () => events.length;
    const runTimers = () => { let n = 0; for (const t of timers.splice(0)) if (!t.off) { n += 1; t.fn(); } return n; };
    return { c, events, logs, timers, runTimers };
  };
  const talk = (prog) => {
    const say = prog.say;
    let n = 0;
    return {
      say,
      sys: (subtype, more) => say({ type: 'system', subtype, ...more }),
      life: (uuid, state) => say({ type: 'command_lifecycle', command_uuid: uuid, state }),
      init: () => say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: ['Bash'], cwd, capabilities: ['lifecycle_idle_v1'] }),
      replay: (m) => say({ type: 'user', message: m.message, parent_tool_use_id: null, uuid: m.uuid, isReplay: true }),
      assistant: (content) => { n += 1; say({ type: 'assistant', message: { model: MODEL, id: `m${n}`, role: 'assistant', content }, parent_tool_use_id: null, uuid: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` }); },
      toolResult: (id, content, meta) => { n += 1; say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, parent_tool_use_id: null, uuid: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`, ...(meta ? { tool_use_result: meta } : {}) }); },
      result: () => say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {} }),
      ask: (rid, tid, command) => say({ type: 'control_request', request_id: rid, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: tid, permission_suggestions: [] } }),
    };
  };
  const userLines = (prog) => prog.input.filter((m) => m.type === 'user');
  const lives = (prog, from = 0) => prog.kept.slice(from).filter((k) => k.state && k.state.live === 2);
  /* The events a checkpoint's mark counts. */
  const before = (events, k) => events.slice(0, k && k.state.mark ? k.state.mark.seq : 0);
  const has = (events, type, pred = () => true) => events.some((e) => e.type === type && pred(e));

  /* ---------- the moments a running program's checkpoint is written ---------- */
  const prog = program(72000);
  const A = make(prog);
  const a = A.c;
  const p = talk(prog);
  const end1 = a.send('Check the logs.');
  await until(() => userLines(prog).length === 1, 'the first message written');
  await tick();
  const m1 = userLines(prog)[0];
  const wroteM1 = prog.input.indexOf(m1);
  const k1 = lives(prog).find((k) => k.state.state && Array.isArray(k.state.state.inbox) && k.state.state.inbox.some((x) => x.uuid === m1.uuid));
  eq(k1 ? [k1.inputs > wroteM1, k1.state.engine, k1.state.sessionId, k1.state.state.turn && k1.state.state.turn.id, has(before(A.events, k1), 'turnStart'), has(before(A.events, k1), 'userMessage', (e) => e.messageId === m1.uuid)] : null,
    [true, 'claude', SID, `turn-${m1.uuid}`, true, true],
    'once the message is written to the program, a running checkpoint (format 2) holds it and the turn begun for it, the events that said so counted in its mark');
  eq(lives(prog).length > 0 && lives(prog).every((k) => k.state.mark && k.state.mark.epoch === 'e1' && k.state.mark.seq === k.heard && k.state.cut <= k.said), true,
    'each mark is the count of events the host had when the byte read to was taken');

  p.life(m1.uuid, 'started'); p.init(); p.replay(m1);
  p.assistant([{ type: 'tool_use', id: 'tu-ls', name: 'Bash', input: { command: 'ls' } }]);
  p.ask('perm-1', 'tu-ls', 'ls');
  const askedTo = prog.bytes.length;
  await until(() => a.status === 'waiting', 'the permission prompt');
  await tick();
  const kAsk = lives(prog).filter((k) => k.state.open.includes('perm-1')).pop();
  eq(kAsk ? [kAsk.state.cut, has(before(A.events, kAsk), 'permission', (e) => e.requestId === 'perm-1')] : null, [askedTo, true],
    'the permission asked: a checkpoint read to the end of the request, which it lists open, with the permission event in its mark');
  const takenIn = lives(prog).map((k) => (k.state.state && Array.isArray(k.state.state.inbox) ? k.state.state.inbox.find((x) => x.uuid === m1.uuid && x.taken) : null)).filter(Boolean);
  eq(takenIn.length > 0 && takenIn.every((x) => Array.isArray(x.blocks) && x.blocks.length === 0 && typeof x.text === 'string' && x.text.length > 0), true,
    'a running checkpoint keeps no content of a message the program has taken up, only its words as shown');

  const n0 = prog.kept.length;
  eq(a.respondPermission('perm-1', 'allowOnce'), true, 'the permission is answered');
  await until(() => prog.input.some((m) => m.type === 'control_response' && m.response && m.response.request_id === 'perm-1'), 'the answer written');
  await tick();
  const answeredAt = prog.input.findIndex((m) => m.type === 'control_response' && m.response && m.response.request_id === 'perm-1');
  const kAns = lives(prog, n0).find((k) => k.inputs > answeredAt && !k.state.open.includes('perm-1'));
  eq(kAns ? has(before(A.events, kAns), 'permissionSettled', (e) => e.requestId === 'perm-1') : null, true,
    'once the answer is written to the program, a checkpoint no longer lists the request open');
  const settledIn = lives(prog).filter((k) => has(before(A.events, k), 'permissionSettled', (e) => e.requestId === 'perm-1'));
  eq(settledIn.length > 0 && settledIn.every((k) => !k.state.open.includes('perm-1') && k.inputs > answeredAt), true,
    'no checkpoint has the permission settled while its answer is not written yet');

  p.toolResult('tu-ls', 'a.txt');
  p.assistant([{ type: 'tool_use', id: 'tu-bg', name: 'Bash', input: { command: 'tail -f log', run_in_background: true, description: 'Watch the log' } }]);
  await until(() => has(A.events, 'toolCall', (e) => e.id === 'tu-bg'), 'the call in the background');
  await tick();
  const n1 = prog.kept.length;
  p.sys('background_tasks_changed', { tasks: [{ task_id: 'bg1', task_type: 'local_bash', description: 'Watch the log' }] });
  p.sys('task_started', { task_id: 'bg1', tool_use_id: 'tu-bg', task_type: 'local_bash', description: 'Watch the log', is_backgrounded: true });
  p.toolResult('tu-bg', 'Command running in background with ID: bg1', { backgroundTaskId: 'bg1' });
  const bgTo = prog.bytes.length;
  await until(() => has(A.events, 'pending', (e) => e.items.length > 0), 'the command listed in the background');
  await tick();
  const kBg = lives(prog, n1).find((k) => has(before(A.events, k), 'pending', (e) => e.items.length > 0));
  eq(kBg ? kBg.state.cut <= bgTo : null, true, 'work begun in the background: a checkpoint with the event that lists it in its mark');

  p.assistant([{ type: 'text', text: 'Watching.' }]);
  p.result(); p.life(m1.uuid, 'completed');
  const endedTo = prog.bytes.length;
  const ended = await Promise.race([end1, wait(5000).then(() => null)]);
  await tick();
  const kEnd = lives(prog).filter((k) => k.state.state && k.state.state.turn === null).pop();
  eq([ended && ended.reason, kEnd ? [kEnd.state.cut >= endedTo - 200, has(before(A.events, kEnd), 'turnEnd', (e) => e.turnId === `turn-${m1.uuid}`)] : null], ['endTurn', [true, true]],
    'the turn ended: a checkpoint with no turn in progress, the turn\'s end in its mark');

  const n2 = prog.kept.length;
  p.sys('task_notification', { task_id: 'bg1', tool_use_id: 'tu-bg', status: 'completed', summary: 'The log was watched' });
  p.sys('background_tasks_changed', { tasks: [] });
  await until(() => { const l = A.events.filter((e) => e.type === 'pending').pop(); return !!l && l.items.length === 0; }, 'the command over');
  await tick();
  eq(lives(prog, n2).some((k) => { const l = before(A.events, k).filter((e) => e.type === 'pending').pop(); return !!l && l.items.length === 0; }), true,
    'the work in the background over: a checkpoint with the event that says so in its mark');

  A.runTimers();
  const n3 = prog.kept.length;
  a.emitOwn({ type: 'other', kind: 'note', id: 'own-note-1', title: 'A note of the engine', at: 1 });
  await tick();
  const kOwn = prog.kept.slice(n3).pop();
  eq(kOwn ? [kOwn.state.live, kOwn.state.mark && kOwn.state.mark.seq, has(before(A.events, kOwn), 'other', (e) => e.id === 'own-note-1')] : null, [2, A.events.length, true],
    'an event of the engine\'s own, which the output does not hold, is followed by a checkpoint at once');

  A.runTimers();
  const n4 = prog.kept.length;
  const reloaded = a.reload();
  let duringReload = -1;
  await Promise.resolve(reloaded).then(() => { duringReload = prog.kept.length; }, () => { duringReload = prog.kept.length; });
  const due = A.timers.filter((t) => !t.off && t.ms <= 500);
  eq([duringReload, due.length > 0], [n4, true], 'no checkpoint is written while the conversation is read again, and one is due within 500 ms after');
  A.runTimers();
  eq(prog.kept.length > n4, true, 'and it is written then');

  /* ---------- the words of a reply: within 500 ms ---------- */
  const end2 = a.send('Write the summary.');
  void end2;
  await until(() => userLines(prog).length === 2, 'the second message written');
  await tick();
  const m2 = userLines(prog)[1];
  p.life(m2.uuid, 'started'); p.init(); p.replay(m2);
  await until(() => has(A.events, 'userMessageTaken', (e) => e.messageId === m2.uuid) || has(A.events, 'turnStart', (e) => e.turnId === `turn-${m2.uuid}`), 'the second message taken');
  await wait(20);
  await tick();
  A.runTimers();
  const n5 = prog.kept.length;
  p.assistant([{ type: 'text', text: 'Part one.' }]);
  await until(() => has(A.events, 'text', (e) => /Part one/.test(e.delta || e.text || '')), 'the first words');
  await tick();
  const dueWords = A.timers.filter((t) => !t.off && t.ms <= 500).length;
  eq([prog.kept.length, dueWords > 0], [n5, true], 'the words of a reply write no checkpoint at once, but one is due within 500 ms');
  A.runTimers();
  const kWords = prog.kept.slice(n5).pop();
  eq(kWords ? [kWords.state.live, kWords.state.cut, has(before(A.events, kWords), 'text', (e) => /Part one/.test(e.delta || e.text || ''))] : null, [2, prog.bytes.length, true],
    'it is written then, read to the end of the words');

  /* ---------- the host stops without handing over; the next one takes the program on ---------- */
  p.assistant([{ type: 'text', text: 'Part two.' }]);
  await until(() => has(A.events, 'text', (e) => /Part two/.test(e.delta || e.text || '')), 'the second words');
  await tick();
  const behind = lives(prog).pop();
  eq(behind ? [behind.state.cut < prog.bytes.length, has(A.events.slice(behind.state.mark ? behind.state.mark.seq : 0), 'text', (e) => /Part two/.test(e.delta || e.text || ''))] : null, [true, true],
    'the last checkpoint is behind the output: the second words came after it');
  if (behind) {
    prog.crash();
    const B = make(prog, { epoch: 'e2' });
    const child = prog.taken({ kept: behind.state, handedOver: false });
    const took = await B.c.takeOver(child, child.kept);
    await tick();
    eq([took, B.events.length], [true, 0], 'the next conversation takes the program on from that checkpoint, telling nothing yet');
    B.c.goOn();
    await until(() => has(B.events, 'text', (e) => /Part two/.test(e.delta || e.text || '')), 'the words told again');
    await tick();
    const words = (list) => list.filter((e) => e.type === 'text').map((e) => e.delta || e.text);
    const keyOf = (e) => [e.type, e.messageId || e.turnId || e.requestId || ''];
    const told = (list) => list.filter((e) => ['text', 'userMessage', 'userMessageTaken', 'turnStart', 'turnEnd', 'permission'].includes(e.type)).map(keyOf);
    eq([words(B.events), told(B.events)], [words(A.events.slice(behind.state.mark.seq)), told(A.events.slice(behind.state.mark.seq))],
      'once it goes on, what came after the checkpoint is told again, as the first conversation told it, and nothing from before it');
    p.result(); p.life(m2.uuid, 'completed');
    await until(() => has(B.events, 'turnEnd'), 'the turn\'s end there');
    eq(B.events.filter((e) => e.type === 'turnEnd').map((e) => [e.turnId, e.reason]), [[`turn-${m2.uuid}`, 'endTurn']], 'the turn ends there under the id it began with');
    eq(prog.kept.some((k) => k.by === child && k.ok && k.state.live === 2 && k.state.mark && k.state.mark.epoch === 'e2'), true,
      'the next conversation keeps the checkpoint up to date in its turn, with its own host\'s mark');
    B.c.dispose();
  }

  /* ---------- a permission the host before answered after its last checkpoint ---------- */
  eq(!!kAsk, true, 'there is a checkpoint with the first permission open');
  if (kAsk) {
    prog.crash();
    const D = make(prog, { epoch: 'e3' });
    const child = prog.taken({ kept: kAsk.state, handedOver: false });
    const from = prog.input.length;
    eq(await D.c.takeOver(child, child.kept), true, 'a next conversation takes the program on from the checkpoint with the permission open');
    D.c.goOn();
    /* Everything the program said after that checkpoint comes again, to the second turn's words and its end. */
    await until(() => { const i = D.events.findIndex((e) => e.type === 'text' && /Part two/.test(e.delta || e.text || '')); return i >= 0 && D.events.slice(i).some((e) => e.type === 'turnEnd'); }, 'the rest told again', 10000);
    await tick();
    const answeredAgain = prog.input.slice(from).filter((m) => m.type === 'control_response' && m.response && m.response.request_id === 'perm-1').length;
    eq([has(D.events, 'permissionSettled', (e) => e.requestId === 'perm-1' && e.decision === 'allowOnce'), answeredAgain, D.c.status],
      [true, 0, 'idle'],
      'once the call\'s result comes, the permission is settled as allowed, not answered a second time, and the conversation does not wait for it');
    D.c.dispose();
  }
  a.dispose();

  /* ---------- without journalMark, and a runner that does not keep one ---------- */
  {
    const q = program(72100, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d');
    const Q = make(q, { mark: false });
    Q.c.send('Hello.');
    await until(() => userLines(q).length === 1, 'the message written');
    await tick();
    const k = lives(q).pop();
    eq(k ? [Object.prototype.hasOwnProperty.call(k.state, 'mark'), k.state.mark] : null, [true, null], 'a host without journalMark: the checkpoint is written all the same, its mark null');
    Q.c.dispose();
  }
  {
    const r = program(72200, '2b3c4d5e-6f70-4a8b-9cad-1e2f3a4b5c6d');
    r.refuse = true;
    const R = make(r);
    const t = talk(r);
    let threw = null;
    let ends = null;
    try { ends = R.c.send('Refused checkpoints.'); } catch (e) { threw = e; }
    await until(() => userLines(r).length === 1, 'the message written');
    const m = userLines(r)[0];
    t.life(m.uuid, 'started'); t.init(); t.replay(m);
    t.assistant([{ type: 'text', text: 'Fine.' }]);
    t.result(); t.life(m.uuid, 'completed');
    const end = await Promise.race([ends, wait(5000).then(() => null)]);
    await tick();
    const refused = r.kept.filter((k) => !k.ok).length;
    const said = R.logs.filter((l) => /checkpoint/i.test(l) && /not kept|could not|refused/i.test(l)).length;
    eq([threw, end && end.reason, refused >= 2, said], [null, 'endTurn', true, 1], 'a runner that keeps no checkpoint: nothing throws, the turn goes on, and the log says so once');
    r.refuse = false;
    R.c.emitOwn({ type: 'other', kind: 'note', id: 'own-note-2', title: 'Again', at: 2 });
    await tick();
    eq(r.kept.length > 0 && r.kept[r.kept.length - 1].ok, true, 'the next one is asked for all the same, and kept');
    R.c.dispose();
  }

  /* ---------- a hand-over keeps format 1, with the mark ---------- */
  {
    const h = program(72300, '3c4d5e6f-7081-4a9b-8cad-2e3f4a5b6c7d');
    const H = make(h);
    const t = talk(h);
    H.c.send('Run it.');
    await until(() => userLines(h).length === 1, 'the message written');
    const m = userLines(h)[0];
    t.life(m.uuid, 'started'); t.init(); t.replay(m);
    t.assistant([{ type: 'tool_use', id: 'tu-run', name: 'Bash', input: { command: 'make' } }]);
    t.ask('perm-h', 'tu-run', 'make');
    await until(() => H.c.status === 'waiting', 'the permission prompt');
    await tick();
    const heardThen = H.events.length;
    const left = await H.c.leaveRunning();
    const k = h.kept[h.kept.length - 1];
    eq([left, k.state.live, k.state.cut, k.state.open, k.state.mark, k.by.detached], [true, 1, h.bytes.length, ['perm-h'], { epoch: 'e1', seq: heardThen }, true],
      'handed over, the checkpoint is of format 1 and holds the host\'s mark taken with the byte read to');
    const kin = (k.state.state.inbox || []).find((x) => x.uuid === m.uuid);
    eq(kin ? [kin.taken, kin.blocks.length > 0] : null, [true, true], 'the hand-over\'s checkpoint keeps the content of the message taken up, as before');
    const n = h.kept.length;
    H.runTimers();
    t.assistant([{ type: 'text', text: 'After.' }]);
    await wait(20);
    eq(h.kept.length, n, 'nothing more is written once handed over');
  }

  /* ---------- the engine: both formats taken on with their marks, a later one left to finish ---------- */
  {
    const progs = [];
    const evs = new Map();
    const sidOf = (args) => { const i = args.indexOf('--session-id'); const j = args.indexOf('--resume'); return String(args[i >= 0 ? i + 1 : j + 1] || ''); };
    const spawn = (command, args) => {
      const pr = program(73000 + progs.length, sidOf(Array.isArray(args) ? args : []));
      pr.heard = () => (evs.get(pr.sid) || []).length;
      progs.push(pr);
      return pr.spawn();
    };
    const channels = () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }];
    const markOf = (epoch) => (cid) => (evs.has(cid) ? { epoch, seq: evs.get(cid).length } : null);
    const first = createEngine({ env, storageDir: tmp('crash-store-a'), channels, spawn, log: () => {}, journalMark: markOf('a') });
    const open = async () => { const c = await first.createSession(cwd, {}); evs.set(c.id, []); c.on((ev) => evs.get(c.id).push(ev)); return c; };
    const x = await open();
    const y = await open();
    x.send('Keep going.');
    y.send('Keep going too.');
    await until(() => progs.length === 2 && progs.every((pr) => userLines(pr).length === 1), 'both messages written');
    const [px, py] = [progs.find((pr) => pr.sid === x.id), progs.find((pr) => pr.sid === y.id)];
    for (const pr of [px, py]) { const t = talk(pr); const m = userLines(pr)[0]; t.life(m.uuid, 'started'); t.init(); t.replay(m); }
    await until(() => [x, y].every((c) => has(evs.get(c.id), 'userMessageTaken')), 'both messages taken');
    await wait(20);
    await tick();
    const kx = lives(px).filter((k) => k.ok).pop();
    talk(px).assistant([{ type: 'text', text: 'Said after the checkpoint.' }]);
    await until(() => has(evs.get(x.id), 'text'), 'the words after the checkpoint');
    px.crash();
    await first.suspend();
    const ky = py.kept[py.kept.length - 1];
    eq(ky && ky.state ? [ky.state.live, !!ky.state.mark] : null, [1, true], 'the engine\'s hand-over keeps format 1 with the mark');
    const later = program(73900, '4d5e6f70-8192-4aab-9cbd-3e4f5a6b7c8d');
    later.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd });
    const logs = [];
    const next = createEngine({ env, storageDir: tmp('crash-store-b'), channels, spawn, log: (l) => logs.push(String(l)), journalMark: markOf('b') });
    const kids = [];
    if (kx) kids.push(px.taken({ kept: kx.state, handedOver: false }));
    if (ky && ky.state) kids.push(py.taken({ kept: ky.state, handedOver: true }));
    const kLater = later.taken({ kept: { engine: 'claude', live: 3, sessionId: later.sid, cut: 0, open: [], mark: null, state: {} }, handedOver: false });
    kids.push(kLater);
    const r = await next.adopt(kids);
    const back = r.conversations.map((v) => [v.conv.id, v.resumesAt === undefined ? 'none' : v.resumesAt, Object.prototype.hasOwnProperty.call(v, 'replaysTurn')]);
    eq(back, [[x.id, kx ? kx.state.mark : 'missing', false], [y.id, ky && ky.state ? ky.state.mark : 'missing', false]],
      'a running checkpoint and a hand-over\'s are both taken on, each conversation given back with its checkpoint\'s mark and no turn to replay');
    eq([logs.some((l) => /pid 73000\b.*stopped without handing over.*goes on here with its conversation/.test(l)), logs.some((l) => /pid 73001\b.*as it handed over.*goes on here with its conversation/.test(l))], [true, true],
      'the log says which host stopped without handing over and which handed over');
    eq([kLater.inputEnded === true, kLater.stops.length, kLater.from], [true, 0, Number.MAX_SAFE_INTEGER], 'a checkpoint of a later format: the program is left to finish, its input closed, not stopped');
    const xNext = r.conversations.find((v) => v.conv.id === x.id);
    if (xNext) {
      const heard = [];
      xNext.conv.on((ev) => heard.push(ev));
      r.start();
      await until(() => has(heard, 'text'), 'the words told again');
      eq([heard.filter((e) => e.type === 'text').map((e) => e.delta || e.text), has(heard, 'userMessage'), has(heard, 'turnStart')], [['Said after the checkpoint.'], false, false],
        'there, what the program said after the checkpoint is told again, and the message and the turn are not');
    }
    await next.dispose();
    await first.dispose();
  }
  ok('the crash-resume checks ran');
};
