// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code or OpenCode page's MCP and problems' rows lay out their words, as the Claude Code panel's new look
 * does (media/claude-call-box.css):
 *   an open MCP call     its result in the page's font, 1.5 high, on no fill of a code block, with its Request open too
 *   the problems' row    its arrow, with nothing at the row's end, out of the head's parts, at the end of its first line
 *   a problem            a place to break between its message and its source and code
 * Each rule only on a page other than Codex's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');

/* The rules of `css` as [selector, declarations], comments left out. */
const rules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(),
  Object.fromEntries(m[2].split(';').map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(([k]) => k))]);
const BOX = rules(read('claude-call-box.css'));
const PAGE = 'body:not([data-agent="Codex"])';
const of = (list, sel) => list.filter(([s]) => s.split(/,\s*(?![^()]*\))/).map((x) => x.trim()).includes(sel)).map(([, d]) => d);

test('an MCP call\'s result keeps the page\'s font and no code block\'s fill once its Request is open', () => {
  const pre = `${PAGE} .tool.mcp-call:not(.diag-row) > .tool-body > .tool-out pre`;
  assert.deepEqual(of(BOX, pre), [{ 'font-family': 'var(--at-page-font)', 'font-size': 'var(--vscode-chat-font-size, 13px)', 'line-height': '1.5' }]);
  assert.deepEqual(of(BOX, `${PAGE} .tool.mcp-call > .tool-body > .tool-out pre`), [{ background: 'transparent' }]);
  /* No rule of the sheet gives the result a mono font or a fill while the Request is open. */
  const OPEN = new RegExp('\\.req-open(?!\\))');
  const FOLDED = new RegExp(':not\\(\\.req-open\\)', 'g');
  for (const [sel, d] of BOX) {
    const open = OPEN.test(sel.replace(FOLDED, ''));
    if (open) assert.ok(!('font-family' in d) && !('background' in d), sel);
  }
});

test('the problems\' row\'s arrow takes no place among the head\'s parts while the row has nothing at its end', () => {
  assert.deepEqual(of(BOX, `${PAGE} .tool.diag-row > .tool-head:has(> .tool-state:empty) > .chev`),
    [{ position: 'absolute', top: '0', right: '4px', margin: '0' }]);
  /* At the head's padding (claude-row-look.css), which the head is the box of. */
  const look = rules(read('claude-row-look.css'));
  assert.ok(of(look, `${PAGE} .tool-head`).some((d) => d.position === 'relative' && d['padding-inline'] === '4px'), 'the head is the box, its words 4px inside');
});

test('a problem breaks between its message and its source and code', () => {
  assert.deepEqual(of(BOX, `${PAGE} .tool-out .problem > .problem-src::before`), [{ content: "'\\200b'" }]);
});
