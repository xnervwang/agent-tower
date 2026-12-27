// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the session list says OpenCode is missing in a window where no OpenCode conversation was started or opened
 * yet (src/host/opencode-wanted.js): once OpenCode is the agent of new conversations, the model setting names one of
 * its models, or an OpenCode conversation was started or opened in a window of this machine before, which a reload or a
 * new window still knows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openCodeWanted, noteOpenCodeWanted, WANTED_KEY } = require('../../src/host/opencode-wanted');

function memo(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, map: m };
}
const config = (values) => ({ get: (k) => values[k] });

test('nothing says OpenCode is wanted: the note stays out', () => {
  assert.equal(openCodeWanted({ config: config({ engine: 'auto', model: '' }), memo: memo() }), false);
  assert.equal(openCodeWanted({ config: config({ engine: 'claude', claudeNewConversationModel: 'sonnet' }), memo: memo() }), false, "another agent's model is not OpenCode's");
});

test('an OpenCode conversation started or opened before, in any window, is kept across a reload', async () => {
  const m = memo();
  await noteOpenCodeWanted(m);
  assert.equal(m.map.get(WANTED_KEY), true);
  assert.equal(openCodeWanted({ config: config({}), memo: m }), true, 'the next window, or this one reloaded, says it is missing');
});

test('the settings say it is wanted', () => {
  assert.equal(openCodeWanted({ config: config({ engine: 'opencode' }), memo: memo() }), true, 'OpenCode is the agent of new conversations');
  assert.equal(openCodeWanted({ config: config({ openCodeNewConversationModel: 'amazon-bedrock/us.xai.grok-4.7' }), memo: memo() }), true, 'a model is set for new OpenCode conversations');
});

test('the chat host notes the missing OpenCode by it', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.ok(index.includes('missingNoted: () => openCodeUsed || wantedOpenCode(),'), 'the session list asks it');
  assert.ok(/if \(!openCodeUsed\) \{ openCodeUsed = true; noteOpenCodeWanted\(context\.globalState\)/.test(index), 'a conversation of OpenCode started or opened is kept for the next windows');
});
