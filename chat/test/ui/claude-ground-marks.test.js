// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The green and red of a change and the well the colours of code are weighed against on a Claude Code or OpenCode
 * page that has a ground (body[data-ground], media/page-ground.js), as the Claude Code panel's new look draws its page
 * then: on the editor's background ('editor') and by the other kind's rules ('both') the green and red are its success
 * and error marks (media/claude-look.css), and a light page's well is the faint one in the side bar too
 * (media/claude-card-diff.css). Read from the sheets' rules for the body, as the page's cascade picks them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, specificity, compare, topLevel } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = ['claude-card-diff.css', 'claude-look.css'];
/* The rules of the two sheets in the order the page loads them. */
const order = pageFiles.STYLES.map((e) => e[1]);
const RULES = SHEETS.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b))
  .flatMap((f) => rulesOf(fs.readFileSync(path.join(MEDIA, f), 'utf8')));

/* Whether compound `c` (classes, attributes and :not() of them, after "body") holds for `body`. */
function holds(c, body) {
  let i = 0;
  while (i < c.length) {
    if (c[i] === '.') { const m = /^\.([\w-]+)/.exec(c.slice(i)); if (!body.classes.includes(m[1])) return false; i += m[0].length; continue; }
    if (c[i] === '[') {
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(c.slice(i));
      const v = body.attrs[m[1]];
      if (v === undefined || (m[2] !== undefined && v !== m[2])) return false;
      i += m[0].length;
      continue;
    }
    const not = /^:(not|is)\(/.exec(c.slice(i));
    if (not) {
      let depth = 1, j = i + not[0].length;
      while (depth) { if (c[j] === '(') depth++; else if (c[j] === ')') depth--; j++; }
      const parts = topLevel(c.slice(i + not[0].length, j - 1)).map((s) => s.trim());
      const any = parts.some((p) => holds(p, body));
      if (not[1] === 'not' ? any : !any) return false;
      i = j;
      continue;
    }
    return null;
  }
  return true;
}
/* Whether `selector` is a rule for the body alone that holds for `body` ({ classes, attrs, place }). */
function forBody(selector, body) {
  const m = /^(?::root(\[data-place="tab"\]|:not\(\[data-place="tab"\]\))? )?body((?:[.[:][^ >+~]*)?)$/.exec(selector);
  if (!m) return false;
  if (m[1] && (m[1] === '[data-place="tab"]') !== (body.place === 'tab')) return false;
  return holds(m[2], body) === true;
}
/* What property `name` comes to on `body`, a var() of the page's own properties (--cc-*) put in; the theme's are left
   as they are. */
function valueOf(name, body, depth = 0) {
  const won = RULES.map((r, i) => ({ r, i })).filter(({ r }) => name in r.decl && forBody(r.selector, body))
    .sort((a, b) => compare(specificity(a.r.selector), specificity(b.r.selector)) || a.i - b.i).pop();
  if (!won) return undefined;
  const v = won.r.decl[name];
  const ref = /^var\((--[\w-]+)(?:, (.*))?\)$/.exec(v);
  if (!ref || !ref[1].startsWith('--cc-') || depth > 6) return v;
  const inner = valueOf(ref[1], body, depth + 1);
  return inner === undefined ? ref[2] : inner;
}

/* The page as the panel measured it, in the side bar: [what, its body's classes (with the other kind's on 'both'), its
   ground, the green, the red, the well]. */
const DARK_RED = 'oklch(from var(--cc-error) clamp(.65, l, .68) max(c, .19) h / 1)';
const LIGHT_RED = 'oklab(from var(--cc-error) min(l, .55) a b / 1)';
const GROUNDED = [
  ['a dark theme with a light side bar', ['vscode-dark'], 'editor', '#5fb983', DARK_RED, '#00000042'],
  ['a light theme with a dark side bar', ['vscode-light'], 'editor', '#2b9459', LIGHT_RED, '#00000008'],
  ['a dark theme with both light, drawn by the light rules', ['vscode-light'], 'both', '#2b9459', LIGHT_RED, '#00000008'],
  ['a light theme with both dark, drawn by the dark rules', ['vscode-dark'], 'both', '#5fb983', DARK_RED, '#00000042'],
];
const pageIn = (classes, ground, place = 'side') => ({ classes, place, attrs: { 'data-agent': 'Claude Code', ...(ground ? { 'data-ground': ground } : {}) } });

test("on the editor's background, and by the other kind's rules, a change's green and red are the success and error marks", () => {
  for (const [what, classes, ground, green, red, well] of GROUNDED) {
    const body = pageIn(classes, ground);
    assert.equal(valueOf('--cc-diff-add', body), green, `${what}: the green`);
    assert.equal(valueOf('--cc-diff-del', body), red, `${what}: the red`);
    assert.equal(valueOf('--cc-code-well', body), well, `${what}: the well the colours of code are weighed against`);
  }
});

test('the error mark is the panel\'s: its error colour at .7 to .78 light, .65 to .68 in a dark theme, at most .55 in a light one', () => {
  assert.equal(valueOf('--cc-error-mark', pageIn([], null)), 'oklch(from var(--cc-error) clamp(.7, l, .78) max(c, .14) h / 1)');
  assert.equal(valueOf('--cc-error-mark', pageIn(['vscode-dark'], null)), DARK_RED);
  assert.equal(valueOf('--cc-error-mark', pageIn(['vscode-light'], null)), LIGHT_RED);
});

test('without a ground, or on the side bar\'s, the green and red and the well are as before, and a Codex page has none of it', () => {
  const gitGreen = /^oklch\(from oklab\(from var\(--vscode-gitDecoration-addedResourceForeground, #5fb983\)/;
  for (const [what, classes, ground, place] of [['dark', ['vscode-dark'], null, 'side'], ['light', ['vscode-light'], null, 'side'], ['light in a tab', ['vscode-light'], null, 'tab'],
    ['a dark theme with a light editor', ['vscode-dark'], 'side-bar', 'side'], ['a dark theme with a light editor, in a tab', ['vscode-dark'], 'side-bar', 'tab']]) {
    const body = pageIn(classes, ground, place);
    assert.match(valueOf('--cc-diff-add', body), gitGreen, `${what}: the theme's green for added files`);
    assert.match(valueOf('--cc-diff-del', body), /gitDecoration-deletedResourceForeground/, `${what}: its red for deleted ones`);
  }
  assert.equal(valueOf('--cc-code-well', pageIn(['vscode-light'], null)), 'var(--vscode-editor-background)', "a light theme's side bar keeps the editor's background as its well");
  assert.equal(valueOf('--cc-code-well', pageIn(['vscode-light'], null, 'tab')), '#00000008', 'and a tab the faint one');
  const codex = { classes: ['vscode-dark'], place: 'side', attrs: { 'data-agent': 'Codex', 'data-ground': 'editor' } };
  assert.equal(valueOf('--cc-diff-add', codex), undefined, 'a Codex page');
});

test('the rules for a ground come after the ones they take the place of, at the same specificity', () => {
  const at = (s) => RULES.findIndex((r) => r.selector === s);
  for (const g of ['editor', 'both']) {
    const s = `body[data-ground="${g}"]:not([data-agent="Codex"])`;
    assert.ok(at(s) > at('body.vscode-dark:not([data-agent="Codex"])') && at(s) > at('body.vscode-light:not([data-agent="Codex"])'), `${g}: after the dark and light themes' green and red`);
    assert.equal(compare(specificity(s), specificity('body.vscode-dark:not([data-agent="Codex"])')), 0);
  }
  const well = ':root:not([data-place="tab"]) body.vscode-light[data-ground]:not([data-agent="Codex"])';
  assert.ok(at(well) > at('body.vscode-light:not([data-agent="Codex"])') && at(well) > at(':root[data-place="tab"] body.vscode-light:not([data-agent="Codex"])'), "the well's after the light theme's and the tab's");
});
