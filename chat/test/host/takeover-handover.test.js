// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When another window takes a conversation over, this window tells the conversation it is handed over before it closes
 * it (Claude Code's handOver(), so that the background work that ends with its program is told to the window taking
 * it over); a conversation without handOver() is closed as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test('a takeover hands the conversation over before closing it', () => {
  const at = INDEX.indexOf('locks.onTakeover((id) => {');
  assert.ok(at > 0);
  const body = INDEX.slice(at, INDEX.indexOf('\n  });', at));
  const hand = body.indexOf("if (conv && typeof conv.handOver === 'function') { try { conv.handOver(); }");
  assert.ok(hand > 0, 'handOver() is called where the conversation has it');
  assert.ok(hand < body.indexOf('manager.close(id);'), 'before the conversation is closed');
});
