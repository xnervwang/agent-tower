// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The knob of a switch that is off on a Claude Code or OpenCode page, as the Claude Code panel's new look draws every one
 * of its switches (media/claude-look.css): in the page's quiet ink, and outside a high contrast theme drawn at four
 * fifths of its 14px round its middle; a switch that is on keeps its knob whole at the right. The same in the model
 * menu (Ultracode, Thinking) and in the command menu; a Codex page's knob is left as it was. The rules that name the
 * knob are taken from the page's own sheets in the order the page loads them and stacked by specificity and order, so
 * that what is asserted is the knob's style on the page rather than the words of one rule.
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
/* A sheet's rules in order: { sheet, media, selector, decl }, `media` the condition of the @media block a rule is in
   ('' for none); other at-rules (keyframes, supports, container) are kept as their condition too, so none of them is
   mistaken for a plain rule. */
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
/* Every rule of the page's own sheets, in the order the page loads them. */
const SHEETS = pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0]));
const RULES = SHEETS.flatMap(([folder, file]) => rulesOf(fs.readFileSync(path.join(ROOT, ...pageFiles.FOLDERS[folder], file), 'utf8'), file));
/* The rules whose subject is the knob. */
const subjectOf = (selector) => selector.split(/\s*[\s>+~]\s*(?![^(]*\))/).pop();
const KNOB_RULES = RULES.filter((r) => /\.switch-thumb\b/.test(subjectOf(r.selector)));

/* ---------- a selector matcher for the plain selectors these rules use ---------- */

/* An element: { tag, id, classes, attrs, parent }. */
const node = (tag, { id = '', classes = [], attrs = {} } = {}, parent = null) => ({ tag, id, classes: new Set(classes), attrs, parent });

/* One compound selector ("body[data-look="panel"]", ".switch-track:not(.on)") as a list of tests. */
function compound(src) {
  const parts = [];
  let i = 0;
  const name = () => { const m = /^[\w-]+/.exec(src.slice(i)); assert.ok(m, `a name in "${src}" at ${i}`); i += m[0].length; return m[0]; };
  if (/^[a-z]/.test(src)) { const tag = name(); parts.push({ spec: [0, 0, 1], test: (e) => e.tag === tag }); }
  while (i < src.length) {
    const ch = src[i];
    if (ch === '.') { i++; const c = name(); parts.push({ spec: [0, 1, 0], test: (e) => e.classes.has(c) }); } else if (ch === '#') { i++; const d = name(); parts.push({ spec: [1, 0, 0], test: (e) => e.id === d }); } else if (ch === '[') {
      const end = src.indexOf(']', i);
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(src.slice(i, end + 1));
      assert.ok(m, `an attribute test in "${src}"`);
      i = end + 1;
      parts.push({ spec: [0, 1, 0], test: (e) => (m[2] === undefined ? m[1] in e.attrs : e.attrs[m[1]] === m[2]) });
    } else if (src.startsWith(':not(', i)) {
      let depth = 0, j = i + 4;
      for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')' && --depth === 0) break; }
      const inner = compound(src.slice(i + 5, j));
      i = j + 1;
      parts.push({ spec: inner.spec, test: (e) => !inner.test(e) });
    } else assert.fail(`a selector this test does not read: "${src}"`);
  }
  const spec = parts.reduce((a, p) => a.map((n, k) => n + p.spec[k]), [0, 0, 0]);
  return { spec, test: (e) => parts.every((p) => p.test(e)) };
}
/* A whole selector: compounds joined by descendant and child combinators, read from the subject leftwards. */
function selector(src) {
  const tokens = src.replace(/\s*>\s*/g, ' > ').split(' ').filter(Boolean);
  const steps = [];
  let comb = null;
  for (const t of tokens) { if (t === '>') comb = '>'; else { steps.push({ comb, c: compound(t) }); comb = ' '; } }
  const spec = steps.reduce((a, s) => a.map((n, k) => n + s.c.spec[k]), [0, 0, 0]);
  const matchFrom = (e, k) => {
    if (!steps[k].c.test(e)) return false;
    if (k === 0) return true;
    if (steps[k].comb === '>') return !!e.parent && matchFrom(e.parent, k - 1);
    for (let p = e.parent; p; p = p.parent) if (matchFrom(p, k - 1)) return true;
    return false;
  };
  return { spec, test: (e) => matchFrom(e, steps.length - 1) };
}
const later = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

/* What the page's rules give element `e` for `props`, outside any @media or other condition: the winner of each by
   specificity, then by order. */
function styleOf(e, props) {
  const won = {};
  RULES.forEach((r, order) => {
    if (r.media || !/\.switch-(thumb|track)\b/.test(r.selector)) return;
    const s = selector(r.selector);
    if (!s.test(e)) return;
    for (const p of props) {
      if (!(p in r.decl)) continue;
      const prev = won[p];
      if (!prev || later(s.spec, prev.spec) > 0 || (later(s.spec, prev.spec) === 0 && order > prev.order)) won[p] = { value: r.decl[p], spec: s.spec, order };
    }
  });
  return Object.fromEntries(props.map((p) => [p, won[p] ? won[p].value : undefined]));
}

/* A page's body for `agent` in a theme whose kind is `kind` (VS Code puts vscode-dark, vscode-light, vscode-high-contrast
   and vscode-high-contrast-light on it), and a switch in the model menu and one in the command menu under it. */
function pageWith(agent, kind) {
  const themes = { dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], hcLight: ['vscode-high-contrast', 'vscode-high-contrast-light'] }[kind];
  const body = node('body', { classes: themes, attrs: { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' } });
  const knobIn = (row, on, ultracode) => {
    const track = node('span', { classes: ['switch-track', ...(on ? ['on'] : []), ...(ultracode ? ['ultracode'] : [])] }, row);
    return node('span', { classes: ['switch-thumb'] }, track);
  };
  const menu = node('div', { id: 'modelMenu', classes: ['model-menu'] }, body);
  const box = node('div', { classes: ['model-switch-box'] }, menu);
  const modelRow = node('button', { classes: ['model-switch'], attrs: { role: 'switch' } }, box);
  const slash = node('div', { id: 'menu', attrs: { role: 'listbox' } }, body);
  const slashRow = node('div', { classes: ['menu-item', 'slash', 'panel', 'menu-switch'], attrs: { role: 'option' } }, slash);
  return {
    model: (on, ultracode = true) => knobIn(modelRow, on, ultracode),
    slash: (on) => knobIn(slashRow, on, false),
  };
}
const KNOB = ['background', 'scale', 'left', 'top', 'width', 'height', 'transition', 'transform', 'transform-origin', 'translate'];

/* ---------- the knob ---------- */

test('every rule that names the knob is one this test reads, and none of them is under a condition but the forced colours', () => {
  assert.ok(KNOB_RULES.length >= 4, 'the knob\'s own rule, the knob of a switch that is on, and the two for one that is off');
  for (const r of KNOB_RULES) {
    /* The system's forced colours have rules of their own (claude-switch-parts.test.js); the rest are unconditional. */
    assert.ok(r.media === '' || r.media === '@media (forced-colors: active)', `${r.sheet}: ${r.selector} outside any other @media or condition`);
    assert.doesNotThrow(() => selector(r.selector), `${r.sheet}: ${r.selector}`);
  }
});

test("a switch that is off has its knob in the page's quiet ink at four fifths of its size, in the model menu and the command menu, in a dark and a light theme", () => {
  for (const kind of ['dark', 'light']) {
    for (const agent of ['Claude Code', 'OpenCode']) {
      const page = pageWith(agent, kind);
      for (const [where, knob] of [['Ultracode', page.model(false, true)], ['Thinking', page.model(false, false)], ['command menu', page.slash(false)]]) {
        const s = styleOf(knob, KNOB);
        assert.deepEqual([s.background, s.scale], ['var(--cc-quiet)', '0.8'], `${agent}, ${kind}, ${where}`);
        /* Its box is the 14px knob 2px in from the track's top left, made smaller round its middle: 11.2px, 3.4px in. */
        assert.deepEqual([s.top, s.left, s.width, s.height], ['2px', '2px', '14px', '14px'], `${agent}, ${kind}, ${where}: the knob's own box`);
        assert.deepEqual([s.transform, s['transform-origin'], s.translate], [undefined, undefined, undefined], 'drawn smaller round its middle, nothing else moving it');
        const size = parseFloat(s.width) * Number(s.scale), inset = parseFloat(s.left) + (parseFloat(s.width) - size) / 2;
        assert.deepEqual([Math.round(size * 1000) / 1000, Math.round(inset * 1000) / 1000], [11.2, 3.4]);
      }
    }
  }
});

test('in a high contrast theme the knob of a switch that is off is in the quiet ink at its whole size', () => {
  for (const kind of ['hc', 'hcLight']) {
    const page = pageWith('Claude Code', kind);
    for (const knob of [page.model(false, true), page.slash(false)]) {
      const s = styleOf(knob, KNOB);
      assert.deepEqual([s.background, s.scale, s.width], ['var(--cc-quiet)', undefined, '14px'], kind);
    }
  }
});

test('a switch that is on keeps its knob whole at the right, in every theme; it slides there and is not drawn growing', () => {
  for (const kind of ['dark', 'light', 'hc', 'hcLight']) {
    const page = pageWith('Claude Code', kind);
    for (const knob of [page.model(true, true), page.model(true, false), page.slash(true)]) {
      const s = styleOf(knob, KNOB);
      assert.deepEqual([s.background, s.scale, s.left, s.width], ['var(--vscode-button-foreground)', undefined, '16px', '14px'], kind);
      assert.equal(s.transition, 'left 0.15s', 'only its place moves over time, as the panel has it');
    }
  }
});

test("a Codex page's knob is left as it was: in the text colour at its whole size, on or off", () => {
  for (const kind of ['dark', 'light', 'hc']) {
    const page = pageWith('Codex', kind);
    for (const knob of [page.model(false, true), page.slash(false), page.model(true, true)]) {
      const s = styleOf(knob, KNOB);
      assert.deepEqual([s.background, s.scale, s.width], ['var(--vscode-foreground)', undefined, '14px'], kind);
    }
  }
});

test('the page puts each knob straight inside its track, which says whether the switch is on', () => {
  /* The model menu's switches (Ultracode, Thinking) and both kinds of switch row in the command menu. */
  const made = [...PAGE.matchAll(/const track = el\('span', `switch-track\$\{(on|it\.toggle) \? ' on' : ''\}[^`]*`\);\n\s*track\.append\(el\('span', 'switch-thumb'\)\);/g)];
  assert.equal(made.length, 3, 'three places draw a switch, each with its knob as the track\'s child');
  assert.ok(PAGE.includes("${o.id === 'ultracode' ? ' ultracode' : ''}"), "Ultracode's track says it is Ultracode's");
});
