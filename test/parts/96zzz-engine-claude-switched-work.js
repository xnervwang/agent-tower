// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line a Claude Code conversation gives once it has stopped a program that no longer knows its whole transcript
 * and a new one takes the conversation up (conversation.js switchedWork(), `other` kind claudeSwitched): it names the
 * work that ran in the old program and ended with it. Here the old program runs a command in the background (a Bash
 * call with run_in_background, which the program lists among its background tasks) and has a recurring prompt of its
 * session scheduled when another process adds a turn to the transcript; the command does not keep the program, the
 * line names the command, and the prompt stays pending for the next program. A program with nothing in the background
 * gives no such line. The programs are stand-ins in this process; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '6b5a4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d';
const MODEL = 'claude-fake-1';
const COMMAND = 'Watch the build log';

/* Stand-in programs: each spawn() a new one, which answers the control requests the conversation sends and exits once
   its input ends. */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 74000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    const exit = (code, signal) => { if (c.gone) return; c.gone = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    c.say = (m) => { if (!c.gone) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        c.input.push(m);
        if (m.type !== 'control_request') continue;
        const sub = m.request && m.request.subtype;
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        c.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      }
    });
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    kids.push(c);
    return c;
  };
  return { kids, spawn };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(20); } };

  const setup = (label) => {
    const config = tmp(`switched-work-${label}-config`);
    const cwd = fs.realpathSync(tmp(`switched-work-${label}-cwd`));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const dir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${SID}.jsonl`);
    let parent = null;
    const rec = (r) => {
      const uuid = r.uuid || crypto.randomUUID();
      fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, sessionId: SID, cwd, timestamp: new Date().toISOString(), ...r, uuid })}\n`);
      parent = uuid;
      return uuid;
    };
    const events = [];
    const prog = programs();
    const conv = C.createConversation({
      ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null,
      exitWaitMs: 200, relaunchSettleMs: 50, switchWaitMs: 400, elsewhereLookMs: 50,
    });
    conv.on((ev) => events.push(ev));
    let n = 0;
    const assistant = (content) => ({ type: 'assistant', message: { model: MODEL, id: `m${++n}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID() });
    const say = (k, msg, kept) => { if (kept) rec(kept); k.say(msg); };
    /* The program `k` answers its latest message with `calls` (each [tool_use block, result text, tool_use_result,
       system messages before the result]), then a line, then its result. */
    const turn = (k, calls, closing) => {
      const m = k.input.filter((x) => x.type === 'user').pop();
      rec({ type: 'user', uuid: m.uuid, message: m.message });
      k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
      k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
      for (const [block, text, meta, before] of calls) {
        const a = assistant([block]);
        say(k, a, { type: 'assistant', uuid: a.uuid, message: a.message });
        for (const s of before || []) k.say({ ...s, session_id: SID, uuid: crypto.randomUUID() });
        const res = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: block.id, content: text }] }, uuid: crypto.randomUUID() };
        rec({ ...res, toolUseResult: meta });
        k.say({ ...res, parent_tool_use_id: null, session_id: SID, tool_use_result: meta });
      }
      const done = assistant([{ type: 'text', text: closing }]);
      say(k, done, { type: 'assistant', uuid: done.uuid, message: done.message });
      rec({ type: 'system', subtype: 'turn_duration' });
      k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    };
    /* A turn another process adds to the transcript. */
    const other = (words) => {
      rec({ type: 'user', message: { role: 'user', content: `From elsewhere: ${words}` } });
      rec({ type: 'assistant', message: { model: MODEL, id: `mx${++n}`, role: 'assistant', content: [{ type: 'text', text: `There: ${words}` }] } });
    };
    const wrote = (k, words) => k.input.some((m) => m.type === 'user' && JSON.stringify(m.message).includes(words));
    const switched = () => events.filter((e) => e.type === 'other' && e.kind === 'claudeSwitched');
    const lastPending = () => events.filter((e) => e.type === 'pending').pop() || { items: [] };
    return { conv, prog, turn, other, wrote, switched, lastPending, events };
  };
  const cron = () => [{ type: 'tool_use', id: 'tu-cron', name: 'CronCreate', input: { cron: '*/30 * * * *', prompt: 'Check the queue', recurring: true, durable: false } },
    'Scheduled recurring job cr1 (Every 30 minutes). Session-only (not written to disk, dies when Claude exits).',
    { id: 'cr1', humanSchedule: 'Every 30 minutes', recurring: true, durable: false, nextFireAt: Date.now() + 1800000, maxAgeMs: 30 * 86400000 }];
  const command = () => [{ type: 'tool_use', id: 'tu-bash', name: 'Bash', input: { command: 'tail -f build.log', description: COMMAND, run_in_background: true } },
    'Command running in background with ID: bsw1. Output is being written to: /tmp/bsw1.output', { backgroundTaskId: 'bsw1' },
    [{ type: 'system', subtype: 'task_started', task_id: 'bsw1', tool_use_id: 'tu-bash', task_type: 'local_bash', description: COMMAND, is_backgrounded: true },
      { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'bsw1', task_type: 'local_bash', description: COMMAND, start_time: Date.now() }] }]];

  // 1. A command runs in the old program's background: the program still goes, and the line names the command.
  {
    const t = setup('command');
    const first = t.conv.send('Watch the build and check the queue every half hour.');
    const k = await until(() => t.prog.kids[0] && t.prog.kids[0].input.some((m) => m.type === 'user') && t.prog.kids[0]);
    t.turn(k, [cron(), command()], 'Watching, and the check is scheduled.');
    await first;
    await wait(30);
    eq(t.lastPending().items.some((x) => x.kind === 'command' && x.label === COMMAND), true, 'command: the turn leaves the command running in the background');
    t.other('one');
    await t.conv.catchUp();
    eq(!!await until(() => k.gone, 3000), true, 'command: the old program goes though a command of its runs in the background');
    const line = await until(() => t.switched().pop(), 3000);
    eq([!!line, !!line && line.title.includes(`Stopped with the old one: ${COMMAND} (command)`), !!line && line.text], [true, true, `${COMMAND} (command)`],
      'command: once it has exited, a line says a new process takes the conversation up and names the command that stopped with the old one');
    eq([t.lastPending().items.some((x) => x.kind === 'command'), t.lastPending().items.some((x) => x.id === 'cr1')], [false, true],
      'command: the command is no longer pending, the prompt of its session is');
    const sent = t.conv.send('After the switch.');
    const next = await until(() => t.prog.kids[1] && t.wrote(t.prog.kids[1], 'After the switch.') && t.prog.kids[1], 3000);
    eq(!!next, true, 'command: the next message goes to a new program');
    if (next) { t.turn(next, [], 'Answered.'); await sent; }
  }

  // 2. Nothing runs in the old program's background: no line.
  {
    const t = setup('none');
    const first = t.conv.send('Check the queue every half hour.');
    const k = await until(() => t.prog.kids[0] && t.prog.kids[0].input.some((m) => m.type === 'user') && t.prog.kids[0]);
    t.turn(k, [cron()], 'The check is scheduled.');
    await first;
    await wait(30);
    t.other('two');
    await t.conv.catchUp();
    eq(!!await until(() => k.gone, 3000), true, 'none: the old program goes');
    await wait(100);
    eq(t.switched().length, 0, 'none: with nothing in its background, no line names work that stopped with it');
  }
};
