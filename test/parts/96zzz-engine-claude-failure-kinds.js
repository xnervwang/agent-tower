// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The kind of error a Claude Code turn that fails in a model call ends with, live and in a replay, by what the program
 * says of the call in the reply it makes up for it: its `error` (rate_limit, model_not_found, authentication_failed,
 * unknown), its HTTP status and its words. Claude Code's panel draws a stop at a limit that the program words itself
 * ("You've hit your 5-hour limit"), not as an API error, apart from an error, with a dot in the warning colour and no
 * way on under it; it offers Switch model under a model the program says is not there. The words and fields are those
 * Claude Code 2.1.358 gave against a stand-in Bedrock runtime and Anthropic API; ids are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const P = require(path.join(root, 'chat', 'media', 'chat.js'));
  const T0 = Date.parse('2026-12-15T09:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  let n = 0;

  const ONDEMAND = 'Invocation of model ID anthropic.claude-sonnet-4-20250514-v1:0 with on-demand throughput isn\u2019t supported. Retry your request with the ID or ARN of an inference profile that contains this model.';
  /* Each failure: what it is, the program's words, its `error`, its HTTP status, and the kind of error, whether it is a
     limit's row and the way on the page offers under it. */
  const FAILURES = [
    ['a plan\'s 5-hour limit', 'You\'ve hit your 5-hour limit \u00b7 resets 10:46pm (UTC)', 'rate_limit', 429, 'usageLimit', true, []],
    ['a rate limit', 'API Error: Request rejected (429) \u00b7 Rate limit reached', 'rate_limit', 429, 'throttled', false, []],
    ['Bedrock\'s daily token quota', 'API Error: Request rejected (429) \u00b7 Too many tokens per day, please wait before trying again.', 'rate_limit', 429, 'throttled', false, []],
    ['a base model ID Bedrock serves only through an inference profile', `API Error (anthropic.claude-sonnet-4-20250514-v1:0): 400 ${ONDEMAND}`, 'model_not_found', 400, 'modelNotEnabled', false, ['model']],
    ['a model the program could not reach', 'There\'s an issue with the selected model (anthropic.claude-sonnet-4-20250514-v1:0). It may not exist or you may not have access to it. Run --model to pick a different model.',
      'model_not_found', 404, 'modelNotEnabled', false, ['model']],
    ['Bedrock throttling a stream, with no status', 'API Error: Too many tokens, please wait before trying again.', 'unknown', null, 'throttled', false, []],
    ['a model not open to the account', 'AWS authentication failed \u00b7 enable this model for your account and region in the Amazon Bedrock console, or run --model to pick another model \u00b7 API Error: 403 You don\'t have access to the model with the specified model ID.',
      'authentication_failed', 403, 'auth', false, []],
  ];

  const mapped = (msgs) => {
    const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('turn-1');
    return [{ type: 'turnStart', turnId: 'turn-1', at: T0 }, { type: 'userMessage', text: 'Say OK.', at: T0 }, ...msgs.flatMap((x) => m.feed(x))];
  };
  const endOf = (evs) => evs.filter((e) => e.type === 'turnEnd').pop();
  const noticeOf = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items.find((it) => it.kind === 'notice' && it.turnError === true);
  const marked = (words, error, status) => ({ type: 'assistant', message: { id: `fa-${++n}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence',
    stop_sequence: '', type: 'message', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: words }] },
  parent_tool_use_id: null, session_id: SID, uuid: `fu-${n}`, timestamp: iso(1), error, is_api_error_message: true, ...(status ? { api_error_status: status } : {}) });
  const failedResult = (words, status) => ({ type: 'result', subtype: 'success', is_error: true, stop_reason: 'stop_sequence', terminal_reason: 'api_error', num_turns: 1,
    total_cost_usd: 0, ...(status ? { api_error_status: status } : {}), result: words, usage: { input_tokens: 0, output_tokens: 0 }, modelUsage: {}, session_id: SID, uuid: `rs-${++n}` });

  const ID = (k) => `00000000-6666-4666-8666-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.358', gitBranch: 'HEAD', ...o })}\n`;
  const typed = (uuid, text, s) => rec({ parentUuid: null, type: 'user', message: { role: 'user', content: text }, uuid, timestamp: iso(s), permissionMode: 'default', promptSource: 'sdk' });
  const keptFailure = (uuid, parent, words, s, more) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { id: `fa-${uuid.slice(-3)}`, container: null, model: '<synthetic>', role: 'assistant', stop_reason: 'stop_sequence', stop_sequence: '', type: 'message',
      usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: words }] }, ...more });
  const transcript = (name, lines) => { const f = path.join(tmp(name), `${SID}.jsonl`); fs.writeFileSync(f, lines.join('')); return f; };

  let k = 0;
  for (const [what, words, error, status, kind, limit, ways] of FAILURES) {
    const live = mapped([marked(words, error, status), failedResult(words, status)]);
    eq(endOf(live).error.kind, kind, `${what}: live, an error of kind ${kind}`);
    const row = noticeOf(live);
    eq([row.limit === true, P.errorWays(row)], [limit, ways], `${what}: ${limit ? 'a limit\'s row' : 'an error\'s row'}, with ${ways.length ? ways.join(', ') : 'no way on'} under it`);
    const kept = { isApiErrorMessage: true, error, ...(status ? { apiErrorStatus: status } : {}) };
    k += 2;
    const replayed = await historyOf(transcript(`failure-kind-${k}`, [typed(ID(k - 1), 'Say OK.', 0), keptFailure(ID(k), ID(k - 1), words, 1, kept)]));
    eq(endOf(replayed).error.kind, kind, `${what}: replayed, the same kind`);
  }
};
