// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The log of a Claude Code or OpenCode page never scrolls sideways, as the Claude Code panel's message list does not,
 * so no scrollbar under it takes its height; and a row's time line, which Claude Code Plus writes with the figures of
 * each call, wraps between its parts in a narrow log on every agent's page rather than run past the column.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const ROW_LOOK = fs.readFileSync(path.join(MEDIA, 'claude-row-look.css'), 'utf8');
/* The declarations of the rule whose selector is `sel` in `css`, the first one written that way at a line's start. */
const rule = (css, sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };

test("a Claude Code or OpenCode page's log hides what would run past its sides, as the panel's message list does", () => {
  const rules = [...ROW_LOOK.matchAll(/\nbody:not\(\[data-agent="Codex"\]\) #log \{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rules.some((r) => /\n\s*overflow-x: hidden;/.test(r)), 'overflow-x: hidden, as the panel\'s overflow-x:hidden');
  assert.ok(!rules.some((r) => /overflow-y/.test(r)), 'the log still scrolls up and down as chat.css has it');
  assert.match(rule(CSS, '#log'), /overflow-y: auto;/);
  assert.ok(!/body\[data-agent="Codex"\] #log \{[^}]*overflow-x/.test(CSS + ROW_LOOK), 'a Codex page keeps its own');
});

test("a row's time line wraps between its time, its delay and its figures, each part whole, on every agent's page", () => {
  assert.match(rule(CSS, '.meta > .call-figures'), /white-space: normal;\n\s*overflow-wrap: anywhere;/, 'it may wrap, a part longer than the line breaking');
  assert.match(rule(CSS, '.meta > .call-figures > :is(.fig, .dur)'), /display: inline-block;\n\s*max-width: 100%;/, 'between its parts, as Claude Code Plus keeps "opus-5-5" whole');
  const own = rule(CSS, '.call-figures');
  assert.match(own, /white-space: nowrap;/, 'outside a row\'s time line (a thinking row has its own wrapping) it keeps to one line');
  assert.ok(CSS.indexOf('\n.meta > .call-figures {') > CSS.indexOf('\n.call-figures {'), 'and the time line\'s rule comes after it');
});
