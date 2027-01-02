// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill on a Codex conversation's page ("goal paused", "goal stalled"). In the narrow box, where the
 * model's name has a line of its own over the buttons, the pill sits at the right end of a further line above the
 * model's, so that the buttons keep their room and their line stays at the box's foot as the pill comes and goes. In
 * a wider box it ends the row's left part, right before its spacer, when the row has room for it; otherwise it goes on
 * the line under the row, right after the context ring there. Either way, neither the parts before it in the row nor
 * the ring moves aside as it comes and goes (media/codex-chrome.js, media/codex-chrome.css,
 * codex-panel-cx101bar.test.js). The pill's dot is grey when the map holds only a goal, as on the official panel.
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

test('in the narrow box a shown pill leaves the buttons\' line for a line over the model\'s line, at its right end; on the line under a wider row, it goes with the ring', () => {
  const head = '\n@container composer (max-width: 400px) {\n';
  const at = CSS.indexOf(head, CSS.indexOf('/* The agent map\'s pill'));
  assert.ok(at >= 0, 'the narrow box\'s rules for the pill');
  const narrow = CSS.slice(at, CSS.indexOf('\n}\n', at));
  const pill = ruleOf(narrow, 'body.cx-chrome #tools > #background:not([hidden]):not(.solo)');
  assert.ok(pill, 'a rule places the shown pill');
  assert.equal(decl(pill, 'position'), 'absolute', 'out of the row, which keeps the room it has without it');
  assert.equal(decl(pill, 'right'), '5px', 'at the right end, over the send button');
  assert.equal(decl(pill, 'top'), '2px', 'on a line at the top of the row, over the model\'s line');
  assert.equal(decl(pill, 'bottom'), null, 'not on a line under the buttons, which would lift them');
  const row = ruleOf(narrow, 'body.cx-chrome #tools:not([data-map-off]):has(> #background:not([hidden]):not(.solo))');
  assert.ok(row, 'the row makes room for that line');
  assert.equal(decl(row, 'position'), 'relative');
  assert.ok(parseFloat(decl(row, 'padding-top')) >= 2 + 18 + 2, 'a line as high as the pill (18px) over the model\'s line');
  assert.equal(decl(row, 'padding-bottom'), null, 'and nothing under the buttons');
  assert.equal(decl(ruleOf(narrow, 'body.cx-chrome #tools[data-map-up]:has(> #background:not([hidden]):not(.solo))'), 'padding-top'), '0', 'none of that line once the pill is on the model\'s line');
  const ring = ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line] #ring');
  const own = Number(decl(ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line] :is(#infoBtn, #focusBtn, #sound)'), 'order'));
  assert.ok(own < Number(decl(ring, 'order')) && Number(decl(ring, 'order')) < Number(decl(ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line] > #background'), 'order')),
    'wider, on the line under the row after the information, Focus view and sound buttons and the ring, so that the ring keeps its place as it comes and goes');
  assert.equal(decl(ring, 'margin-left'), null, 'the ring right after those buttons, no gap in the line\'s middle');
  assert.doesNotMatch(CSS, /#tools\[data-cx-line\][^{]*#background[^{]*\{[^}]*margin-left: auto/, 'nor before the pill');
});

test('in a wider box\'s row the pill ends the left part, right before the spacer, so the parts before it stay put', () => {
  const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
  assert.match(OWN, /const pillEl = \$\('background'\);/);
  assert.match(OWN, /if \(pillEl && spacerEl && pillEl\.parentNode === toolsRow && pillEl\.nextElementSibling !== spacerEl\) spacerEl\.before\(pillEl\);/);
});

test('the pill\'s dot is grey when the map holds only a goal, blocked or paused', () => {
  for (const status of ['blocked', 'paused', 'active']) {
    const map = { type: 'agentMap', shown: true, me: { title: 't', dot: 'stopped' }, goal: { status }, background: [], detached: [], runs: [], subagents: [], wakeups: [] };
    assert.equal(C.mapDot(map, 0, 0, 'Codex'), 'idle', status);
  }
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'blocked' } }, 'Codex'), 'goal stalled');
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'paused' } }, 'Codex'), 'goal paused');
});

test('a goal Codex marks blocked is named in the pill and the map card by the goal bar\'s word for it, as Codex\'s own panel names it', () => {
  const GB = require('../../media/goal-bar.js');
  const word = GB.LABELS.blocked.split(' ').pop().toLowerCase();
  assert.equal(word, 'stalled');
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'blocked' } }, 'Codex'), `goal ${word}`);
  assert.equal(C.goalMeta({ status: 'blocked', tokensUsed: 1 })[0], word);
  for (const text of [C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'blocked' } }, 'Codex'), C.goalMeta({ status: 'blocked' })[0]]) {
    assert.doesNotMatch(text, /blocked/, 'not the word of Codex\'s API');
  }
});
