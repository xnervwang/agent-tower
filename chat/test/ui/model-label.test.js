// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model button names a Claude model the model list has no name for by its family and version, as the Claude Code
 * panel does (chat.js modelLabel); any other model by its id without the agent's prefix.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('a Claude model by its family and version', () => {
  assert.deepEqual(['claude/global.anthropic.claude-opus-5-5', 'global.anthropic.claude-opus-5-5[1m]', 'claude-sonnet-5-5', 'us.anthropic.claude-haiku-5-5-20261001-v1:0',
    'claude-3-5-sonnet-20241022', 'anthropic.claude-opus-5-20261101-v1:0', 'claude-fable-5-2'].map(P.modelLabel),
  ['Opus 5.5', 'Opus 5.5', 'Sonnet 5.5', 'Haiku 5.5', 'Sonnet 3.5', 'Opus 5', 'Fable 5.2']);
});

test('any other model by its id without the agent\'s prefix', () => {
  assert.deepEqual(['codex/gpt-5.5', 'sonnet', 'claude/default', ''].map(P.modelLabel), ['gpt-5.5', 'sonnet', 'default', '']);
  assert.match(PAGE, /\(known && listedName\(known\)\) \|\| \(AGENT === 'OpenCode' \? current : P\.modelLabel\(current\)\)/, 'OpenCode\'s ids stay as they are');
});
