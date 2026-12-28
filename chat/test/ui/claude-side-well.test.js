// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The well of a control on a Claude Code or OpenCode page (--cc-well, media/claude-look.css) by where the page is and
 * the theme's kind, as the Claude Code panel's new look lays its well on the page's body: in a light theme the
 * editor's background outside a tab (the side bar, the panel) and a faint dark tint in a tab; a dark tint in a dark
 * theme, a faint light one in a tab; nothing in a high contrast theme, the light one included. A Codex page has none.
 * The colours of code are weighed against that same well (--cc-code-well, media/claude-card-diff.css), so in a light
 * theme's side bar against the editor's background. The model menu's switch reads it.
 *
 * The cascade is worked out from the page's sheets alone, in the order the page loads them: which of their rules for
 * the two properties reach the page's root and body for each place, theme and agent, the more specific over the less
 * and the later over the earlier.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PROPS = ['--cc-well', '--cc-code-well'];

/* The selectors of selector list `head`, split at its commas outside brackets. */
function selectorsOf(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map((s) => s.replace(/\s+/g, ' '));
}
/* Sheet `css`'s rules that set one of PROPS: { sheet, media, selector, decl }, one for each selector of a rule, in order;
   `media` is the condition of the @media block a rule is in, '' for none. */
function wellRules(sheet, css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) read(inner, head.replace(/^@media\s*/, ''));
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0 && PROPS.includes(part.slice(0, at).trim())) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim();
        }
        if (Object.keys(decl).length) for (const selector of selectorsOf(head)) out.push({ sheet, media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}

/* The simple selectors of compound selector `text`, or null when it holds one this test does not read. */
const SIMPLE = /^(?::root|html|body|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\]|:not\((?:\.[\w-]+|\[[\w-]+(?:="[^"]*")?\])\))/;
function simples(text) {
  const out = [];
  for (let rest = text; rest; ) {
    const m = SIMPLE.exec(rest);
    if (!m) return null;
    out.push(m[0]);
    rest = rest.slice(m[0].length);
  }
  return out;
}
/* Whether element `el` ({ tag, classes, attrs }) matches simple selector `s`, and how specific `s` is. */
function matches(el, s) {
  if (s === ':root') return el.tag === 'html';
  if (s === 'html' || s === 'body') return el.tag === s;
  if (s.startsWith('.')) return el.classes.includes(s.slice(1));
  if (s.startsWith(':not(')) return !matches(el, s.slice(5, -1));
  const [, name, value] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(s);
  return value === undefined ? name in el.attrs : el.attrs[name] === value;
}
const weight = (s) => (s === 'html' || s === 'body' ? [0, 0, 1] : s.startsWith(':not(') ? weight(s.slice(5, -1)) : [0, 1, 0]);
/* Selector `selector` read as a body, or a root and the body under it: { root, body } lists of simple selectors, or
   null when it is not of that shape. */
function shapeOf(selector) {
  const parts = selector.split(' ');
  const body = simples(parts[parts.length - 1]);
  const root = parts.length === 2 ? simples(parts[0]) : [];
  if (parts.length > 2 || !body || !root || body[0] !== 'body' || (parts.length === 2 && root[0] !== ':root')) return null;
  return { root, body };
}

const SHEETS = pageFiles.STYLES.map((s) => s[1]).filter((f) => ['claude-look.css', 'claude-card-diff.css'].includes(f));
const ALL = SHEETS.flatMap((f) => wellRules(f, fs.readFileSync(path.join(MEDIA, f), 'utf8')));
/* On a Codex page only a shell call's row and a request card have the well: these rules set it on the row or the card
   rather than on the body, and the card takes the row's values (codex-panel-cx101shared4.test.js checks the card). */
const SHELL = ' .tool.cc-shell';
const inShell = (r) => r.selector.endsWith(SHELL) && /\[data-look="(?:codex|panel)"\]/.test(r.selector);
const inCard = (r) => r.selector.endsWith(' .permission') && /\[data-look="(?:codex|panel)"\]/.test(r.selector);
const RULES = ALL.filter((r) => !inShell(r) && !inCard(r));
const SHELL_RULES = ALL.filter(inShell).map((r) => ({ ...r, selector: r.selector.slice(0, -SHELL.length) }));

/* What property `prop` is on the body of a page in place `place` ('tab' or 'sidebar') with body classes `classes`, of
   agent `agent`: the value the rule that wins sets, or null when none sets it. */
function valueOn(prop, { place, classes, agent }, rules = RULES) {
  const root = { tag: 'html', classes: [], attrs: { 'data-place': place, lang: 'en' } };
  const body = { tag: 'body', classes, attrs: { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' } };
  const order = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  let best = null;
  for (const r of rules) {
    if (!(prop in r.decl)) continue;
    const s = shapeOf(r.selector);
    if (!s.root.every((x) => matches(root, x)) || !s.body.every((x) => matches(body, x))) continue;
    const w = [...s.root, ...s.body].map(weight).reduce((a, b) => a.map((v, i) => v + b[i]), [0, 0, 0]);
    /* As specific as the best so far or more: a later rule as specific wins. */
    if (!best || order(w, best.w) >= 0) best = { w, value: r.decl[prop] };
  }
  return best ? best.value : null;
}

const KINDS = Object.freeze({ light: ['vscode-light'], dark: ['vscode-dark'], hc: ['vscode-high-contrast'], 'hc-light': ['vscode-high-contrast', 'vscode-high-contrast-light'] });
const EDITOR = 'var(--vscode-editor-background)';

test('the rules that set the well are on the page\'s body, under the root where they depend on the place, and none in a media block', () => {
  assert.ok(SHEETS.length === 2, 'the page loads both sheets');
  assert.ok(RULES.some((r) => '--cc-well' in r.decl) && RULES.some((r) => '--cc-code-well' in r.decl), 'they set both properties');
  assert.deepEqual(RULES.filter((r) => r.media || !shapeOf(r.selector)).map((r) => `${r.sheet}: ${r.selector}`), [],
    'each is a body, or a root and the body under it, so that the well is the page\'s and not one part\'s of it');
  assert.deepEqual(SHELL_RULES.filter((r) => r.media || !shapeOf(r.selector)).map((r) => `${r.sheet}: ${r.selector}`), [],
    'and so is each rule for a Codex page\'s shell call\'s row, under the same body, or root and body');
  assert.ok(SHELL_RULES.length > 0);
});

test('in a light theme the well is the editor\'s background outside a tab and a faint dark tint in one, as on the panel', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.equal(valueOn('--cc-well', { place: 'sidebar', classes: KINDS.light, agent }), EDITOR, `${agent}, in the side bar`);
    assert.equal(valueOn('--cc-well', { place: 'tab', classes: KINDS.light, agent }), '#00000008', `${agent}, in a tab`);
  }
});

test('in a dark theme the well is a dark tint outside a tab and a faint light one in a tab, and nothing in high contrast', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.equal(valueOn('--cc-well', { place: 'sidebar', classes: KINDS.dark, agent }), '#00000042', `${agent}, dark, in the side bar`);
    assert.equal(valueOn('--cc-well', { place: 'tab', classes: KINDS.dark, agent }), '#ffffff0b', `${agent}, dark, in a tab`);
    for (const kind of ['hc', 'hc-light']) {
      for (const place of ['sidebar', 'tab']) assert.equal(valueOn('--cc-well', { place, classes: KINDS[kind], agent }), 'transparent', `${agent}, ${kind}, ${place}`);
    }
  }
});

test('a Codex page gets the well from these sheets only on a shell call\'s row, where it is a Claude Code page\'s well', () => {
  for (const kind of Object.keys(KINDS)) {
    for (const place of ['sidebar', 'tab']) {
      assert.equal(valueOn('--cc-well', { place, classes: KINDS[kind], agent: 'Codex' }), null, `${kind}, ${place}`);
      assert.equal(valueOn('--cc-well', { place, classes: KINDS[kind], agent: 'Codex' }, SHELL_RULES),
        valueOn('--cc-well', { place, classes: KINDS[kind], agent: 'Claude Code' }), `a shell call's row, ${kind}, ${place}`);
    }
  }
});

test('the colours of code are weighed against the page\'s well wherever the page is, the editor\'s background in a light side bar', () => {
  for (const kind of Object.keys(KINDS)) {
    for (const place of ['sidebar', 'tab']) {
      assert.equal(valueOn('--cc-code-well', { place, classes: KINDS[kind], agent: 'Claude Code' }), 'var(--cc-well, transparent)', `${kind}, ${place}`);
    }
  }
  /* The ground of a light side bar: the side bar's background under the editor's, which covers it. */
  const ground = CD.groundOf({ getComputedStyle: () => ({ getPropertyValue: (k) => ({ '--at-bg': '#f8f8f8', '--cc-code-well': '#ffffff' })[k] || '' }) }, {});
  assert.deepEqual(ground.map((v) => Math.round(v * 255)), [255, 255, 255]);
});

test('a switch, while off, is drawn on the page\'s well, the model menu\'s and the command menu\'s alike', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');
  assert.match(css, /\nbody\[data-look="panel"\] \.switch-track:not\(\.on\) \{\n {2}background: var\(--cc-well\);/);
});
