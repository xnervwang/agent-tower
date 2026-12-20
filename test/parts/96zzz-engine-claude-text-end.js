// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The end of a text block of a Claude Code reply as it streams (src/engines/contract.js `textEnd`): the main thread's
 * text block that streamed words gives a textEnd at its content_block_stop, as Claude Code's panel draws the block whole
 * then, so that a page does not hold back the reply's last paragraph while the input of the tool call after it streams.
 * A subagent's text block, a thinking block and a tool call's block give none; a text that came whole, from an assistant
 * message or replayed from the transcript, gives none. Messages and records are shaped like those of Claude Code
 * 2.1.347; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const T0 = Date.parse('2026-12-18T10:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  const at = (s) => T0 + s * 1000;
  let n = 0;
  let clock = T0;
  /* Feeds each [seconds, message] to one mapper and gives the events of each message apart. */
  const steps = (list) => {
    const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return list.map(([s, msg]) => { clock = at(s); return m.feed(msg); });
  };
  const run = (list) => steps(list).flat();

  const stream = (id, event, parent = null) => ({ type: 'stream_event', event, parent_tool_use_id: parent, session_id: SID, uuid: `se-${++n}`, api_message_id: id });
  const opened = (id, parent = null) => stream(id, { type: 'message_start', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [],
    usage: { input_tokens: 2, output_tokens: 1 } } }, parent);
  const begins = (id, index, block, parent = null) => stream(id, { type: 'content_block_start', index, content_block: block }, parent);
  const grows = (id, index, delta, parent = null) => stream(id, { type: 'content_block_delta', index, delta }, parent);
  const ends = (id, index, parent = null) => stream(id, { type: 'content_block_stop', index }, parent);
  const reply = (id, content, s, { parent = null, stop = null } = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content,
    stop_reason: stop, usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: parent, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s) });
  const WRITE = { file_path: '/w/notes.txt', content: 'line\n'.repeat(400) };
  const json = JSON.stringify(WRITE);
  /* The input of the Write call streamed in pieces of 200 characters, a second apart. */
  const inputDeltas = (id, index, from) => Array.from({ length: Math.ceil(json.length / 200) }, (_, i) =>
    [from + i, grows(id, index, { type: 'input_json_delta', partial_json: json.slice(i * 200, i * 200 + 200) })]);

  /* A model call that thinks, writes two paragraphs, then writes a long file. */
  const list = [
    [20, opened('msg_fake_t1')],
    [21, begins('msg_fake_t1', 0, { type: 'thinking', thinking: '', signature: '' })],
    [21, grows('msg_fake_t1', 0, { type: 'thinking_delta', thinking: 'Write it down.' })],
    [22, reply('msg_fake_t1', [{ type: 'thinking', thinking: 'Write it down.', signature: 'c2ln' }], 22)],
    [22, ends('msg_fake_t1', 0)],
    [23, begins('msg_fake_t1', 1, { type: 'text', text: '' })],
    [23, grows('msg_fake_t1', 1, { type: 'text_delta', text: 'Here is the plan.\n\nFirst, ' })],
    [24, grows('msg_fake_t1', 1, { type: 'text_delta', text: 'I write the notes.' })],
    [25, reply('msg_fake_t1', [{ type: 'text', text: 'Here is the plan.\n\nFirst, I write the notes.' }], 25)],
    [25, ends('msg_fake_t1', 1)],
    [26, begins('msg_fake_t1', 2, { type: 'tool_use', id: 'toolu_fake_write', name: 'Write', input: {} })],
    ...inputDeltas('msg_fake_t1', 2, 26),
    [60, ends('msg_fake_t1', 2)],
    [60, reply('msg_fake_t1', [{ type: 'tool_use', id: 'toolu_fake_write', name: 'Write', input: WRITE }], 60, { stop: 'tool_use' })],
  ];
  const byStep = steps(list);
  const flat = byStep.flat();
  const kinds = (evs) => evs.filter((e) => ['text', 'reasoning', 'textEnd', 'toolCall'].includes(e.type)).map((e) => e.type);
  eq(kinds(flat), ['reasoning', 'text', 'text', 'textEnd', 'toolCall'], 'the text block\'s end comes after its words and before the tool call after it');
  const stopAt = list.findIndex(([, msg]) => msg.type === 'stream_event' && msg.event.type === 'content_block_stop' && msg.event.index === 1);
  eq(byStep[stopAt].filter((e) => e.type !== 'thinkingTokens'), [{ type: 'textEnd', replyId: 'msg_fake_t1' }],
    'it comes with the text block\'s content_block_stop, and names the reply');
  eq(byStep.slice(0, stopAt).flat().some((e) => e.type === 'textEnd'), false, 'not before');
  const callAt = byStep.findIndex((evs) => evs.some((e) => e.type === 'toolCall'));
  eq(callAt, list.length - 1, 'the tool call comes only with the assistant message after its input has streamed');
  eq(byStep.slice(stopAt + 1).flat().filter((e) => e.type === 'textEnd').length, 0, 'the tool call\'s block ends with none');
  eq(byStep.slice(0, stopAt).flat().filter((e) => e.type === 'textEnd').length, 0, 'nor does the thinking block');

  /* A text block of no words, and a stop given again. */
  const empty = run([
    [70, opened('msg_fake_t2')],
    [71, begins('msg_fake_t2', 0, { type: 'text', text: '' })],
    [72, ends('msg_fake_t2', 0)],
    [73, begins('msg_fake_t2', 1, { type: 'text', text: '' })],
    [73, grows('msg_fake_t2', 1, { type: 'text_delta', text: 'Done.' })],
    [74, ends('msg_fake_t2', 1)],
    [74, ends('msg_fake_t2', 1)],
  ]);
  eq(empty.filter((e) => e.type === 'textEnd'), [{ type: 'textEnd', replyId: 'msg_fake_t2' }], 'a text block that streamed no words ends with none, and a block ends once');

  /* Two text blocks of one call, and the next call's. */
  const two = run([
    [80, opened('msg_fake_t3')],
    [80, grows('msg_fake_t3', 0, { type: 'text_delta', text: 'One.' })],
    [81, ends('msg_fake_t3', 0)],
    [82, grows('msg_fake_t3', 1, { type: 'text_delta', text: 'Two.' })],
    [83, ends('msg_fake_t3', 1)],
    [84, opened('msg_fake_t4')],
    [84, grows('msg_fake_t4', 0, { type: 'text_delta', text: 'Three.' })],
    [85, ends('msg_fake_t4', 0)],
  ]);
  eq(two.filter((e) => e.type === 'text' || e.type === 'textEnd').map((e) => [e.type, e.replyId]),
    [['text', 'msg_fake_t3'], ['textEnd', 'msg_fake_t3'], ['text', 'msg_fake_t3'], ['textEnd', 'msg_fake_t3'], ['text', 'msg_fake_t4'], ['textEnd', 'msg_fake_t4']],
    'each text block ends with one, of its own call');

  /* A subagent's text block. */
  const sub = run([
    [90, reply('msg_fake_t5', [{ type: 'tool_use', id: 'toolu_fake_agent', name: 'Agent', input: { description: 'Look around', prompt: 'Look' } }], 90, { stop: 'tool_use' })],
    [91, opened('msg_fake_s1', 'toolu_fake_agent')],
    [91, begins('msg_fake_s1', 0, { type: 'text', text: '' }, 'toolu_fake_agent')],
    [92, grows('msg_fake_s1', 0, { type: 'text_delta', text: 'Found two files.' }, 'toolu_fake_agent')],
    [93, ends('msg_fake_s1', 0, 'toolu_fake_agent')],
  ]);
  eq(sub.some((e) => e.type === 'subagent' && e.event && e.event.type === 'text'), true, 'a subagent\'s text streams');
  eq(sub.filter((e) => e.type === 'textEnd' || (e.type === 'subagent' && e.event && e.event.type === 'textEnd')).length, 0, 'and its text block ends with none');

  /* A reply that came whole, from a program run without partial messages. */
  const whole = run([
    [100, reply('msg_fake_t6', [{ type: 'text', text: 'All at once.' }], 100)],
    [101, reply('msg_fake_t6', [{ type: 'tool_use', id: 'toolu_fake_read', name: 'Read', input: { file_path: '/w/a.txt' } }], 101, { stop: 'tool_use' })],
  ]);
  eq(kinds(whole), ['text', 'toolCall'], 'a text that came whole has no end of its own');

  /* The same replayed from the transcript. */
  const ID = (k) => `00000000-7777-4777-8777-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.347', gitBranch: 'HEAD', ...o })}\n`;
  const kept = (uuid, parent, id, content, s, stop = null) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 5 } }, requestId: `req-${uuid.slice(-3)}` });
  const file = path.join(tmp('text-end-replay'), `${SID}.jsonl`);
  fs.writeFileSync(file, [
    rec({ parentUuid: null, type: 'user', message: { role: 'user', content: 'Write the notes.' }, uuid: ID(1), timestamp: iso(0), permissionMode: 'default', promptSource: 'sdk' }),
    kept(ID(2), ID(1), 'msg_fake_t1', [{ type: 'text', text: 'Here is the plan.\n\nFirst, I write the notes.' }], 25),
    kept(ID(3), ID(2), 'msg_fake_t1', [{ type: 'tool_use', id: 'toolu_fake_write', name: 'Write', input: WRITE }], 60, 'tool_use'),
  ].join(''));
  const replayed = await historyOf(file);
  eq(kinds(replayed), ['text', 'toolCall'], 'replayed, the text is whole and has no end of its own');

  /* The event as the contract lists it. */
  const contract = fs.readFileSync(path.join(root, 'src', 'engines', 'contract.js'), 'utf8');
  const listStart = contract.indexOf(' * @typedef {(\n *   { type: \'turnStart\'');
  const list2 = contract.slice(listStart, contract.indexOf(')} AgentEvent', listStart));
  eq(/\{ type: 'textEnd', replyId\?: string \}/.test(list2), true, 'the AgentEvent list has textEnd');
  eq(/\n \*   textEnd {2,}/.test(contract), true, 'and says what it is');
};
