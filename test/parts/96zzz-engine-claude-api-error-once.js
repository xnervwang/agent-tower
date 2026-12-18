// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code turn that ends in an API error shows the error's words once, as Claude Code's panel shows them, while
 * the turn runs and replayed, for each kind of failure the program reports: a call that timed out, a rate limit, a
 * prompt too long, a key that was refused and an overloaded provider. The program reports such a failure as a reply it
 * writes itself and marks (is_api_error_message, the <synthetic> model and `error`), then a result that is an
 * error with the same words (src/engines/claude/mapper.js failedCall()); the page draws them as the turn's failed row.
 * An unmarked reply that says exactly what the turn's error says, as the last row of a turn that ends in that
 * error, is the same words again: the page draws the failed row alone (chat/src/ui/view-model.js endTurn), and leaves
 * the reply out of the words Try again sends (chat.js againWords) and out of Copy as Markdown. Other replies stay.
 * Messages and records are shaped like those of Claude Code 2.1.352 against an API that fails; ids are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b9a';

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const P = require(path.join(root, 'chat', 'media', 'chat.js'));
  const T0 = Date.parse('2026-12-15T09:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  let n = 0;

  /* Each failure: what it is, the program's words for it, its `error` and its HTTP status. */
  const FAILURES = [
    ['a call that timed out', 'Request timed out. If the API is slow to answer, or a proxy or gateway holds responses, set API_TIMEOUT_MS above 60000.', 'server_error', null],
    ['a rate limit', 'API Error: Request rejected (429) \u00b7 Number of request tokens has exceeded your per-minute rate limit', 'rate_limit', 429],
    ['a prompt too long', 'Prompt is too long \u00b7 the request is ~250123 tokens (limit 200000). Run /compact, or start a new conversation.', 'invalid_request', 400],
    ['a refused key', 'Invalid API key \u00b7 Fix external API key', 'authentication_failed', 401],
    ['an overloaded provider', 'API Error: 529 Overloaded. This is a server-side issue, usually temporary \u2014 try again in a moment.', 'server_error', 529],
  ];

  const mapped = (msgs) => {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return [{ type: 'turnStart', turnId: 'turn-1', at: T0 }, { type: 'userMessage', text: 'Say hello.', at: T0 }, ...msgs.flatMap((x) => m.feed(x))];
  };
  const pageOf = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;
  /* The rows of `items` the page shows with `words` in them: 'reply', or 'failed' for the row of the error a turn ended
     with. */
  const rows = (items, words) => items.filter((it) => it.hidden !== true && it.quiet !== true && typeof it.text === 'string' && it.text.includes(words))
    .map((it) => (it.kind === 'notice' && it.turnError === true ? 'failed' : it.kind === 'text' ? 'reply' : it.kind));

  /* The program's stream-json messages. */
  const requesting = () => ({ type: 'system', subtype: 'status', status: 'requesting', session_id: SID, uuid: `st-${++n}` });
  const marked = (words, error, status) => ({ type: 'assistant', message: { id: `fa-${++n}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence',
    stop_sequence: '', type: 'message', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: words }] },
  parent_tool_use_id: null, session_id: SID, uuid: `fu-${n}`, timestamp: iso(1), error, is_api_error_message: true, ...(status ? { api_error_status: status } : {}) });
  const stream = (id, event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: id });
  /* A reply of the model, streamed and then sent whole: one the program does not mark as a failure. */
  const said = (words, s = 1) => {
    const id = `msg_fake_${++n}`;
    const whole = { type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [{ type: 'text', text: words }] },
      parent_tool_use_id: null, session_id: SID, uuid: `as-${n}`, timestamp: iso(s) };
    return [stream(id, { type: 'message_start', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 5 } } }),
      stream(id, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
      stream(id, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words.slice(0, 12) } }),
      stream(id, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words.slice(12) } }),
      whole, stream(id, { type: 'content_block_stop', index: 0 }),
      stream(id, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }), stream(id, { type: 'message_stop' })];
  };
  const calls = (s) => {
    const id = `msg_fake_${++n}`;
    return { type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: `toolu_fake_${n}`, name: 'Read', input: { file_path: '/w/a.txt' } }] },
      parent_tool_use_id: null, session_id: SID, uuid: `as-${n}`, timestamp: iso(s) };
  };
  const failedResult = (words, status) => ({ type: 'result', subtype: 'success', is_error: true, stop_reason: 'stop_sequence', terminal_reason: words.startsWith('Prompt is too long') ? 'prompt_too_long' : 'api_error',
    num_turns: 1, total_cost_usd: 0, api_error_status: status, result: words, usage: { input_tokens: 0, output_tokens: 0 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}` });
  const goodResult = (words) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, total_cost_usd: 0.01,
    result: words, usage: { input_tokens: 2, output_tokens: 9 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}` });

  /* A transcript's records. */
  const ID = (k) => `00000000-7777-4777-8777-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.352', gitBranch: 'HEAD', ...o })}\n`;
  const typed = (uuid, parent, text, s) => rec({ parentUuid: parent, type: 'user', message: { role: 'user', content: text }, uuid, timestamp: iso(s), permissionMode: 'default', promptSource: 'sdk' });
  const keptFailure = (uuid, parent, words, s, more) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { id: `fa-${uuid.slice(-3)}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence', stop_sequence: '', type: 'message',
      usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: words }] }, ...more });
  const transcript = (name, lines) => { const f = path.join(tmp(name), `${SID}.jsonl`); fs.writeFileSync(f, lines.join('')); return f; };

  for (const [what, words, error, status] of FAILURES) {
    /* As the program gives it while the turn runs. */
    const live = pageOf(mapped([requesting(), marked(words, error, status), failedResult(words, status)]));
    eq(rows(live, words), ['failed'], `${what}: the failure the program marks shows its words once, in the turn's failed row`);

    /* A reply the program does not mark, then the turn's error with the same words. */
    const plain = pageOf(mapped([requesting(), ...said(words), failedResult(words, status)]));
    eq(rows(plain, words), ['failed'], `${what}: an unmarked reply with the same words as the turn's error shows once, in the failed row`);
    eq(P.againWords(plain), P.againWords(live), `${what}: Try again under that row sends the same words as under the marked failure`);
    eq(P.conversationMarkdown(plain, 'Claude Code').includes(words), false, `${what}: Copy as Markdown leaves those words out, as it does a marked failure's`);

    /* Replayed, from the record the program keeps of the failed call. */
    const kept = { isApiErrorMessage: true, error, ...(status ? { apiErrorStatus: status } : {}) };
    const replayed = pageOf(await historyOf(transcript(`api-once-${error}-${status}`, [typed(ID(1), null, 'Say hello.', 0), keptFailure(ID(2), ID(1), words, 1, kept)])));
    eq(rows(replayed, words), ['failed'], `${what}: replayed, the failed call shows its words once, in the turn's failed row`);
  }

  /* What stays. */
  const [, WORDS, , STATUS] = FAILURES[4];
  const OTHER = 'I will look at the build first.';
  const before = pageOf(mapped([requesting(), ...said(OTHER), failedResult(WORDS, STATUS)]));
  eq([rows(before, OTHER), rows(before, WORDS)], [['reply'], ['failed']], 'a reply with other words before the turn\'s error stays, and the error is its failed row');
  const notLast = pageOf(mapped([requesting(), ...said(WORDS), calls(2), failedResult(WORDS, STATUS)]));
  eq(rows(notLast, WORDS), ['reply', 'failed'], 'a reply with the error\'s words that the turn went on after, with a call, stays: it is not the turn\'s last row');
  const fine = pageOf(mapped([requesting(), ...said(WORDS), goodResult(WORDS)]));
  eq(rows(fine, WORDS), ['reply'], 'a reply with those words in a turn that does not end in an error stays a reply');
  const oldReplay = pageOf(await historyOf(transcript('api-once-unmarked', [typed(ID(11), null, 'Say hello.', 0),
    keptFailure(ID(12), ID(11), WORDS, 1, {})])));
  eq(rows(oldReplay, WORDS), ['reply'], 'replayed, a reply of the program\'s own making that is not marked as a failure shows once, as a reply');
};
