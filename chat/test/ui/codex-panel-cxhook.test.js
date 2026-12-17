// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A hook's feedback on a Codex conversation's page (media/codex-timeline.js paintAside, media/codex-timeline.css) as
 * Codex's own page draws it: no dot of the turn's rows over its first word, its words kept to the right part of the
 * log and cut with an ellipsis on their one line, its time on a line over them, and under them Hook feedback with a
 * drawn anchor in a small block, a Copy message button beside it while the pointer is on the feedback.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

/* The declarations of the first rule whose selector list holds `selector`. */
function rule(selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(CSS))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    if (sels.includes(selector)) return m[2];
  }
  return null;
}

test("a hook's feedback has no dot and no line of the turn's rows", () => {
  for (const pseudo of ['::before', '::after']) {
    const body = rule(`body.cx-tl #log details.aside.cx-hook:not(.cx-notice)${pseudo}`);
    assert.ok(body, `a rule for the feedback's ${pseudo}`);
    assert.match(body, /display:\s*none/);
  }
});

test('its words keep to the right part of the log, cut on their one line where that is too narrow', () => {
  const body = rule('body.cx-tl #log details.aside.cx-hook:not(.cx-notice) .cx-fold-line');
  assert.ok(body, 'a rule for the folded line');
  assert.match(body, /max-width:\s*calc\(70% - 25px\)/);
  assert.match(body, /margin-right:\s*6px/);
  assert.match(body, /margin-left:\s*auto/);
  const fold = rule('.cx-fold-line');
  assert.match(fold, /white-space:\s*nowrap/);
  assert.match(fold, /text-overflow:\s*ellipsis/);
});

test('its time is on a line of its own over the words, in the type of the page\'s other times, gone with them', () => {
  assert.match(SRC, /entry\.cxHookTime = el\('div', 'time cx-hook-time'\);\n\s*entry\.cxFoldLine\.before\(entry\.cxHookTime\);/);
  assert.match(SRC, /put\(entry\.cxHookTime, hook && entry\.time \? entry\.time\.textContent : ''\);/);
  const body = rule('.cx-hook-time');
  assert.match(body, /display:\s*block/);
  assert.match(body, /text-align:\s*right/);
  assert.ok(rule('body.cx-tl[data-off~="timestamps"] #log .cx-hook-time'), 'hidden where the page\'s times are off');
});

test('Hook feedback is a small block with a drawn 16px anchor, 12px words, 34px under the words', () => {
  assert.doesNotMatch(SRC, /'cx-hook-anchor', '\\u2693'/, 'no anchor character');
  assert.match(SRC, /anchor\.innerHTML = ANCHOR_SVG;/);
  assert.match(SRC, /const ANCHOR_SVG = '<svg width="16" height="16" viewBox="0 0 16 16"/);
  const label = rule('.cx-hook-label');
  assert.match(label, /font-size:\s*12px/);
  assert.match(label, /margin-top:\s*14px/, '19.5px of words and 14px make the 34px from the words to the block');
  const link = rule('.cx-hook-link');
  assert.match(link, /height:\s*20px/);
  assert.match(link, /padding:\s*2px 4px/);
  assert.match(link, /border-radius:\s*8px/);
  const anchor = rule('.cx-hook-anchor');
  assert.match(anchor, /width:\s*16px/);
  assert.match(anchor, /height:\s*16px/);
});

test('a Copy message button of 22px is beside it while the pointer is on the feedback, and copies the words', () => {
  assert.match(SRC, /const copy = el\('button', 'cx-hook-copy'\);/);
  assert.match(SRC, /copy\.setAttribute\('aria-label', 'Copy message'\);/);
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'copy', text: String\(\(entry\.item && entry\.item\.text\) \|\| ''\) \}\)/);
  assert.match(SRC, /entry\.cxHookLabel\.append\(copy, link\);/);
  const copy = rule('.cx-hook-copy');
  assert.match(copy, /width:\s*22px/);
  assert.match(copy, /height:\s*22px/);
  assert.match(copy, /visibility:\s*hidden/);
  assert.match(rule('body.cx-tl #log details.aside.cx-hook:hover .cx-hook-copy'), /visibility:\s*visible/);
});

test('its words are in the dim colour Codex\'s page gives them', () => {
  assert.match(rule('body.cx-tl #log details.aside.cx-hook'), /color:\s*var\(--muted\)/);
  assert.match(rule('body.cx-tl #log details.aside.cx-hook .aside-text'), /color:\s*var\(--muted\)/);
});
