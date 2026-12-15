// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A plan the user kept planning on brings a Claude Code conversation back to plan mode (permissionSettled `backToPlan`),
 * which the page tells a screen reader as the Claude Code panel does: "Back in plan mode". A plan request without a plan
 * says "No plan found", as the panel's plan card does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('the request the plan was kept planning on remembers that it went back to plan mode', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 10 },
    { type: 'permission', requestId: 'p1', request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: '1. Do it' } },
    { type: 'permissionSettled', requestId: 'p1', decision: 'deny', backToPlan: true }], vm.initialState(), 10);
  const item = s.items.find((i) => i.kind === 'permission');
  assert.deepEqual([item.decision, item.backToPlan], ['deny', true]);
});

test('the page says it once, to a screen reader, for a request it showed open', () => {
  assert.match(PAGE, /if \(!decided\) entry\.askedOpen = true;\n\s*else if \(item\.backToPlan === true && entry\.askedOpen && !entry\.saidBack\) \{ entry\.saidBack = true; sayToReader\('Back in plan mode'\); \}/);
  assert.match(PAGE, /liveSay\.setAttribute\('aria-live', 'polite'\);/);
  assert.match(CSS, /\.live-say \{/);
});

test('a plan request without a plan says No plan found', () => {
  assert.equal(P.requestLines({ plan: '', summary: 'Exit plan mode?' }, false).desc, 'No plan found');
  assert.equal(P.requestLines({ plan: '1. Do it', summary: 'Accept this plan?' }, false).desc, 'Select text in the plan to add comments');
});
