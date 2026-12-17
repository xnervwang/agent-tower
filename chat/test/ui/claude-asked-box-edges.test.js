// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box of what else a Claude Code or OpenCode request is about (a WebFetch's address, a WebSearch's query, a host),
 * spaced on its card as the Claude Code panel's new look spaces it (media/claude-box-cap.css): 2px over the box and
 * 5px over and under its words, nothing over the boxes besides, 6px under them, which the low view's sheet takes off
 * the last block under 400 and narrows to 1px under 360.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CARD = 'body:not([data-agent="Codex"]) .permission:not(.settled)';

/* The declarations of the rule with selector `selector` in sheet `file`, from its text. */
function declOf(file, selector) {
  const css = fs.readFileSync(path.join(MEDIA, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = {};
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (!m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).includes(selector)) continue;
    for (const part of m[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) out[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    }
  }
  return out;
}

test('a request\'s box is 2px under what is over it and 5px over and under its words, as the panel\'s', () => {
  const box = declOf('claude-box-cap.css', `${CARD} .perm-box-text`);
  assert.deepEqual([box['margin-top'], box['padding-block']], ['2px', '5px']);
});

test('the boxes keep nothing over them besides the box\'s own and 6px under them, as the panel\'s', () => {
  const boxes = declOf('claude-box-cap.css', `${CARD} > .perm-boxes`);
  assert.deepEqual([boxes['margin-top'], boxes['margin-bottom']], ['0', '6px']);
});

test('under 400 the boxes as the last block lose those 6px, and under 360 the box is 1px over and under, 2px higher', () => {
  const B = require('../../media/claude-command-cap.js');
  assert.ok(B.BLOCKS.includes('perm-boxes'), 'the boxes may be the last block before the answers');
  const last = declOf('claude-view-under.css', `${CARD}[data-view-under~="400"] > [data-last-block]`);
  assert.equal(last['margin-bottom'], '0');
  const low = declOf('claude-view-under.css', `${CARD}[data-view-under~="360"] .perm-box-text`);
  assert.deepEqual([low['margin-top'], low['padding-block']], ['-2px', '1px']);
});

test('the low view\'s rules for the box come after these, so they hold under 360', () => {
  const sheets = require('../../src/ui/page-files').STYLES.map(String);
  const at = (name) => sheets.findIndex((s) => s.endsWith(name));
  assert.ok(at('claude-box-cap.css') >= 0 && at('claude-box-cap.css') < at('claude-view-under.css'), sheets.join(' '));
});
