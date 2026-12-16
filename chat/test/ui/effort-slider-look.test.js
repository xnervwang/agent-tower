// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort slider of a Claude Code or OpenCode page as the Claude Code panel's new look draws it (media/effort-slider.js
 * draws its parts, media/effort-slider.css places and colours them): a track 76px wide and 18px high, a fill up to and
 * round the knob, a 4px mark for each level and a 14px knob, the knob and the marks at the level's share of the knob's
 * travel; the marks under the fill marked as passed; the knob and the fill sliding to a new level; the panel's colours
 * in a dark, a light and a high contrast theme; a ring of the accent with the keys on it. A Codex page keeps its
 * buttons, and no rule of the sheet reaches it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ES = require('../../media/effort-slider.js');
const pageFiles = require('../../src/ui/page-files');
const { fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'effort-slider.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* ---------- the sheet's rules ---------- */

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
/* The sheet's rules in order: { media, selector, decl } for each selector of each rule, `media` the condition of the
   @media block it is in ('' for none). */
function rulesOf(css) {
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
      else {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((x) => x.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const RULES = rulesOf(CSS);
/* What the rules for `selector` (in `media`) set, the later over the earlier. */
const of = (selector, media = '') => Object.assign({}, ...RULES.filter((r) => r.selector === selector && r.media === media).map((r) => r.decl));
const S = 'body:not([data-agent="Codex"]) .model-effort-steps[role="slider"]';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"]) .model-effort-steps[role="slider"]';
const LIGHT = 'body.vscode-light:not([data-agent="Codex"]) .model-effort-steps[role="slider"]';
const TRACK = of(S);

/* The length in px that a calc() of the sheet comes to on the track, its custom properties from `vars` and then the
   track's, 100% being the track's width. */
function px(expr, vars = {}) {
  let s = expr;
  for (let n = 0; n < 10 && /var\(/.test(s); n++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (all, name, dflt) => {
      const v = name in vars ? vars[name] : TRACK[name];
      return v !== undefined ? v : (dflt !== undefined ? dflt : all);
    });
  }
  s = s.replace(/calc\(/g, '(').replace(/100%/g, String(parseFloat(TRACK['--track-width']))).replace(/px/g, '');
  assert.match(s, /^[\d.\s+\-*/()]+$/, `${expr} comes to arithmetic: ${s}`);
  // eslint-disable-next-line no-new-func
  return Math.round(new Function(`return ${s};`)() * 1000) / 1000;
}

test('the sheet comes after chat.css and claude-look.css, whose rules for the levels it replaces, and reaches no Codex page', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  const at = styles.indexOf('effort-slider.css');
  assert.ok(at >= 0, 'the page loads it');
  for (const before of ['chat.css', 'codex-chrome.css', 'claude-look.css']) assert.ok(styles.indexOf(before) >= 0 && styles.indexOf(before) < at, `after ${before}`);
  assert.ok(RULES.length > 0);
  for (const r of RULES) {
    assert.match(r.selector, /^body(\.vscode-[\w-]+)?:not\(\[data-agent="Codex"\]\) /, `${r.selector}: not on a Codex page`);
    assert.match(r.selector, /\.model-effort-steps\[role="slider"\]/, `${r.selector}: the slider alone, not a Codex page's buttons`);
  }
  assert.doesNotMatch(LOOK, /\.model-effort-steps/, 'claude-look.css leaves the levels to this sheet');
  assert.match(PAGE, /const ES = AGENT !== 'Codex' && window\.EffortSlider \? window\.EffortSlider : null;/, 'a Codex page keeps a button for each level');
});

test("the track is the panel's: 76px by 18px with round ends, on the strong hairline, its parts kept inside it", () => {
  assert.deepEqual([TRACK['--track-width'], TRACK['--track-height'], TRACK['--thumb-size'], TRACK['--thumb-inset']], ['76px', '18px', '14px', '2px']);
  assert.deepEqual([TRACK.width, TRACK.height, px(TRACK['border-radius']), TRACK.padding], ['var(--track-width)', 'var(--track-height)', 9, '0']);
  assert.deepEqual([TRACK.position, TRACK.overflow, TRACK.flex], ['relative', 'hidden', 'none']);
  assert.equal(TRACK.background, 'var(--at-hairline-strong)', "the panel's control edge in its menus, the strong hairline");
  assert.deepEqual([TRACK['box-shadow'], TRACK['--effort-edge']], ['inset 0 0 0 1px var(--effort-edge)', 'transparent'], 'an edge seen in a high contrast theme alone');
});

test("the knob, the fill and the marks are at the level's share of the knob's travel, 2px in from each end", () => {
  const thumb = of(`${S} > .effort-thumb`);
  const fill = of(`${S} > .effort-fill`);
  const notch = of(`${S} > .effort-step`);
  /* Medium of five levels, as the panel draws it: knob 16.5px in, fill 32.5px wide, marks at 9, 23.5, 38, 52.5, 67. */
  assert.equal(px(thumb.left, { '--effort-at': '0.25' }), 16.5);
  assert.equal(px(fill.width, { '--effort-at': '0.25' }), 32.5);
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map((a) => px(notch.left, { '--notch-at': String(a) })), [9, 23.5, 38, 52.5, 67]);
  assert.deepEqual([px(thumb.left, { '--effort-at': '0' }), px(thumb.left, { '--effort-at': '1' }), px(fill.width, { '--effort-at': '1' })], [2, 60, 76],
    'from 2px in at the first level to 2px short of the end at the last, the fill then the whole track');
  assert.deepEqual([px(thumb.width), px(thumb.height), px(thumb.top), thumb['border-radius'], thumb.position], [14, 14, 2, '50%', 'absolute']);
  assert.deepEqual([fill.top, fill.bottom, fill.left, px(fill['border-radius']), fill.position], ['0', '0', '0', 9, 'absolute']);
  assert.deepEqual([notch.width, notch.height, notch.top, notch.transform, notch['border-radius'], notch['font-size']], ['4px', '4px', '50%', 'translate(-50%, -50%)', '50%', '0'],
    "a 4px dot centred on its place, the level's name not shown");
  assert.equal(of(`${S} > .effort-step::after`).content, 'none', "chat.css's dot in a step is not drawn");
  assert.deepEqual([thumb.transition, fill.transition], ['left .15s', 'width .15s'], "they slide as the panel's do");
  assert.ok(RULES.some((r) => r.selector === `${S} > .effort-step:is(:hover, .current, .filled, :first-child)`), "chat.css's lit and filled steps drawn as any mark");
});

test("its colours are the panel's: the fill of the accent, the marks in the menu's quiet ink or the button's text colour under the fill, the knob in a ring of the page", () => {
  assert.equal(TRACK['--effort-fill'], 'color-mix(in oklab, var(--vscode-inputOption-activeBorder, var(--at-accent)) 10%, oklab(from var(--at-accent) min(l, .66) a b / 1))',
    "a tenth of the theme's active option over the accent held to a lightness of at most .66");
  assert.equal(of(`${S} > .effort-fill`).background, 'var(--effort-fill)');
  assert.equal(of(LIGHT)['--effort-fill'], 'oklab(from var(--at-accent) min(l, .66) a b / 1)', 'the accent alone in a light theme');
  assert.equal(of(`${S} > .effort-step`).background, 'color-mix(in srgb, var(--cc-menu-quiet) 40%, transparent)');
  assert.equal(of(`${S} > .effort-step[data-passed]`).background, 'color-mix(in srgb, var(--vscode-button-foreground) 55%, transparent)');
  const thumb = of(`${S} > .effort-thumb`);
  assert.deepEqual([thumb.background, thumb['box-shadow']], ['var(--vscode-button-foreground)', '0 0 0 1px color-mix(in srgb, var(--at-bg) 60%, transparent)']);
  const ring = of(`${S}:focus-visible`);
  assert.deepEqual([ring.outline, ring['outline-offset']], ['1px solid var(--at-accent)', '1px'], 'with the keys on it, a ring of the accent 1px outside it');
});

test('in a high contrast theme the track is framed and not filled, the fill the active option colour, the marks in the contrast border', () => {
  const t = of(HC);
  assert.deepEqual([t.background, t['--effort-edge'], t['--effort-fill']], ['transparent', 'var(--vscode-contrastBorder)', 'var(--vscode-inputOption-activeBorder, var(--at-accent))']);
  assert.equal(of(`${HC} > .effort-step`).background, 'var(--vscode-contrastBorder)');
  assert.equal(of(`${HC} > .effort-step[data-passed]`).background, 'var(--at-bg)', 'under the fill in the page\'s colour');
  assert.equal(of(`${HC}:focus-visible`)['outline-width'], '2px');
  assert.deepEqual(of('body.vscode-high-contrast:not([data-agent="Codex"]) #modelMenu:has(.model-effort-steps[role="slider"]:focus-visible) .menu-item.active'),
    { outline: '1px solid var(--vscode-contrastBorder)', 'outline-offset': '-1px' }, 'the lit model framed while the slider has the keys');
  /* The passed rules come after the marks' own, of the same weight, so that they win. */
  const at = (sel) => RULES.findIndex((r) => r.selector === sel);
  assert.ok(at(`${S} > .effort-step[data-passed]`) > at(`${S} > .effort-step:is(:hover, .current, .filled, :first-child)`));
  assert.ok(at(`${HC} > .effort-step[data-passed]`) > at(`${HC} > .effort-step:is(:hover, .current, .filled, :first-child)`));
});

test("with the system's forced colours the panel's system colours: the track framed in the text colour, the fill in the selection's, the knob on it in the selection's text", () => {
  const F = '(forced-colors: active)';
  assert.ok(RULES.filter((r) => r.media).every((r) => r.media === F), 'no other @media');
  assert.deepEqual(of(`${S}:not(:focus-visible)`, F), { outline: '1px solid CanvasText !important', 'outline-offset': '-1px !important' });
  assert.deepEqual(of(`${S} > :is(.effort-step, .effort-thumb)`, F), { background: 'CanvasText !important' });
  assert.deepEqual(of(`${S} > .effort-fill`, F), { background: 'Highlight !important' });
  assert.deepEqual(of(`${S} > .effort-fill ~ .effort-thumb`, F), { outline: '1px solid Highlight', background: 'HighlightText !important' },
    'the knob after the fill, the more particular rule, in the selection\'s text colour');
});

/* ---------- the slider's parts ---------- */

/* An element of the fake page with a style that takes custom properties, in a document of such elements. */
function part(tag = 'span', doc = null) {
  const e = fakeEl(tag);
  const props = {};
  e.style = { setProperty: (k, v) => { props[k] = String(v); }, getPropertyValue: (k) => props[k] || '' };
  e.ownerDocument = doc;
  e.shownOnPage = true;
  e.getClientRects = () => (e.shownOnPage && e.isConnected ? [{}] : []);
  return e;
}
function pageDoc() {
  const read = [];
  const doc = {
    body: null, read,
    createElement: (tag) => part(tag, doc),
    addEventListener() {}, removeEventListener() {},
    defaultView: { getComputedStyle: (e) => ({ get left() { read.push(e.style.getPropertyValue('--effort-at') || (e.parent && e.parent.style.getPropertyValue('--effort-at'))); return ''; } }) },
  };
  doc.body = part('body', doc);
  doc.body.root = true;
  return doc;
}
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ value: v, name: v === 'xhigh' ? 'Extra high' : v[0].toUpperCase() + v.slice(1) }));
const effort = (value) => ({ values: LEVELS, value, name: (LEVELS.find((v) => v.value === value) || {}).name || '', fixed: '' });
/* The page's marks of `e` (chat.js effortSteps) in a box, made a slider in `doc`. */
function slider(e, doc, how = {}) {
  const box = part('div', doc);
  box.className = 'model-effort-steps';
  box.append(...e.values.map((v) => { const m = part('span', doc); m.className = 'effort-step'; m.dataset.effort = v.value; return m; }));
  return ES.attach(box, e, { doc, ...how });
}

test('the slider has a fill first and the knob last round the marks, each mark at its share and those under the level in use passed', () => {
  const box = slider(effort('high'), pageDoc());
  assert.deepEqual(box.children.map((c) => c.className), ['effort-fill', 'effort-step', 'effort-step', 'effort-step', 'effort-step', 'effort-step', 'effort-thumb'],
    'the marks over the fill and the knob over them, as on the panel');
  const marks = box.children.slice(1, -1);
  assert.deepEqual(marks.map((m) => m.style.getPropertyValue('--notch-at')), ['0', '0.25', '0.5', '0.75', '1']);
  assert.deepEqual(marks.map((m) => m.getAttribute('data-passed')), ['', '', null, null, null], 'the two under High');
  assert.equal(box.style.getPropertyValue('--effort-at'), '0.5');
  assert.deepEqual([box.getAttribute('role'), box.getAttribute('aria-valuenow'), box.getAttribute('aria-valuetext')], ['slider', '3', 'High']);
  const first = slider(effort('low'), pageDoc());
  assert.deepEqual([first.style.getPropertyValue('--effort-at'), first.children.filter((c) => c.getAttribute('data-passed') !== null).length], ['0', 0]);
  const none = slider(effort('unknown'), pageDoc());
  assert.deepEqual([none.style.getPropertyValue('--effort-at'), none.children.filter((c) => c.getAttribute('data-passed') !== null).length], ['0', 0],
    'no level in use: the knob on the first, as the panel has it');
  const three = slider({ values: LEVELS.slice(0, 3), value: 'max', name: 'Max', fixed: '' }, pageDoc());
  assert.deepEqual(three.children.slice(1, -1).map((m) => m.style.getPropertyValue('--notch-at')), ['0', '0.5', '1'], 'as many marks as levels, spread over the travel');
  assert.deepEqual([ES.shareOf(0, 1), ES.shareOf(2, 5), ES.shareOf(9, 5), ES.shareOf(-1, 5)], [0, 0.5, 1, 0]);
});

/* Runs `fn` with the slider's deferred steps held, returning them to be run by hand. */
function held(fn) {
  const was = global.queueMicrotask;
  const queue = [];
  global.queueMicrotask = (f) => queue.push(f);
  try { fn(); } finally { global.queueMicrotask = was; }
  return queue;
}

test('drawn anew with another level while the last is shown, the knob starts at the old level once on the page and then moves on, so that it slides', () => {
  const doc = pageDoc();
  const pick = () => {};
  const old = slider(effort('medium'), doc, { pick });
  doc.body.append(old);
  let next = null;
  const queue = held(() => { next = slider(effort('max'), doc, { pick }); });
  assert.equal(next.style.getPropertyValue('--effort-at'), '0.25', 'drawn first at the level the shown one has');
  doc.body.replaceChildren(next);
  assert.equal(queue.length, 1);
  queue[0]();
  assert.deepEqual([doc.read, next.style.getPropertyValue('--effort-at')], [['0.25'], '1'], 'its style read at the old level on the page, then set to the new');
  const same = held(() => slider(effort('max'), doc, { pick }));
  assert.equal(same.length, 0, 'the same level: nothing to slide');
});

test('a slider drawn for another pick, or in place of one no longer shown, is drawn at its level at once', () => {
  const doc = pageDoc();
  const a = () => {}, b = () => {};
  const old = slider(effort('medium'), doc, { pick: a });
  doc.body.append(old);
  let other = null;
  assert.equal(held(() => { other = slider(effort('max'), doc, { pick: b }); }).length, 0, "the command menu's Effort row is not the model list's");
  assert.equal(other.style.getPropertyValue('--effort-at'), '1');
  old.shownOnPage = false;
  let shown = null;
  assert.equal(held(() => { shown = slider(effort('max'), doc, { pick: a }); }).length, 0, 'the model list closed');
  assert.equal(shown.style.getPropertyValue('--effort-at'), '1');
  const gone = slider(effort('low'), doc, { pick: b });
  assert.equal(held(() => slider(effort('high'), doc, { pick: b })).length, 0, 'the last one never put on the page');
  assert.equal(gone.style.getPropertyValue('--effort-at'), '0');
  const given = slider(effort('low'), doc, { pick: () => {} });
  doc.body.append(given);
  let from = null;
  const q = held(() => { from = slider(effort('high'), doc, { from: given }); });
  assert.deepEqual([q.length, from.style.getPropertyValue('--effort-at')], [1, '0'], 'or the one it is given');
});

test('without a document to make parts in, the slider keeps the marks alone, as the page\'s tests of the keys and the pointer draw it', () => {
  const box = part('div');
  box.append(part('span'), part('span'));
  ES.attach(box, { values: LEVELS.slice(0, 2), value: 'low', name: 'Low', fixed: '' }, { doc: { addEventListener() {}, removeEventListener() {} } });
  assert.equal(box.children.length, 2);
  assert.equal(box.getAttribute('role'), 'slider');
});

test("a press is read as the panel's slider reads it: the level nearest the pointer along the track, the marks being where the levels are", () => {
  /* The marks of five levels on a track 76px wide, as the sheet places them: a press on each is its level. */
  assert.deepEqual([9, 23.5, 38, 52.5, 67].map((x) => ES.levelAt(500 + x, 500, 76, 5)), [0, 1, 2, 3, 4]);
  assert.deepEqual([ES.levelAt(509.4, 500, 76, 5), ES.levelAt(509.6, 500, 76, 5)], [0, 1], 'the track read from end to end, as the panel reads it: the second level from 9.5px of 76 on');
});

test('a slider is known by the effort it was drawn for, so that the model list keeps one drawn for the same effort and its knob goes on sliding', () => {
  const doc = pageDoc();
  const box = slider(effort('high'), doc);
  assert.equal(ES.drawnFor(box, effort('high')), true);
  assert.equal(ES.drawnFor(box, { ...effort('high') }), true, 'an equal effort told again');
  assert.deepEqual([ES.drawnFor(box, effort('max')), ES.drawnFor(box, { ...effort('high'), fixed: 'Set by CLAUDE_CODE_EFFORT_LEVEL' }),
    ES.drawnFor(box, { ...effort('high'), values: LEVELS.slice(0, 3) }), ES.drawnFor(box, null), ES.drawnFor(null, effort('high')), ES.drawnFor(part('div'), effort('high'))],
  [false, false, false, false, false, false], 'another level, what fixes it, other levels, none; no slider, or a box never made one');
  /* The model list's renderEffort: with the slider drawn for the effort it shows, it stops before drawing anything. */
  const PAGE_SRC = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const a = PAGE_SRC.indexOf('  function renderEffort() {');
  const keep = PAGE_SRC.indexOf("if (ES && ES.drawnFor(effortBox.querySelector('[role=\"slider\"]'), e)) return;", a);
  const label = PAGE_SRC.indexOf("const label = el('button', 'model-effort-label');", a);
  assert.ok(a >= 0 && keep > a && label > keep, 'renderEffort keeps it before it draws the label and the levels again');
});
