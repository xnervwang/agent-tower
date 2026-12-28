// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code conversation says what it waits for and why its program is not there (src/engines/claude/
 * conversation.js): a command's request names the command, a program that cannot start is notStarted rather than an
 * unavailable model, and each stop of the program by the engine, and each exit, is a line in the log. The program is
 * a stand-in in this process (scripted() below), with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process. `script(api)` runs once per start: api.next(pred) resolves with
 * the next message the conversation writes that `pred` accepts (control traffic included), api.out(msg) writes a line to
 * the conversation, api.args the arguments it was started with. A control request the script does not take is answered
 * with success.
 */
function scripted(script, { initialize = {}, refuse = [] } = {}) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 50000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, seen,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        /* It runs in the mode it was started with, as the program does. */
        const asked = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: asked, ...initialize }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub === 'set_permission_mode') {
          if (refuse.includes(m.request.mode)) api.out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `${m.request.mode} is not available` } });
          else { answer(m.request_id, { mode: m.request.mode }); api.out({ type: 'system', subtype: 'status', status: null, permissionMode: m.request.mode, session_id: SID, uuid: `st-${seen.length}` }); }
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    api.exit = (code) => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, null)); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}


const SID = '6d5c4b3a-2f1e-4d0c-9b8a-7f6e5d4c3b2a';

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-stops-config');
  const cwd = tmp('claude-stops-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };

  /* What a waiting call is about. */
  eq([
    C.callSubject({ tool_name: 'Bash', blocked_path: path.join(cwd, 'r.txt'), input: { command: 'touch r.txt', description: 'Make a file' } }),
    C.callSubject({ tool_name: 'PowerShell', blocked_path: 'C:\\w\\r.txt', input: { command: 'New-Item r.txt' } }),
    C.callSubject({ tool_name: 'Read', blocked_path: '/elsewhere/notes.txt', input: { file_path: '/elsewhere/notes.txt' } }),
    C.callSubject({ tool_name: 'Bash', input: { command: 'npm test\nnpm run lint' } }),
  ], ['touch r.txt', 'New-Item r.txt', '/elsewhere/notes.txt', 'npm test'],
  'a command\'s request names its command even when it also asks for a folder, and a read outside the project names the path');

  /* A program that is not there. */
  {
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: path.join(cwd, 'no-such-claude'), args: [], env: {} }] },
      cwd, program: async () => path.join(cwd, 'no-such-claude'), elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.send('Hello.'), 5000, 'a start that cannot happen');
    const end = evs.filter((e) => e.type === 'turnEnd').pop();
    eq([end && end.reason, end && end.error && end.error.kind, /no-such-claude/.test(end && end.error && end.error.message)], ['error', 'notStarted', true],
      'a program that cannot start ends the turn as notStarted, with what went wrong, not as an unavailable model');
    c.dispose();
  }

  /* A program that stops while a turn runs. */
  {
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'system', subtype: 'status', status: 'requesting', session_id: SID });
      api.exit(143);
    });
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.send('Hello.'), 5000, 'a turn whose program stops');
    const end = evs.filter((e) => e.type === 'turnEnd').pop();
    eq([end && end.reason, end && end.error], ['error', { kind: 'exited', message: 'Claude Code exited with code 143.' }],
      'a program that stops while a turn runs ends the turn as exited, with the code, not as an unavailable model');
    c.dispose();
  }

  /* The program's start with its conversation's id, the engine stopping it, and its exit are logged. */
  {
    const lines = [];
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    });
    const c = C.createConversation({ ctx: { env, log: (l) => lines.push(String(l)), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    await withTimeout(c.send('Hello.'), 5000, 'a turn');
    const pid = fake.starts.length ? 50000 : 0;
    c.stop('a check asked for it');
    await withTimeout(c.stopped(), 5000, 'the stop');
    eq([lines.includes(`claude (pid ${pid}): the engine stops it: a check asked for it`), lines.some((l) => l === `claude (pid ${pid}) exited with code 0, stopped by the engine: a check asked for it`)], [true, true],
      'the engine says in the log that it stops the program and why, and the exit line says the engine stopped it');
    eq(lines.includes(`claude (pid ${pid}) runs ${c.id}`), true, 'and the line the program starts with ties its pid to the conversation');
    c.dispose();
  }

  /* A program whose pid comes only after it started, as a runner's child gets its pid once the runner is up, here as
     the program reads its first line: the line that ties it to the conversation waits for the pid. */
  {
    const lines = [];
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    });
    let late = 0;
    const spawn = (command, args, o) => { const ch = fake.spawn(command, args, o); late = ch.pid; ch.pid = undefined; ch.stdin.once('data', () => { ch.pid = late; }); return ch; };
    const c = C.createConversation({ ctx: { env, log: (l) => lines.push(String(l)), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn, program: async () => '/fake/claude', elsewhere: () => null });
    await withTimeout(c.send('Hello.'), 5000, 'a turn');
    eq([lines.some((l) => /pid undefined/.test(l)), lines.includes(`claude (pid ${late}) runs ${c.id}`)], [false, true],
      'a program whose pid comes later is tied to the conversation once it has its pid, and no line names an undefined pid');
    c.stop('a check asked for it');
    await withTimeout(c.stopped(), 5000, 'the stop');
    c.dispose();
  }
};
