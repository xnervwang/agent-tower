// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt cache's clock under the message box on a Claude Code or OpenCode page, as the Claude Code panel's new look
 * draws it: a round face with one hand rather than a watch with its strap, and after a compaction in the buttons'
 * colour rather than the error colour (claude-extras.css, claude-extras.js paintCache()).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '../../media/claude-extras.css'), 'utf8');
const JS = fs.readFileSync(path.join(__dirname, '../../media/claude-extras.js'), 'utf8');
const ruleOf = (sel) => {
  const at = CSS.indexOf(`${sel} {`);
  assert.ok(at >= 0, `a rule for ${sel}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

test('the clock is marked compacted while the cache is cold for a compaction', () => {
  assert.match(JS, /clock\.classList\.toggle\('cold', cold\);\n\s*clock\.classList\.toggle\('compacted', cold && w\.reason === 'compacted'\);/);
});

test('after a compaction the clock keeps the buttons\' colour, on any page but a Codex one', () => {
  assert.match(ruleOf('body:not([data-agent="Codex"]) .cl-cache.cold.compacted'), /color: inherit;/);
  assert.match(ruleOf('.cl-cache.cold'), /color: var\(--vscode-errorForeground\);/, 'a Codex page keeps the error colour');
  assert.match(ruleOf('body:not([data-agent="Codex"]) .cl-cache.cold:not(.compacted)'), /color: var\(--at-ink-quiet, var\(--vscode-descriptionForeground\)\);/,
    'on other pages a cache that expired while idle is in the quiet text colour, as the panel\'s new look draws it');
});

test('the clock\'s icon is a round face with one hand, drawn in the text colour through a mask 20px square', () => {
  const box = ruleOf('body:not([data-agent="Codex"]) .cl-cache > .codicon-watch');
  assert.match(box, /width: 20px;/);
  assert.match(box, /height: 20px;/);
  const face = ruleOf('body:not([data-agent="Codex"]) .cl-cache > .codicon-watch::before');
  assert.match(face, /content: '';/, 'not the watch glyph');
  assert.match(face, /background: currentColor;/);
  for (const prop of ['-webkit-mask', 'mask']) {
    const m = new RegExp(`\\n  ${prop}: url\\("data:image/svg\\+xml,([^"]+)"\\) center / 20px 20px no-repeat;`).exec(face);
    assert.ok(m, `${prop} draws the face`);
    const svg = decodeURIComponent(m[1]);
    assert.match(svg, /viewBox='0 0 20 20'/);
    assert.match(svg, /<circle cx='10' cy='10' r='4\.06'\/>/, 'a circle 8.7px across, its line included');
    assert.match(svg, /<path d='M10 7\.1V10l2\.1\.6'\/>/, 'one hand from the centre');
  }
});
