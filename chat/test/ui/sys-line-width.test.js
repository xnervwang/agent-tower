// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A line of the program's in the log (an Agent Tower notice, a hook's feedback, a task's end) stays inside the log's
 * column on every agent's page. The log lays its rows out as a column whose rows a line centres with auto margins, so
 * the line takes the width of its words; a line that does not wrap would be as wide as all of them and run under the
 * rail. Held to the column, the Claude Code and OpenCode pages wrap its words, as the Claude Code panel wraps its own
 * lines, and a Codex page cuts its one folded line with an ellipsis.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = chatText.style();
const CX = fs.readFileSync(path.join(MEDIA, 'codex-timeline.css'), 'utf8');
const rule = (css, sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };

test("a line of the program's is no wider than the log's column, its padding included", () => {
  assert.match(rule(CSS, '#log'), /display: flex;\n\s*flex-direction: column;/, 'the log is a column');
  const line = rule(CSS, '#log .sys-line');
  assert.match(line, /margin: 8px auto;/, 'centred by its margins, so as wide as its words');
  assert.match(line, /box-sizing: border-box;/);
  assert.match(line, /max-width: 100%;/, 'held to the column');
});

test('inside it, the Claude Code and OpenCode pages wrap the words and a Codex page cuts its folded line', () => {
  assert.match(rule(CSS, 'details.reasoning.aside > summary .label'), /overflow-wrap: anywhere;/, 'a long path breaks too, as the Claude Code panel breaks one');
  const fold = rule(CX, '.cx-fold-line');
  assert.match(fold, /white-space: nowrap;\n\s*overflow: hidden;\n\s*text-overflow: ellipsis;/, 'one line, ending in an ellipsis where it is cut');
  assert.ok(!/body\[data-agent[^{]*#log \.sys-line \{/.test(CSS), 'the same width on every page');
});
