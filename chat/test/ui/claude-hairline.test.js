// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the page's thin lines take their colour from (--at-hairline, --at-hairline-strong, and a quiet button's edge,
 * which is the strong one), as the Claude Code panel's new look works its own out: 11% and 19% of the panel's text
 * colour (--cc-primary: the theme's, lifted to a lightness of at least .79 in a dark theme, held to at most .5 in a light
 * one), not of the theme's own text colour; the contrast border in a high contrast theme. On a Claude Code or an
 * OpenCode page these are declared on the body, where --cc-primary is, so that they are worked out from it there; a
 * Codex page keeps chat.css's, from the theme's text colour on the root.
 *
 * The checks walk the cascade of the page's own style sheets, in the order the page loads them (src/ui/page-files.js),
 * for the root and the body of each kind of page in each kind of theme, and read which declaration of each token wins.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const SHEETS = STYLES.filter(([folder]) => folder === 'media').map(([, file]) => ({ file, text: fs.readFileSync(path.join(ROOT, 'media', file), 'utf8') }));

const TOKENS = ['--at-fg', '--at-hairline', '--at-hairline-strong', '--at-quiet-button-border', '--cc-primary', '--line'];

/* The rules outside any at-rule of `text`, as [{ sel, decls: Map }], comments and strings skipped. */
function topRules(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  const out = [];
  let depth = 0, start = 0, head = '', inAt = false, body = '', quote = '';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; if (depth === 1 && !inAt) body += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; if (depth === 1 && !inAt) body += ch; continue; }
    if (ch === '{') {
      if (depth === 0) { head = src.slice(start, i).trim(); inAt = head.startsWith('@'); body = ''; } else if (depth >= 1 && !inAt) body += ch;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        if (!inAt) {
          const decls = new Map();
          for (const d of body.split(';')) { const k = d.indexOf(':'); if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim()); }
          out.push({ sel: head, decls });
        }
        start = i + 1;
      } else if (!inAt) body += ch;
    } else if (depth === 1 && !inAt) body += ch;
  }
  return out;
}

/* The selectors of a selector list, split at its top-level commas. */
function selectors(list) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* A compound selector of the page's root or body: { el: 'root' | 'body', test(page), spec: [b, c] }; null for a
   compound of any other element. Throws on a part it does not know, so that a new shape of rule for these tokens is not
   passed over. `page` is { classes: Set, agent, look, place }. */
function compound(s) {
  const m = /^(body|html|:root)(.*)$/.exec(s);
  if (!m) return null;
  const el = m[1] === 'body' ? 'body' : 'root';
  let rest = m[2];
  const tests = [];
  let b = m[1] === ':root' ? 1 : 0, c = m[1] === ':root' ? 0 : 1;
  while (rest) {
    let x;
    if ((x = /^\.([\w-]+)/.exec(rest))) { const k = x[1]; tests.push((p) => p.classes.has(k)); b++; }
    else if ((x = /^\[data-agent="([^"]+)"\]/.exec(rest))) { const a = x[1]; tests.push((p) => p.agent === a); b++; }
    else if ((x = /^\[data-look="([^"]+)"\]/.exec(rest))) { const v = x[1]; tests.push((p) => p.look === v); b++; }
    else if ((x = /^\[data-place="([^"]+)"\]/.exec(rest))) { const a = x[1]; tests.push((p) => p.place === a); b++; }
    else if ((x = /^\[data-ground(?:="([^"]+)")?\]/.exec(rest))) { const g = x[1]; tests.push((p) => (g === undefined ? !!p.ground : p.ground === g)); b++; }
    else if ((x = /^:not\(\[data-agent="([^"]+)"\]\)/.exec(rest))) { const a = x[1]; tests.push((p) => p.agent !== a); b++; }
    else if ((x = /^:has\(> body((?:\.[\w-]+|:not\(\[data-agent="[^"]+"\]\)|\[data-agent="[^"]+"\]|\[data-look="[^"]+"\]|\[data-ground(?:="[^"]+")?\])*)\)/.exec(rest)) && el === 'root') {
      const inner = compound(`body${x[1]}`);
      tests.push(inner.test);
      b += inner.spec[0]; c += inner.spec[1];
    } else throw new Error(`a part of ${s} the check does not know: ${rest}`);
    rest = rest.slice(x[0].length);
  }
  return { el, test: (p) => tests.every((t) => t(p)), spec: [b, c] };
}

/* A selector of the root or the body, an ancestor compound of the root before the body's allowed: { el, test, spec }. */
function target(sel) {
  /* Split at the spaces outside brackets, so that `:root:has(> body…)` stays one compound. */
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of sel) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) parts.push(cur);
  const last = compound(parts[parts.length - 1]);
  if (!last) return null;
  if (parts.length === 1) return last;
  if (parts.length === 2 && last.el === 'body') {
    const up = compound(parts[0]);
    if (up && up.el === 'root') return { el: 'body', test: (p) => up.test(p) && last.test(p), spec: [up.spec[0] + last.spec[0], up.spec[1] + last.spec[1]] };
  }
  throw new Error(`a selector for a token the check does not know: ${sel}`);
}

/* Every declaration of the tokens on the root or the body, in cascade order: { file, sel, el, test, spec, order, prop,
   value }. */
const DECLS = [];
SHEETS.forEach(({ file, text }) => {
  for (const r of topRules(text)) {
    const props = TOKENS.filter((t) => r.decls.has(t));
    if (!props.length) continue;
    for (const sel of selectors(r.sel)) {
      const t = target(sel);
      if (!t) continue;
      for (const prop of props) DECLS.push({ file, sel, ...t, order: DECLS.length, prop, value: r.decls.get(prop) });
    }
  }
});

/* The declaration of `prop` that wins on element `el` of page `page`; the body's falls back to the root's, as a custom
   property is inherited. Null when neither has one. */
function wins(page, el, prop) {
  const mine = DECLS.filter((d) => d.el === el && d.prop === prop && d.test(page))
    .sort((x, y) => x.spec[0] - y.spec[0] || x.spec[1] - y.spec[1] || x.order - y.order);
  if (mine.length) return mine[mine.length - 1];
  return el === 'body' ? wins(page, 'root', prop) : null;
}

const THEMES = {
  dark: ['vscode-dark'],
  light: ['vscode-light'],
  'high contrast': ['vscode-high-contrast'],
  'light high contrast': ['vscode-high-contrast', 'vscode-high-contrast-light'],
};
const page = (agent, theme, place = 'tab') => ({ agent, look: agent === 'Codex' ? 'codex' : 'panel', place, classes: new Set(THEMES[theme]) });

const DARK_INK = 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)';
const LIGHT_INK = 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)';
const CONTRAST = 'var(--vscode-contrastBorder)';

test('the page loads chat.css, which has the tokens on the root, before claude-look.css, which has the panel\'s on the body', () => {
  const files = SHEETS.map((s) => s.file);
  assert.ok(files.indexOf('chat.css') >= 0 && files.indexOf('claude-look.css') > files.indexOf('chat.css'));
  assert.ok(DECLS.some((d) => d.file === 'claude-look.css' && d.prop === '--at-hairline'), 'claude-look.css declares the hairline');
});

for (const agent of ['Claude Code', 'OpenCode']) {
  for (const place of ['tab', 'sidebar']) {
    test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page in the ${place}, the hairlines are 11% and 19% of the panel's text colour, declared where it is`, () => {
      for (const [theme, ink] of [['dark', DARK_INK], ['light', LIGHT_INK]]) {
        const p = page(agent, theme, place);
        const hair = wins(p, 'body', '--at-hairline');
        const strong = wins(p, 'body', '--at-hairline-strong');
        const primary = wins(p, 'body', '--cc-primary');
        assert.equal(primary && primary.value, ink, `${theme}: the panel's text colour`);
        assert.equal(hair && hair.value, 'color-mix(in srgb, var(--cc-primary) 11%, transparent)', `${theme}: the hairline`);
        assert.equal(strong && strong.value, 'color-mix(in srgb, var(--cc-primary) 19%, transparent)', `${theme}: the strong hairline`);
        assert.equal(hair.el, 'body', `${theme}: worked out on the body, where the panel's text colour is, not inherited from the root`);
        assert.equal(strong.el, 'body', `${theme}: the strong one too`);
        const quiet = wins(p, 'body', '--at-quiet-button-border');
        assert.deepEqual(quiet && [quiet.el, quiet.value], ['body', 'var(--at-hairline-strong)'], `${theme}: a quiet button's edge, the strong hairline worked out again on the body`);
        const line = wins(p, 'body', '--line');
        assert.deepEqual(line && [line.el, line.value], ['body', 'var(--at-hairline)'], `${theme}: the line the older rules use, the hairline on the body`);
      }
    });
  }
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page in a high contrast theme, both hairlines are the contrast border`, () => {
    for (const theme of ['high contrast', 'light high contrast']) {
      const p = page(agent, theme);
      assert.equal(wins(p, 'body', '--cc-primary').value, 'var(--vscode-foreground)', `${theme}: the panel's text colour is the theme's`);
      assert.equal(wins(p, 'body', '--at-hairline').value, CONTRAST, `${theme}: the hairline`);
      assert.equal(wins(p, 'body', '--at-hairline-strong').value, CONTRAST, `${theme}: the strong hairline`);
      assert.equal(wins(p, 'body', '--at-quiet-button-border').value, 'var(--at-hairline-strong)', `${theme}: a quiet button's edge, the contrast border through the strong hairline`);
    }
  });
}

test("a Codex page keeps chat.css's hairlines, from the theme's own text colour, and its own quiet button edge", () => {
  for (const theme of ['dark', 'light']) {
    const p = page('Codex', theme);
    const hair = wins(p, 'body', '--at-hairline');
    assert.deepEqual([hair.file, hair.el, hair.value], ['chat.css', 'root', 'color-mix(in srgb, var(--at-fg) 11%, transparent)'], theme);
    const strong = wins(p, 'body', '--at-hairline-strong');
    assert.deepEqual([strong.file, strong.el, strong.value], ['chat.css', 'root', 'color-mix(in srgb, var(--at-fg) 19%, transparent)'], theme);
    assert.equal(wins(p, 'root', '--at-fg').value, 'var(--vscode-foreground)', theme);
    assert.equal(wins(p, 'body', '--cc-primary'), null, `${theme}: no panel text colour on a Codex page`);
    assert.equal(wins(p, 'body', '--at-quiet-button-border').value, 'var(--vscode-button-border, transparent)', theme);
  }
  for (const theme of ['high contrast', 'light high contrast']) {
    const p = page('Codex', theme);
    assert.deepEqual([wins(p, 'body', '--at-hairline').file, wins(p, 'body', '--at-hairline').value], ['chat.css', CONTRAST], theme);
    assert.deepEqual([wins(p, 'body', '--at-hairline-strong').file, wins(p, 'body', '--at-hairline-strong').value], ['chat.css', CONTRAST], theme);
  }
});

test("claude-look.css's hairlines are in the rules that reach only a Claude Code or an OpenCode page", () => {
  const mine = DECLS.filter((d) => d.file === 'claude-look.css' && /^--at-/.test(d.prop));
  assert.ok(mine.length >= 5);
  for (const d of mine) {
    assert.match(d.sel, /\[data-look="panel"\]$/, `${d.prop} in ${d.sel}`);
    assert.equal(d.test(page('Codex', 'dark')) || d.test(page('Codex', 'high contrast')), false, `${d.sel} does not reach a Codex page`);
  }
});
