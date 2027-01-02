// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code program that quits while a turn runs having written to its error output (src/engines/claude/
 * conversation.js onExit): the turn ends as exited with that output as its message and in `stderr`, with the exit code
 * or the signal it ended with; one that wrote nothing keeps its words, which name the exit. The page's state of it
 * (chat/src/ui/view-model.js exitOf): exit code 1 and words of its own in the output make an ordinary error, as the
 * Claude Code panel tells of it; any other end stops unexpectedly. Messages are shaped like those of Claude Code 2.1.347;
 * ids and words are made up.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09';

/* A spawn that starts a stand-in program in this process: `script(api)` runs once per start, api.next(pred) resolves
   with the next message written to it that `pred` accepts, api.out(msg) writes a line to the conversation, api.err(text)
   writes to its error output, and api.exit(code, signal) ends it. A control request is answered with success. */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 52000;
    const seen = [], waiting = [];
    const api = {
      args,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      err: (text) => new Promise((resolve) => { c.stderr.once('data', () => setImmediate(resolve)); c.stderr.write(text); }),
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
      exit: (code, signal = null) => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); },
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
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) { answer(m.request_id, {}); continue; }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn };
}

const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} did not end`)), ms))]);

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));

  /* The turn's end when the program, once it began the turn, writes `said` to its error output (none when null) and ends
     with `code` or `signal`. */
  const endOf = async (name, said, code, signal = null) => {
    const cwd = tmp(`exit-output-${name}`);
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'system', subtype: 'status', status: 'requesting', session_id: SID });
      if (said != null) await api.err(said);
      api.exit(code, signal);
    });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp(`exit-output-${name}-config`) };
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.send('Hello.'), 5000, `the turn of ${name}`);
    c.dispose();
    return evs.filter((e) => e.type === 'turnEnd').pop() || null;
  };
  /* The page's `exited` once a Claude Code turn ends with `error`. */
  const exitedOf = (error) => {
    let s = VM.reduce(VM.initialState(), { type: 'ui.agent', engine: 'claude' }, 1);
    s = VM.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
    s = VM.reduce(s, { type: 'userMessage', text: 'Hello.', at: 1 }, 1);
    s = VM.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 2 }, 2);
    /* `notices`, the rows in the log other than the grey line that ends a turn its program's exit cut short; `cut`, that line's words. */
    return { exited: s.exited, notices: s.items.filter((it) => it.kind === 'notice' && it.cut !== true).length,
      cut: s.items.filter((it) => it.kind === 'notice' && it.cut === true).map((it) => it.text) };
  };

  {
    const end = await endOf('code-1', 'Error: The settings file could not be read.\n', 1);
    eq([end && end.reason, end && end.error], ['error', { kind: 'exited', message: 'Error: The settings file could not be read.', exitCode: 1, stderr: 'Error: The settings file could not be read.' }],
      'a program that wrote to its error output and ended with exit code 1 ends the turn as exited, with that output and its exit code');
    const { exited, notices, cut } = exitedOf(end && end.error);
    eq([exited && exited.failed, exited && exited.output, exited && exited.by, notices, cut], [true, 'Error: The settings file could not be read.', 'exit code 1', 0,
      ['The Claude Code process exited with code 1 before it replied.']],
    'and the page tells of it as an ordinary error in the box over the log, the output open, as the Claude Code panel does, with no error row in the log, only the grey line that ends the turn');
  }
  {
    const end = await endOf('signal', 'Error: The settings file could not be read.\n', null, 'SIGKILL');
    eq(end && end.error, { kind: 'exited', message: 'Error: The settings file could not be read.', signal: 'SIGKILL', stderr: 'Error: The settings file could not be read.' },
      'one killed after it wrote to its error output gives the signal with the output');
    const { exited } = exitedOf(end && end.error);
    eq([exited && exited.failed, exited && exited.by], [undefined, 'SIGKILL'], 'and it stopped unexpectedly, Details naming the signal');
  }
  {
    const end = await endOf('code-2', 'Error: The settings file could not be read.\n', 2);
    const { exited } = exitedOf(end && end.error);
    eq([end && end.error && end.error.exitCode, exited && exited.failed, exited && exited.by], [2, undefined, 'exit code 2'],
      'one that ended with another exit code stopped unexpectedly, as the panel tells only of exit code 1 as an ordinary error');
  }
  {
    const end = await endOf('logs-only', '2026-12-17T10:00:00.000Z [DEBUG] Reading settings\n    at load (settings.js:12:3)\n', 1);
    const { exited } = exitedOf(end && end.error);
    eq([end && end.error && end.error.exitCode, exited && exited.failed], [1, undefined],
      'one whose output holds only log lines and a stack stopped unexpectedly: none of it is words of its own');
  }
  {
    const end = await endOf('silent', null, 1);
    eq(end && end.error, { kind: 'exited', message: 'Claude Code exited with code 1.' }, 'one that wrote nothing keeps its words, which name the exit');
    const { exited } = exitedOf(end && end.error);
    eq([exited && exited.failed, exited && exited.by], [undefined, 'exit code 1'], 'and it stopped unexpectedly');
  }
};
