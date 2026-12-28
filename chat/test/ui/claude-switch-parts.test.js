// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tracks and the knob of a switch that is on, on a Claude Code or OpenCode page, as the Claude Code panel's new look
 * draws every one of its switches (media/claude-look.css), in the model menu (Ultracode, Thinking) and in the command
 * menu alike:
 *
 *   off        the track in the page's well inside the control's edge; in a high contrast theme the well is none and
 *              the edge the contrast border
 *   on         the track with the edge of a control's fill drawn inside it, which only a high contrast theme gives a
 *              colour (the contrast border); the knob in the button's text colour inside a 1px ring of the page's colour
 *              at 60%, the same as the effort slider's knob
 *   forced     with the system's forced colours: the track framed in CanvasText 1px inside its edge, the knob in
 *              CanvasText; on, the track in Highlight and the knob in HighlightText inside a ring of Highlight
 *
 * A Codex page's switches are left as they were; with the system's colours forced they take the same system colours
 * (media/forced-marks.css), as a knob in the text colour would otherwise be painted in the page's ground. The rules that name a switch's parts are taken from the page's own
 * sheets in the order the page loads them and stacked as the browser stacks them (importance, specificity, order), so
 * that what is asserted is the part's style on the page rather than the words of one rule.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { topLevel, rulesOf: plainRulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, 'media', file), 'utf8');

/* ---------- the page's sheets ---------- */

const FORCED = '@media (forced-colors: active)';

/* A sheet's rules in order: { sheet, media, selector, decl }, `media` the condition of the at-rule a rule is in ('' for
   none), `decl` its declarations by property as { value, important }. */
function rulesOf(css, sheet) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@keyframes')) { /* frames, not rules */ } else if (head.startsWith('@')) walk(inner, `${media} ${head.replace(/\s+/g, ' ')}`.trim());
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at <= 0) continue;
          const raw = part.slice(at + 1).trim().replace(/\s+/g, ' ');
          const important = /\s*!important$/.test(raw);
          decl[part.slice(0, at).trim()] = { value: raw.replace(/\s*!important$/, ''), important };
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ sheet, media, selector, decl });
      }
      i = j;
    }
  };
  walk(text, '');
  return out;
}
const SHEETS = pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0]));
const RULES = SHEETS.flatMap(([folder, file]) => rulesOf(fs.readFileSync(path.join(ROOT, ...pageFiles.FOLDERS[folder], file), 'utf8'), file));
/* The rules whose selector names a switch's track or knob. */
const SWITCH_RULES = RULES.filter((r) => /\.switch-(track|thumb)\b/.test(r.selector));

/* ---------- a selector matcher for the plain selectors these rules use ---------- */

/* An element: { tag, id, classes, attrs, parent }. */
const node = (tag, { id = '', classes = [], attrs = {} } = {}, parent = null) => ({ tag, id, classes: new Set(classes), attrs, parent });

/* One compound selector as a test and its specificity. */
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

/* What the page's switch rules give element `e` for `props`: those outside any condition, and with `forced` also those
   under the system's forced colours; an important declaration over any other, then by specificity, then by order. */
function styleOf(e, props, { forced = false } = {}) {
  const won = {};
  SWITCH_RULES.forEach((r, order) => {
    if (r.media && !(forced && r.media === FORCED)) return;
    const s = selector(r.selector);
    if (!s.test(e)) return;
    for (const p of props) {
      const d = r.decl[p];
      if (!d) continue;
      const prev = won[p];
      const beats = !prev || (d.important !== prev.important ? d.important
        : later(s.spec, prev.spec) > 0 || (later(s.spec, prev.spec) === 0 && order > prev.order));
      if (beats) won[p] = { ...d, spec: s.spec, order };
    }
  });
  return Object.fromEntries(props.map((p) => [p, won[p] ? (won[p].important ? `${won[p].value} !important` : won[p].value) : undefined]));
}

/* A page's body for `agent` in a theme whose kind is `kind`, and the switches of its model menu and of its command menu. */
function pageWith(agent, kind) {
  const themes = { dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], hcLight: ['vscode-high-contrast', 'vscode-high-contrast-light'] }[kind];
  const body = node('body', { classes: themes, attrs: { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' } });
  const menu = node('div', { id: 'modelMenu', classes: ['model-menu'] }, body);
  const box = node('div', { classes: ['model-switch-box'] }, menu);
  const modelRow = node('button', { classes: ['model-switch'], attrs: { role: 'switch' } }, box);
  const slash = node('div', { id: 'menu', attrs: { role: 'listbox', 'data-kind': 'slash' } }, body);
  const slashRow = node('div', { classes: ['menu-item', 'slash', 'panel', 'menu-switch'], attrs: { role: 'option' } }, slash);
  const parts = (row, on, ultracode) => {
    const track = node('span', { classes: ['switch-track', ...(on ? ['on'] : []), ...(ultracode ? ['ultracode'] : [])] }, row);
    return { track, knob: node('span', { classes: ['switch-thumb'] }, track) };
  };
  return {
    /* Each switch drawn on or off: Ultracode's and Thinking's in the model menu, one in the command menu. */
    all: (on) => [['Ultracode', parts(modelRow, on, true)], ['Thinking', parts(modelRow, on, false)], ['command menu', parts(slashRow, on, false)]],
  };
}
const TRACK = ['background', 'box-shadow', 'outline', 'outline-offset'];
const KNOB = ['background', 'box-shadow', 'outline', 'scale', 'left'];
const KINDS = ['dark', 'light', 'hc', 'hcLight'];
const AGENTS = ['Claude Code', 'OpenCode'];
const RING = '0 0 0 1px color-mix(in srgb, var(--at-bg) 60%, transparent)';

/* The page-wide colours the switch's rules use, from the sheets that declare them, outside a high contrast theme and in
   one. */
const LOOK = plainRulesOf(read('claude-look.css'));
const PILL = plainRulesOf(read('claude-model-pill.css'));
const P = 'body[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';

/* ---------- the rules ---------- */

test('every rule that names a switch\'s part is one this test reads, outside any condition or under the system\'s forced colours alone', () => {
  assert.ok(SWITCH_RULES.length >= 10, 'the track\'s and knob\'s own rules, the off and on looks and the forced colours\'');
  for (const r of SWITCH_RULES) {
    assert.ok(r.media === '' || r.media === FORCED, `${r.sheet}: ${r.selector} under "${r.media}"`);
    assert.doesNotThrow(() => selector(r.selector), `${r.sheet}: ${r.selector}`);
  }
  assert.ok(SWITCH_RULES.some((r) => r.media === FORCED), 'the forced colours have rules of their own');
});

test('the colours the switch is drawn in are the page\'s, as the panel\'s new look declares them', () => {
  /* The page's well and a control's edge (the panel's --app-well, --app-control-border), and the edge of a control's
     fill (its --app-fill-border): none outside a high contrast theme. */
  assert.equal(of(LOOK, P)['--cc-control-border'], 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)');
  assert.deepEqual([of(LOOK, HC)['--cc-well'], of(LOOK, HC)['--cc-control-border']], ['transparent', 'var(--vscode-contrastBorder)']);
  assert.deepEqual([of(PILL, P)['--cc-fill-border'], of(PILL, HC)['--cc-fill-border']], ['transparent', 'var(--vscode-contrastBorder)']);
});

test("a switch that is off has its track in the page's well inside the control's edge, in the model menu and the command menu, in every theme", () => {
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      for (const [where, { track }] of pageWith(agent, kind).all(false)) {
        const s = styleOf(track, TRACK);
        assert.deepEqual([s.background, s['box-shadow'], s.outline], ['var(--cc-well)', 'inset 0 0 0 1px var(--cc-control-border)', undefined], `${agent}, ${kind}, ${where}`);
      }
    }
  }
});

test("a switch that is on has its fill's edge drawn inside its track, and its knob in the button's text colour inside a ring of the page's colour", () => {
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      for (const [where, { track, knob }] of pageWith(agent, kind).all(true)) {
        const t = styleOf(track, TRACK), k = styleOf(knob, KNOB);
        assert.equal(t['box-shadow'], 'inset 0 0 0 1px var(--cc-fill-border)', `${agent}, ${kind}, ${where}: the track's edge`);
        assert.notEqual(t.background, 'var(--cc-well)', `${agent}, ${kind}, ${where}: the track keeps its fill`);
        assert.deepEqual([k.background, k['box-shadow'], k.outline, k.scale, k.left], ['var(--vscode-button-foreground)', RING, undefined, undefined, '16px'], `${agent}, ${kind}, ${where}: the knob`);
      }
    }
  }
});

test("the knob of a switch that is on is drawn as the effort slider's knob, and a knob that is off has no ring", () => {
  const thumb = plainRulesOf(read('effort-slider.css')).find((r) => / > \.effort-thumb$/.test(r.selector));
  assert.ok(thumb, "the effort slider's knob");
  assert.deepEqual([thumb.decl.background, thumb.decl['box-shadow']], ['var(--vscode-button-foreground)', RING]);
  for (const kind of KINDS) {
    for (const [where, { knob }] of pageWith('Claude Code', kind).all(false)) {
      assert.equal(styleOf(knob, KNOB)['box-shadow'], undefined, `${kind}, ${where}`);
    }
  }
});

test("with the system's forced colours the track is framed in CanvasText and the knob is in CanvasText; on, the track in Highlight and the knob in HighlightText inside a ring of Highlight", () => {
  for (const agent of AGENTS) {
    for (const kind of KINDS) {
      const page = pageWith(agent, kind);
      for (const [where, { track, knob }] of page.all(false)) {
        const t = styleOf(track, TRACK, { forced: true }), k = styleOf(knob, KNOB, { forced: true });
        assert.deepEqual([t.outline, t['outline-offset']], ['1px solid CanvasText !important', '-1px !important'], `${agent}, ${kind}, ${where}: off, the track`);
        assert.deepEqual([k.background, k.outline], ['CanvasText !important', undefined], `${agent}, ${kind}, ${where}: off, the knob`);
      }
      for (const [where, { track, knob }] of page.all(true)) {
        const t = styleOf(track, TRACK, { forced: true }), k = styleOf(knob, KNOB, { forced: true });
        /* Ultracode's purple (chat.css .switch-track.on.ultracode) gives way too. */
        assert.deepEqual([t.background, t.outline, t['outline-offset']], ['Highlight !important', '1px solid CanvasText !important', '-1px !important'], `${agent}, ${kind}, ${where}: on, the track`);
        assert.deepEqual([k.background, k.outline], ['HighlightText !important', '1px solid Highlight'], `${agent}, ${kind}, ${where}: on, the knob`);
      }
    }
  }
});

test("a Codex page's switches are left as they were, and with the forced colours take the system colours", () => {
  for (const kind of ['dark', 'light', 'hc']) {
    const page = pageWith('Codex', kind);
    for (const [where, { track, knob }] of page.all(false)) {
      const t = styleOf(track, TRACK, { forced: true }), k = styleOf(knob, KNOB, { forced: true });
      assert.deepEqual([t.outline, t['outline-offset'], k.background], ['1px solid CanvasText !important', '-1px !important', 'CanvasText !important'], `${kind}, ${where}, forced: off`);
    }
    for (const [where, { track, knob }] of page.all(true)) {
      const t = styleOf(track, TRACK, { forced: true }), k = styleOf(knob, KNOB, { forced: true });
      assert.deepEqual([t.background, k.background], ['Highlight !important', 'HighlightText !important'], `${kind}, ${where}, forced: on`);
    }
    for (const forced of [false]) {
      for (const [where, { track, knob }] of page.all(false)) {
        const t = styleOf(track, TRACK, { forced }), k = styleOf(knob, KNOB, { forced });
        assert.deepEqual([t.background, t['box-shadow'], t.outline], ['var(--vscode-input-border, var(--rule))', undefined, undefined], `${kind}, ${where}, forced ${forced}: off, the track`);
        assert.deepEqual([k.background, k['box-shadow'], k.scale], ['var(--vscode-foreground)', undefined, undefined], `${kind}, ${where}, forced ${forced}: off, the knob`);
      }
      for (const [where, { knob }] of page.all(true)) {
        const k = styleOf(knob, KNOB, { forced });
        assert.deepEqual([k.background, k['box-shadow'], k.outline], ['var(--vscode-foreground)', undefined, undefined], `${kind}, ${where}, forced ${forced}: on, the knob`);
      }
    }
  }
});
