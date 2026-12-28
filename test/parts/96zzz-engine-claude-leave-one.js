// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One Claude Code conversation goes to the next conversation host with its program as it runs, the others staying
 * (the engine's leavesRunning() and leaveOne(), conversation.js leavesRunning() and leaveRunning(), for host.js
 * leaveOut()): one whose turn waits for a permission can go so, an idle one cannot; the one that goes leaves its program
 * with a live checkpoint and its input open, its send() ending here with nothing, and the engine lets go of it; the
 * idle one goes on here and answers a message. The next engine takes that program on (adopt()) and the turn ends there
 * once the permission is answered, under the id the first engine gave it. The programs are stand-ins in this process,
 * as in 96zzz-engine-claude-adopt-parallel.js; ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const MODEL = 'claude-fake-1';
const PID = 65100;
/* What a runner sends of the output at a time, as 64 KB reads of its socket give it; and the words of each large
   message, with a character of two bytes in every hundred so that chunks split them. */
const CHUNK = 64 * 1024;
const FILL = ('é' + 'x'.repeat(99)).repeat(2000);

/*
 * The program as the checks speak for it, one per start (spawn()): it answers the control requests, runs a message
 * as a turn that says the message back, and a message `tool: <command>` as a turn that calls Bash and waits for the
 * permission (perm-<n>), which once answered ends the turn. Its output is kept (`bytes`), as a runner keeps it. The
 * child the first engine starts has checkpoint() and detach(); taken() gives the child a later engine gets from the
 * runner, whose follow(from) sends the output kept from `from` on in CHUNK pieces, then what the program says after
 * (`drives`: the program reads what is written to this child; `hold`: the output waits for release(); `fails`:
 * follow() throws, as for a runner that is gone).
 */
function program(n, args) {
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
  const p = { n, pid: PID + n, sid: opt('--session-id') || opt('--resume'), bytes: [], kept: null, reader: null, perm: `perm-${n}`, tool: `toolu-${n}`, last: '' };
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8${String(n).padStart(3, '0')}-${String(++seq).padStart(12, '0')}`;
  const say = (m) => {
    const line = Buffer.from(`${JSON.stringify({ session_id: p.sid, ...m })}\n`, 'utf8');
    p.bytes.push(line);
    if (p.reader) p.reader.stdout.write(line);
  };
  const result = () => say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {} });
  const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content || ''));
  const onLine = (m) => {
    if (m.type === 'control_request') {
      const sub = m.request && m.request.subtype;
      const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
        : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
      say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    } else if (m.type === 'control_response' && m.response && m.response.request_id === p.perm) {
      say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: p.tool, content: 'waiting' }] }, parent_tool_use_id: null, uuid: uuid() });
      say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-end`, role: 'assistant', content: [{ type: 'text', text: 'Ran it.' }] }, parent_tool_use_id: null, uuid: uuid() });
      result();
      say({ type: 'command_lifecycle', command_uuid: p.last, state: 'completed' });
    } else if (m.type === 'user') {
      const text = words(m);
      p.last = m.uuid;
      say({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started' });
      say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: ['Bash'], cwd: '/w', capabilities: ['lifecycle_idle_v1'] });
      say({ type: 'user', message: m.message, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
      if (text.startsWith('tool:')) {
        const command = text.slice(5).trim();
        say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-${seq}`, role: 'assistant', content: [{ type: 'tool_use', id: p.tool, name: 'Bash', input: { command } }] }, parent_tool_use_id: null, uuid: uuid() });
        say({ type: 'control_request', request_id: p.perm, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: p.tool, permission_suggestions: [] } });
        return;
      }
      say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-${seq}`, role: 'assistant', content: [{ type: 'text', text: `Read: ${text}` }] }, parent_tool_use_id: null, uuid: uuid() });
      result();
      say({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'completed' });
    }
  };
  const child = (drives) => {
    const c = new EventEmitter();
    c.pid = p.pid; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough();
    c.exitCode = null; c.signalCode = null;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (drives && line.trim()) onLine(JSON.parse(line));
      }
    });
    c.kill = () => { c.killed = true; return true; };
    return c;
  };
  p.first = () => {
    const c = child(true);
    c.checkpoint = (state) => { p.kept = state; return true; };
    c.detach = () => { if (p.reader === c) p.reader = null; };
    p.reader = c;
    return c;
  };
  p.taken = ({ drives = false, hold = false, fails = false, order = null } = {}) => {
    const c = child(drives);
    c.kept = p.kept;
    c.stops = [];
    c.stop = (ms) => { c.stops.push(ms); };
    c.follow = (from) => {
      /* As a runner's child marks itself followed before it asks (src/agent-host/runners.js inventory()). */
      c.following = true;
      if (order) order.push(`follow ${n}`);
      if (fails) throw new Error('the runner is gone');
      const go = () => {
        const all = Buffer.concat(p.bytes).subarray(Math.max(0, Number(from) || 0));
        for (let i = 0; i < all.length; i += CHUNK) c.stdout.write(all.subarray(i, i + CHUNK));
        if (drives) p.reader = c;
      };
      if (hold) c.release = go; else go();
    };
    return c;
  };
  return p;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const until = async (cond, what, ms = 10000) => {
    const end = Date.now() + ms;
    while (!cond()) { if (Date.now() > end) throw new Error(`${what}: not reached in ${ms} ms`); await wait(5); }
  };
  const config = tmp('leave-one-config');
  const cwd = tmp('leave-one-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const progs = [];
  const spawn = (command, args) => { const p = program(progs.length, Array.isArray(args) ? args : []); progs.push(p); return p.first(); };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }];
  const a = createEngine({ env, storageDir: tmp('leave-one-store-a'), channels, spawn, log: () => {} });
  const can = (id) => (typeof a.leavesRunning === 'function' ? a.leavesRunning(id) : 'no leavesRunning');
  const busy = await a.createSession(cwd, {});
  const idle = await a.createSession(cwd, {});
  for (const c of [busy, idle]) {
    const end = await Promise.race([c.send('hello'), wait(10000).then(() => null)]);
    if (!end || end.reason !== 'endTurn') throw new Error(`the first turn did not end: ${JSON.stringify(end)}`);
  }
  let turnId = '';
  busy.on((ev) => { if (ev.type === 'turnStart') turnId = ev.turnId; });
  const sent = busy.send('tool: echo waiting');
  await until(() => busy.status === 'waiting', 'the permission prompt');
  eq([can(busy.id), can(idle.id)], [true, false], 'the conversation whose turn waits for a permission can go with its program as it runs; the idle one cannot');
  const pBusy = progs.find((p) => p.sid === busy.id);
  const left = typeof a.leaveOne === 'function' ? await a.leaveOne(busy.id) : 'no leaveOne';
  const end = await Promise.race([sent, wait(5000).then(() => 'unanswered')]);
  eq([left, pBusy && pBusy.kept && pBusy.kept.live, pBusy && pBusy.kept && pBusy.kept.sessionId, pBusy && pBusy.reader === null, end, can(busy.id)],
    [true, 1, busy.id, true, null, false],
    'it leaves its program with a live checkpoint, the program no longer read here, its send() ending with nothing, and the engine no longer has it');
  const again = await Promise.race([idle.send('still here'), wait(10000).then(() => null)]);
  eq(again && again.reason, 'endTurn', 'the idle one goes on here and answers a message');
  const b = createEngine({ env, storageDir: tmp('leave-one-store-b'), channels, spawn, log: () => {} });
  const kid = pBusy.taken({ drives: true });
  const r = await b.adopt([kid]);
  const taken = r.conversations.map((x) => x.conv);
  eq([taken.map((c) => c.id), taken[0] && taken[0].status, kid.stdin.writableEnded], [[busy.id], 'waiting', false], 'the next engine takes that program on, waiting for the same permission, its input open');
  const evs = [];
  if (taken[0]) taken[0].on((ev) => evs.push(ev));
  r.start();
  eq(taken[0] ? taken[0].respondPermission(pBusy.perm, 'allowOnce') : false, true, 'the permission open as it went is answered there');
  await until(() => evs.some((ev) => ev.type === 'turnEnd'), 'the turn\'s end there');
  eq(evs.filter((ev) => ev.type === 'turnEnd').map((ev) => [ev.turnId, ev.reason]), [[turnId, 'endTurn']], 'the turn ends there once, under the id the first engine gave it');
  await b.dispose();
  await a.dispose();
};
