// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When each text, reasoning and tool call event of a Claude Code reply came, and which of the model's replies it is part
 * of (src/engines/contract.js `at` and `replyId`), as a running conversation gives them (src/engines/claude/mapper.js)
 * and replayed (history.js). A streamed delta carries the time it came, so a window given the live events again later,
 * as after a reload, shows the reply at its own time and not at the time of the message before it. Every event of one
 * model call carries that call's message.id, live and replayed, the main thread's and a subagent's apart, by which a
 * page tells a remark on a tool call of the same reply. A compaction carries the time it happened too. Messages and
 * records are shaped like those of Claude Code 2.1.347; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '5e4d3c2b-1a09-4f8e-8d7c-6b5a4f3e2d1c';

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-14T15:35:45.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  const at = (s) => T0 + s * 1000;
  let n = 0;
  let clock = T0;
  /* Feeds each [seconds, message] to one mapper, the clock at that time for a message without a time of its own. */
  const run = (steps) => {
    const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return steps.flatMap(([s, msg]) => { clock = at(s); return m.feed(msg); });
  };

  /* The program's stream-json messages; `parent` is the subagent's call for a subagent's. */
  const stream = (id, event, parent = null) => ({ type: 'stream_event', event, parent_tool_use_id: parent, session_id: SID, uuid: `se-${++n}`, api_message_id: id });
  const opened = (id, parent = null) => stream(id, { type: 'message_start', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [],
    usage: { input_tokens: 2, output_tokens: 1 } } }, parent);
  const begins = (id, index, block, parent = null) => stream(id, { type: 'content_block_start', index, content_block: block }, parent);
  const grows = (id, index, delta, parent = null) => stream(id, { type: 'content_block_delta', index, delta }, parent);
  const ends = (id, index, parent = null) => stream(id, { type: 'content_block_stop', index }, parent);
  const reply = (id, content, s, { parent = null, stop = null } = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content,
    stop_reason: stop, usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: parent, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s) });
  const answered = (id, text, s) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] }, parent_tool_use_id: null,
    session_id: SID, uuid: `ur-${++n}`, timestamp: iso(s) });
  const result = (s) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 2, total_cost_usd: 0.01,
    usage: { input_tokens: 2, output_tokens: 9 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}`, written_at: iso(s) });
  const READ = { file_path: '/w/a.txt' };

  /* One turn of two model calls: the first thinks, says a short line and reads a file; the second answers. */
  const live = run([
    [20, opened('msg_fake_r1')],
    [21, begins('msg_fake_r1', 0, { type: 'thinking', thinking: '', signature: '' })],
    [22, grows('msg_fake_r1', 0, { type: 'thinking_delta', thinking: 'Read the file' })],
    [23, grows('msg_fake_r1', 0, { type: 'thinking_delta', thinking: ' first.' })],
    [24, reply('msg_fake_r1', [{ type: 'thinking', thinking: 'Read the file first.', signature: 'c2ln' }], 24)],
    [24, ends('msg_fake_r1', 0)],
    [25, begins('msg_fake_r1', 1, { type: 'text', text: '' })],
    [25, grows('msg_fake_r1', 1, { type: 'text_delta', text: 'Let me look.' })],
    [26, reply('msg_fake_r1', [{ type: 'text', text: 'Let me look.' }], 26)],
    [26, ends('msg_fake_r1', 1)],
    [28, reply('msg_fake_r1', [{ type: 'tool_use', id: 'toolu_fake_read', name: 'Read', input: READ }], 28, { stop: 'tool_use' })],
    [30, answered('toolu_fake_read', 'hello', 30)],
    [31, opened('msg_fake_r2')],
    [32, begins('msg_fake_r2', 0, { type: 'text', text: '' })],
    [32, grows('msg_fake_r2', 0, { type: 'text_delta', text: 'It says hello.' })],
    [33, reply('msg_fake_r2', [{ type: 'text', text: 'It says hello.' }], 33)],
    [33, ends('msg_fake_r2', 0)],
    [34, result(34)],
  ]);
  const shown = (evs) => evs.map((e) => (e.type === 'subagent' && e.event ? e.event : e)).filter((e) => (e.type === 'text' || e.type === 'reasoning') && e.delta);
  eq(shown(live).map((e) => [e.type, e.delta, e.at]), [['reasoning', 'Read the file', at(22)], ['reasoning', ' first.', at(23)], ['text', 'Let me look.', at(25)],
    ['text', 'It says hello.', at(32)]], 'each streamed text and reasoning delta carries the time it came');
  const parts = (evs) => evs.filter((e) => e.type === 'text' || e.type === 'reasoning' || e.type === 'toolCall');
  eq(parts(live).map((e) => [e.type, e.replyId]), [['reasoning', 'msg_fake_r1'], ['reasoning', 'msg_fake_r1'], ['text', 'msg_fake_r1'], ['toolCall', 'msg_fake_r1'],
    ['text', 'msg_fake_r2']], 'the text, reasoning and tool call of one model call carry its message.id, and the next model call\'s carry its own');

  /* What a window draws from them given the events again with no clock, as a window that attaches after a reload is. */
  const opening = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 'turn-1', at: T0 }, { type: 'userMessage', text: 'Read a.txt.', at: T0 }];
  const rows = (evs) => VM.reduceAll([...opening, ...evs], null, undefined).items
    .filter((it) => it.kind === 'reasoning' || it.kind === 'text' || it.kind === 'tool').map((it) => [it.kind, it.at, it.replyId || '']);
  eq(rows(live), [['reasoning', at(22), 'msg_fake_r1'], ['text', at(25), 'msg_fake_r1'], ['tool', at(28), 'msg_fake_r1'], ['text', at(32), 'msg_fake_r2']],
    'drawn again from the live events, the reply\'s rows keep their own times and not the user message\'s, and name the reply each belongs to');

  /* A subagent run in the background streams while the main thread does: each thread's deltas are of its own call. */
  const both = run([
    [40, reply('msg_fake_r3', [{ type: 'tool_use', id: 'toolu_fake_agent', name: 'Agent', input: { description: 'Look around', prompt: 'Look', run_in_background: true } }], 40, { stop: 'tool_use' })],
    [41, opened('msg_fake_s1', 'toolu_fake_agent')],
    [42, opened('msg_fake_r4')],
    [43, grows('msg_fake_s1', 0, { type: 'text_delta', text: 'Found two files.' }, 'toolu_fake_agent')],
    [44, grows('msg_fake_r4', 0, { type: 'text_delta', text: 'Meanwhile.' })],
    [45, reply('msg_fake_s1', [{ type: 'tool_use', id: 'toolu_fake_glob', name: 'Glob', input: { pattern: '*' } }], 45, { parent: 'toolu_fake_agent' })],
  ]);
  eq(parts(both).map((e) => [e.type, e.replyId]), [['toolCall', 'msg_fake_r3'], ['text', 'msg_fake_r4']], 'the main thread\'s own calls are not taken for the subagent\'s');
  eq(shown(both.filter((e) => e.type === 'subagent' && e.event)).map((e) => [e.delta, e.at, e.replyId]), [['Found two files.', at(43), 'msg_fake_s1']],
    'a subagent\'s streamed text carries the time it came and its own call\'s message.id');
  eq(both.filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolCall').map((e) => e.event.replyId), ['msg_fake_s1'],
    'and its tool call the same message.id');

  /* A delta of a thread whose message_start was not seen has the call the stream event names. */
  eq(parts(run([[50, grows('msg_fake_r5', 0, { type: 'text_delta', text: 'Late.' })]])).map((e) => [e.delta, e.replyId, e.at]), [['Late.', 'msg_fake_r5', at(50)]],
    'a delta with no message_start before it has the message the stream event names');

  /* A compaction, live. */
  const compacted = run([
    [60, { type: 'system', subtype: 'status', status: 'compacting', session_id: SID, uuid: `st-${++n}` }],
    [65, { type: 'system', subtype: 'compact_boundary', session_id: SID, uuid: 'cb-fake-1', compact_metadata: { trigger: 'auto', pre_tokens: 1000, post_tokens: 100 } }],
    [66, { type: 'user', isSynthetic: true, message: { role: 'user', content: [{ type: 'text', text: 'Summary of the work so far.' }] }, parent_tool_use_id: null, session_id: SID, uuid: `cs-${++n}` }],
  ]).filter((e) => e.type === 'compaction');
  eq(compacted.map((e) => [e.status, e.at]), [['running', at(60)], ['completed', at(65)]], 'a compaction carries the time it started and the time it ended');

  /* The same replayed from the transcript. */
  const ID = (k) => `00000000-6666-4666-8666-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.347', gitBranch: 'HEAD', ...o })}\n`;
  const typed = (uuid, parent, text, s) => rec({ parentUuid: parent, type: 'user', message: { role: 'user', content: text }, uuid, timestamp: iso(s), permissionMode: 'default', promptSource: 'sdk' });
  const kept = (uuid, parent, id, content, s, more = {}) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: more.stop || null, usage: { input_tokens: 2, output_tokens: 5 } },
    requestId: `req-${uuid.slice(-3)}`, ...(more.rec || {}) });
  const result1 = (uuid, parent, id, text, s) => rec({ parentUuid: parent, type: 'user', uuid, timestamp: iso(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
  const file = path.join(tmp('at-replyid-replay'), `${SID}.jsonl`);
  fs.writeFileSync(file, [
    typed(ID(1), null, 'Read a.txt.', 0),
    kept(ID(2), ID(1), 'msg_fake_r1', [{ type: 'thinking', thinking: 'Read the file first.', signature: 'c2ln' }], 24),
    kept(ID(3), ID(2), 'msg_fake_r1', [{ type: 'text', text: 'Let me look.' }], 26),
    kept(ID(4), ID(3), 'msg_fake_r1', [{ type: 'tool_use', id: 'toolu_fake_read', name: 'Read', input: READ }], 28, { stop: 'tool_use' }),
    result1(ID(5), ID(4), 'toolu_fake_read', 'hello', 30),
    kept(ID(6), ID(5), 'msg_fake_r2', [{ type: 'text', text: 'It says hello.' }], 33),
    rec({ parentUuid: ID(6), type: 'system', subtype: 'compact_boundary', uuid: ID(7), timestamp: iso(65), content: 'Conversation compacted', compactMetadata: { trigger: 'auto', preTokens: 1000, postTokens: 100 } }),
    rec({ parentUuid: ID(7), type: 'user', uuid: ID(8), timestamp: iso(66), isCompactSummary: true, message: { role: 'user', content: 'Summary of the work so far.' } }),
  ].join(''));
  /* Opened from its compaction, as Claude Code's panel opens it, with the page before it in front. */
  const openedAt = await historyOf(file);
  eq(openedAt[0] && openedAt[0].type, 'earlierHistory', 'replayed, the conversation opens from its compaction');
  const replayed = [...await historyOf(file, { before: openedAt[0].before }), ...openedAt.slice(1)];
  eq(shown(replayed).map((e) => [e.type, e.delta, e.at]), [['reasoning', 'Read the file first.', at(24)], ['text', 'Let me look.', at(26)], ['text', 'It says hello.', at(33)]],
    'replayed, each text and reasoning event carries the time of its record');
  /* The reply each run of events is of, a run of deltas as one. */
  const runs = (evs) => parts(evs).map((e) => [e.type, e.replyId]).filter((x, i, all) => i === 0 || x[0] !== all[i - 1][0] || x[1] !== all[i - 1][1]);
  eq(runs(replayed), [['reasoning', 'msg_fake_r1'], ['text', 'msg_fake_r1'], ['toolCall', 'msg_fake_r1'], ['text', 'msg_fake_r2']],
    'replayed, the text, reasoning and tool call of one model call carry its message.id');
  eq(runs(replayed), runs(live), 'and the same as live');
  eq(rows(replayed.filter((e) => e.type !== 'turnStart' && e.type !== 'userMessage')).map((r) => [r[0], r[2]]), rows(live).map((r) => [r[0], r[2]]),
    'so a page tells the replies apart the same replayed as live');
  eq(replayed.filter((e) => e.type === 'compaction').map((e) => [e.status, e.at]), [['completed', at(65)]], 'replayed, a compaction carries the time it ended, as live');

  /* A subagent's steps, replayed from its own transcript. */
  {
    const f = path.join(tmp('at-replyid-replay-sub'), `${SID}.jsonl`);
    const sub = path.join(path.dirname(f), SID, 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(f, [
      typed(ID(21), null, 'Ask a helper.', 0),
      kept(ID(22), ID(21), 'msg_fake_r3', [{ type: 'tool_use', id: 'toolu_fake_agent', name: 'Agent', input: { description: 'Look around', prompt: 'Look' } }], 40, { stop: 'tool_use' }),
      result1(ID(23), ID(22), 'toolu_fake_agent', 'Two files.', 50),
      kept(ID(24), ID(23), 'msg_fake_r6', [{ type: 'text', text: 'There are two.' }], 51),
    ].join(''));
    fs.writeFileSync(path.join(sub, 'agent-a1.jsonl'), [
      rec({ isSidechain: true, agentId: 'a1', type: 'user', uuid: ID(31), parentUuid: null, timestamp: iso(41), message: { role: 'user', content: 'Look' } }),
      kept(ID(32), ID(31), 'msg_fake_s1', [{ type: 'text', text: 'Found two files.' }], 43, { rec: { isSidechain: true, agentId: 'a1' } }),
      kept(ID(33), ID(32), 'msg_fake_s1', [{ type: 'tool_use', id: 'toolu_fake_glob', name: 'Glob', input: { pattern: '*' } }], 45, { stop: 'tool_use', rec: { isSidechain: true, agentId: 'a1' } }),
    ].join(''));
    fs.writeFileSync(path.join(sub, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Look around', toolUseId: 'toolu_fake_agent', finished: true }));
    const evs = await historyOf(f);
    const steps = evs.filter((e) => e.type === 'subagent' && e.event && (e.event.type === 'text' || e.event.type === 'toolCall')).map((e) => [e.event.type, e.event.replyId, e.event.at]);
    eq(steps, [['text', 'msg_fake_s1', at(43)], ['toolCall', 'msg_fake_s1', at(45)]], 'replayed, a subagent\'s text and tool call carry its call\'s message.id and their times, as live');
    eq(parts(evs).map((e) => [e.type, e.replyId]), [['toolCall', 'msg_fake_r3'], ['text', 'msg_fake_r6']], 'and the main thread\'s carry its own');
  }
};
