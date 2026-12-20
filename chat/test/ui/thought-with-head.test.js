// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that run the page's own code (media/chat.js streaming, paintThought, paintThinking, thoughtWithHead) for a
 * thinking row that comes in the same update as its turn's start. The page's 'update' draws an update's rows before it
 * takes the update's head, so such a row is drawn while the head before it still says the conversation is idle; the
 * head is then applied as applyHead does. On every agent's page the row says Thinking… while the model thinks and how
 * long it thought once the next row comes, as the Claude Code panel's new look writes a thought; on a Claude Code or
 * OpenCode page a thought the turn before ended on keeps its words when the next turn starts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const PAGE = chatText.script();

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + 1);
  assert.ok(a > 0 && b > a, `the test finds the page's code from ${from.trim()}`);
  return PAGE.slice(a, b);
}

/* A page of `agent` whose conversation is idle. post(items, head) is the page's 'update' as far as thinking rows go:
   each item becomes the last row and is drawn (a thinking row with paintThought), the rows still thinking drawn again
   with the item's time, then the head applied with applyHead. */
function page(agent) {
  const code = [/\n {2}let headComing = null;\n[^]*?\n {2}const streaming = [^\n]*\n/.exec(PAGE)[0],
    slice('\n  const thinking = new Set();', '\n  /* Entries whose last, still open code block was drawn plain')].join('\n');
  const ordered = [];
  let now = 0;
  const put = (node, text) => { node.textContent = text; };
  const rows = new Function('ordered', 'resetting', 'hostNow', 'put', 'P', 'AGENT', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\nlet head = { status: 'idle' };
${code}
return { paintThought, paintThinking, thoughtWithHead, thinking, take: (h) => { head = h; } };`)(ordered, false, () => now, put, P, agent);
  /* A Codex page opens and folds a thinking row (liveThought): a details element as far as that goes. */
  const details = () => ({ tagName: 'DETAILS', open: false, addEventListener: () => {} });
  const post = (items, head, at) => {
    now = at;
    for (const item of items) {
      const entry = { item, label: { textContent: 'Thinking' }, el: details() };
      ordered.push(entry);
      if (item.kind === 'reasoning') rows.paintThought(entry);
      if (rows.thinking.size) rows.paintThinking(item.at);
    }
    if (head) {
      rows.take(head);
      if (rows.thinking.size) rows.paintThinking(now);
      rows.thoughtWithHead(head);
    }
    return ordered[ordered.length - 1];
  };
  const label = (id) => ordered.find((e) => e.item.id === id).label.textContent;
  return { post, label, thinking: rows.thinking, ordered };
}

const T = 1_700_000_000_000;

test('the page takes an update\'s head after its rows, and draws its thinking row again with that head', () => {
  assert.match(PAGE, /for \(const item of m\.items \|\| \[\]\) upsert\(item\);[^]*?if \(m\.head\) applyHead\(m\.head\);/, "an update's rows come first");
  assert.match(PAGE, /if \(h\.status === 'idle'\) turnEnded\(\);\n\s*if \(thinking\.size\) paintThinking\(hostNow\(\)\);\n\s*thoughtWithHead\(h\);/,
    'applyHead draws the rows still thinking, then the one that came with the turn\'s start');
});

for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page, a thinking row that comes with its turn's start says Thinking… while the model thinks, then how long it thought`, () => {
    const p = page(agent);
    const think = { id: 'r1', kind: 'reasoning', turn: 't1', at: T, text: 'Weighing the totals' };
    const row = p.post([think], { status: 'working', turnStartedAt: T }, T + 5);
    assert.equal(p.label('r1'), 'Thinking…', 'drawn again with the head that says the turn runs');
    assert.ok(p.thinking.has(row), 'and kept among the rows still thinking');
    if (agent === 'Codex') assert.equal(row.el.open, true, "a Codex page's row is open while the model thinks");
    p.post([{ id: 'x1', kind: 'text', turn: 't1', at: T + 4200, text: 'Done.' }], null, T + 4200);
    assert.equal(p.label('r1'), 'Thought for 4s', 'the next row of its turn ends it, and the thinking time is counted from its start');
  });
}

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page, the last thought of a turn keeps its "Thought for" label when the next turn starts before it has any row`, () => {
    const p = page(agent);
    p.post([{ id: 'r0', kind: 'reasoning', turn: 't0', at: T, text: 'Last thought' }], { status: 'working', turnStartedAt: T - 100 }, T);
    assert.equal(p.label('r0'), 'Thinking…');
    p.post([], { status: 'idle', turnStartedAt: null }, T + 2000);
    assert.equal(p.label('r0'), 'Thought for 2s', 'the turn ends with it');
    p.post([], { status: 'working', turnStartedAt: T + 9000 }, T + 9000);
    assert.equal(p.label('r0'), 'Thought for 2s', 'not drawn as the thinking of the turn that starts');
    assert.equal(p.thinking.size, 0);
  });
}
