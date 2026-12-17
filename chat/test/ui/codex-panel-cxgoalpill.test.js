// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill on a Codex conversation's page ("goal paused", "goal blocked"): on a line of its own under the
 * row of buttons, at its right end, as Codex Plus puts it on the line it adds under Codex's composer footer, so that the
 * row keeps the room it has without it (media/codex-chrome.css); and its dot grey for a goal alone, as Codex Plus's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');

/* The declarations of the rule whose selector is exactly `sel`, as one string, or null. */
function ruleOf(css, sel) {
  const at = css.indexOf(`${sel} {`);
  if (at < 0) return null;
  const open = css.indexOf('{', at), close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}
const decl = (body, prop) => {
  const m = body && new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
};

test('a shown pill leaves the row of buttons for a line under it, at its right end', () => {
  const pill = ruleOf(CSS, 'body.cx-chrome #tools > #background:not([hidden]):not(.solo)');
  assert.ok(pill, 'a rule places the shown pill');
  assert.equal(decl(pill, 'position'), 'absolute', 'out of the row, which keeps the room it has without it');
  assert.equal(decl(pill, 'right'), '5px', 'at the right end, under the send button');
  assert.equal(decl(pill, 'bottom'), '5px', 'on the line under the buttons');
  const row = ruleOf(CSS, 'body.cx-chrome #tools:has(> #background:not([hidden]):not(.solo))');
  assert.ok(row, 'the row makes room for that line');
  assert.equal(decl(row, 'position'), 'relative');
  assert.ok(parseFloat(decl(row, 'padding-bottom')) >= 5 + 18 + 2, 'a line as high as the pill (18px) under the buttons');
});

test('the map that holds only a goal, blocked or paused, dots its pill grey, as Codex Plus does', () => {
  for (const status of ['blocked', 'paused', 'active']) {
    const map = { type: 'agentMap', shown: true, me: { title: 't', dot: 'stopped' }, goal: { status }, background: [], detached: [], runs: [], subagents: [], wakeups: [] };
    assert.equal(C.mapDot(map, 0, 0, 'Codex'), 'idle', status);
  }
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'blocked' } }, 'Codex'), 'goal blocked');
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'paused' } }, 'Codex'), 'goal paused');
});
