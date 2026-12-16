// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What the window step claude-mcp-wrap (lib/claude-mcp-wrap.js) takes for "from claude-vscode?" being one line of an
   MCP tool's request card question (oneLineBox): its words on one line, no wider than the title, and as high as one
   line of its own fonts, whatever the title's line height. The readings are those of the box with the card 230 pixels
   wide on Linux (a 21px box) and on Windows (Segoe UI and Consolas, a 22px box in the Claude Code panel and in the
   chat page alike), in a title of 21px lines. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { oneLineBox } = require('./lib/claude-mcp-wrap');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'claude-mcp-wrap.js'), 'utf8');
const TITLE = Object.freeze({ left: 25, right: 209, lineHeight: 21 });
const box = (over = {}) => ({ text: 'from claude-vscode?', lines: ['from claude-vscode?'], width: 140.7890625, height: 22, oneLine: 22, ...over });

test('a box one line high in its own fonts passes, a pixel over the title\'s line height or not', () => {
  assert.deepEqual(oneLineBox(box(), TITLE), [], 'Windows: 22px in a title of 21px lines');
  assert.deepEqual(oneLineBox(box({ width: 153.140625, height: 21, oneLine: 21 }), TITLE), [], 'Linux: 21px');
  assert.deepEqual(oneLineBox(box({ height: 22.4 }), TITLE), [], 'within half a pixel of one line');
});

test('"from" at the end of a line, a box over one line high, or one wider than the title, fails', () => {
  const split = oneLineBox(box({ lines: ['from', 'claude-vscode?'], height: 44 }), TITLE);
  assert.deepEqual(split, [{ lines: ['from', 'claude-vscode?'] }, { height: 44, oneLine: 22 }]);
  assert.deepEqual(oneLineBox(box({ height: 23 }), TITLE), [{ height: 23, oneLine: 22 }]);
  assert.deepEqual(oneLineBox(box({ lines: ['from claude-'] }), TITLE), [{ lines: ['from claude-'] }]);
  assert.deepEqual(oneLineBox(box({ width: 190 }), TITLE), [{ width: 190, titleWidth: 184 }]);
  assert.deepEqual(oneLineBox(null, TITLE), ['no box']);
});

test('the step reads the box\'s lines and one line of its fonts, and no longer holds it to the title\'s line height', () => {
  assert.match(STEP, /lines: linesOf\(b\)\.map\(\(l\) => l\.text\), oneLine: oneLine\(b\)/);
  assert.match(STEP, /white-space:nowrap/);
  assert.match(STEP, /check\(oneLineBox\(x\.blocks\[1\], x\.title\)\.length === 0,/);
  assert.doesNotMatch(STEP, /near\(x\.blocks\[1\]\.height, x\.title\.lineHeight\)/);
});
