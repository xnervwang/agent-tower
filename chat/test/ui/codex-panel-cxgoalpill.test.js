// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill on a Codex conversation's page ("goal paused", "goal blocked"). In the narrow box, where the
 * model's name has a line of its own over the buttons, the pill takes a further line above the model's, at that line's
 * right end, so that the buttons keep their room and their line stays at the box's foot as the pill comes and goes. In
 * a wider box it ends the row's left part, right before its spacer, when the row has room for it; otherwise it goes on
 * the line under the row, just left of the context ring at that line's right end. Either way, neither the parts before
 * it in the row nor the ring moves aside as it comes and goes (media/codex-chrome.js, media/codex-chrome.css,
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
  assert.ok(Number(decl(ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line] > #background'), 'order')) < Number(decl(ring, 'order')), 'wider, just before the ring on the line under the row');
  assert.equal(decl(ring, 'margin-left'), 'auto', 'the ring at that line\'s right end');
  assert.equal(decl(ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line]:not([data-map-off]) > #background:not([hidden]):not(.solo)'), 'margin-left'), 'auto', 'a shown pill takes the line\'s room before it');
  assert.equal(decl(ruleOf(CSS, 'body.cx-chrome #tools[data-cx-line]:not([data-map-off]):has(> #background:not([hidden]):not(.solo)) #ring'), 'margin-left'), '0', 'the ring stays at the line\'s right end, after the pill');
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
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'blocked' } }, 'Codex'), 'goal blocked');
  assert.equal(C.mapSummary({ type: 'agentMap', shown: true, goal: { status: 'paused' } }, 'Codex'), 'goal paused');
});
