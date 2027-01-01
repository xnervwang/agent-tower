// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code model call's thinking, and a model call that failed, as a conversation gives them while it runs
 * (src/engines/claude/mapper.js, conversation.js) and replayed (history.js). A thinking block of a signature and no
 * words, which Amazon Bedrock gives, is one reasoning event without words that says how long the model thought (the
 * program's thinking_duration_ms, thinkingDurationMs in a transcript); a block with words says it too, and a redacted
 * block is none. The reply the program makes up for a model call that failed (an API error message) is not a reply: its
 * words are the error the turn ends with, unless the model goes on after it or the turn does not end in an error.
 * Messages and records are shaped like those of Claude Code 2.1.347 on Amazon Bedrock; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';

/* A spawn that starts a stand-in program in this process, as in 96v-engine-claude-stops.js: `script(api)` runs once per
   start, api.next(pred) resolves with the next message the conversation writes that `pred` accepts, api.out(msg) writes
   a line to the conversation, and api.exit(code) ends the program. A control request is answered with success. */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51000;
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
  const T0 = Date.parse('2026-12-14T12:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  const SIG = `Ev${'Qk'.repeat(30)}==`;
  let n = 0;
  const mapper = () => {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return m;
  };
  const mapped = (msgs) => { const m = mapper(); return msgs.flatMap((x) => m.feed(x)); };
  /* What the reasoning and text events of `evs` say, a subagent's as its own, and the reason and error of each turnEnd. */
  const said = (evs) => evs.map((e) => (e.type === 'subagent' && e.event ? e.event : e))
    .filter((e) => e.type === 'reasoning' || e.type === 'text' || e.type === 'turnEnd')
    .map((e) => (e.type === 'turnEnd' ? [e.type, e.reason, e.error || null] : [e.type, String(e.delta).trim(), e.durationMs === undefined ? null : e.durationMs]));
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;

  /* The program's stream-json messages. */
  const stream = (id, event, more = {}) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: id, ...more });
  const opened = (id) => stream(id, { type: 'message_start', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 5 } } },
    { thinking_display: 'updates' });
  const begins = (id, index, block) => stream(id, { type: 'content_block_start', index, content_block: block }, { thinking_display: 'updates' });
  const grows = (id, index, delta) => stream(id, { type: 'content_block_delta', index, delta });
  const ends = (id, index) => stream(id, { type: 'content_block_stop', index });
  const reply = (id, content, s, more = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null,
    usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: null, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s), request_id: `req-fake-${n}`, ...more });
  const thinks = (estimated) => ({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: estimated, session_id: SID, uuid: `tt-${++n}` });
  const result = (s, more = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, total_cost_usd: 0.01,
    usage: { input_tokens: 2, output_tokens: 9 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}`, written_at: iso(s), ...more });

  /* A thinking block of a signature alone, streamed: its deltas carry no words, and the message of the block, which
     comes before the block's end, says how long the model thought. */
  const quiet = mapped([
    opened('msg_fake_a'),
    begins('msg_fake_a', 0, { type: 'thinking', thinking: '', signature: '' }),
    grows('msg_fake_a', 0, { type: 'thinking_delta', thinking: '', estimated_tokens: 50 }),
    thinks(50),
    grows('msg_fake_a', 0, { type: 'thinking_delta', thinking: '', estimated_tokens: null }),
    grows('msg_fake_a', 0, { type: 'signature_delta', signature: SIG }),
    reply('msg_fake_a', [{ type: 'thinking', thinking: '', signature: SIG }], 3, { thinking_duration_ms: 2393, thinking_display: 'updates' }),
    ends('msg_fake_a', 0),
    begins('msg_fake_a', 1, { type: 'text', text: '' }),
    grows('msg_fake_a', 1, { type: 'text_delta', text: 'Two seatings work.' }),
    reply('msg_fake_a', [{ type: 'text', text: 'Two seatings work.' }], 5),
    ends('msg_fake_a', 1),
    result(6),
  ]);
  eq(said(quiet), [['reasoning', '', 2393], ['text', 'Two seatings work.', null], ['turnEnd', 'endTurn', null]],
    'a streamed thinking block of a signature and no words is one reasoning event without words, with how long the program says the model thought');
  eq((quiet.find((e) => e.type === 'reasoning') || {}).at, T0 + 3000, 'that event has the time of the message of its block');

  /* A thinking block with words, streamed: the words come as they stream, and how long with the message of the block. */
  const worded = mapped([
    opened('msg_fake_b'),
    begins('msg_fake_b', 0, { type: 'thinking', thinking: '', signature: '' }),
    grows('msg_fake_b', 0, { type: 'thinking_delta', thinking: 'Check the ends' }),
    grows('msg_fake_b', 0, { type: 'thinking_delta', thinking: ' first.' }),
    grows('msg_fake_b', 0, { type: 'signature_delta', signature: SIG }),
    reply('msg_fake_b', [{ type: 'thinking', thinking: 'Check the ends first.', signature: SIG }], 2, { thinking_duration_ms: 1800, thinking_display: 'summarized' }),
    ends('msg_fake_b', 0),
    begins('msg_fake_b', 1, { type: 'text', text: '' }),
    grows('msg_fake_b', 1, { type: 'text_delta', text: 'Done.' }),
    reply('msg_fake_b', [{ type: 'text', text: 'Done.' }], 3),
    ends('msg_fake_b', 1),
    result(4),
  ]);
  eq(said(worded), [['reasoning', 'Check the ends', null], ['reasoning', 'first.', null], ['reasoning', '', 1800], ['text', 'Done.', null], ['turnEnd', 'endTurn', null]],
    'a streamed thinking block with words gives its words as they stream, and then how long the model thought, without the words again');
  eq(page(worded).filter((it) => it.kind === 'reasoning').map((it) => [it.text, it.durationMs]), [['Check the ends first.', 1800]],
    'a chat page shows those words once, with how long the program says the model thought');

  /* Without partial messages each block comes whole. */
  const whole = mapped([
    reply('msg_fake_c', [{ type: 'thinking', thinking: '', signature: SIG }], 2, { thinking_duration_ms: 1341, thinking_display: 'updates' }),
    reply('msg_fake_c', [{ type: 'text', text: 'Larger.' }], 3),
    reply('msg_fake_d', [{ type: 'thinking', thinking: 'Compare the logarithms.', signature: SIG }], 4, { thinking_duration_ms: 900 }),
    reply('msg_fake_d', [{ type: 'text', text: 'By about 1.27.' }], 5),
    reply('msg_fake_e', [{ type: 'thinking', thinking: '', signature: SIG }], 6),
    reply('msg_fake_f', [{ type: 'redacted_thinking', data: 'ZmFrZSByZWRhY3RlZA==' }], 7, { thinking_duration_ms: 700 }),
    reply('msg_fake_f', [{ type: 'text', text: 'Yes.' }], 8),
    result(9),
  ]);
  eq(said(whole), [['reasoning', '', 1341], ['text', 'Larger.', null], ['reasoning', 'Compare the logarithms.', 900], ['text', 'By about 1.27.', null],
    ['reasoning', '', null], ['text', 'Yes.', null], ['turnEnd', 'endTurn', null]],
  'a thinking block that comes whole, with words or without, is one reasoning event with how long when the program says, and a redacted block is none, as Claude Code\'s panel shows none');

  /* A subagent's thinking block of a signature alone. */
  const subThought = mapped([
    reply('msg_fake_g', [{ type: 'tool_use', id: 'toolu_fake_sub1', name: 'Agent', input: { description: 'Look it up', prompt: 'Find it' } }], 1),
    reply('msg_fake_h', [{ type: 'thinking', thinking: '', signature: SIG }], 2, { parent_tool_use_id: 'toolu_fake_sub1', thinking_duration_ms: 1200 }),
  ]);
  const subEvent = (subThought.find((e) => e.type === 'subagent' && e.event && e.event.type === 'reasoning') || {}).event || null;
  eq(subEvent, { type: 'reasoning', delta: '', at: T0 + 2000, durationMs: 1200, replyId: 'msg_fake_h' }, 'a subagent\'s thinking block of a signature alone is a reasoning event of the subagent\'s, the same');

  /* The reply the program makes up for a model call that failed. */
  const BAD = 'API Error (claude-missing-9): 400 The provided model identifier is invalid. Run --model to pick a different model.';
  const CRED = 'API Error: Could not load AWS credentials · Could not load credentials from any providers. Check or refresh your AWS credentials and try again.';
  const failure = (words, s, more = {}) => ({ type: 'assistant', message: { id: `fa-${++n}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence',
    stop_sequence: '', type: 'message', usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, content: [{ type: 'text', text: words }] },
  parent_tool_use_id: null, session_id: SID, uuid: `fu-${n}`, timestamp: iso(s), is_api_error_message: true, ...more });
  const failed = (words, s, status = null) => result(s, { is_error: true, terminal_reason: 'api_error', stop_reason: 'stop_sequence', total_cost_usd: 0, api_error_status: status, result: words,
    usage: { input_tokens: 0, output_tokens: 0 } });
  const requesting = { type: 'system', subtype: 'status', status: 'requesting', session_id: SID, uuid: `st-${++n}` };

  const live400 = mapped([requesting, failure(BAD, 1, { error: 'model_not_found', request_id: 'req-fake-9', api_error_status: 400 }), failed(BAD, 1, 400)]);
  eq(said(live400), [['turnEnd', 'error', { kind: 'modelNotEnabled', message: BAD }]],
    'the reply the program makes up for a model call that failed is not a reply: its words are the error the turn ends with');
  eq(page(live400).filter((it) => it.kind === 'text' || it.kind === 'notice').length, 1, 'so a chat page draws that error once');
  eq(said(mapped([failure(CRED, 1, { error: 'cloud_credential_error' }), failed(CRED, 2)])), [['turnEnd', 'error', { kind: 'auth', message: CRED }]],
    'so is one without an HTTP status, such as AWS credentials that could not be loaded');
  eq(said(mapped([failure(CRED, 1, { error: 'cloud_credential_error' }), failed('', 2)])), [['turnEnd', 'error', { kind: 'auth', message: CRED }]],
    'and when the turn\'s result has no words of its own, the error has the reply\'s');
  eq(said(mapped([failure(CRED, 1, { error: 'cloud_credential_error' }), result(2)])), [['text', CRED, null], ['turnEnd', 'endTurn', null]],
    'the words of a failed call whose turn does not end in an error are a reply, as the program gave them');
  eq(said(mapped([failure(CRED, 1, { error: 'cloud_credential_error' }), reply('msg_fake_i', [{ type: 'text', text: 'Back again.' }], 3), result(4)])),
    [['text', CRED, null], ['text', 'Back again.', null], ['turnEnd', 'endTurn', null]],
    'and so are those of a failed call the model goes on after, before what it says next');
  {
    const m = mapper();
    const evs = m.feed(failure(CRED, 1, { error: 'cloud_credential_error' }));
    m.interrupted();
    evs.push(...m.feed(result(2, { is_error: true, subtype: 'error_during_execution', terminal_reason: 'aborted_streaming' })));
    eq(said(evs), [['text', CRED, null], ['turnEnd', 'aborted', null]], 'and so are those of a failed call in a turn the user stopped');
  }
  eq(said(mapped([failure(CRED, 1, { error: 'cloud_credential_error', parent_tool_use_id: 'toolu_fake_sub2' }), result(2)])), [['text', CRED, null], ['turnEnd', 'endTurn', null]],
    'a subagent\'s failed call is the subagent\'s reply, as it was');
  eq(said(mapped([reply('msg_fake_j', [{ type: 'text', text: 'Hello.' }], 1, { message: { model: '<synthetic>', id: 'syn-fake', role: 'assistant', content: [{ type: 'text', text: 'No response requested.' }] } }), result(2)])),
    [['text', 'No response requested.', null], ['turnEnd', 'endTurn', null]], 'a reply the program makes up that is no failure is a reply');

  /* How the program is started for thinking, as Claude Code's panel starts it. */
  const L = require(path.join(C, 'launch.js'));
  const thinkingArgs = (a) => a.filter((x) => /^--(?:max-thinking-tokens|thinking)\b/.test(x));
  eq([thinkingArgs(L.argsFor({ thinking: 'on' })), thinkingArgs(L.argsFor({ thinking: 'off' })), thinkingArgs(L.argsFor({}))],
    [['--max-thinking-tokens=31999'], ['--thinking=disabled'], []],
    'with Thinking on the program starts with the thinking budget Claude Code\'s panel gives, with it off with thinking disabled, and with neither said, with neither');
  for (const [thinking, want] of [[undefined, ['--max-thinking-tokens=31999']], ['off', ['--thinking=disabled']]]) {
    let started = null;
    const fake = scripted(async (api) => { started = api.args; await api.next((x) => x.type === 'user'); api.exit(1); });
    const c = Conv.createConversation({ ctx: { env: { ...process.env, CLAUDE_CONFIG_DIR: tmp('thought-args-config') }, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd: tmp('thought-args-cwd'), spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...(thinking ? { thinking } : {}) });
    await Promise.race([c.send('Hello.'), new Promise((_, rej) => setTimeout(() => rej(new Error('the turn did not end')), 5000))]).catch(() => {});
    eq(thinkingArgs(started || []), want, `a conversation ${thinking === 'off' ? 'with Thinking off' : 'with Thinking on'} starts its program ${thinking === 'off' ? 'with thinking disabled' : 'with that budget'}`);
    c.dispose();
  }

  /* A program that stops after it said a call failed and before the turn's result. */
  {
    const cwd = tmp('thought-exit-cwd');
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'system', subtype: 'status', status: 'requesting', session_id: SID });
      api.out(failure(BAD, 1, { error: 'model_not_found', api_error_status: 400 }));
      api.exit(1);
    });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('thought-exit-config') };
    const c = Conv.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => evs.push(ev));
    await Promise.race([c.send('Hello.'), new Promise((_, rej) => setTimeout(() => rej(new Error('the turn did not end')), 5000))]);
    eq(said(evs), [['text', BAD, null], ['turnEnd', 'error', { kind: 'exited', message: 'Claude Code exited with code 1.' }]],
      'the words of a failed call are not lost when the program stops before the turn\'s result: they are a reply, before the turn ends as exited');
    c.dispose();
  }

  /* The same replayed. */
  const ID = (k) => `00000000-5555-4555-8555-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.347', gitBranch: 'HEAD', ...o })}\n`;
  const typed = (uuid, parent, text, s) => rec({ parentUuid: parent, type: 'user', message: { role: 'user', content: text }, uuid, timestamp: iso(s), permissionMode: 'default', promptSource: 'sdk' });
  const kept = (uuid, parent, id, content, s, more = {}) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null, usage: { input_tokens: 2, output_tokens: 5 } }, requestId: `req-${uuid.slice(-3)}`, ...more });
  const keptFailure = (uuid, parent, words, s, more = {}) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { id: `fa-${uuid.slice(-3)}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence', stop_sequence: '', type: 'message',
      usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: words }] }, isApiErrorMessage: true, ...more });
  const transcript = (name, lines) => { const f = path.join(tmp(name), `${SID}.jsonl`); fs.writeFileSync(f, lines.join('')); return f; };

  const replayed = await historyOf(transcript('thoughts-replay', [
    typed(ID(1), null, 'Seat five people.', 0),
    kept(ID(2), ID(1), 'msg_fake_a', [{ type: 'thinking', thinking: '', signature: SIG }], 3, { thinkingDurationMs: 2393, thinkingDisplay: 'updates' }),
    kept(ID(3), ID(2), 'msg_fake_a', [{ type: 'text', text: 'Two seatings work.' }], 5),
    typed(ID(4), ID(3), 'Compare them.', 10),
    kept(ID(5), ID(4), 'msg_fake_b', [{ type: 'thinking', thinking: 'Check the ends first.', signature: SIG }], 12, { thinkingDurationMs: 1800, thinkingDisplay: 'summarized' }),
    kept(ID(6), ID(5), 'msg_fake_b', [{ type: 'redacted_thinking', data: 'ZmFrZSByZWRhY3RlZA==' }], 13, { thinkingDurationMs: 700 }),
    kept(ID(7), ID(6), 'msg_fake_b', [{ type: 'text', text: 'Done.' }], 14),
  ]));
  eq(said(replayed), [['reasoning', '', 2393], ['text', 'Two seatings work.', null], ['turnEnd', 'endTurn', null],
    ['reasoning', 'Check the ends first.', 1800], ['text', 'Done.', null], ['turnEnd', 'endTurn', null]],
  'replayed, a thinking block of a signature alone is one reasoning event without words, one with words has them, both with how long, and a redacted one is none');
  eq(replayed.find((e) => e.type === 'reasoning'), quiet.find((e) => e.type === 'reasoning'), 'the reasoning event of a thinking block of a signature alone is the same replayed as live');

  /* A subagent's thinking block of a signature alone, replayed from its own transcript. */
  {
    const f = path.join(tmp('thoughts-replay-sub'), `${SID}.jsonl`);
    const sub = path.join(path.dirname(f), SID, 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(f, [
      typed(ID(21), null, 'Ask a helper.', 0),
      kept(ID(22), ID(21), 'msg_fake_g', [{ type: 'tool_use', id: 'toolu_fake_sub1', name: 'Agent', input: { description: 'Look it up', prompt: 'Find it' } }], 1),
      rec({ parentUuid: ID(22), type: 'user', uuid: ID(23), timestamp: iso(4), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_sub1', content: 'Found.' }] } }),
      kept(ID(24), ID(23), 'msg_fake_k', [{ type: 'text', text: 'It is found.' }], 5),
    ].join(''));
    fs.writeFileSync(path.join(sub, 'agent-a1.jsonl'), [
      rec({ isSidechain: true, agentId: 'a1', type: 'user', uuid: ID(31), parentUuid: null, timestamp: iso(1), message: { role: 'user', content: 'Find it' } }),
      kept(ID(32), ID(31), 'msg_fake_h', [{ type: 'thinking', thinking: '', signature: SIG }], 2, { isSidechain: true, agentId: 'a1', thinkingDurationMs: 1200 }),
      kept(ID(33), ID(32), 'msg_fake_h', [{ type: 'text', text: 'Found.' }], 3, { isSidechain: true, agentId: 'a1' }),
    ].join(''));
    fs.writeFileSync(path.join(sub, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Look it up', toolUseId: 'toolu_fake_sub1', finished: true }));
    const evs = await historyOf(f);
    eq((evs.find((e) => e.type === 'subagent' && e.event && e.event.type === 'reasoning') || {}).event || null, { type: 'reasoning', delta: '', at: T0 + 2000, durationMs: 1200, replyId: 'msg_fake_h' },
      'replayed, a subagent\'s thinking block of a signature alone is the same reasoning event of the subagent\'s as live');
  }

  const failures = await historyOf(transcript('failures-replay', [
    typed(ID(11), null, 'Say hello.', 0),
    keptFailure(ID(12), ID(11), BAD, 1, { error: 'model_not_found', apiErrorStatus: 400, requestId: 'req-fake-9' }),
    typed(ID(13), ID(12), 'Say hello again.', 5),
    keptFailure(ID(14), ID(13), CRED, 6, { error: 'cloud_credential_error', apiErrorIsTransient: true }),
    kept(ID(15), ID(14), 'msg_fake_l', [{ type: 'text', text: 'Hello.' }], 8),
    typed(ID(16), ID(15), 'Once more.', 10),
    keptFailure(ID(17), ID(16), CRED, 11, { error: 'cloud_credential_error' }),
  ]));
  eq(said(failures), [
    ['turnEnd', 'error', { kind: 'modelNotEnabled', message: BAD }],
    ['text', CRED, null], ['text', 'Hello.', null], ['turnEnd', 'endTurn', null],
    ['turnEnd', 'error', { kind: 'auth', message: CRED }],
  ], 'replayed, a failed call that is the last reply of its turn is the error the turn ends with, as live, and one the model went on after is a reply');
  eq(failures.find((e) => e.type === 'turnEnd').error, live400.find((e) => e.type === 'turnEnd').error, 'the error of a turn whose call failed is the same replayed as live');

  /* The words the program writes itself with no model call, a reply of the <synthetic> model such as "No response
     requested." for a turn the user stopped, are marked byProgram, live and replayed; the model's words are not. */
  const byProgram = (evs) => evs.filter((e) => e.type === 'text').map((e) => [String(e.delta), e.byProgram === true]);
  eq(byProgram(mapped([reply('msg_fake_p', [{ type: 'text', text: 'Hello.' }], 1), result(2)])), [['Hello.', false]], 'live, the model\'s words are not the program\'s');
  eq(byProgram(mapped([reply('msg_fake_q', [], 1, { message: { model: '<synthetic>', id: 'syn-fake-q', role: 'assistant', content: [{ type: 'text', text: 'No response requested.' }] } }), result(2)])),
    [['No response requested.', true]], 'live, a reply the program makes up is marked as the program\'s words');
  const stopped = await historyOf(transcript('program-words-replay', [
    typed(ID(41), null, 'Run the tests.', 0),
    kept(ID(42), ID(41), 'msg_fake_r', [{ type: 'text', text: 'Running them.' }], 1),
    rec({ parentUuid: ID(42), type: 'user', uuid: ID(43), timestamp: iso(2), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } }),
    rec({ parentUuid: ID(43), type: 'assistant', uuid: ID(44), timestamp: iso(30), message: { id: 'syn-fake-s', model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence',
      stop_sequence: '', type: 'message', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: 'No response requested.' }] }, isApiErrorMessage: false }),
  ]));
  eq(byProgram(stopped), [['Running them.', false], ['No response requested.', true]],
    'replayed, the reply the program writes for a turn the user stopped is marked as the program\'s words, and the model\'s are not');
};
