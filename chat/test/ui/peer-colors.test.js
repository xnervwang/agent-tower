// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the round marks of other conversations' senders (chat.js slotOf, markSender; chat.css
 * [data-peer-slot]): a fixed palette taken in turn by each sender in the order it first speaks in the conversation, kept
 * with the conversation (media/view-state.js peerOrder), a supervisor's purple apart, every colour dark enough for the
 * mark's white letter.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const VS = require('../../media/view-state.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

/* The palette in its order, as chat.css gives it. */
const palette = () => Array.from({ length: P.PEER_SLOTS }, (_, i) => (new RegExp(`\\[data-peer-slot="${i}"\\] \\{ --peer-bar: (#[0-9a-f]{6}); \\}`).exec(CSS) || [])[1]);
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

test('the palette has a colour for each slot, each dark enough for the white letter on it, none of them the supervisor purple', () => {
  const p = palette();
  assert.equal(p.length, 8);
  assert.ok(p.every(Boolean), p.join());
  assert.equal(new Set(p).size, p.length, 'each slot its own colour');
  for (const c of p) assert.ok((1.05) / (lum(c) + 0.05) >= 4.5, `${c} against white`);
  assert.match(CSS, /#log \.msg\.user\.peer\[data-peer-slot\] > \.peer-mark \{\s*color: #fff;/);
  assert.ok(!p.some((c) => ['#7c3aed', '#c084fc'].includes(c)), "not the supervisor's purple");
});

test('a sender is told apart by its conversation, else by what it is and its name', () => {
  assert.equal(P.peerKey({ sourceId: 'claude-code', sessionId: 'ABC' }), 'claude-code:abc');
  assert.equal(P.peerKey({ kind: 'subagent', title: ' Check  path ' }), 'subagent:check path');
  assert.equal(P.peerKey({ title: 'Docs' }), 'peer:docs');
});

test('the page gives each new sender the next slot and keeps the order with the conversation; a supervisor has none', () => {
  assert.match(PAGE, /if \(sup\) delete node\.dataset\.peerSlot; else node\.dataset\.peerSlot = String\(slotOf\(s\)\);/);
  assert.match(PAGE, /let i = peerOrder\.indexOf\(key\);\n\s*if \(i < 0\) \{\n\s*peerOrder\.push\(key\);\n\s*i = peerOrder\.length - 1;\n\s*if \(peerOrder\.length <= 200\) keep\(\{ peerOrder: peerOrder\.slice\(\) \}\);\n\s*\}\n\s*return i % P\.PEER_SLOTS;/);
  assert.ok(VS.KEYS.includes('peerOrder'));
  const st = VS.put({}, 'c1', { peerOrder: ['claude-code:a', 'claude-code:b'] }, 'Claude Code');
  assert.deepEqual(VS.own(st, 'c1', 'Claude Code').peerOrder, ['claude-code:a', 'claude-code:b'], 'kept under its conversation');
  assert.deepEqual(VS.own(st, 'c2', 'Claude Code'), {});
});
