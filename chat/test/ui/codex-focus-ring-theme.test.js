// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page uses the theme's colour for the keyboard focus ring, as the Claude Code and OpenCode pages do. On a
 * Codex page, media/chat.css sets --vscode-focusBorder to the page's green, which a ring drawn with that variable would
 * inherit. In media/codex-*.css, outlines that use --vscode-focusBorder write the colour as var(--at-theme-accent,
 * var(--vscode-focusBorder)): media/chat.css sets --at-theme-accent on the root to the theme's own accent colour, and
 * --vscode-focusBorder is the fallback when the sheet loads without media/chat.css. The sign-in box's border while it
 * has the focus takes the ring's colour too. The message box's focused edge is not a ring and stays in the page's
 * colour, as does the bar of the account and usage meter.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => /^codex-.*\.css$/.test(f));
const RING = 'var(--at-theme-accent, var(--vscode-focusBorder))';

/* Each declaration of `css` as [selector, property, value], comments taken out. */
function declarations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    for (const part of m[2].split(';')) {
      const at = part.indexOf(':');
      if (at > 0) out.push([m[1].trim().replace(/\s+/g, ' '), part.slice(0, at).trim(), part.slice(at + 1).trim().replace(/\s+/g, ' ')]);
    }
  }
  return out;
}

test('every outline in the Codex sheets that uses --vscode-focusBorder wraps it in --at-theme-accent', () => {
  const wrong = [];
  let rings = 0;
  for (const sheet of SHEETS) {
    for (const [selector, prop, value] of declarations(fs.readFileSync(path.join(MEDIA, sheet), 'utf8'))) {
      if (!/^outline(-color)?$/.test(prop) || !value.includes('--vscode-focusBorder')) continue;
      rings++;
      if (!value.includes(RING)) wrong.push(`${sheet}: ${selector} { ${prop}: ${value} }`);
    }
  }
  assert.ok(rings >= 15, `at least 15 focus rings in the Codex sheets (${rings} found)`);
  assert.deepEqual(wrong, []);
});

test('the sign-in box\'s border while it has the focus is the same colour as its ring', () => {
  const decls = declarations(fs.readFileSync(path.join(MEDIA, 'codex-signin.css'), 'utf8')).filter(([s]) => s === '.cx-signin-input:focus');
  const edge = decls.find(([, p]) => p === 'border-color');
  assert.ok(edge, 'the sign-in box sets a border colour for :focus');
  assert.equal(edge[2], RING);
});

test('the bar of the account and usage meter is in the page\'s colour, not the theme\'s chart blue', () => {
  const fill = declarations(fs.readFileSync(path.join(MEDIA, 'codex-chrome.css'), 'utf8')).filter(([s, p]) => s === 'body[data-agent="Codex"] .cx-meter-fill' && p === 'background');
  assert.equal(fill.length, 1);
  assert.match(fill[0][2], /^var\(--cx-accent\b/);
});
