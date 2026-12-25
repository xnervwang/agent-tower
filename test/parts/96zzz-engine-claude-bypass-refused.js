// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Bypass permissions chosen for a Claude Code conversation whose program runs (src/engines/claude/conversation.js
 * setOption()), its warning confirmed, as Claude Code's panel chooses it: the running program is asked to switch. Every
 * program starts with --allow-dangerously-skip-permissions; one that still refuses (here the stand-in told to, as a
 * program does when it was started without that flag) leaves the mode as it was, keeps running and takes the next
 * message, the conversation gets the panel's line, and the mode option says that this program refused it, until the
 * program starts again. A program that does not refuse switches; a conversation whose program does not run starts it
 * so. The program is a stand-in in this process, which answers control requests as Claude Code 2.1.347 does, with
 * made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '2b7c9e14-5a3f-4d68-8e01-9c4b7a2f6d35';
const REFUSAL = 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions';
const LINE = 'Couldn’t switch to bypass permissions · if you just allowed it, start a new session';

/*
 * A spawn that starts a stand-in program in this process for each start: it answers initialize, get_settings and the
 * rest with success, and set_permission_mode to Bypass permissions with the program's error while `refusing.on` was set
 * when it started, or when it was started without --allow-dangerously-skip-permissions. api.next(pred) resolves with
 * the next line the conversation writes that `pred` accepts; api.out(msg) writes one to it.
 */
function standIn(refusing = { on: false }) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 41000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, pid: c.pid,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const allows = args.includes('--allow-dangerously-skip-permissions') && !refusing.on;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'set_permission_mode' && req.mode === 'bypassPermissions' && !allows) {
          api.out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: REFUSAL } });
        } else if (req) {
          const r = req.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
            : req.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          api.out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const asked = (api, subtype) => withTimeout(api.next((m) => m.type === 'control_request' && m.request.subtype === subtype), 3000, `the ${subtype} request`);
  const refusing = { on: true };
  const fake = standIn(refusing);
  const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: tmp('bypass-refused-config') }, storageDir: tmp('bypass-refused-store'), log: () => {},
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, claudeSettings: () => ({}) });
  const modeOf = (options) => (options || []).find((o) => o.id === 'mode') || {};
  const lines = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'localCommand' && e.title === LINE);
  const lastOptions = (evs) => modeOf((evs.filter((e) => e.type === 'options').pop() || {}).options);
  /* The program's half of a turn of the message it was just sent: begin() once it has read it, end() with its result,
     which resolves once the conversation's send() has. */
  const begin = async (api) => {
    const user = await withTimeout(api.next((m) => m.type === 'user'), 3000, 'the message');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
  };
  const end = async (api, sending) => {
    api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    await withTimeout(sending, 3000, 'the turn');
  };
  const turn = async (api, sending) => { await begin(api); await end(api, sending); };
  try {
    /* ---------- a program that refuses Bypass permissions ---------- */
    const c = await engine.createSession(tmp('bypass-refused-work'), {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.start(), 5000, 'the start');
    const first = fake.starts[0];
    await turn(first, c.send('hello'));
    eq([first.args.includes('--allow-dangerously-skip-permissions'), modeOf(c.options()).values.some((v) => v.value === 'bypassPermissions')], [true, true],
      'the program starts allowing Bypass permissions, which the mode option offers');

    const picking = c.setOption('mode', 'bypassPermissions', { confirmed: true });
    const sent = await asked(first, 'set_permission_mode');
    const outcome = await withTimeout(picking.then(() => 'resolved', (e) => `rejected: ${e.message}`), 3000, 'the pick');
    eq([sent.request, outcome], [{ subtype: 'set_permission_mode', mode: 'bypassPermissions' }, 'resolved'],
      'choosing it asks the running program to switch, and its refusal is no error of the pick');
    eq([modeOf(c.options()).value, c.permissionMode(), lastOptions(evs).value, lastOptions(evs).bypassRefused, modeOf(c.options()).bypassRefused], ['default', 'default', 'default', true, true],
      'the mode stays, the options are said again with it, and they say that this program refused Bypass permissions');
    eq(lines(evs).map((e) => [e.text, e.status]), [[LINE, 'done']], 'the conversation gets the line Claude Code\'s panel adds then');
    eq([fake.starts.length, c.running()], [1, true], 'the program is not stopped');
    const kept = c.send('after the refusal');
    await turn(first, kept);
    eq([fake.starts.length, c.running(), modeOf(c.options()).value], [1, true, 'default'], 'the next message is run by the same program, in the mode it stayed in');

    /* While a turn runs, as Claude Code's panel asks then too: the turn ends once the pick is done. */
    const busy = c.send('a long one');
    await begin(first);
    const working = c.status;
    const during = await withTimeout(c.setOption('mode', 'bypassPermissions', { confirmed: true }).then(() => 'resolved', (e) => `rejected: ${e.message}`), 3000, 'the pick during a turn');
    await end(first, busy);
    eq([working, during, lines(evs).length, fake.starts.length, modeOf(c.options()).value], ['working', 'resolved', 2, 1, 'default'],
      'chosen while a turn runs it is asked for and refused the same way, without stopping the program');

    /* Another mode is switched to as before, the mark of the refusal kept while this program runs. */
    await c.setOption('mode', 'plan');
    eq([modeOf(c.options()).value, modeOf(c.options()).bypassRefused, fake.starts.length], ['plan', true, 1], 'another mode is switched to in the same program');

    /* The program started again, one that does not refuse, switches. */
    refusing.on = false;
    c.stop('the check starts it again');
    await withTimeout(c.stopped(), 3000, 'the stop');
    await withTimeout(c.start(), 5000, 'the second start');
    const second = fake.starts[1];
    eq([fake.starts.length, second.args.includes('--allow-dangerously-skip-permissions'), modeOf(c.options()).bypassRefused], [2, true, undefined],
      'a program started again starts allowing Bypass permissions, and no refusal is said of it');
    /* The started program is told plan mode again first, the mode chosen before it started. */
    const toBypass = (m) => m.type === 'control_request' && m.request.subtype === 'set_permission_mode' && m.request.mode === 'bypassPermissions';
    const again = c.setOption('mode', 'bypassPermissions', { confirmed: true });
    eq((await withTimeout(second.next(toBypass), 3000, 'the switch to Bypass permissions')).request, { subtype: 'set_permission_mode', mode: 'bypassPermissions' }, 'choosing it asks that program');
    await again;
    eq([modeOf(c.options()).value, lines(evs).length, fake.starts.length], ['bypassPermissions', 2, 2], 'which switches, with no line, as before this change');

    /* ---------- a conversation whose program does not run ---------- */
    const idle = await engine.createSession(tmp('bypass-refused-idle'), {});
    const idleEvs = [];
    idle.on((ev) => idleEvs.push(ev));
    await idle.setOption('mode', 'bypassPermissions', { confirmed: true });
    eq([fake.starts.length, modeOf(idle.options()).value, lines(idleEvs).length], [2, 'bypassPermissions', 0], 'chosen while no program runs it is taken at once, nothing started');
    await withTimeout(idle.start(), 5000, 'the idle conversation\'s start');
    const third = fake.starts[2];
    const at = (args, flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
    eq([at(third.args, '--permission-mode'), third.args.includes('--allow-dangerously-skip-permissions')], ['bypassPermissions', true],
      'its program then starts in Bypass permissions, allowing it');
  } finally {
    await engine.dispose();
  }
};
