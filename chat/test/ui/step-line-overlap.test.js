// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows the line down a reply's steps runs through never overlap, so that no stretch of the line is drawn twice,
 * brighter than the rest: a thinking row under an open call sits as close to the call's box as the Claude Code panel's
 * new look puts it by the call keeping less room under its box, not by the thinking row being pulled up over it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function rule(selector) {
  const at = CSS.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  const start = CSS.indexOf('{', at) + 1;
  return CSS.slice(start, CSS.indexOf('}', start));
}
function value(body, prop) {
  const m = new RegExp(`(?:^|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  assert.ok(m, `${prop} in ${body.trim()}`);
  return m[1].trim();
}

test('the rows of a run of steps never overlap, so no stretch of the line is drawn twice', () => {
  const plain = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const negative = [];
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    if (!/\.tl\b|details\.reasoning/.test(sel) || /::(?:before|after)/.test(sel)) continue;
    const parts = sel.split(/,(?![^()]*\))/).map((s) => s.trim());
    const last = parts.map((s) => s.split(/\s+(?![^()]*\))/).pop());
    if (!last.some((s) => /\.tl\b|details\.reasoning/.test(s))) continue;
    for (const d of m[2].matchAll(/(?:^|;)\s*(margin(?:-top)?): ([^;]+)/g)) {
      const first = d[2].trim().split(/\s+/)[0];
      if (/^-/.test(first)) negative.push(`${sel} { ${d[1]}: ${d[2].trim()} }`);
    }
  }
  assert.deepEqual(negative, [], 'no step row is pulled up over the row above it');
});

test("an open call followed by a thinking row keeps 2.4px less room under its box, so the thinking row's dot is still 24px below the box", () => {
  const OPEN = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))),\n'
    + '  body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)[data-next="row"]';
  assert.equal(value(rule(OPEN), 'padding-bottom'), '12px', "an open call's room under its box before another row");
  const before = rule(`body:not([data-agent="Codex"]) ${OPEN}:has(+ details.reasoning.tl, + [hidden] + details.reasoning.tl)`);
  assert.equal(value(before, 'padding-bottom'), '9.6px', "12px less the 2.4px the thinking row's 26.5px would be over the panel's 24px");
});
