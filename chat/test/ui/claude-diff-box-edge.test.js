// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The edge round an edit's or a write's change on its call row, on a Claude Code or OpenCode page, is drawn by the
 * change's box itself, as the Claude Code panel's new look draws it on its diff box (media/claude-diff-box-edge.css):
 * while the box is all the row's body shows, the body draws no edge and the box a 1px one in the body's style, colour
 * and corners, clipping what is in it; where the body shows more, its edge stays. A Codex page keeps chat.css's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const ONLY = `${P} .tool > .tool-body:has(> .tool-diff.cc-row:not([hidden])):not(:has(> :not(.tool-diff):not([hidden])))`;
const SHEET = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-diff-box-edge.css'), 'utf8'));
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));

test('while the change\'s box is all the body shows, the body draws no edge and the box a 1px one in the body\'s style, colour and corners', () => {
  assert.deepEqual(of(SHEET, ONLY), { 'border-width': '0' });
  assert.deepEqual(of(SHEET, `${ONLY} > .tool-diff.cc-row`),
    { 'border-width': '1px', 'border-style': 'inherit', 'border-color': 'inherit', 'border-radius': 'inherit', overflow: 'hidden' },
    'the panel\'s 1px, and whatever the rules for the body make of its edge (a dashed one under the pointer, a failed call\'s colour)');
  assert.deepEqual(SHEET.map((r) => r.selector), [ONLY, `${ONLY} > .tool-diff.cc-row`, `${P} .tool > .tool-body:where(:has(> .tool-diff.cc-row))`],
    'nothing else, and only where the box is all the body shows, but for the edge\'s colour (claude-diff-well-border.test.js)');
  for (const r of SHEET) assert.ok(r.selector.startsWith(P), `a Codex page keeps chat.css's edge: ${r.selector}`);
});

test('the body\'s edge the box takes is chat.css\'s, and the rule that takes it off the body wins over it', () => {
  const body = of(CHAT, '.tool-body');
  assert.equal(body.border, '0.5px solid var(--box-edge)', 'the style and the colour the box inherits');
  assert.equal(body['border-radius'], '8px', 'the corners the box inherits');
  assert.equal(body.overflow, 'hidden');
  assert.ok(compare(specificity(ONLY), specificity('.tool-body')) > 0, 'more specific than chat.css\'s rule for the body');
  assert.ok(at('claude-diff-box-edge.css') > at('chat.css'), 'and after it');
});

test('the parts of a call row\'s body other than the change hide by the hidden attribute, which is what the rule tells shown from not by', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(src, /entry\.bodyBox\.append\(entry\.todoBox, entry\.diffBox, entry\.reviewBox, entry\.inBox, entry\.outBox, entry\.endLine\);/, 'the body of a call row');
  for (const part of ['todoBox', 'reviewBox', 'inBox', 'outBox', 'endLine']) assert.match(src, new RegExp(`entry\\.${part}\\.hidden = `), `${part} is hidden by its hidden attribute`);
  const notes = fs.readFileSync(path.join(MEDIA, 'claude-tool-notes.js'), 'utf8');
  assert.match(notes, /entry\.outBox\.hidden = true;/, 'a failed call\'s folded words are hidden the same way');
});

test('the sheet is loaded once, after the sheets whose edge and focus ring of the box it places', () => {
  assert.equal(pageFiles.STYLES.filter((s) => s[1] === 'claude-diff-box-edge.css').length, 1);
  assert.ok(at('claude-diff-box-edge.css') > at('claude-line-cut.css'), 'after claude-line-cut.css, whose focus ring of the box it puts right inside the edge');
});
