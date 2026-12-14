// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model a Claude Code conversation's turn names (src/engines/claude/mapper.js and conversation.js), which the line
 * under its reply shows: once the model was switched, by a set_model request (the model menu, a supervisor) or by a
 * /model message, a turn the program begins on its own before that turn's init, such as a scheduled prompt's, names the
 * model it runs on, as the replay of the transcript does, not the one the last init named. The messages are shaped like
 * those of Claude Code 2.1.346 run with stream-json, with made-up ids; the program is a stand-in in this process.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';

/*
 * A spawn that starts a stand-in program, which answers initialize and get_settings with the model in use, takes
 * set_model as the program does (a replayed local command, and no result), runs `/model <name>` as the program runs a
 * local command, and each other message as a turn that replies "ok". fire() makes the running program fire a scheduled
 * prompt: a turn it begins itself, whose init comes after it says it starts, as Claude Code 2.1.346 sends them.
 */
function scripted() {
  const starts = [];
  let current = null;
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    let model = 'claude-fake-1';
    let n = 0;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const init = () => out({ type: 'system', subtype: 'init', session_id: SID, model, permissionMode: 'default', tools: [], cwd: '/w' });
    const reply = (text) => {
      out({ type: 'assistant', message: { model, id: `m-${++n}`, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: SID });
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }, { value: 'claude-fake-2', resolvedModel: 'claude-fake-2' }], current_permission_mode: 'default' });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model, effort: null }, effective: {} });
        else if (sub === 'set_model') {
          model = m.request.model;
          answer(m.request_id, {});
          out({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${model}\`</local-command-stdout>` }, session_id: SID, parent_tool_use_id: null,
            uuid: `lc-${++n}`, timestamp: new Date().toISOString(), isReplay: true, local_command_run: { command: 'model', args: model } });
        } else if (sub) answer(m.request_id, {});
        else if (m.type === 'user') {
          const text = m.message.content[0].text;
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
          init();
          const typed = /^\/model\s+(\S+)$/.exec(text);
          if (typed) {
            /* The program names the model in the init of the /model turn as it was, and runs the new one from the next. */
            model = typed[1];
            const said = `Set model to \`${model}\` for this session only`;
            out({ type: 'assistant', message: { model: '<synthetic>', id: `syn-${++n}`, role: 'assistant', content: [{ type: 'text', text: said }] }, parent_tool_use_id: null,
              local_command_source: `<local-command-stdout>${said}</local-command-stdout>`, local_command_run: { command: 'model', args: model }, session_id: SID, uuid: `out-${n}` });
            out({ type: 'user', message: { role: 'user', content: `<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>${model}</command-args>` },
              session_id: SID, uuid: m.uuid, isReplay: true });
            out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 0, result: said, total_cost_usd: 0, usage: {}, session_id: SID });
          } else {
            out({ type: 'user', message: m.message, session_id: SID, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
            reply('ok');
          }
          out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'completed', session_id: SID });
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    current = {
      fire: () => {
        const id = `wake-${++n}`;
        out({ type: 'command_lifecycle', command_uuid: id, state: 'started', session_id: SID, wakeup_source: 'cron' });
        init();
        reply('tick');
        out({ type: 'command_lifecycle', command_uuid: id, state: 'completed', session_id: SID });
      },
    };
    starts.push(current);
    return c;
  };
  return { spawn, starts, fire: () => current.fire() };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-14T08:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const at = (ms) => new Date(T0 + ms).toISOString();
  const started = (ms, more = {}) => ({ type: 'command_lifecycle', state: 'started', session_id: SID, timestamp: at(ms), ...more });
  const init = (ms, model) => ({ type: 'system', subtype: 'init', session_id: SID, model, tools: [], cwd: '/w', timestamp: at(ms) });
  const say = (ms, model, text) => ({ type: 'assistant', message: { model, id: `m-${ms}`, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: SID, timestamp: at(ms) });
  const result = (ms) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID, timestamp: at(ms) });
  const startsOf = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.modelId);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* ---------- the mapper ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [started(0), init(10, 'us.fake-opus'), say(500, 'fake-opus', 'one'), result(600)]);
    m.switchedTo('us.fake-sonnet');
    const evs = feedAll(m, [started(60000, { wakeup_source: 'cron' }), init(60010, 'us.fake-sonnet'), say(61000, 'fake-sonnet', 'tick'), result(61100)]);
    eq(startsOf(evs), ['claude/us.fake-sonnet'], 'a scheduled prompt that fires after the model was switched names the new model, though its init comes after the program says it starts');
  }
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [started(0), init(10, 'us.fake-opus'), say(500, 'fake-opus', 'one'), result(600)]);
    const evs = feedAll(m, [started(60000, { wakeup_source: 'cron' }), init(60010, 'us.fake-opus'), say(61000, 'fake-opus', 'tick'), result(61100)]);
    eq(startsOf(evs), ['claude/us.fake-opus'], 'without a switch, it names the model the last init named');
  }
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [started(0), init(10, 'us.fake-opus')]);
    m.switchedTo('us.fake-sonnet');
    feedAll(m, [say(500, 'fake-opus', 'one'), result(600)]);
    m.startTurn('t2');
    feedAll(m, [started(1000), init(1010, 'us.fake-haiku'), say(1500, 'fake-haiku', 'two'), result(1600)]);
    const evs = feedAll(m, [started(60000, { wakeup_source: 'cron' }), init(60010, 'us.fake-haiku'), say(61000, 'fake-haiku', 'tick'), result(61100)]);
    eq([startsOf(evs), m.state.model], [['claude/us.fake-haiku'], 'us.fake-haiku'], 'an init after the switch names the model from then on: the program says what it runs');
  }
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [started(0), init(10, 'us.fake-opus'), say(500, 'fake-opus', 'one'), result(600)]);
    const own = feedAll(m, [started(60000, { wakeup_source: 'cron' })]);
    m.switchedTo('us.fake-sonnet');
    feedAll(m, [init(60010, 'us.fake-opus'), say(61000, 'fake-opus', 'tick'), result(61100)]);
    eq([startsOf(own), m.state.model], [['claude/us.fake-opus'], 'us.fake-opus'], 'a turn that runs when the model is switched keeps its own model');
  }

  /* ---------- a conversation: the model menu, a supervisor and /model ---------- */
  const config = tmp('claude-sup-gaps-config');
  const cwd = tmp('claude-sup-gaps-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
  const ended = async (evs, n) => { for (let i = 0; i < 200 && evs.filter((e) => e.type === 'turnEnd').length < n; i++) await wait(10); };
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;
  {
    const fake = scripted();
    const c = conversation(fake);
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.send('One.'), 5000, 'the first message');
    /* The model menu and a supervisor's change (chat/src/host/set-model.js) both switch it through setModel(). */
    await c.setModel('claude/claude-fake-2');
    fake.fire();
    await ended(evs, 2);
    await withTimeout(c.send('Two.'), 5000, 'the message after the switch');
    eq(startsOf(evs), ['claude/claude-fake-1', 'claude/claude-fake-2', 'claude/claude-fake-2'],
      'once the model was switched, a scheduled prompt\'s turn names the new model, as the next message\'s does');
    const figures = page(evs).filter((it) => it.kind === 'figures').map((it) => it.modelId);
    eq(figures, ['claude/claude-fake-1', 'claude/claude-fake-2', 'claude/claude-fake-2'], 'and the line under each reply names the model that answered it');
    await withTimeout(c.send('/model claude-fake-1'), 5000, 'the /model message');
    await wait(50);
    fake.fire();
    await ended(evs, 5);
    eq(startsOf(evs).slice(3), ['claude/claude-fake-2', 'claude/claude-fake-1'],
      'the /model turn runs on the model it switched from, and a scheduled prompt after it names the model it switched to');
    c.dispose();
  }
};
