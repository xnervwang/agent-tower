// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a Claude Code conversation offers its Thinking switch, as Claude Code's panel reads the model's row in the
 * program's model list: offered unless the row of the model in use says supportsThinkingOff: false, so also for a row
 * that leaves the field out and before the program has listed its models (src/engines/claude/conversation.js
 * options()); marked `modelMenu`, for the page's model menu, only for a row that says true. Turned off there, the
 * program is told at once (set_max_thinking_tokens 0) and the next conversation starts with --thinking=disabled. The
 * program is a stand-in in this process (scripted() below), with made-up ids.
 */
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/* A spawn that starts a stand-in program in this process: it answers initialize with `models`, get_settings with the
   model of the Default row, and every other control request with success. `starts` holds each start's arguments,
   `asked` each control request's subtype and request. */
function scripted(models) {
  const starts = [];
  const asked = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 54000 + starts.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub) asked.push(m.request);
        if (sub === 'initialize') answer(m.request_id, { commands: [], models, current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: models[0].resolvedModel }, effective: {} });
        else if (sub) answer(m.request_id, {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args });
    return c;
  };
  return { spawn, starts, asked };
}

const LEFT_OUT = [{ value: 'default', resolvedModel: 'claude-made-up-7', displayName: 'Default' }];
const SAYS_TRUE = [{ value: 'default', resolvedModel: 'claude-made-up-7', displayName: 'Default', supportsThinkingOff: true }];
const SAYS_FALSE = [{ value: 'default', resolvedModel: 'claude-made-up-7', displayName: 'Default', supportsThinkingOff: false }];

module.exports = async ({ eq, tmp }) => {
  const { createEngine } = require('../../src/engines/claude/index.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const engineOf = (name, models) => {
    const fake = scripted(models);
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp(`${name}-config`) }, storageDir: tmp(`${name}-store`), log: () => {},
      claudeSettings: () => ({ initialPermissionMode: '' }), spawn: fake.spawn,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
    return { engine, fake };
  };
  const thinkingOf = (c) => { const o = c.options().find((x) => x.id === 'thinking'); return o ? { value: o.value, name: o.name, description: o.description } : null; };
  const inModelMenu = (c) => { const o = c.options().find((x) => x.id === 'thinking'); return !!o && o.modelMenu === true; };
  const ON = { value: 'on', name: 'Thinking', description: 'Toggle extended thinking mode' };

  /* A row that leaves the field out: offered before the program starts and once it has listed its models. */
  {
    const { engine, fake } = engineOf('thinking-offer-left-out', LEFT_OUT);
    try {
      const c = await engine.createSession(tmp('thinking-offer-left-out-work'), {});
      const before = thinkingOf(c);
      await withTimeout(c.start(), 10000, 'the start');
      eq([before, thinkingOf(c)], [ON, ON],
        'Thinking is offered, on, before the program has listed its models and for a model whose row leaves supportsThinkingOff out, as Claude Code\'s panel offers it');
      eq(inModelMenu(c), false, 'for such a row it is not marked for the page\'s model menu');
      const n = fake.asked.length;
      await c.setOption('thinking', 'off');
      const told = fake.asked.slice(n).filter((r) => r.subtype === 'set_max_thinking_tokens').map((r) => r.max_thinking_tokens);
      const next = await engine.createSession(tmp('thinking-offer-left-out-work2'), {});
      await withTimeout(next.start(), 10000, 'the next start');
      const args = fake.starts[fake.starts.length - 1].args;
      eq([thinkingOf(c).value, told, args.includes('--thinking=disabled'), thinkingOf(next).value], ['off', [0], true, 'off'],
        'turned off there, the running program sets no thinking budget and the next conversation starts with thinking disabled');
    } finally { await engine.dispose(); }
  }

  /* A row that says true, and one that says false. */
  {
    const { engine } = engineOf('thinking-offer-true', SAYS_TRUE);
    try {
      const c = await engine.createSession(tmp('thinking-offer-true-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      eq([thinkingOf(c), inModelMenu(c)], [ON, true], 'a model whose row says supportsThinkingOff: true offers Thinking, marked for the page\'s model menu too');
    } finally { await engine.dispose(); }
  }
  {
    const { engine } = engineOf('thinking-offer-false', SAYS_FALSE);
    try {
      const c = await engine.createSession(tmp('thinking-offer-false-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      eq(thinkingOf(c), null, 'a model whose row says supportsThinkingOff: false offers no Thinking switch, as Claude Code\'s panel leaves it out');
    } finally { await engine.dispose(); }
  }
};
