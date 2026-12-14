// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's image given as a data: URL of an SVG is drawn like one of a PNG: the page's Markdown link check lets
 * data:image/svg+xml through, as it does the raster types, and nothing that can run a script.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('the Markdown link check takes a data: SVG image, and still no script', () => {
  const m = /if \(md\) md\.validateLink = (\(url\) => [^\n]+);/.exec(PAGE);
  assert.ok(m, 'the page sets markdown-it\'s validateLink');
  // eslint-disable-next-line no-new-func
  const validate = new Function(`return ${m[1]}`)();
  assert.deepEqual(['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/svg+xml,%3Csvg%3E', 'data:image/png;base64,AAAA', 'file:///tmp/a.svg'].map(validate), [true, true, true, true]);
  assert.deepEqual(['javascript:alert(1)', 'data:text/html;base64,PGI+', 'vbscript:x', 'data:image/svg'].map(validate), [false, false, false, false]);
});
