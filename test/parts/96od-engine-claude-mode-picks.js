// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Permission modes picked one after another faster than the program answers them, as Shift+Tab pressed twice in a row
 * does (src/engines/claude/conversation.js setOption(), options()): the mode option names the latest pick from the
 * moment it is made, and the answer to an earlier pick, coming after it, neither brings the earlier mode back in the
 * options nor in an options event. A latest pick the program refuses leaves the mode the program is in, the earlier
 * pick's. The program is a stand-in in this process (held() below) that keeps its answers to set_permission_mode until
 * the test lets each one go, with made-up ids.
 */
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process: it answers initialize and get_settings at once, and keeps
 * each set_permission_mode until release() lets the oldest one go, answering it with an error for a mode in `refuse`.
 * `waiting()` is how many are kept.
 */
function held(refuse = []) {
  const kept = [];
  let out = () => {};
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 53100;
    out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-stand-in-1' }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-stand-in-1' }, effective: {} });
        else if (sub === 'set_permission_mode') kept.push(m);
        else if (sub) answer(m.request_id, {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  const release = () => {
    const m = kept.shift();
    if (!m) return false;
    if (refuse.includes(m.request.mode)) out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Cannot switch to ${m.request.mode}` } });
    else out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { mode: m.request.mode } } });
    return true;
  };
  return { spawn, release, waiting: () => kept.length };
}

module.exports = async ({ eq, tmp, wait }) => {
  const { createEngine } = require('../../src/engines/claude/index.js');
  /* Resolves once `fn()` holds, or after `ms`. */
  const until = async (fn, ms) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await wait(20); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const engineOf = (name, refuse) => {
    const fake = held(refuse);
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp(`${name}-config`) }, storageDir: tmp(`${name}-store`), log: () => {},
      claudeSettings: () => ({ initialPermissionMode: 'manual' }), spawn: fake.spawn,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
    return { engine, fake };
  };
  const modeOf = (c) => (c.options().find((x) => x.id === 'mode') || {}).value;
  /* The mode named by each options event of `c` from now on. */
  const heard = (c) => {
    const seen = [];
    c.on((ev) => {
      if (!ev || ev.type !== 'options') return;
      const o = (ev.options || []).find((x) => x.id === 'mode');
      if (o) seen.push(o.value);
    });
    return seen;
  };
  /* Settles `p` into { ok } or { error }, so that a refused pick can be read after the fact. */
  const settle = (p) => p.then(() => ({ ok: true }), (e) => ({ error: String((e && e.message) || e) }));

  /* Two picks before the program answered the first. */
  {
    const { engine, fake } = engineOf('mode-picks');
    try {
      const c = await engine.createSession(tmp('mode-picks-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      eq(modeOf(c), 'default', 'the conversation starts in Manual, as the window\'s setting names');
      const seen = heard(c);
      const first = settle(c.setOption('mode', 'acceptEdits'));
      const second = settle(c.setOption('mode', 'plan'));
      await until(() => fake.waiting() === 2, 5000);
      eq([fake.waiting(), modeOf(c)], [2, 'plan'], 'with both picks waiting for the program, the options name the later one, Plan');
      fake.release();
      eq(await withTimeout(first, 5000, 'the first pick'), { ok: true }, 'the program takes the first pick');
      eq([modeOf(c), seen.filter((m) => m !== 'plan')], ['plan', []],
        'its answer, coming after the second pick, leaves Plan in the options, and no options event names Accept edits or Manual');
      fake.release();
      eq(await withTimeout(second, 5000, 'the second pick'), { ok: true }, 'the program takes the second pick');
      eq([modeOf(c), seen.length > 0 && seen[seen.length - 1]], ['plan', 'plan'], 'once both are answered the conversation is in Plan, as the last options event says');
    } finally { await engine.dispose(); }
  }

  /* The later pick refused: the mode is the one the program took, the earlier pick's. */
  {
    const { engine, fake } = engineOf('mode-picks-refused', ['plan']);
    try {
      const c = await engine.createSession(tmp('mode-picks-refused-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      const first = settle(c.setOption('mode', 'acceptEdits'));
      const second = settle(c.setOption('mode', 'plan'));
      await until(() => fake.waiting() === 2, 5000);
      fake.release();
      await withTimeout(first, 5000, 'the first pick');
      eq(modeOf(c), 'plan', 'while the later pick waits, the options still name it');
      fake.release();
      const refused = await withTimeout(second, 5000, 'the second pick');
      eq([!!refused.error, modeOf(c)], [true, 'acceptEdits'], 'the program refuses Plan: the pick fails and the options name Accept edits, the mode the program is in');
    } finally { await engine.dispose(); }
  }
};
