// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How wide the column of a Claude Code or OpenCode page is, and so an edit's row and the box of its change
 * (media/claude-row-look.css), as the Claude Code panel's new look lays its column out: centred, its right margin the
 * same as its left with the scrollbar inside it, 1280px at most, so that the rows end where the message box does. While
 * the rail on the page's right edge is on, the right margin is at least the rail's room (--rail-room: 35px beside the
 * scrollbar). A page 400px wide or narrower (media/rail-peek.js RAIL_NARROW) with the list of your messages closed is
 * the exception: the rail keeps no room there, and the margin is the panel's. With the rail turned off, the right
 * margin is the panel's on every page. The declarations are evaluated for pages of many widths and compared with
 * where the panel puts the box of an edit's change at those widths; an open request stays as wide as the message box
 * and the pinned message as wide as the column.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CHAT_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const PAGE = 'body:not([data-agent="Codex"])';
const OFF = `${PAGE}[data-off~="conversationNavigation"]`;
const { RAIL_NARROW } = require('../../media/rail-peek.js');
const NARROW_W = Number((/max-width: (\d+)px/.exec(RAIL_NARROW) || [])[1]);
/* The width of the log's scrollbar (chat.js gutter() puts it in --sb), as VS Code's pages draw it. */
const BAR = 10;
/* How far two edges may be apart and still be the same edge, in pixels. */
const NEAR = 0.5;

/* Where the panel draws the box of an edit's change (its outer edges, from the page's left edge) on a page of each width,
   as Claude Code 2.1.347 lays it out in its new look with its transcript width at wide. */
const PANEL = [
  { page: 394, left: 36, right: 378 }, { page: 463, left: 36, right: 447 }, { page: 771, left: 36, right: 755 },
  { page: 848, left: 36, right: 832 }, { page: 1244, left: 36, right: 1228 }, { page: 1253, left: 36, right: 1237 },
  { page: 1269, left: 36, right: 1253 }, { page: 1312, left: 36, right: 1296 }, { page: 1340, left: 50, right: 1310 },
  { page: 1370, left: 65, right: 1325 }, { page: 1400, left: 80, right: 1340 }, { page: 1542, left: 151, right: 1411 },
];

/* Each rule of a sheet: its selectors, one string each, and its declarations as a map. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: splitList(m[1].trim()), decls });
  }
  return out;
}
/* A selector list split at its top-level commas (not those inside :is(), :not() or :has()). */
function splitList(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
/* The sheet's block for the pages that keep no room for the rail, and the sheet without it. */
function narrowSplit(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const at = flat.indexOf(`@media ${RAIL_NARROW} {`);
  assert.ok(at >= 0, `the sheet has a block for ${RAIL_NARROW}`);
  let i = flat.indexOf('{', at);
  const start = i + 1;
  for (let depth = 0; i < flat.length; i++) {
    if (flat[i] === '{') depth++;
    else if (flat[i] === '}' && --depth === 0) break;
  }
  return { block: flat.slice(start, i), rest: flat.slice(0, at) + flat.slice(i + 1) };
}
const SPLIT = narrowSplit(SHEET);
const SHEET_RULES = rules(SPLIT.rest);
const NARROW_RULES = rules(SPLIT.block);
/* The declarations for `selector`, those of its later rules over its earlier ones, as the cascade has them. */
function decls(selector) {
  const found = SHEET_RULES.filter((r) => r.selectors.includes(selector));
  assert.ok(found.length, `a rule for ${selector}`);
  return Object.assign({}, ...found.map((r) => r.decls));
}
/* The same, or nothing when no rule names `selector`. */
function declsIf(selector) {
  return SHEET_RULES.some((r) => r.selectors.includes(selector)) ? decls(selector) : {};
}

/* The value in pixels of the CSS length `expr` (calc, min, max, px and var() only), its var()s from `vars` and its 100%
   `pct` pixels. */
function px(expr, vars, pct) {
  let s = expr;
  for (let i = 0; i < 10 && s.includes('var('); i++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (m, name, fallback) => {
      if (name in vars) return vars[name];
      if (fallback !== undefined) return fallback;
      throw new Error(`no value for ${name} in ${expr}`);
    });
  }
  const js = s.replace(/100%/g, `${pct}px`).replace(/\bcalc\(/g, '(').replace(/\bmax\(/g, 'Math.max(').replace(/\bmin\(/g, 'Math.min(')
    .replace(/(\d+(?:\.\d+)?)px/g, '$1');
  assert.match(js, /^[\d.\s+\-*/(),Mathmaxin]*$/, `${expr} is a length of calc, min and max`);
  return Function(`'use strict'; return (${js});`)();
}

const DOCK = Number((CHAT_CSS.match(/\nbody \{\n\s*--dock: (\d+)px;/) || [])[1]);
const ROW_INDENT = Number((CHAT_CSS.match(/\nbody \.tl \{\n\s*padding: 5px 0 5px (\d+)px;\n\}/) || [])[1]);
const EDGE = decls(PAGE)['--chat-edge'];

/* The rules of the narrow block that apply to the pages here: those for every Claude Code or OpenCode page, and those
   for a page whose list of your messages is closed, which it is on every page laid out here. */
const NARROW_PAGE = [PAGE, `${PAGE}:not(.outline-open)`];

/* A page `width` pixels wide with the rail on or off: the log's column, the box of an edit's change in a call's row
   (the row's words and its box start the row's indent into the column and end at its right), the message box, an open
   request (from the column's left edge) and the pinned message. */
function layout(width, rail) {
  const narrow = width <= NARROW_W ? Object.assign({}, ...NARROW_RULES.filter((r) => r.selectors.some((sel) => NARROW_PAGE.includes(sel))).map((r) => r.decls)) : {};
  const page = rail ? { ...decls(PAGE), ...narrow } : { ...decls(PAGE), ...narrow, ...declsIf(OFF) };
  const vars = { '--dock': `${DOCK}px`, '--chat-edge': EDGE, '--sb': `${BAR}px`, '--rail-room': page['--rail-room'] };
  const log = rail ? decls(`${PAGE} #log`) : { ...decls(`${PAGE} #log`), ...declsIf(`${OFF} #log`) };
  const left = px(log['padding-left'], vars, width);
  const right = width - px(log['padding-right'], vars, width) - BAR;
  const bottom = decls(`${PAGE} #bottom`);
  const room = width - px(bottom['padding-left'], vars, width) - px(bottom['padding-right'], vars, width);
  const message = { left: (width - Math.min(DOCK, room)) / 2, right: (width + Math.min(DOCK, room)) / 2 };
  const ask = page['--ask-w'];
  const pinned = rail ? decls(`${PAGE} #pinned`) : { ...decls(`${PAGE} #pinned`), ...declsIf(`${OFF} #pinned`) };
  return { column: { left, right }, box: { left: left + ROW_INDENT, right }, message,
    request: { left, right: left + px(ask, vars, right - left) },
    pinned: { left: px(pinned.left, vars, width), right: width - px(pinned.right, vars, width) } };
}
const near = (a, b) => Math.abs(a - b) <= NEAR;

test('the sheet and chat.css give what the column is made of: 1280px at most, 16px at the least, a row\'s 20px indent', () => {
  assert.equal(DOCK, 1280);
  assert.equal(EDGE, '16px');
  assert.equal(ROW_INDENT, 20);
});

test('with the rail turned off an edit\'s box is where the panel draws it on a page of each width, and it ends where the message box does', () => {
  for (const p of PANEL) {
    const l = layout(p.page, false);
    assert.ok(near(l.box.left, p.left) && near(l.box.right, p.right), `${p.page}px: ${l.box.left}..${l.box.right}, the panel's ${p.left}..${p.right}`);
    assert.ok(near(l.box.right, l.message.right), `${p.page}px: the box ends at ${l.box.right}, the message box at ${l.message.right}`);
  }
});

test('with the rail on the column keeps 35px beside the scrollbar at its right until the panel\'s margin is wider, from where it is the panel\'s, and on a page 400px wide or narrower it is the panel\'s', () => {
  assert.equal(NARROW_W, 400);
  assert.ok(PANEL.some((p) => p.page <= NARROW_W) && PANEL.some((p) => p.page > NARROW_W), 'pages on both sides of it');
  for (const p of PANEL) {
    const l = layout(p.page, true);
    const margin = Math.max(16, (p.page - DOCK) / 2);
    assert.ok(near(l.box.left, p.left), `${p.page}px: the box starts at ${l.box.left}, the panel's at ${p.left}`);
    if (p.page <= NARROW_W) {
      assert.ok(near(l.box.right, p.right) && near(l.box.right, l.message.right), `${p.page}px: no room kept for the rail, the box ends where the panel's and the message box do`);
      continue;
    }
    assert.ok(near(p.page - l.box.right, Math.max(35 + BAR, margin)), `${p.page}px: ${p.page - l.box.right}px right of the box`);
    if (margin >= 35 + BAR) assert.ok(near(l.box.right, p.right) && near(l.box.right, l.message.right), `${p.page}px: the box ends where the panel's and the message box do`);
    else assert.ok(l.box.right < p.right && l.box.right < l.message.right, `${p.page}px: the rail's room is kept`);
  }
});

test('on a wide page the column is 1280px and centred, and an edit\'s box 20px less, as the panel\'s, with the rail on or off', () => {
  for (const width of [1400, 1542, 1800, 2560]) {
    for (const rail of [true, false]) {
      const l = layout(width, rail);
      assert.ok(near(l.column.right - l.column.left, DOCK) && near(l.column.left, width - l.column.right), `${width}px, rail ${rail}: ${l.column.left}..${l.column.right}`);
      assert.ok(near(l.box.right - l.box.left, DOCK - ROW_INDENT), `${width}px, rail ${rail}: the box ${l.box.right - l.box.left}px wide`);
    }
  }
});

test('an open request is as wide as the message box and over it, and the pinned message spans the column, at every width, the rail on or off', () => {
  for (let width = 300; width <= 2000; width += 7) {
    for (const rail of [true, false]) {
      const l = layout(width, rail);
      assert.ok(near(l.request.left, l.message.left) && near(l.request.right, l.message.right),
        `${width}px, rail ${rail}: the request ${l.request.left}..${l.request.right}, the message box ${l.message.left}..${l.message.right}`);
      assert.ok(near(l.pinned.left, l.column.left) && near(l.pinned.right, l.column.right),
        `${width}px, rail ${rail}: the pinned message ${l.pinned.left}..${l.pinned.right}, the column ${l.column.left}..${l.column.right}`);
    }
  }
});

test('the rail is turned off by the same mark on the page that the sheet keys its margin to', () => {
  /* chat.css hides the rail where the page's data-off names conversationNavigation (chat.js sets it from the settings). */
  assert.match(CHAT_CSS, /body\[data-off~="conversationNavigation"\] #rail,[\s\S]*?\{\s*display: none !important;/);
  assert.match(CHAT_JS, /document\.body\.dataset\.off = /);
  for (const r of SHEET_RULES) for (const s of r.selectors) if (s.includes('data-off~="conversationNavigation"')) assert.ok(s.startsWith(OFF), s);
});

test('--sb, which the margins take off, is the width of the log\'s scrollbar, put on the page\'s body', () => {
  assert.match(CHAT_JS, /putVar\(document\.body, '--sb', `\$\{Math\.max\(0, log\.offsetWidth - log\.clientWidth\)\}px`\)/);
});

test('a Codex page keeps chat.css\'s right padding: every rule of the margin is for the other pages', () => {
  const margin = SHEET_RULES.filter((r) => 'padding-right' in r.decls && r.selectors.some((s) => s.endsWith(' #log')));
  assert.ok(margin.length >= 1);
  for (const r of margin) for (const s of r.selectors) assert.ok(s.startsWith(PAGE), s);
  /* chat.css's own right padding, whatever its left one is. */
  assert.match(CHAT_CSS, /\n#log \{[^}]*\n\s*padding: 12px 35px var\(--float-h, var\(--fade\)\) [^;]+;/);
});
