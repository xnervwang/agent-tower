// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's accent is the green of the extension icon's lower left part (media/codex-accent.css): one set of
 * tokens with a value for a dark, a light and a high contrast theme, the theme's focus, button and progress colours
 * pointed at them on a Codex page only. A Claude Code or OpenCode page
 * gets none of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');

/* The rules of a sheet as [selector, body] pairs, comments dropped; nested blocks are not used in these sheets. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
const declOf = (body, prop) => {
  const m = new RegExp(`(?:^|;)\\s*${prop.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+)`).exec(body);
  return m ? m[1].trim() : undefined;
};
const valueIn = (rules, selector, prop) => {
  let v;
  for (const [sel, body] of rules) if (sel === selector && declOf(body, prop) !== undefined) v = declOf(body, prop);
  return v;
};
const codexOnly = (sel) => sel.split(',').every((s) => /\[data-look="codex"\]/.test(s.replace(/:not\([^)]*\)/g, '')));

/* chat.css and a Codex page's green after it, as a page loads them. */
const CHAT = rulesOf(chatText.style() + read('codex-accent.css'));
const TOKENS = ['--cx-green', '--cx-green-deep', '--cx-accent', '--cx-accent-fill', '--cx-on-accent', '--cx-accent-hover'];

test('a Codex page has the icon green as its accent: the green in a dark theme, the deep green in a light one, the theme’s own in a high contrast one', () => {
  const dark = 'body[data-look="codex"]';
  const light = 'body.vscode-light[data-look="codex"]';
  const hc = 'body.vscode-high-contrast[data-look="codex"]';
  assert.equal(resolve(valueIn(CHAT, dark, '--cx-green')), colour('codex', 'icon'));
  assert.equal(resolve(valueIn(CHAT, dark, '--cx-green-deep')), colour('codex', 'deep'));
  assert.equal(valueIn(CHAT, dark, '--cx-accent'), 'var(--cx-green)');
  assert.equal(valueIn(CHAT, dark, '--cx-accent-fill'), 'var(--cx-green)');
  assert.equal(valueIn(CHAT, dark, '--cx-on-accent'), '#07210f', 'near black words on the bright green');
  assert.equal(valueIn(CHAT, light, '--cx-accent'), 'var(--cx-green-deep)');
  assert.equal(valueIn(CHAT, light, '--cx-accent-fill'), 'var(--cx-green-deep)');
  assert.equal(valueIn(CHAT, light, '--cx-on-accent'), '#ffffff', 'white words on the deep green');
  assert.equal(valueIn(CHAT, hc, '--cx-accent'), 'var(--vscode-focusBorder)');
  assert.equal(valueIn(CHAT, hc, '--cx-accent-fill'), 'var(--vscode-button-background)');
  assert.equal(valueIn(CHAT, hc, '--cx-on-accent'), 'var(--vscode-button-foreground)');
});

test('the words on the green can be read: at least 4.5 to 1 against the fill in a dark and a light theme', () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const green = colour('codex', 'icon'), deep = colour('codex', 'deep');
  assert.ok(ratio(green, '#07210f') >= 4.5);
  assert.ok(ratio(deep, '#ffffff') >= 4.5);
  assert.ok(ratio(deep, '#ffffff') > ratio(green, '#ffffff'), 'the deep green is the one for a pale page');
});

test('outside a high contrast theme a Codex page points the theme’s focus, button and progress colours at the tokens', () => {
  const sel = 'body[data-look="codex"]:not(.vscode-high-contrast)';
  assert.equal(valueIn(CHAT, sel, '--vscode-focusBorder'), 'var(--cx-accent)');
  assert.equal(valueIn(CHAT, sel, '--vscode-button-background'), 'var(--cx-accent-fill)');
  assert.equal(valueIn(CHAT, sel, '--vscode-button-foreground'), 'var(--cx-on-accent)');
  assert.equal(valueIn(CHAT, sel, '--vscode-button-hoverBackground'), 'var(--cx-accent-hover)');
  assert.equal(valueIn(CHAT, sel, '--vscode-progressBar-background'), 'var(--cx-accent)');
  assert.equal(valueIn(CHAT, sel, '--at-main-button-fill'), 'var(--cx-accent-fill)');
});

test('in a high contrast theme a Codex page’s stop button stays green, as a Claude Code page’s stays in its clay', () => {
  assert.equal(valueIn(CHAT, 'body.vscode-high-contrast[data-look="codex"] #stop', 'background'), 'var(--cx-green)');
  assert.equal(valueIn(CHAT, 'body.vscode-high-contrast-light[data-look="codex"] #stop', 'background'), 'var(--cx-green-deep)');
});

test('the context ring\'s arc and the map\'s running dots are the page\'s green too', () => {
  assert.equal(valueIn(CHAT, 'body[data-look="codex"]:not(.vscode-high-contrast) .ring .fill', 'stroke'), 'var(--cx-accent)');
  assert.equal(valueIn(CHAT, 'body[data-look="codex"] #background[data-dot="working"] > summary::before, body[data-look="codex"] .map-dot.dot-working', 'background'), 'var(--cx-green)');
  assert.equal(valueIn(CHAT, 'body[data-look="codex"] .map-dot.dot-background', 'border-color'), 'var(--cx-green)');
});

test('a Claude Code or OpenCode page gets none of it: every rule that sets or repoints these colours is on a Codex page only', () => {
  for (const name of fs.readdirSync(MEDIA).filter((n) => n.endsWith('.css'))) {
    for (const [sel, body] of rulesOf(read(name))) {
      const sets = TOKENS.some((t) => declOf(body, t) !== undefined) || /var\(--cx-(accent|on-accent|green)/.test(body);
      if (sets) assert.ok(codexOnly(sel), `${name}: ${sel}`);
      if (/--vscode-(focusBorder|button-background)\s*:/.test(body)) assert.ok(codexOnly(sel), `${name} repoints a theme colour on ${sel}`);
    }
  }
});
