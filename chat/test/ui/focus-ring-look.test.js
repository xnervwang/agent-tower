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

test("in a high contrast theme a quiet button takes no fill under the pointer, and a request's answer the hover fill framed in the focus colour", () => {
  assert.equal(value(ROOT, '--at-quiet-button-hover'), 'var(--vscode-button-secondaryHoverBackground, var(--at-fill-hover))');
  assert.equal(value(declsOf('body.vscode-high-contrast:not([data-agent="Codex"])'), '--at-quiet-button-hover'), 'transparent',
    'the theme has no hover colour for a quiet button there, and the panel gives it none');
  const over = only('body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]:hover:enabled', LOOK);
  assert.deepEqual([value(over, 'background'), value(over, 'box-shadow')], ['var(--at-fill-hover)', 'inset 0 0 0 1px var(--at-accent)']);
  const at = (s) => LOOK.findIndex(([x]) => x === s);
  assert.ok(at('body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]:hover:enabled')
    > at('body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button.primary[data-decision]'), 'after the answers\' frames there');
});

test("in a light high contrast theme the hover fill is the list's hover fill, on a Claude Code or OpenCode page", () => {
  assert.equal(value(declsOf('body.vscode-high-contrast'), '--at-fill-hover'), 'transparent', 'nothing in the dark one, as the panel');
  assert.equal(value(only('body.vscode-high-contrast-light:not([data-agent="Codex"])'), '--at-fill-hover'), 'var(--vscode-list-hoverBackground)');
});

test("the focus ring is 1px of the accent, 2px in a high contrast theme, on a Claude Code or OpenCode page, and 1px of the theme's own accent on a Codex page", () => {
  assert.equal(value(declsOf(TOKENS), '--at-focus-outline'), '1px solid var(--at-accent)');
  assert.equal(value(declsOf('body.vscode-high-contrast:not([data-agent="Codex"])'), '--at-focus-outline'), '2px solid var(--at-accent)');
  const setters = CHAT.filter(([, d]) => /--at-focus-outline\s*:/.test(d)).map(([s]) => s);
  assert.deepEqual(setters, [TOKENS, 'body.vscode-high-contrast:not([data-agent="Codex"])', 'body[data-agent="Codex"]'], 'a Codex page sets its own');
  /* A Codex page points the theme's focus colour at its green on its body; its ring takes the theme's own accent,
     worked out on the root. */
  assert.equal(value(declsOf('body[data-agent="Codex"]'), '--at-focus-outline'), '1px solid var(--at-theme-accent)');
  assert.equal(value(declsOf(':root'), '--at-theme-accent'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))');
});

test('a button, a list box, a summary and a field are ringed 1px outside them, a link too with corners of 4px', () => {
  const ring = only('button:focus-visible, select:focus-visible, summary:focus-visible, input:focus-visible');
  assert.equal(value(ring, 'outline'), 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))');
  assert.equal(value(ring, 'outline-offset'), '1px');
  const link = only(':where(body:not([data-agent="Codex"])) a:focus-visible');
  assert.deepEqual([value(link, 'outline'), value(link, 'outline-offset'), value(link, 'border-radius')], ['var(--at-focus-outline)', '1px', '4px'],
    "the panel's ring for a link, not the webview's own");
});

test("a request card's answer with the focus on it is ringed 1px inside it, where the lit answer's ring is, 2px outside it in high contrast", () => {
  const ring = only('body[data-agent]:not(.vscode-high-contrast) .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]:focus', LOOK);
  assert.deepEqual([value(ring, 'outline'), value(ring, 'outline-offset')], ['1px solid var(--at-accent)', '-1px'], 'as the panel rings the answer the focus is on, and no ring outside it');
  const hc = only('body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]:focus', LOOK);
  assert.deepEqual([value(hc, 'outline'), value(hc, 'outline-offset')], ['2px solid var(--vscode-focusBorder)', '1px']);
});

test("the mode menu's row under the pointer or the keys is on the menu's fill, and the keys' row ringed 2px inside it", () => {
  const fill = only('.mode-menu .mode-row:hover, .mode-menu .mode-row:focus-visible');
  assert.equal(value(fill, 'background'), 'var(--at-fill)', 'the control\'s light fill, as the panel fills a menu\'s row');
  const ring = only('.mode-menu .mode-row:focus-visible');
  assert.deepEqual([value(ring, 'outline'), value(ring, 'outline-offset')], ['var(--at-focus-outline, 1px solid var(--vscode-focusBorder))', '-2px']);
  assert.equal(value(only('body.vscode-high-contrast .mode-menu .mode-row:not(.off):is(:hover, :focus-visible)'), 'background'), 'var(--vscode-list-hoverBackground)',
    "the list's hover fill in a high contrast theme");
});

test("no ring on a Claude Code or OpenCode page's sheets is drawn in the theme's focus colour as it is", () => {
  const raw = [];
  for (const f of fs.readdirSync(MEDIA).filter((x) => x.endsWith('.css') && !x.startsWith('codex'))) {
    for (const [s, d] of rules(read(f))) if (/:focus/.test(s) && /outline\s*:\s*1px solid var\(--vscode-focusBorder\)/.test(d)) raw.push(`${f}: ${s}`);
  }
  assert.deepEqual(raw, [], 'each takes --at-focus-outline, and the theme\'s focus colour only where that is unset (a Codex page)');
});

test("a switch's row in the model menu or the command menu is on the menu's fill under the pointer, dashed in the focus colour in high contrast", () => {
  const ROW = ':is(#modelMenu .model-switch, #menu .menu-item.menu-switch)';
  assert.equal(value(only(`body:not([data-agent="Codex"]) ${ROW}:is(:hover, :focus-visible)`, LOOK), 'background'), 'var(--at-fill)',
    "the control's light fill, none in a high contrast theme (where --at-fill is clear), as the panel fills its menus' rows");
  const dashed = only(`body.vscode-high-contrast:not([data-agent="Codex"]) ${ROW}:hover:not(:focus-visible)`, LOOK);
  assert.deepEqual([value(dashed, 'outline'), value(dashed, 'outline-offset')], ['1px dashed var(--at-accent)', '-1px']);
  assert.equal(value(only('body:not([data-agent="Codex"]) #modelMenu .model-switch:focus-visible', LOOK), 'outline-offset'), '-2px', "with the keys on it ringed 2px inside it, as a menu's row");
});
