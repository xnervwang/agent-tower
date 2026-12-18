// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The track of a switch that is on, on a Claude Code or OpenCode page, as the Claude Code panel's new look fills it in
 * every menu (media/claude-look.css): with the effort slider's fill (media/effort-slider.css), the page's accent at a
 * lightness of at most .66 with a tenth of the theme's colour for an active option in it in a dark theme, the accent
 * alone in a light one, the colour for an active option alone in a high contrast one; Ultracode's switch in Ultracode's
 * colour, in the model menu and in the command menu alike. A Codex page keeps the button's colour. The rules that reach
 * a track are taken from the page's own sheets in the order the page loads them and stacked by specificity and order,
 * so that what is asserted is the track's fill on the page rather than the words of one rule.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* ---------- the page's sheets ---------- */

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
/* A sheet's rules in order: { sheet, media, selector, decl }, `media` the condition of the at-rule block a rule is in
   ('' for none). */
function rulesOf(css, sheet) {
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
      if (head.startsWith('@keyframes')) { /* frames, not rules */ } else if (head.startsWith('@')) read(inner, `${media} ${head}`.trim());
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ sheet, media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const SHEETS = pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0]));
const RULES = SHEETS.flatMap(([folder, file]) => rulesOf(fs.readFileSync(path.join(ROOT, ...pageFiles.FOLDERS[folder], file), 'utf8'), file));

/* ---------- a selector matcher for the elements below ---------- */

/* An element: { tag, id, classes, attrs, parent }, with no state (no pointer over it, no focus in it). */
const node = (tag, { id = '', classes = [], attrs = {} } = {}, parent = null) => ({ tag, id, classes: new Set(classes), attrs, parent });
const add = (a, b) => a.map((n, k) => n + b[k]);
const later = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

/* One compound selector as { spec, test }: a tag, classes, an id, attribute tests, :root, :not(), :is() and :where() of
   lists of these; any other pseudo-class names a state these elements are not in, and a pseudo-element is not them. */
function compound(src) {
  const parts = [];
  let i = 0;
  const name = () => { const m = /^[\w-]+/.exec(src.slice(i)); assert.ok(m, `a name in "${src}" at ${i}`); i += m[0].length; return m[0]; };
  const args = () => {
    let depth = 0, j = i;
    for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')' && --depth === 0) break; }
    const inner = src.slice(src.indexOf('(', i) + 1, j);
    i = j + 1;
    return topLevel(inner).map((s) => selector(s.trim()));
  };
  if (/^[a-z]/.test(src)) { const tag = name(); parts.push({ spec: [0, 0, 1], test: (e) => e.tag === tag }); }
  if (src[i] === '*') i++;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '.') { i++; const c = name(); parts.push({ spec: [0, 1, 0], test: (e) => e.classes.has(c) }); } else if (ch === '#') {
      i++; const d = name(); parts.push({ spec: [1, 0, 0], test: (e) => e.id === d });
    } else if (ch === '[') {
      const end = src.indexOf(']', i);
      const m = /^\[([\w-]+)(?:([~|^$*]?)="?([^"\]]*)"?)?\]$/.exec(src.slice(i, end + 1));
      assert.ok(m, `an attribute test in "${src}"`);
      i = end + 1;
      /* Only presence and equality are read; the elements here carry no value another operator would match. */
      parts.push({ spec: [0, 1, 0], test: (e) => (m[3] === undefined ? m[1] in e.attrs : !m[2] && e.attrs[m[1]] === m[3]) });
    } else if (src.startsWith('::', i)) { i += 2; name(); if (src[i] === '(') args(); parts.push({ spec: [0, 0, 1], test: () => false }); } else if (ch === ':') {
      i++;
      const p = name();
      if (src[i] !== '(') { parts.push({ spec: [0, 1, 0], test: p === 'root' ? (e) => e.tag === 'html' : () => false }); continue; }
      const list = args();
      const most = list.map((s) => s.spec).sort(later).pop();
      if (p === 'not') parts.push({ spec: most, test: (e) => !list.some((s) => s.test(e)) });
      else if (p === 'is' || p === 'where') parts.push({ spec: p === 'is' ? most : [0, 0, 0], test: (e) => list.some((s) => s.test(e)) });
      else parts.push({ spec: [0, 1, 0], test: () => false });
    } else assert.fail(`a selector this test does not read: "${src}"`);
  }
  return { spec: parts.reduce((a, p) => add(a, p.spec), [0, 0, 0]), test: (e) => parts.every((p) => p.test(e)) };
}
/* Selector `src` split at the spaces outside brackets and quotes, each combinator a part of its own. */
function tokensOf(src) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  const flush = () => { if (cur) out.push(cur); cur = ''; };
  for (const ch of src) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) { flush(); if (!/\s/.test(ch)) out.push(ch); continue; }
    cur += ch;
  }
  flush();
  return out;
}
/* A whole selector: compounds joined by descendant and child combinators, read from the subject leftwards; a sibling
   combinator names an element these pages do not have beside the track. */
function selector(src) {
  const tokens = tokensOf(src);
  const steps = [];
  let comb = null;
  for (const t of tokens) { if (t === '>') comb = '>'; else if (t === '+' || t === '~') comb = t; else { steps.push({ comb, c: compound(t) }); comb = ' '; } }
  const spec = steps.reduce((a, s) => add(a, s.c.spec), [0, 0, 0]);
  const matchFrom = (e, k) => {
    if (!steps[k].c.test(e)) return false;
    if (k === 0) return true;
    if (steps[k].comb === '+' || steps[k].comb === '~') return false;
    if (steps[k].comb === '>') return !!e.parent && matchFrom(e.parent, k - 1);
    for (let p = e.parent; p; p = p.parent) if (matchFrom(p, k - 1)) return true;
    return false;
  };
  return { spec, test: (e) => matchFrom(e, steps.length - 1) };
}

/* What the page's rules outside any at-rule give element `e` for property `prop`, among the rules whose selector names
   `word`: the winner by specificity, then by order. */
function valueOf(e, prop, word) {
  let won = null;
  RULES.forEach((r, order) => {
    if (r.media || !r.selector.includes(word) || !(prop in r.decl)) return;
    const s = selector(r.selector);
    if (!s.test(e)) return;
    if (!won || later(s.spec, won.spec) > 0 || (later(s.spec, won.spec) === 0 && order > won.order)) won = { value: r.decl[prop], spec: s.spec, order, rule: `${r.sheet}: ${r.selector}` };
  });
  return won;
}

/* A page for `agent` in a theme of kind `kind` (VS Code puts vscode-dark, vscode-light, vscode-high-contrast and, with
   it, vscode-high-contrast-light on the body), in the side bar or a tab, with the model menu's effort slider and its
   switches (Ultracode's, Thinking's) and a switch in the command menu (Ultracode's, or another's such as Focus view). */
function pageWith(agent, kind, place = 'sidebar') {
  const themes = { dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], hcLight: ['vscode-high-contrast', 'vscode-high-contrast-light'] }[kind];
  const html = node('html', { attrs: { 'data-place': place } });
  const body = node('body', { classes: themes, attrs: { 'data-agent': agent } }, html);
  const menu = node('div', { id: 'modelMenu', classes: ['model-menu'] }, body);
  const effortBox = node('div', { classes: ['model-effort-box'] }, menu);
  const slider = node('div', { classes: ['model-effort-steps'], attrs: { role: 'slider' } }, effortBox);
  const box = node('div', { classes: ['model-switch-box'] }, menu);
  const modelRow = node('button', { classes: ['model-switch'], attrs: { role: 'switch' } }, box);
  const cmd = node('div', { id: 'menu', attrs: { role: 'listbox' } }, body);
  const cmdRow = node('div', { classes: ['menu-item', 'slash', 'panel', 'menu-switch'], attrs: { role: 'option' } }, cmd);
  const track = (row, on, ultracode) => node('span', { classes: ['switch-track', ...(on ? ['on'] : []), ...(ultracode ? ['ultracode'] : [])] }, row);
  return { html, body, slider, model: (on, ultracode) => track(modelRow, on, ultracode), cmd: (on, ultracode) => track(cmdRow, on, ultracode) };
}
const fill = (e) => (valueOf(e, 'background', '.switch-track') || {}).value;

const DARK = 'color-mix(in oklab, var(--vscode-inputOption-activeBorder, var(--at-accent)) 10%, oklab(from var(--at-accent) min(l, .66) a b / 1))';
const LIGHT = 'oklab(from var(--at-accent) min(l, .66) a b / 1)';
const HC = 'var(--vscode-inputOption-activeBorder, var(--at-accent))';
const ULTRACODE = 'var(--vscode-charts-purple, #a855f7)';
const KINDS = { dark: DARK, light: LIGHT, hc: HC, hcLight: HC };

/* ---------- the track ---------- */

test('a switch that is on is filled as the panel fills it: the accent with a tenth of the active option colour in a dark theme, the accent alone in a light one, that colour alone in a high contrast one; on an OpenCode page in its blue outside a high contrast theme', () => {
  for (const [kind, panel] of Object.entries(KINDS)) {
    for (const agent of ['Claude Code', 'OpenCode']) {
      const want = agent === 'OpenCode' && (kind === 'dark' || kind === 'light') ? 'var(--at-page-fill)' : panel;
      for (const place of ['sidebar', 'tab']) {
        const page = pageWith(agent, kind, place);
        for (const [where, track] of [['the model menu (Thinking)', page.model(true, false)], ['the command menu (Focus view, Switch models)', page.cmd(true, false)]]) {
          assert.equal(fill(track), want, `${agent}, ${kind}, ${place}, ${where}`);
        }
      }
    }
  }
});

test("Ultracode's switch that is on keeps Ultracode's colour, in the model menu and in the command menu, in every theme", () => {
  for (const kind of Object.keys(KINDS)) {
    for (const agent of ['Claude Code', 'OpenCode']) {
      const page = pageWith(agent, kind);
      assert.equal(fill(page.model(true, true)), ULTRACODE, `${agent}, ${kind}, the model menu`);
      assert.equal(fill(page.cmd(true, true)), ULTRACODE, `${agent}, ${kind}, the command menu`);
    }
  }
});

test("the fill is the effort slider's, in every theme", () => {
  for (const kind of Object.keys(KINDS)) {
    const page = pageWith('Claude Code', kind);
    const slider = valueOf(page.slider, '--effort-fill', '.model-effort-steps');
    assert.ok(slider, `${kind}: the slider has a fill`);
    assert.equal(fill(page.cmd(true, false)), slider.value, `${kind}: ${slider.rule}`);
  }
});

test("the accent it starts from is the panel's theme accent: the focus border at a lightness of .64 to .8 in a dark theme, .4 to .56 in a light one, as it is in a high contrast one", () => {
  /* The body's own, else the root's, which the body takes. */
  const accent = (kind) => { const p = pageWith('Claude Code', kind); return (valueOf(p.body, '--at-accent', '') || valueOf(p.html, '--at-accent', '') || {}).value; };
  assert.equal(accent('dark'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))');
  assert.equal(accent('light'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.4, l, 0.56) a b / var(--at-accent-alpha))');
  assert.equal(accent('hc'), 'var(--vscode-focusBorder)');
  assert.equal(accent('hcLight'), 'var(--vscode-focusBorder)');
});

test("a Codex page's switch that is on keeps the button's colour, and Ultracode's its purple", () => {
  for (const kind of Object.keys(KINDS)) {
    const page = pageWith('Codex', kind);
    assert.equal(fill(page.cmd(true, false)), 'var(--vscode-button-background)', kind);
    assert.equal(fill(page.model(true, true)), ULTRACODE, kind);
  }
});

test("a switch that is off is not given the fill", () => {
  for (const kind of Object.keys(KINDS)) {
    const page = pageWith('Claude Code', kind);
    for (const track of [page.model(false, true), page.model(false, false), page.cmd(false, false), page.cmd(false, true)]) {
      assert.ok(![DARK, LIGHT, HC, ULTRACODE].includes(fill(track)), `${kind}: ${fill(track)}`);
    }
  }
});

test("the command menu marks Ultracode's switch as Ultracode's, in both of its rows with a switch, as the model menu does", () => {
  assert.ok(PAGE.includes("SLASH_SWITCHES = Object.freeze({ ultracode: { name: 'ultracode', icon: 'rocket' }"), "Ultracode's row is named ultracode");
  assert.ok(PAGE.includes('list.push({ name: SLASH_SWITCHES[o.id].name, label: o.name || o.id,'), 'by its switch\'s name');
  const made = PAGE.match(/el\('span', `switch-track\$\{it\.toggle \? ' on' : ''\}\$\{it\.name === 'ultracode' \? ' ultracode' : ''\}`\)/g) || [];
  assert.equal(made.length, 2, 'both of the command menu\'s rows with a switch');
  assert.ok(!/el\('span', `switch-track\$\{it\.toggle \? ' on' : ''\}`\)/.test(PAGE), 'no row of the command menu draws a switch without it');
  assert.ok(PAGE.includes("el('span', `switch-track${on ? ' on' : ''}${o.id === 'ultracode' ? ' ultracode' : ''}`)"), 'the model menu\'s');
});
