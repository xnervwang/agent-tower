// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rules media/claude-reply-ring.css draws your pinned message, a reply's table in a light theme and the focus ring
 * in a reply by on a Claude Code or OpenCode page, and its place among the page's style sheets.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const css = fs.readFileSync(path.join(MEDIA, 'claude-reply-ring.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* The declarations of the rule whose selector list is exactly sel, as a map of property to value. */
function rule(sel) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    if (m[1].trim().replace(/\s+/g, ' ') !== sel) continue;
    const out = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    return out;
  }
  return null;
}

test('the sheet loads after chat.css and claude-row-look.css', () => {
  assert.ok(at('claude-reply-ring.css') > at('chat.css'));
  assert.ok(at('claude-reply-ring.css') > at('claude-row-look.css'));
});

test('every rule leaves a Codex page alone', () => {
  const sels = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(','));
  assert.ok(sels.length > 0);
  for (const s of sels) assert.match(s, /:not\(\[data-agent="Codex"\]\)/, s.trim());
});

test('the pinned message casts no shadow and keeps the page background above and beside it only', () => {
  const r = rule('body:not([data-agent="Codex"]) #pinned');
  assert.deepStrictEqual(r, { 'box-shadow': '0 -5px 0 5px var(--page-bg)' });
});

test('under the pinned message the rows fade out over 12px, and in high contrast not at all', () => {
  assert.deepStrictEqual(rule('body:not([data-agent="Codex"]) #pinned::after'), {
    height: '12px', background: 'linear-gradient(var(--page-bg), transparent)',
  });
  assert.deepStrictEqual(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #pinned::after'), { background: 'none' });
});

test('in high contrast the pinned arrow is 24px square in the text colour, framed inside in the contrast border', () => {
  assert.deepStrictEqual(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #pinned .pin-more'), {
    width: '24px', height: '24px', color: 'var(--vscode-foreground)',
    'box-shadow': 'inset 0 0 0 1px var(--vscode-contrastBorder)',
  });
});

test('a light side bar puts a reply table on the editor background, as its code blocks are; a tab keeps its well', () => {
  const sel = ':root:not([data-place="tab"]) body.vscode-light:not([data-ground]):not([data-agent="Codex"]) .md .md-table.boxed';
  assert.deepStrictEqual(rule(sel), { background: 'var(--vscode-editor-background)' });
});

test('the focus ring sits inside a reply control: 2px on Copy and the reply buttons, 1px on a link, which underlines', () => {
  assert.deepStrictEqual(rule('body:not([data-agent="Codex"]) .md .code .copy:focus-visible, body:not([data-agent="Codex"]) .reply-act:focus-visible'), {
    'outline-offset': '-2px',
  });
  assert.deepStrictEqual(rule('body:not([data-agent="Codex"]) .md a:focus-visible'), {
    'outline-offset': '-1px', 'text-decoration': 'underline',
  });
});
