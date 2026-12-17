// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how media/claude-call-box.css lays out the words of MCP rows and of the problems' row on Claude Code and
 * OpenCode pages, as the Claude Code panel's new look does:
 *   an open MCP call     its result in the page's font at line height 1.5, without a code block's fill, also while its
 *                        Request is open
 *   the problems' row    its arrow is placed outside the flow of the head's parts while the row has nothing at its
 *                        end, at the end of the first line
 *   a problem            may break between its message and its source and code
 * Every rule applies only on a page other than Codex's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');

/* The rules of `css` as [selector, declarations], with comments removed first. */
const rules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(),
  Object.fromEntries(m[2].split(';').map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(([k]) => k))]);
const BOX = rules(read('claude-call-box.css'));
const PAGE = 'body:not([data-agent="Codex"])';
const of = (list, sel) => list.filter(([s]) => s.split(/,\s*(?![^()]*\))/).map((x) => x.trim()).includes(sel)).map(([, d]) => d);

test('an MCP call\'s result keeps the page\'s font, without a code block\'s fill, also once its Request is open', () => {
  const pre = `${PAGE} .tool.mcp-call:not(.diag-row) > .tool-body > .tool-out pre`;
  assert.deepEqual(of(BOX, pre), [{ 'font-family': 'var(--at-page-font)', 'font-size': 'var(--vscode-chat-font-size, 13px)', 'line-height': '1.5' }]);
  assert.deepEqual(of(BOX, `${PAGE} .tool.mcp-call > .tool-body > .tool-out pre`), [{ background: 'transparent' }]);
  /* No rule of the sheet gives the result a monospace font or a fill while the Request is open. */
  const OPEN = new RegExp('\\.req-open(?!\\))');
  const FOLDED = new RegExp(':not\\(\\.req-open\\)', 'g');
  for (const [sel, d] of BOX) {
    const open = OPEN.test(sel.replace(FOLDED, ''));
    if (open) assert.ok(!('font-family' in d) && !('background' in d), sel);
  }
});

test('the problems\' row\'s arrow is placed outside the flow of the head\'s parts while the row has nothing at its end', () => {
  assert.deepEqual(of(BOX, `${PAGE} .tool.diag-row > .tool-head:has(> .tool-state:empty) > .chev`),
    [{ position: 'absolute', top: '0', right: '4px', margin: '0' }]);
  /* Placed from the head's padding: claude-row-look.css makes the head the containing box (position: relative). */
  const look = rules(read('claude-row-look.css'));
  assert.ok(of(look, `${PAGE} .tool-head`).some((d) => d.position === 'relative' && d['padding-inline'] === '4px'), 'the head is the containing box, its words 4px inside');
});

test('a problem breaks between its message and its source and code', () => {
  assert.deepEqual(of(BOX, `${PAGE} .tool-out .problem > .problem-src::before`), [{ content: "'\\200b'" }]);
});
