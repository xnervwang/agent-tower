// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keyboard's focus ring and the hover fill on a Claude Code or OpenCode page as the Claude Code panel's new look
 * draws them (its webview's newLook.css: --app-theme-accent is the theme's focus colour at a lightness between .64 and
 * .8, .4 and .56 in a light theme, with "/ 1" so that nothing of it is let through; --app-focus-ring is that accent, the
 * focus colour itself in a high contrast theme; --app-focus-outline is 1px of it, 2px in a high contrast theme; every
 * element's ring is that outline, 1px outside a button, a link or a summary, the first answer of a request 2px outside
 * it, a menu's row 2px inside it; --app-fill-hover is the list's hover fill in a light high contrast theme). A Codex
 * page keeps the theme's focus colour as Codex's panel does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');

/* Every rule of a sheet as [selector, declarations]. */
function rules(css) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(plain))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
const CHAT = rules(read('chat.css'));
const LOOK = rules(read('claude-look.css'));
/* The declarations of the one rule of `all` whose selector is exactly `selector`. */
function only(selector, all = CHAT) {
  const found = all.filter(([s]) => s === selector);
  assert.equal(found.length, 1, `one rule for ${selector}, got ${found.length}`);
  return found[0][1];
}
/* The value `name` is given in declarations `decls`, or null. */
function value(decls, name) {
  const m = new RegExp(`(?:^|;|\\n)\\s*${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(decls);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}
/* The declarations of every rule of chat.css whose selector is exactly `selector`, one after another. */
const declsOf = (selector) => CHAT.filter(([s]) => s === selector).map(([, d]) => d).join(';\n');
const ROOT = declsOf(':root');
const TOKENS = 'body:not([data-agent="Codex"])';

test("the accent is the theme's focus colour at the panel's lightness with nothing let through", () => {
  assert.equal(value(ROOT, '--at-accent'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))');
  assert.equal(value(ROOT, '--at-accent-alpha'), '1', 'opaque whatever the alpha of the focus colour, as "/ 1" makes the panel\'s');
  assert.equal(value(declsOf('body.vscode-light'), '--at-accent'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.4, l, 0.56) a b / var(--at-accent-alpha))');
  assert.equal(value(declsOf('body.vscode-high-contrast'), '--at-accent'), 'var(--vscode-focusBorder)', 'the focus colour itself in a high contrast theme');
});

test("a Codex page's accent keeps the alpha of the theme's focus colour, as Codex's panel takes that colour as it is", () => {
  assert.equal(value(only(':root:has(> body[data-agent="Codex"])'), '--at-accent-alpha'), 'alpha');
  assert.equal(CHAT.filter(([, d]) => /--at-accent-alpha\s*:/.test(d)).length, 2, 'set at the root and for a Codex page only');
});

test("in a light high contrast theme the hover fill is the list's hover fill, on a Claude Code or OpenCode page", () => {
  assert.equal(value(declsOf('body.vscode-high-contrast'), '--at-fill-hover'), 'transparent', 'nothing in the dark one, as the panel');
  assert.equal(value(only('body.vscode-high-contrast-light:not([data-agent="Codex"])'), '--at-fill-hover'), 'var(--vscode-list-hoverBackground)');
});
