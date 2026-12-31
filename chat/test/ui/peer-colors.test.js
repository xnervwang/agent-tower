// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the round marks beside senders from other conversations (chat.js slotOf, markSender; chat.css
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
const chatText = require('./page-text');

const PAGE = chatText.script();
const CSS = chatText.style();

/* The palette in its order, as chat.css gives it. */
const palette = () => Array.from({ length: P.PEER_SLOTS }, (_, i) => (new RegExp(`\\[data-peer-slot="${i}"\\] \\{ --peer-bar: (#[0-9a-f]{6}); \\}`).exec(CSS) || [])[1]);
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

test('the palette has a colour for each slot; each is dark enough for a white letter, and none is the supervisor purple', () => {
  const p = palette();
  assert.equal(p.length, 8);
  assert.ok(p.every(Boolean), p.join());
  assert.equal(new Set(p).size, p.length, 'each slot its own colour');
  for (const c of p) assert.ok((1.05) / (lum(c) + 0.05) >= 4.5, `${c} against white`);
  assert.match(CSS, /#log \.msg\.user\.peer\[data-peer-slot\] > \.peer-mark \{\s*color: #fff;/);
  assert.ok(!p.some((c) => ['#7c3aed', '#c084fc'].includes(c)), "not the supervisor's purple");
});

test('a sender is identified by its conversation, or, without one, by its kind and name', () => {
  assert.equal(P.peerKey({ sourceId: 'claude-code', sessionId: 'ABC' }), 'claude-code:abc');
  assert.equal(P.peerKey({ kind: 'subagent', title: ' Check  path ' }), 'subagent:check path');
  assert.equal(P.peerKey({ title: 'Docs' }), 'peer:docs');
});

test('senders keep the order the panel gives; the page puts a new one last and tells the panel; a supervisor gets no place in it', () => {
  assert.match(PAGE, /if \(sup\) delete node\.dataset\.peerSlot; else node\.dataset\.peerSlot = String\(slotOf\(s\)\);/);
  assert.match(PAGE, /let i = peerOrder\.indexOf\(key\);\n\s*if \(i < 0\) \{\n\s*peerOrder\.push\(key\);\n\s*i = peerOrder\.length - 1;\n\s*api\.postMessage\(\{ type: 'peerOrder', keys: \[key\] \}\);\n\s*\}\n\s*return i % P\.PEER_SLOTS;/);
  assert.match(PAGE, /const next = \[\.\.\.kept, \.\.\.\(peerFor === conv \? peerOrder\.filter\(\(k\) => !kept\.includes\(k\)\) : \[\]\)\];/, "the panel's order first, then the senders drawn on this page that the panel does not have yet");
  assert.match(PAGE, /if \(changed\) paintSenders\(\);/);
  assert.ok(!VS.KEYS.includes('peerOrder'), 'not kept with the tab: the machine keeps it');
});

const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test('the panel sends the page the order before it draws the conversation, and adds the senders the page reports', () => {
  /* The view goes as a reset, or as an update to a page taken over that shows its first rows (standby-adopt-rows.test.js). */
  assert.match(PANEL, /sendReset\(shift = 0, \{ drop = 0, moves = null, inPlace = false, asked = 0 \} = \{\}\) \{\n\s*this\.posted = this\.state;\n\s*this\.mapKey = '';\n(?:\s*\/\*[^*]*\*\/\n)?(?:\s*this\.linksFor = this\.ownConversationId\(\);\n)?\s*this\.postMap\(\);\n\s*this\.postPeerOrder\(\);\n\s*this\.postConversations\(\);\n\s*if \(inPlace\) this\.post\(\{ type: 'update', [^\n]*\n\s*else this\.post\(\{ type: 'reset'/);
  assert.match(PANEL, /case 'peerOrder':\n\s*if \(this\.peerOrder && this\.conversation && Array\.isArray\(msg\.keys\)\) \{/);
  assert.match(PANEL, /keys = this\.peerOrder\.add\(this\.conversation\.id, msg\.keys\.slice\(0, 20\)\);/);
  assert.match(INDEX, /const peerOrder = memo \? require\('\.\/src\/host\/peer-order'\)\.createPeerOrder\(\{ memo \}\) : null;/, "one for the whole machine, in the extension's global state");
  assert.match(INDEX, /commandsStore,\n\s*peerOrder,/);
});
