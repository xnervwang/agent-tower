// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* lib/corpus-history.js: the first message the step types into the search field, read from a Codex rollout and a Claude
   Code transcript as the corpus writes them, and the corpus's list of conversations. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { firstMessage, conversationsOf } = require('./lib/corpus-history');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-history-test-'));
const lines = (...o) => o.map((x) => JSON.stringify(x)).join('\n') + '\n';

test('the first message is the rollout\'s first user_message and the transcript\'s first typed prompt', () => {
  const d = dir();
  const rollout = path.join(d, 'r.jsonl'), transcript = path.join(d, 't.jsonl');
  fs.writeFileSync(rollout, lines({ type: 'session_meta', payload: { id: 'x' } },
    { type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'rules' }] } },
    { type: 'event_msg', payload: { type: 'user_message', message: 'Already match between field stage' } },
    { type: 'event_msg', payload: { type: 'user_message', message: 'later' } }));
  fs.writeFileSync(transcript, lines({ type: 'user', isMeta: true, message: { role: 'user', content: 'caveat' } },
    { type: 'user', isSidechain: true, message: { role: 'user', content: 'a sub-agent\'s' } },
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'x' }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Make instead inner submit' }] } }));
  assert.strictEqual(firstMessage(rollout, 'codex'), 'Already match between field stage');
  assert.strictEqual(firstMessage(transcript, 'claude'), 'Make instead inner submit');
  assert.strictEqual(firstMessage(path.join(d, 'none.jsonl'), 'codex'), '');
  fs.writeFileSync(path.join(d, 'conversations.jsonl'), lines({ key: 'a', agent: 'codex' }, { key: 'b', agent: 'claude' }));
  assert.deepStrictEqual(conversationsOf(d).map((c) => c.key), ['a', 'b']);
  assert.deepStrictEqual(conversationsOf(path.join(d, 'nowhere')), []);
});
