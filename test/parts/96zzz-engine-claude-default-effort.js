// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort a Claude Code conversation shows once Default is picked again (src/engines/claude/conversation.js), as
 * Claude Code's own panel shows it: the level the program says it applies after the switch (get_settings), which with
 * no level chosen is the default level of the model Default stands for, not the level of the model picked before it.
 * The next turn runs at that level, a program that has stopped leaves it shown, a level chosen in the conversation
 * stays chosen, and a conversation opened again on Default shows the same level once its program says it. The program
 * is a stand-in in this process (standIn() below), answering as Claude Code 2.1.347 does on Bedrock, with made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7d1e5c3a-2b4f-4e6a-9c8d-1f0a2b3c4d5e';
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
/* Each model's own default level, as the program applies it while no level is set. */
const OWN = Object.freeze({ 'claude-fake-1': 'medium', 'claude-fake-2': 'high' });

/*
 * A spawn that starts a stand-in program in this process. Its Default stands for claude-fake-1: set_model 'default'
 * moves it there and answers with that model's name, as the program does. get_settings says the model it applies and
 * the level: the one apply_flag_settings set, else that model's own (OWN). Each message is a turn that replies "ok".
 */
function standIn() {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    const seen = [];
    const given = args.indexOf('--model') >= 0 ? args[args.indexOf('--model') + 1] : '';
    let model = given && given !== 'default' ? given : 'claude-fake-1';
    let chosen = '';
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        seen.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') {
          answer(m.request_id, { commands: [], current_permission_mode: 'default', models: [
            { value: 'default', displayName: 'Default', resolvedModel: 'claude-fake-1', supportsEffort: true, supportedEffortLevels: LEVELS.slice() },
            { value: 'claude-fake-2', displayName: 'Fake Two', resolvedModel: 'claude-fake-2', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'max'] }] });
        } else if (sub === 'get_settings') answer(m.request_id, { applied: { model, effort: chosen || OWN[model] }, effective: {} });
        else if (sub === 'set_model') {
          model = m.request.model === 'default' ? 'claude-fake-1' : m.request.model;
          answer(m.request_id, { model });
        } else if (sub === 'apply_flag_settings') {
          const s = m.request.settings || {};
          if (Object.prototype.hasOwnProperty.call(s, 'effortLevel')) chosen = s.effortLevel || '';
          answer(m.request_id, {});
        } else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          out({ type: 'system', subtype: 'init', session_id: SID, model, permissionMode: 'default', tools: [], cwd: '/w' });
          out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { model, id: `m-${seen.length}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: SID });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args, seen });
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('claude-default-effort-config') };
  const cwd = tmp('claude-default-effort-cwd');
  const conversation = (fake, more = {}) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more });
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const effort = (c) => (c.options().find((o) => o.id === 'effort') || {}).value;

  /* ---------- picked live: Default again after a model whose own level is higher ---------- */
  {
    const fake = standIn();
    const c = conversation(fake);
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.start(), 5000, 'the start');
    const fresh = effort(c);
    await withTimeout(c.setModel('claude/claude-fake-2'), 5000, 'the switch to Fake Two');
    const other = effort(c);
    await withTimeout(c.setModel('claude/default'), 5000, 'the switch back to Default');
    const back = effort(c);
    const told = (evs.filter((e) => e.type === 'options').pop() || { options: [] }).options.find((o) => o.id === 'effort');
    eq([fresh, other, back, told && told.value], ['medium', 'high', 'medium', 'medium'],
      'picking Default again shows the level the program applies to the model Default stands for, not the level of the model picked before');
    const asked = fake.starts[0].seen.filter((m) => m.type === 'control_request').map((m) => m.request.subtype);
    const lastSwitch = asked.lastIndexOf('set_model');
    eq([fake.starts[0].seen.filter((m) => m.type === 'control_request' && m.request.subtype === 'set_model').pop().request.model, asked.indexOf('get_settings', lastSwitch) > lastSwitch],
      ['default', true], 'the program is asked which level it applies after the switch to Default, as Claude Code\'s panel asks it');
    await withTimeout(c.send('One.'), 5000, 'the message after the switch');
    eq(evs.filter((e) => e.type === 'turnStart').map((e) => e.effort), [undefined], 'the next turn names no effort, since none is chosen here');
    c.stop('the check stops it');
    await withTimeout(c.stopped(), 5000, 'the program\'s exit');
    eq(effort(c), 'medium', 'with the program stopped, the effort option still shows the level a program last applied to Default');
    c.dispose();
  }

  /* ---------- a level chosen in the conversation stays chosen on Default ---------- */
  {
    const fake = standIn();
    const c = conversation(fake);
    await withTimeout(c.start(), 5000, 'the start');
    await withTimeout(c.setOption('effort', 'high'), 5000, 'choosing High');
    await withTimeout(c.setModel('claude/claude-fake-2'), 5000, 'the switch to Fake Two');
    await withTimeout(c.setModel('claude/default'), 5000, 'the switch back to Default');
    eq(effort(c), 'high', 'a level chosen in the conversation stays after Default is picked again, as the program goes on applying it');
    c.dispose();
  }

  /* ---------- opened again on Default ---------- */
  {
    const fake = standIn();
    const c = conversation(fake, { model: 'default' });
    await withTimeout(c.start(), 5000, 'the start');
    eq(effort(c), 'medium', 'a conversation opened again on Default shows the level the program applies to the model Default stands for');
    c.dispose();
  }
};
