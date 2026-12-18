// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step new-from-page-focus (lib/new-from-page-focus.js) presses Ctrl+N only once the part of the window it
 * moved the keyboard to holds the focused element: a chat page that loads takes the focus only when it has it, so the
 * page not having the focus does not say the keyboard has reached the Explorer or the Output yet, and on a slower
 * machine the key went in before it had.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('Ctrl+N is pressed once the Explorer or the bottom panel holds the focused element, not only once the chat page has lost the focus', () => {
  const src = fs.readFileSync(path.join(__dirname, 'lib', 'new-from-page-focus.js'), 'utf8');
  assert.ok(src.includes("1, '#workbench\\\\.parts\\\\.sidebar']"), 'the Explorer is in the side bar');
  assert.ok(src.includes("OUTPUT, 2, '#workbench\\\\.parts\\\\.panel']"), 'the Output in the bottom panel');
  const loop = src.slice(src.indexOf('await call(code);'), src.indexOf("await page.keyboard.press(`${mod}+n`);"));
  assert.ok(loop.length > 0, 'the key is pressed after the keyboard is moved');
  assert.match(loop, /const inPart = \(\) => page\.evaluate\(\(sel\) => \{ const a = document\.activeElement; return !!a && !!a\.closest\(sel\); \}, part\)/);
  assert.match(loop, /const away = await until\(async \(\) => \(\(await front\.evaluate\(\(\) => document\.hasFocus\(\)\)\) === false && \(await inPart\(\)\)\) \|\| null, 10000, 100\);/,
    'the wait before the key asks both that the page has lost the focus and that the part has it');
});
