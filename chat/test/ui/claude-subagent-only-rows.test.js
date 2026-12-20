// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's entry in the subagent filter shows that subagent's rows alone, as the Claude Code panel's filter does
 * (media/chat.js): the rows a row keeps outside it, a turn's figures row and the Interrupted row after the turn's last
 * row, are left out with it; and Focus view does not fold rows while one subagent is shown, so no turn's line of the
 * main conversation's calls is left on the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

test('the figures row and the Interrupted row of a row the filter leaves out are left out with it', () => {
  const mark = PAGE.slice(PAGE.indexOf('  function markSubOut(e) {'), PAGE.indexOf('  function paintSubFilter(entries) {'));
  assert.match(mark, /const out = subView !== 'all' && subView !== 'main' && !C\.subagentShown\(e\.item, subView\);\n\s*if \(out !== e\.el\.classList\.contains\('sub-out'\)\) e\.el\.classList\.toggle\('sub-out', out\);/);
  assert.match(mark, /for \(const x of \[e\.row, e\.stopRow\]\) if \(x && out !== x\.classList\.contains\('sub-out'\)\) x\.classList\.toggle\('sub-out', out\);/);
  /* The Interrupted row is kept on the turn's figures entry, outside its element. */
  assert.match(PAGE, /entry\.stopRow = el\('div', 'interrupted-row tl'\);/);
  assert.match(CSS, /body\.one-subagent \.sub-out \{\s*display: none;/);
});

test('Focus view folds no rows while one subagent is shown, and folds them again under All or Main', () => {
  const side = PAGE.slice(PAGE.indexOf('  function renderSide() {'), PAGE.indexOf('  function placeFocusLines(out) {'));
  assert.match(side, /const focusing = view\.focus && \(subView === 'all' \|\| subView === 'main'\);\n\s*if \(view\.focus \|\| focusMarked\) \{\n\s*const items = focusing \? entries\.map\(\(e\) => e\.item\) : null;\n\s*const out = focusing \? \(FF \? FF\.folded\(items, P\.focusHidden\(items\)\) : P\.focusHidden\(items\)\) : null;/);
  assert.match(side, /focusMarked = focusing;/);
  /* No lines are placed without the rows Focus view hides, and a row drawn later is not marked while none are. */
  assert.match(PAGE, /const lines = !out \? new Map\(\) : FF \? FF\.lines\(items, out, \{[^}]*\}\) : P\.focusLines\(items, out\);/);
  assert.match(PAGE, /function markFocusOut\(e\) \{\n\s*if \(!focusMarked \|\| !e\.item\) return;/);
  /* The choice redraws the side, which marks the rows again. */
  assert.match(PAGE, /if \(!told\) api\.postMessage\(\{ type: 'setSubView', view: v \}\);\n\s*renderSide\(\);/);
});
