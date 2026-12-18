// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A thinking row in a log too narrow for it, on every agent's page: its time, its delay, its model and its words wrap
 * after the time and after each "·", each part whole,
 * and the words stay with their arrow, as the Claude Code panel's new look keeps them in one box. Nothing of the row
 * runs past the log's right edge. A row with no time to show (one opened from history without it, or the times turned
 * off) keeps no room for it, so that its model and, once it wraps, its words start at one edge. On a Codex page, whose
 * row has no delay, a narrow log leaves out the model, as it leaves it out of the time line under the reply, and the row
 * keeps to one line, with no "·" left to end a line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };

test('a thinking row breaks only after its time, its delay, the dot and its model, on every page', () => {
  assert.match(rule('details.reasoning:not(.aside) > summary'), /white-space: nowrap;/, 'nowhere else, so the arrow stays with the words');
  const breaks = rule('details.reasoning:not(.aside) > summary > :is(.time, .elapsed, .call-figures)::after');
  assert.match(breaks, /content: '\\200b';/, 'a break that shows nothing');
  assert.match(breaks, /white-space: normal;/, 'that the row may take');
  assert.ok(!/body\[data-agent[^{]*details\.reasoning:not\(\.aside\) > summary/.test(CSS), 'the same on Codex, Claude Code and OpenCode pages');
});

test("a thinking row's dot ends its line, and a call's figures are written as before", () => {
  const dot = rule('body:not([data-off~="timestamps"]) details.reasoning:not(.aside) > summary > .elapsed + .call-figures::before');
  assert.match(dot, /content: '\\00a0\\00b7\\00a0\\200b';/, 'glued to the delay, the break after it');
  assert.match(dot, /white-space: normal;/);
  assert.match(rule('body:not([data-off~="timestamps"]) .elapsed + .call-figures::before'), /content: ' \\00b7  ';/, "a call's row keeps its own");
});

test('a thinking row with no time to show keeps no room for it: no 6px after an empty time, no space before its model', () => {
  assert.match(rule('details.reasoning:not(.aside) > summary > .time:empty'), /display: none;/, 'the empty time takes no room, nor its 6px');
  const lead = rule('details.reasoning:not(.aside) > summary > .time:empty + .call-figures::before,\nbody[data-off~="timestamps"] details.reasoning:not(.aside) > summary > .call-figures::before');
  assert.match(lead, /content: none;/, 'the model starts where the row does, with no time before it and with the times turned off');
  assert.match(rule('details.reasoning .time, details.reasoning .elapsed'), /margin-right: 6px;/, 'a time that shows keeps its 6px');
  assert.match(rule('.call-figures::before'), /content: ' ';/, 'and the space before the model after it');
});

test("a hook's feedback and a notice, drawn as a thinking row, keep their own wrapping", () => {
  assert.match(rule('details.reasoning.aside > summary .label'), /overflow-wrap: anywhere;/);
  assert.ok(!/details\.reasoning > summary \{[^}]*white-space/.test(CSS), 'no rule for every thinking row');
});

test('in a narrow log a Codex page\'s thinking row leaves out its model, as the time line under the reply does at the same width', () => {
  const CODEX = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-timeline.css'), 'utf8');
  const narrow = /@container \(max-width: (\d+)px\) \{\n  body\[data-agent="Codex"\] details\.reasoning:not\(\.aside\) > summary > \.call-figures \{\n    display: none;\n  \}\n  body\[data-agent="Codex"\] details\.reasoning:not\(\.aside\) > summary > \.time \{\n    margin-right: 8px;\n  \}\n\}/.exec(CODEX);
  assert.ok(narrow, 'the model and the "·" before it go, so no "·" is left to end a line, and the time keeps room before the words');
  assert.match(CSS, /\ndetails\.reasoning \.time:has\(\+ \.elapsed\) \{\n  margin-right: 0;/, 'the room the time has of its own is none before the hidden delay');
  const reply = /@container \(max-width: (\d+)px\) \{\n  body \.msg\.reply\.tl:not\(\.remark\) > \.meta :is\(\.figures, \.call-figures\) > :is\(\.fig\.cost, \.fig\.modelName\)/.exec(CSS);
  assert.ok(reply, "the reply's time line leaves out its model in a narrow log");
  assert.equal(narrow[1], reply[1], 'at the same width, so the two lines of a turn agree');
});
