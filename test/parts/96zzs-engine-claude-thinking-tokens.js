// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's estimate of the tokens a thinking block has used while it shows no thinking text, as a running
 * conversation gives it (src/engines/claude/mapper.js `thinkingTokens` events): 0 when the main thread's model call
 * starts a thinking block, the estimate each time it changes, by the program's own running count (a thinking_tokens
 * system message) once it gives one and by the estimates its thinking deltas carry added up before that, and null once:
 * when the block ends, when its thinking text starts, when the model starts on its reply or a tool call, and when the
 * turn ends. A replay gives none. Messages are shaped like those of Claude Code 2.1.347 on Amazon Bedrock; ids are made
 * up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b9a';

/* A spawn that starts a stand-in program in this process, as in 96v-engine-claude-stops.js: `script(api)` runs once per
   start, api.next(pred) resolves with the next message the conversation writes that `pred` accepts, api.out(msg) writes
   a line to the conversation, and api.exit(code) ends the program. A control request is answered with success. */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 52000;
    const seen = [], waiting = [];
    const api = {
      args,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
      exit: (code) => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, null)); },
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

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const Conv = require(path.join(C, 'conversation.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-14T15:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  const SIG = `Ev${'Rm'.repeat(30)}==`;
  let n = 0;
  const mapper = () => {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return m;
  };
  const mapped = (msgs) => { const m = mapper(); return msgs.flatMap((x) => m.feed(x)); };
  /* The estimates `evs` give, in order. */
  const estimates = (evs) => evs.filter((e) => e.type === 'thinkingTokens').map((e) => e.estimate);
  /* `evs` as a line each: the estimates, the reasoning and text, the tool calls and the turn's end. */
  const line = (evs) => evs.map((e) => (e.type === 'thinkingTokens' ? `tokens ${e.estimate}` : e.type === 'reasoning' ? `reasoning ${JSON.stringify(e.delta)}`
    : e.type === 'text' ? `text ${JSON.stringify(e.delta.trim())}` : e.type === 'toolCall' ? `toolCall ${e.name}` : e.type === 'turnEnd' ? `turnEnd ${e.reason}` : '')).filter(Boolean);

  /* The program's stream-json messages. */
  const stream = (id, event, more = {}) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: id, ...more });
  const opened = (id) => stream(id, { type: 'message_start', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 5 } } },
    { thinking_display: 'updates' });
  const begins = (id, index, block, more = {}) => stream(id, { type: 'content_block_start', index, content_block: block }, { thinking_display: 'updates', ...more });
  const grows = (id, index, delta, more = {}) => stream(id, { type: 'content_block_delta', index, delta }, more);
  const ends = (id, index, more = {}) => stream(id, { type: 'content_block_stop', index }, more);
  const thinks = (id, index, estimated, words = '') => grows(id, index, { type: 'thinking_delta', thinking: words, estimated_tokens: estimated }, { thinking_display: 'updates' });
  const signs = (id, index) => grows(id, index, { type: 'signature_delta', signature: SIG });
  const counted = (total, added) => ({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: total, estimated_tokens_delta: added, session_id: SID, uuid: `tt-${++n}` });
  const reply = (id, content, s, more = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null,
    usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: null, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s), ...more });
  const callUsage = (id) => stream(id, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 2, output_tokens: 898, output_tokens_details: { thinking_tokens: 374 } } });
  const result = (s, more = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, total_cost_usd: 0.01,
    usage: { input_tokens: 2, output_tokens: 898 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}`, written_at: iso(s), ...more });
  /* A text block streamed whole after a thinking block. */
  const answered = (id, index, words, s) => [begins(id, index, { type: 'text', text: '' }), grows(id, index, { type: 'text_delta', text: words }), reply(id, [{ type: 'text', text: words }], s), ends(id, index)];

  /* A thinking block of a signature alone, with the program's running count before each delta, as Bedrock streams one. */
  const quiet = mapped([
    opened('msg_fake_a'),
    begins('msg_fake_a', 0, { type: 'thinking', thinking: '', signature: '' }),
    counted(50, 50), thinks('msg_fake_a', 0, 50),
    counted(150, 100), thinks('msg_fake_a', 0, 100),
    counted(350, 200), thinks('msg_fake_a', 0, 200),
    thinks('msg_fake_a', 0, null),
    signs('msg_fake_a', 0),
    reply('msg_fake_a', [{ type: 'thinking', thinking: '', signature: SIG }], 3, { thinking_duration_ms: 2393, thinking_display: 'updates' }),
    ends('msg_fake_a', 0),
    ...answered('msg_fake_a', 1, 'Two seatings work.', 5),
    callUsage('msg_fake_a'),
    result(6),
  ]);
  eq(line(quiet), ['tokens 0', 'tokens 50', 'tokens 150', 'tokens 350', 'reasoning ""', 'tokens null', 'text "Two seatings work."', 'turnEnd endTurn'],
    'a thinking block of a signature alone gives 0 as it starts, the program\'s running count each time it changes, and null once as the block ends, before the reply');
  eq(quiet.filter((e) => e.type === 'usage').map((e) => e.output), [898, 898],
    'the usage of the model call and of the turn come as they did, apart from the estimate');

  /* The running count can come after the last delta that carries an estimate. */
  eq(estimates(mapped([
    opened('msg_fake_b'),
    begins('msg_fake_b', 0, { type: 'thinking', thinking: '', signature: '' }),
    counted(50, 50), thinks('msg_fake_b', 0, 50),
    counted(150, 100), thinks('msg_fake_b', 0, 100),
    thinks('msg_fake_b', 0, null),
    counted(198, 48),
    signs('msg_fake_b', 0),
    reply('msg_fake_b', [{ type: 'thinking', thinking: '', signature: SIG }], 2, { thinking_duration_ms: 1341 }),
    ends('msg_fake_b', 0),
    ...answered('msg_fake_b', 1, 'Larger.', 3),
    result(4),
  ])), [0, 50, 150, 198, null], 'the program\'s running count is the estimate, the one it gives after the deltas too');

  /* A program that gives no running count: the deltas' estimates are added up. */
  eq(estimates(mapped([
    opened('msg_fake_c'),
    begins('msg_fake_c', 0, { type: 'thinking', thinking: '', signature: '' }),
    thinks('msg_fake_c', 0, 50), thinks('msg_fake_c', 0, 100), thinks('msg_fake_c', 0, 200), thinks('msg_fake_c', 0, null),
    signs('msg_fake_c', 0),
    ends('msg_fake_c', 0),
    ...answered('msg_fake_c', 1, 'Done.', 3),
    result(4),
  ])), [0, 50, 150, 350, null], 'without a running count from the program, the estimates its thinking deltas carry are added up');

  /* Once the program has given a running count, the deltas' estimates are not added to it. */
  eq(estimates(mapped([
    opened('msg_fake_d'),
    begins('msg_fake_d', 0, { type: 'thinking', thinking: '', signature: '' }),
    thinks('msg_fake_d', 0, 40),
    counted(120, 80), thinks('msg_fake_d', 0, 80),
    counted(200, 80), thinks('msg_fake_d', 0, 80),
    ends('msg_fake_d', 0),
    result(4),
  ])), [0, 40, 120, 200, null], 'once the program gives its running count, that count is the estimate and the deltas\' estimates are not added to it');

  /* A thinking block whose text shows: the estimate ends as the text starts, and the text comes as reasoning. */
  const worded = mapped([
    opened('msg_fake_e'),
    begins('msg_fake_e', 0, { type: 'thinking', thinking: '', signature: '' }),
    thinks('msg_fake_e', 0, 30, 'Check the ends'),
    counted(60, 30),
    thinks('msg_fake_e', 0, 30, ' first.'),
    signs('msg_fake_e', 0),
    reply('msg_fake_e', [{ type: 'thinking', thinking: 'Check the ends first.', signature: SIG }], 2, { thinking_duration_ms: 1800 }),
    ends('msg_fake_e', 0),
    ...answered('msg_fake_e', 1, 'Done.', 3),
    result(4),
  ]);
  eq(line(worded), ['tokens 0', 'tokens null', 'reasoning "Check the ends"', 'reasoning " first."', 'reasoning ""', 'text "Done."', 'turnEnd endTurn'],
    'a thinking block whose text shows gives 0 as it starts and null as its text starts, its text coming as reasoning after that as it did');

  /* The model starting on a tool call, or on a new model call, ends it, without the block's end. */
  eq(line(mapped([
    opened('msg_fake_f'),
    begins('msg_fake_f', 0, { type: 'thinking', thinking: '', signature: '' }),
    counted(20, 20),
    begins('msg_fake_f', 1, { type: 'tool_use', id: 'toolu_fake_t1', name: 'Read', input: {} }),
    reply('msg_fake_f', [{ type: 'tool_use', id: 'toolu_fake_t1', name: 'Read', input: { file_path: '/w/a.txt' } }], 2),
    ends('msg_fake_f', 1),
    opened('msg_fake_g'),
    begins('msg_fake_g', 0, { type: 'thinking', thinking: '', signature: '' }),
    counted(40, 20),
    opened('msg_fake_h'),
    ...answered('msg_fake_h', 0, 'Read it.', 4),
    result(5),
  ])), ['tokens 0', 'tokens 20', 'tokens null', 'toolCall Read', 'tokens 0', 'tokens 40', 'tokens null', 'text "Read it."', 'turnEnd endTurn'],
  'the model starting on a tool call or on its next model call ends the estimate, with null once');

  /* The turn ending while the block runs ends it, before the turn's end. */
  {
    const m = mapper();
    const evs = [opened('msg_fake_i'), begins('msg_fake_i', 0, { type: 'thinking', thinking: '', signature: '' }), counted(70, 70)].flatMap((x) => m.feed(x));
    m.interrupted();
    evs.push(...m.feed(result(2, { is_error: true, subtype: 'error_during_execution', terminal_reason: 'aborted_streaming' })));
    eq(line(evs), ['tokens 0', 'tokens 70', 'tokens null', 'turnEnd aborted'], 'a turn that ends while a thinking block runs ends the estimate with null before its end');
  }
  eq(line(mapped([opened('msg_fake_j'), begins('msg_fake_j', 0, { type: 'thinking', thinking: '', signature: '' }), thinks('msg_fake_j', 0, 10), ends('msg_fake_j', 0),
    begins('msg_fake_j', 1, { type: 'text', text: '' }), ends('msg_fake_j', 1), result(3)])), ['tokens 0', 'tokens 10', 'tokens null', 'turnEnd endTurn'],
  'an estimate that ended gives no second null, at the next block or at the turn\'s end');

  /* A subagent's thinking gives none: the working row is the conversation's. */
  eq(estimates(mapped([
    reply('msg_fake_k', [{ type: 'tool_use', id: 'toolu_fake_sub1', name: 'Agent', input: { description: 'Look it up', prompt: 'Find it' } }], 1),
    begins('msg_fake_l', 0, { type: 'thinking', thinking: '', signature: '' }, { parent_tool_use_id: 'toolu_fake_sub1' }),
    grows('msg_fake_l', 0, { type: 'thinking_delta', thinking: '', estimated_tokens: 50 }, { parent_tool_use_id: 'toolu_fake_sub1' }),
    ends('msg_fake_l', 0, { parent_tool_use_id: 'toolu_fake_sub1' }),
  ])), [], 'a subagent\'s thinking block gives no estimate');

  /* What a chat page shows from them. */
  {
    const m = mapper();
    const evs = [];
    const seen = [];
    for (const x of [opened('msg_fake_m'), begins('msg_fake_m', 0, { type: 'thinking', thinking: '', signature: '' }), counted(1250, 1250), ends('msg_fake_m', 0), result(3)]) {
      evs.push(...m.feed(x));
      seen.push(VM.head(VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 'turn-1', at: T0 }, ...evs], null, () => T0)).thinkingTokens);
    }
    eq(seen, [null, 0, 1250, null, null], 'a chat page has the estimate while the block runs and none once it ended');
  }

  /* A program that stops while a thinking block runs. */
  {
    const cwd = tmp('thinking-exit-cwd');
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(opened('msg_fake_n'));
      api.out(begins('msg_fake_n', 0, { type: 'thinking', thinking: '', signature: '' }));
      api.out(counted(90, 90));
      api.exit(1);
    });
    const c = Conv.createConversation({ ctx: { env: { ...process.env, CLAUDE_CONFIG_DIR: tmp('thinking-exit-config') }, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await Promise.race([c.send('Hello.'), new Promise((_, rej) => setTimeout(() => rej(new Error('the turn did not end')), 5000))]);
    eq(line(evs), ['tokens 0', 'tokens 90', 'tokens null', 'turnEnd error'], 'a program that stops while a thinking block runs ends the estimate with null before the turn ends as exited');
    c.dispose();
  }

  /* A replay gives none. */
  {
    const ID = (k) => `00000000-6666-4666-8666-${String(k).padStart(12, '0')}`;
    const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.347', ...o })}\n`;
    const f = path.join(tmp('thinking-replay'), `${SID}.jsonl`);
    fs.writeFileSync(f, [
      rec({ parentUuid: null, type: 'user', uuid: ID(1), timestamp: iso(0), message: { role: 'user', content: 'Seat five people.' } }),
      rec({ parentUuid: ID(1), type: 'assistant', uuid: ID(2), timestamp: iso(3), thinkingDurationMs: 2393, thinkingDisplay: 'updates',
        message: { model: 'claude-fake-1', id: 'msg_fake_a', type: 'message', role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: SIG }], usage: { input_tokens: 2, output_tokens: 5 } } }),
      rec({ parentUuid: ID(2), type: 'assistant', uuid: ID(3), timestamp: iso(5),
        message: { model: 'claude-fake-1', id: 'msg_fake_a', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Two seatings work.' }], usage: { input_tokens: 2, output_tokens: 5 } } }),
    ].join(''));
    const evs = await historyOf(f);
    eq([estimates(evs), evs.some((e) => e.type === 'reasoning')], [[], true], 'a replay gives no estimate, its thinking block still a reasoning event');
  }
};
