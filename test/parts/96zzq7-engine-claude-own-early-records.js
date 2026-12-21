// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code writes its transcript apart from its output, so a record of a turn its program began by itself (its
 * answer to the notice of a command it left in the background) can reach the transcript before the program's output
 * has said anything of that turn: the conversation runs no turn yet, and the record is not heard yet. It is not another
 * process's (conversation.js catchUp(), staleSettleMs), and the conversation does not stop the program for it, a
 * program it took over from an earlier conversation host (takeOver()) included, over several such turns. A record
 * another process wrote, which the program never prints, still gets the program stopped. The programs are stand-ins in
 * this process; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '6c5b4d3e-2f1a-4b0c-9d8e-7f6a5b4c3d2e';
const MODEL = 'claude-fake-1';
const STALE = 'another process added to its transcript';

/* The program, played by the test (as in 96zzq5-engine-claude-take-over.js): say(m) writes a line of its output, which
   it keeps as a runner does; spawn() is the program as the first host started it, taken() the child a later host gets
   from its runner. */
function program() {
  const st = { bytes: Buffer.alloc(0), kids: [], kept: [], detached: false };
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
          const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
            : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
          st.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
        }
      }
    });
    c.kill = () => {};
    st.kids.push(c);
    return c;
  };
  st.say = (m) => {
    const line = Buffer.from(`${JSON.stringify(m)}\n`, 'utf8');
    st.bytes = Buffer.concat([st.bytes, line]);
    if (reader && (!st.detached || reader.following)) reader.stdout.write(line);
  };
  st.spawn = () => {
    const c = kid(72000);
    c.checkpoint = (state) => { st.kept.push(state); return true; };
    c.detach = () => { st.detached = true; };
    reader = c;
    return c;
  };
  st.taken = () => {
    const c = kid(72000);
    c.kept = st.kept[st.kept.length - 1];
    c.follow = (from) => { c.following = true; reader = c; c.stdout.write(st.bytes.subarray(Math.max(0, Number(from) || 0))); };
    c.stop = () => {};
    return c;
  };
  return st;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  /* How long the conversation waits before it counts a record it has not heard as another process's. */
  const SETTLE = 300;

  /* One case: a conversation whose program starts a command in the background in its first turn; with `takeOver`, a
     second conversation takes over the program after that turn, as the next conversation host does. Then, `rounds`
     times, the command's notice comes and the program answers it in a turn of its own whose records reach the
     transcript before the program prints them. */
  const run = async (label, { takeOver, rounds = 3 }) => {
    const config = tmp(`own-early-${label}-config`);
    const cwd = fs.realpathSync(tmp(`own-early-${label}-cwd`));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const dir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${SID}.jsonl`);
    let parent = null;
    /* Appends a record to the transcript, its parent the record before it. */
    const rec = (r) => {
      const uuid = r.uuid || crypto.randomUUID();
      fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, sessionId: SID, cwd, timestamp: new Date().toISOString(), ...r, uuid })}\n`);
      parent = uuid;
      return uuid;
    };
    const logs = [];
    const make = (prog) => C.createConversation({
      ctx: { env, log: (l) => logs.push(l), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null, staleSettleMs: SETTLE,
    });
    const prog = program();
    const say = prog.say;
    const sys = (subtype, more) => say({ type: 'system', subtype, session_id: SID, ...more });
    const life = (uuid, state) => say({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const init = () => sys('init', { model: MODEL, permissionMode: 'default', tools: [], cwd, capabilities: ['lifecycle_idle_v1'] });
    let n = 0;
    const assistant = (content) => ({ type: 'assistant', message: { model: MODEL, id: `m${++n}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID() });
    const result = () => say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });

    const a = make(prog);
    a.on(() => {});
    const firstEnd = a.send('Wait for the build.');
    await wait(60);
    const m1 = prog.kids[0].input.filter((m) => m.type === 'user')[0];
    rec({ type: 'user', uuid: m1.uuid, message: m1.message });
    life(m1.uuid, 'started'); init();
    say({ type: 'user', message: m1.message, parent_tool_use_id: null, session_id: SID, uuid: m1.uuid, isReplay: true });
    const call = assistant([{ type: 'tool_use', id: 'tu-wait', name: 'Bash', input: { command: 'sleep 240', run_in_background: true, description: 'Wait' } }]);
    rec({ type: 'assistant', uuid: call.uuid, message: call.message });
    say(call);
    sys('background_tasks_changed', { tasks: [{ task_id: 'bg1', task_type: 'local_bash', description: 'Wait' }] });
    sys('task_started', { task_id: 'bg1', tool_use_id: 'tu-wait', task_type: 'local_bash', description: 'Wait', is_backgrounded: true });
    const started = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-wait', content: 'Command running in background with ID: bg1' }] }, uuid: crypto.randomUUID() };
    rec(started);
    say({ ...started, parent_tool_use_id: null, session_id: SID, tool_use_result: { backgroundTaskId: 'bg1' } });
    const said = assistant([{ type: 'text', text: 'Waiting.' }]);
    rec({ type: 'assistant', uuid: said.uuid, message: said.message });
    say(said);
    rec({ type: 'system', subtype: 'turn_duration' });
    result(); life(m1.uuid, 'completed');
    await firstEnd;
    await wait(30);

    let conv = a;
    if (takeOver) {
      eq(await a.leaveRunning(), true, `${label}: the first host leaves the program running with its command in the background`);
      const b = make(prog);
      b.on(() => {});
      const child = prog.taken();
      eq(await b.takeOver(child, child.kept), true, `${label}: the next conversation takes over the program`);
      b.goOn();
      conv = b;
    }
    await wait(30);

    /* Each round: the notice of the command, then the program's turn for it, which reaches the transcript (the notice,
       a call and its result) while the program has printed nothing of the turn yet, as the conversation looks at the
       transcript; then the program prints the turn and ends it. */
    for (let i = 1; i <= rounds; i++) {
      sys('task_notification', { task_id: 'bg1', tool_use_id: 'tu-wait', status: 'completed', summary: `Wait ended ${i}` });
      const tool = assistant([{ type: 'tool_use', id: `tu-look${i}`, name: 'Bash', input: { command: `ls ${i}`, description: 'Look' } }]);
      const out = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-look${i}`, content: `listed ${i}` }] }, uuid: crypto.randomUUID() };
      rec({ type: 'user', origin: { kind: 'task-notification', producer: 'session-task' }, turnOrigin: 'task_notification', promptSource: 'system', message: { role: 'user', content: `<task-notification>Wait ended ${i}</task-notification>` } });
      rec({ type: 'assistant', uuid: tool.uuid, message: tool.message });
      rec(out);
      await conv.catchUp();
      await wait(40);
      init(); say(tool); say({ ...out, parent_tool_use_id: null, session_id: SID });
      const reply = assistant([{ type: 'text', text: `Looked ${i}.` }]);
      say(reply); result();
      rec({ type: 'assistant', uuid: reply.uuid, message: reply.message });
      rec({ type: 'system', subtype: 'turn_duration' });
      await wait(SETTLE + 200);
      await conv.catchUp();
    }
    await wait(SETTLE + 200);
    eq(logs.filter((l) => l.includes(STALE)), [],
      `${label}: the program is not stopped for the records of its own turns that reached the transcript before its output said them, over ${rounds} turns`);

    /* Another process continues the conversation, with a message and a reply this conversation's program never
       printed. */
    rec({ type: 'user', message: { role: 'user', content: 'From a terminal.' } });
    rec({ type: 'assistant', message: { model: MODEL, id: 'mx', role: 'assistant', content: [{ type: 'text', text: 'From there.' }] } });
    await conv.catchUp();
    await wait(SETTLE + 300);
    eq(logs.some((l) => l.includes(STALE)), true, `${label}: a turn another process added afterwards still gets the program stopped`);
  };

  await run('own program', { takeOver: false });
  await run('program taken on', { takeOver: true });
};
