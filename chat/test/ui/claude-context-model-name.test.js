// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model the Context usage dialog names over its count, as Claude Code's panel names the model of its account: a
 * Claude model by its family and version read from the account's id, "Opus 5.5" for claude-opus-5-5, whatever the page's
 * head is on (the Default, an alias); an id that names no such model by the head's name when the head is on it, else
 * by the row of the page's model list that names it, else as the account gives it (media/context-usage.js usageView).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../../media/context-usage.js');

const ARN = 'arn:aws:bedrock:us-west-2:000000000000:application-inference-profile/a1b2c3d4e5f6';
const head = (model, account) => ({ model, contextUsed: 19900, contextWindow: 400000,
  contextDetail: { used: 19900, window: 400000, autoCompactAt: 367000, categories: [{ label: 'Messages', tokens: 19900 }], ...(account ? { model: account } : {}) } });
const DEFAULT = { id: 'claude/default', name: 'Default (recommended)', resolvedModel: 'claude-opus-5-5' };
const named = (h, o) => { const v = U.usageView(h, o); return [v.model, v.modelId]; };

test('the Default the page is on is named by the model the account names, its id as the title', () => {
  assert.deepEqual(named(head(DEFAULT, 'claude-opus-5-5')), ['Opus 5.5', 'claude-opus-5-5']);
  assert.deepEqual(named(head({ id: 'claude/default', name: 'claude/default' }, 'claude-opus-5-5')), ['Opus 5.5', 'claude-opus-5-5'], 'also where the list has no name for it');
});

test('a Bedrock id, one with a date, a fast one and one with the 1M mark are named as the panel names them', () => {
  assert.deepEqual(named(head(DEFAULT, 'global.anthropic.claude-opus-5-5')), ['Opus 5.5', 'global.anthropic.claude-opus-5-5']);
  assert.equal(named(head(DEFAULT, 'us.anthropic.claude-sonnet-4-5-20250929-v1:0'))[0], 'Sonnet 4.5');
  assert.equal(named(head(DEFAULT, 'claude-opus-5-5-fast'))[0], 'Opus 5.5 Fast');
  assert.equal(named(head(DEFAULT, 'claude-opus-5-5[1m]'))[0], 'Opus 5.5 (1M)');
  assert.deepEqual(named(head({ id: 'claude/sonnet', name: 'Sonnet' }, 'claude-sonnet-5')), ['Sonnet 5', 'claude-sonnet-5'], 'an alias the page is on gives way to the model it runs');
});

test('an id that names no Claude model is named by the head, else by the list, else as the account gives it', () => {
  const list = [DEFAULT, { id: `claude/${ARN}`, name: 'Team profile' }];
  assert.deepEqual(named(head({ id: `claude/${ARN}`, name: 'Team profile' }, ARN)), ['Team profile', ARN], 'the head on that model');
  assert.deepEqual(named(head(DEFAULT, ARN), { models: list }), ['Team profile', ARN], 'the row of the list that names it');
  assert.deepEqual(named(head(DEFAULT, ARN), { models: [DEFAULT] }), [ARN, ''], 'no row names it');
  assert.deepEqual(named(head(DEFAULT, ARN)), [ARN, ''], 'no list given');
});

test('without an account the head names the model as before', () => {
  assert.deepEqual(named(head({ id: 'bedrock/model-x', name: 'Model X' })), ['Model X', '']);
  assert.deepEqual(named(head({ id: 'claude/claude-opus-5-5', name: 'Opus 5.5 (1M context)' })), ['Opus 5.5', '']);
});

test('the page gives the dialog its model list', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
  const at = src.indexOf("const usage = AGENT !== 'Codex' && CU ? CU.create({");
  assert.ok(at > 0, 'the page makes the dialog');
  assert.match(src.slice(at, src.indexOf('}) : null;', at)), /near: \(p\) => inFolder\(p\), models: \(\) => models\.list,/);
  const own = fs.readFileSync(path.join(__dirname, '../../media/context-usage.js'), 'utf8');
  assert.match(own, /models: typeof deps\.models === 'function' \? deps\.models\(\) : \[\]/);
});
