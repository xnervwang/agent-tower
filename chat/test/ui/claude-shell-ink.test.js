// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ink of a shell call's command on its row on every agent's page (media/claude-row-look.css), as the
 * Claude Code panel draws a Bash row's command: the panel's reading ink (claude-look.css --cc-ink-read), worked out
 * from the theme's text colour. In a dark theme that colour at a lightness of at least .79 (when it is over .45), then
 * .07 lighter up to .9; in a light one at most .5 (when it is under .73), then .04 darker down to .24; in a high
 * contrast one the text colour itself. The rule comes after chat.css, whose rules for the row leave the command in the
 * text colour, reaches every agent's page and leaves the "$ " and what the command printed alone; no sheet after it
 * draws the command in another colour. The inks it gives are worked out here from the formulas the sheet declares.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt, ORDER } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const ROW = read('claude-row-look.css');
const LOOK = read('claude-look.css');
const CHAT = chatText.style();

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
   property; the rules inside an at-rule are read as the others. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const inner = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(inner);
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((x) => x.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
      }
      i = j;
    }
  };
  walk(text);
  return out;
}
/* What the rules of `css` for `selector` set, the later over the earlier. */
const of = (css, selector) => Object.assign({}, ...rulesOf(css).filter((r) => r.selector === selector).map((r) => r.decl));

const NOT_CODEX = '[data-look="panel"]';
const COMMAND = 'body[data-agent] .tool.cc-shell .tool-in pre';

/* ---------- the inks, worked out from the sheet's formulas for a grey text colour ---------- */

/* A grey's lightness in Oklab, from its sRGB level 0..255, and back: for a grey, L is the cube root of the linear
   level. */
const linear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const srgb = (y) => { const c = y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, c)) * 255); };
const lightnessOf = (level) => Math.cbrt(linear(level));
const levelOf = (l) => srgb(l ** 3);

/* The lightness expression `expr` of a relative oklab() colour, worked out for the lightness `l` of its source: only
   numbers, l, + - * /, brackets and max(), min(), clamp(). */
function lightness(expr, l) {
  const js = expr.replace(/\bl\b/g, `(${l})`);
  assert.match(js, /^[\d.\s+\-*/(),a-z]*$/, `a lightness made of numbers and max(), min(), clamp(): ${expr}`);
  for (const w of js.match(/[a-z]+/g) || []) assert.ok(['max', 'min', 'clamp'].includes(w), `no ${w}() in ${expr}`);
  // eslint-disable-next-line no-new-func
  return Function('max', 'min', 'clamp', `return ${js};`)(Math.max, Math.min, (lo, v, hi) => Math.max(lo, Math.min(v, hi)));
}

/* The lightness that custom property `name` gives in token set `vars`, for a grey text colour of lightness `fg`: each
   value is var(--x), var(--x, fallback) or oklab(from var(--x) <lightness> a b) with an optional alpha of 1. */
function resolve(vars, name, fg, seen = []) {
  if (name === '--vscode-foreground') return fg;
  assert.ok(!seen.includes(name), `no loop through ${name}`);
  const v = vars[name];
  assert.ok(typeof v === 'string', `${name} is declared`);
  let m = /^var\((--[\w-]+)(?:,.*)?\)$/.exec(v);
  if (m) return resolve(vars, m[1], fg, [...seen, name]);
  m = /^oklab\(from var\((--[\w-]+)\) (.+) a b(?: \/ 1)?\)$/.exec(v);
  assert.ok(m, `${name} is a relative oklab() of a lightness: ${v}`);
  return lightness(m[2], resolve(vars, m[1], fg, [...seen, name]));
}
const BASE = `body${NOT_CODEX}`;
const TOKENS = {
  dark: of(LOOK, BASE),
  light: { ...of(LOOK, BASE), ...of(LOOK, `body.vscode-light${NOT_CODEX}`) },
  hc: { ...of(LOOK, BASE), ...of(LOOK, `body.vscode-high-contrast${NOT_CODEX}`) },
};
/* The sRGB level of the command's ink in theme kind `kind` for a grey text colour of level `fg`. */
const ink = (kind, fg) => levelOf(resolve(TOKENS[kind], '--cc-ink-read', lightnessOf(fg)));

test('a shell call\'s command is drawn in the panel\'s reading ink, on every agent\'s page', () => {
  const rules = rulesOf(ROW).filter((r) => r.selector.includes('.cc-shell') && r.decl.color !== undefined);
  assert.deepEqual(rules.map((r) => r.selector), [COMMAND], 'one rule colours the shell call\'s row, on a Codex page too');
  assert.match(rulesOf(LOOK).filter((r) => r.selector === 'body[data-look="codex"] .tool.cc-shell').map((r) => r.decl['--cc-ink-read'] || '').join(''), /^oklab\(/,
    'a Codex page sets that ink on a shell call\'s row');
  assert.deepEqual(of(ROW, COMMAND), { color: 'var(--cc-ink-read, var(--vscode-foreground))' }, 'its colour alone, the reading ink');
});

test('the sheet comes after chat.css and claude-look.css, and chat.css leaves the command in the text colour', () => {
  assert.ok(pageAt('chat.css') >= 0 && pageAt('chat.css') < pageAt('claude-row-look.css'), 'after chat.css, whose rules for the row it adds to');
  assert.ok(pageAt('claude-look.css') >= 0, 'the page loads claude-look.css, which declares the ink');
  const chatSets = rulesOf(CHAT).filter((r) => /\.tool-(?:in|row)(?: [\w.-]+)* pre$/.test(r.selector) && r.decl.color);
  assert.deepEqual(chatSets.map((r) => r.selector), [], 'no rule of chat.css gives the command a colour of its own');
  assert.equal(of(CHAT, '.tool.cc-shell .tool-in pre::before').color, 'var(--muted)', 'the "$ " has a colour of its own, which the command\'s does not reach');
});

test('no sheet after it draws a shell call\'s command in another colour', () => {
  const after = ORDER.slice(pageAt('claude-row-look.css') + 1).filter((f) => f.endsWith('.css') && !/^codex-/.test(f));
  const over = [];
  for (const f of after) {
    for (const r of rulesOf(read(f))) {
      if (r.decl.color && /(?:\.tool-in|\.tool-row|\.cc-shell)(?: [\w.-]+)* pre$/.test(r.selector)) over.push(`${f}: ${r.selector}`);
    }
  }
  assert.deepEqual(over, []);
});

test('the reading ink is the panel\'s: lighter in a dark theme, darker in a light one, the text colour in a high contrast one', () => {
  assert.equal(TOKENS.dark['--cc-primary'], 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)');
  assert.equal(TOKENS.dark['--cc-ink-read'], 'oklab(from var(--cc-primary) max(l, min(l + .07, .9)) a b / 1)');
  assert.equal(TOKENS.light['--cc-primary'], 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)');
  assert.equal(TOKENS.light['--cc-ink-read'], 'oklab(from var(--cc-primary) min(l, max(l - .04, .24)) a b / 1)');
  assert.equal(TOKENS.hc['--cc-primary'], 'var(--vscode-foreground)');
  assert.equal(TOKENS.hc['--cc-ink-read'], 'var(--cc-primary)');
});

test('Dark 2026\'s text (#bfbfbf, 191) gives a command at 214, as the panel draws it, where the text colour was 191', () => {
  assert.equal(Math.round(lightnessOf(0xbf) * 1000) / 1000, 0.805);
  assert.equal(ink('dark', 0xbf), 214);
  assert.equal(Math.round(resolve(TOKENS.dark, '--cc-ink-read', lightnessOf(0xbf)) * 1000) / 1000, 0.875);
});

test('in a dark theme a text colour under .79 is lifted to .79 first, and the ink is at most .9', () => {
  assert.equal(levelOf(0.86), ink('dark', 0x8a), 'a mid grey (#8a8a8a) gives .79 + .07');
  assert.ok(ink('dark', 0x8a) > 0xbf, 'lighter than Dark 2026\'s own text');
  assert.equal(ink('dark', 0xcc), levelOf(0.9), 'Dark Modern\'s text (#cccccc) is held to .9');
  assert.equal(ink('dark', 0xff), 255, 'white stays white');
});

test('Light 2026\'s text (#202020, 32) gives a command at 31, its lightness held at .24; a mid grey one is .04 darker', () => {
  assert.equal(ink('light', 0x20), 31);
  assert.equal(levelOf(lightnessOf(0x3b) - 0.04), ink('light', 0x3b), 'Light Modern\'s text (#3b3b3b) is .04 darker');
  assert.ok(ink('light', 0x3b) < 0x3b);
});

test('in a high contrast theme the command is in the text colour itself', () => {
  for (const fg of [0xff, 0x29, 0x80]) assert.equal(ink('hc', fg), fg);
});
