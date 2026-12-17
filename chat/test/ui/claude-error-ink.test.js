// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's error ink on a Claude Code or OpenCode page (media/claude-error-ink.css): the panel's formulas
 * for its error colour and for words in it, from the theme's error colour, in a dark, a light and both high contrast
 * themes; an error's severity in a getDiagnostics call's box (media/chat.js showProblems) drawn in it. The sheet comes
 * after chat.css, whose colour for the severity it replaces, and after claude-look.css, whose lift it reads; none of
 * its rules reaches a Codex page, which keeps the theme's error colour, but its tokens, given to a Codex page's shell
 * call's row and request card.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-error-ink.css');

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css` in order, { selector, decl } for each selector of each rule, `decl` its declarations by
   property; at-rules are left out. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    if (!head.startsWith('@')) {
      const decl = {};
      for (const part of text.slice(open + 1, j - 1).split(';')) {
        const c = part.indexOf(':');
        if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
      }
      for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
    }
    i = j;
  }
  return out;
}
const RULES = rulesOf(CSS);
/* What the rules for `selector` in `rules` set, the later over the earlier. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
const NOT_CODEX = ':not([data-agent="Codex"])';
const P = `body${NOT_CODEX}`;
const DARK = `body.vscode-dark${NOT_CODEX}`;
const LIGHT = `body.vscode-light${NOT_CODEX}`;
const HC_LIGHT = `body.vscode-high-contrast-light${NOT_CODEX}`;
const HC_DARK = `body.vscode-high-contrast:not(.vscode-high-contrast-light)${NOT_CODEX}`;
/* The panel's hue rule for a dark theme's error colour: a hue between 20 and 61 turned to 20, a grey one's 17 to 20. */
const DARK_HUE = 'max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1))';

test('the sheet is loaded after chat.css and claude-look.css, and no rule of it reaches a Codex page', () => {
  assert.ok(pageAt('claude-error-ink.css') >= 0, 'the page loads it');
  assert.ok(pageAt('chat.css') >= 0 && pageAt('chat.css') < pageAt('claude-error-ink.css'), 'after chat.css, whose colour for an error it replaces');
  assert.ok(pageAt('claude-look.css') >= 0 && pageAt('claude-look.css') < pageAt('claude-error-ink.css'), 'after claude-look.css, whose lift it reads');
  assert.ok(RULES.length > 0);
  const loose = RULES.filter((r) => !/^body(\.[a-z-]+)*(:not\(\.[a-z-]+\))*:not\(\[data-agent="Codex"\]\)/.test(r.selector)
    && !/^body(\.[a-z-]+)*(:not\(\.[a-z-]+\))*\[data-agent="Codex"\] (\.tool\.cc-shell|\.permission)$/.test(r.selector));
  /* The items for a Codex page set only the tokens. */
  for (const r of RULES.filter((x) => /\[data-agent="Codex"\] \.permission$/.test(x.selector))) {
    assert.ok(Object.keys(r.decl).length > 0 && Object.keys(r.decl).every((k) => k.startsWith('--cc-error')), r.selector);
  }
  assert.deepEqual(loose.map((r) => r.selector), [], 'every rule names a page that is not Codex\'s');
});

test('the error colour is the panel\'s: the theme\'s, its chroma raised and its hue turned to 20 in a dark theme, a grey one made red', () => {
  assert.equal(of(P)['--cc-error'],
    'oklch(from var(--vscode-errorForeground) max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1)))');
  assert.equal(of(DARK)['--cc-error'], `oklch(from var(--vscode-errorForeground) l max(c, .17) ${DARK_HUE} / 1)`);
  assert.equal(of(HC_DARK)['--cc-error'], `oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) ${DARK_HUE} / 1)`, '.01 lighter in a high contrast dark theme');
  for (const s of [LIGHT, HC_LIGHT]) assert.equal(of(s)['--cc-error'], undefined, `${s} keeps the colour of every theme`);
});

test('words in it: .74 to .78 light over the dark page\'s lift, .76 to .82 in a high contrast dark theme, at most .47 in a light one', () => {
  assert.equal(of(P)['--cc-error-text'], 'oklch(from var(--cc-error) clamp(.76, l, .82) max(c, .12) h / 1)');
  assert.equal(of(DARK)['--cc-error-text'],
    'rgb(from color-mix(in srgb, oklch(from var(--cc-error) clamp(.74, l, .78) min(c, .16) h / 1) 67%, var(--cc-lift)) r g b / 1)');
  assert.equal(of(LIGHT)['--cc-error-text'], 'oklab(from var(--cc-error) min(l, .47) a b / 1)');
  assert.equal(of(HC_LIGHT)['--cc-error-text'], 'oklab(from var(--cc-error) min(l, .47) a b / 1)', 'a high contrast light theme as a light one');
  assert.equal(of(HC_DARK)['--cc-error-text'], undefined, 'a high contrast dark theme keeps the words of every theme');
  const look = rulesOf(read('claude-look.css'));
  assert.equal(of(P, look)['--cc-lift'], 'oklch(from var(--at-bg) 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))',
    'the lift it is mixed with, on every page but Codex\'s');
});

test('an error\'s severity in a getDiagnostics call\'s box is drawn in the panel\'s error ink; a Codex page and the other severities keep chat.css\'s colours', () => {
  assert.equal(of(`${P} .tool-out .sev-error`).color, 'var(--cc-error-text)');
  assert.deepEqual(RULES.filter((r) => /\.sev-/.test(r.selector)).map((r) => r.selector), [`${P} .tool-out .sev-error`], 'no other severity');
  const chat = rulesOf(read('chat.css'));
  assert.equal(of('.tool-out .sev-error', chat).color, 'var(--vscode-errorForeground)', 'the theme\'s error colour where the sheet does not reach');
  assert.equal(of('.tool-out .sev-warning', chat).color, 'var(--vscode-editorWarning-foreground)');
  const page = read('chat.js');
  assert.match(page, /el\('span', `problem-sev sev-\$\{r\.severity\.toLowerCase\(\)\}`, r\.severity\)/, 'a problem\'s severity is a span of class sev-<severity>, lower case');
});
