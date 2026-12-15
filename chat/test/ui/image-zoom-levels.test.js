// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the zoom of a reply image's larger view as Codex's own page has it: its seventeen steps and the scale that
 * fits the image to the panel among them, - and + disabled at the first and last, and the buttons' names.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '../../media/chat.css'), 'utf8');

test('the zoom has Codex\'s steps and the scale that fits the image among them', () => {
  assert.deepEqual([...P.ZOOMS], [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]);
  assert.deepEqual(P.zoomLevels(0.42).slice(0, 4), [0.25, 0.33, 0.42, 0.5], 'the fitted scale is a step');
  assert.deepEqual(P.zoomLevels(0.5), [...P.ZOOMS], 'once, when it is a step already');
  assert.deepEqual(P.zoomLevels(1.6), [...P.ZOOMS], 'an image that fits at its own size adds none');
  assert.equal(P.zoomLevels(0.1)[0], 0.1, 'a large image fitted below 25% can go back down to its fit');
  assert.equal(P.zoomStep(0.5, -1, 0.42), 0.42);
  assert.equal(P.zoomStep(0.42, 1, 0.42), 0.5);
  assert.equal(P.zoomStep(0.1, -1, 0.1), 0.1, 'no smaller than the fit below every step');
  assert.equal(P.zoomStep(0.25, -1), 0.25);
  assert.equal(P.zoomStep(5, 1), 5);
});

test('- and + are disabled at the first and last zoom and named as on Codex\'s own page', () => {
  assert.match(PAGE, /ivButton\('iv-out', 'zoom-out', 'Zoom out image', /);
  assert.match(PAGE, /ivButton\('iv-in', 'zoom-in', 'Zoom in image', /);
  const paint = /function paintZoom\(\) \{([\s\S]*?)\n  \}/.exec(PAGE)[1];
  assert.match(paint, /if \(!\(s > 0\) && now > 0\) imageView\.fit = now;/, 'the fitted scale is kept while fitted');
  assert.match(paint, /const levels = P\.zoomLevels\(imageView\.fit\);\n\s*imageView\.out\.disabled = now > 0 && now <= levels\[0\] \+ 1e-3;\n\s*imageView\.inn\.disabled = now > 0 && now >= levels\[levels\.length - 1\] - 1e-3;/);
  assert.match(PAGE, /imageView\.scale = P\.zoomStep\([^;]*, dir, imageView\.fit\);/, 'the steps include the fit');
  assert.match(PAGE, /imageView\.scale = 0;\n\s*imageView\.fit = 0;/, 'each image measures its own fit');
  assert.match(CSS, /button\.iv-ctl:disabled \{\n\s*opacity: 0\.4;/, 'a disabled button is dimmed');
});
