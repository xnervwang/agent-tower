// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode pages, change text follows the Claude Code panel's current design
 * (media/claude-card-diff.css, drawChange in media/chat.js). When forced colours are off and the page can derive
 * colours, it uses each piece of text's own colour as the starting point. In light themes, all change text, including
 * code, line numbers and marks, has a lightness of at most .48. In dark themes, code on added and removed lines has a
 * lightness of at least .78 and a chroma of at most .15. Whole-file text keeps its own colour. Every line of a request
 * card's change has a lightness of at least .76 and a chroma of at most .15 in dark themes. On Codex pages, these
 * colour rules apply to request card changes; the page keeps its own call rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const WF = require('../../media/claude-whole-file.js');
const { fakeEl, findAll } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const CSS = read('claude-card-diff.css');
const COLORS_CSS = read('claude-diff-colors.css');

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
/* The sheet's rules in order, { at, selector, decl } for each selector of each rule: `at` the conditions of the @media
   and @supports blocks it is in, joined with " & " ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) walk(inner, [...at, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: at.join(' & '), selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
/* A colour written without its spaces and with ".6" for "0.6", to compare two ways of writing one formula. */
const flat = (v) => String(v || '').replace(/\s+/g, '').replace(/(^|[^\d.])0\./g, '$1.');

/*
 * A matcher of fake elements to selectors, enough for the selectors of these sheets: compounds of a tag, classes,
 * [attr="value"], :not() and :is() of such lists, joined by descendant and child combinators. compoundOf gives the
 * parts of one compound.
 */
function compoundOf(text) {
  const parts = [];
  let i = 0;
  const m0 = /^[a-z][\w-]*/i.exec(text);
  if (m0) { parts.push({ tag: m0[0] }); i = m0[0].length; }
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if ((m = /^\.([\w-]+)/.exec(rest))) { parts.push({ cls: m[1] }); i += m[0].length; continue; }
    if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest))) { parts.push({ attr: m[1], value: m[2] }); i += m[0].length; continue; }
    if ((m = /^:(not|is)\(/.exec(rest))) {
      let depth = 1, j = i + m[0].length;
      while (j < text.length && depth) { if (text[j] === '(') depth++; else if (text[j] === ')') depth--; j++; }
      parts.push({ [m[1]]: topLevel(text.slice(i + m[0].length, j - 1)).map((s) => s.trim()) });
      i = j;
      continue;
    }
    throw new Error(`cannot read the selector part ${rest}`);
  }
  return parts;
}
/* The compounds of selector `sel`, each with the combinator before it: '>' for a child, ' ' for a descendant. */
function stepsOf(sel) {
  const tokens = [];
  let depth = 0, cur = '';
  for (const ch of sel) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (ch === ' ' || ch === '>')) { if (cur) tokens.push(cur); cur = ''; if (ch === '>') tokens.push('>'); continue; }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  const steps = [];
  let child = false;
  for (const t of tokens) {
    if (t === '>') { child = true; continue; }
    steps.push({ comb: steps.length ? (child ? '>' : ' ') : null, compound: t });
    child = false;
  }
  return steps;
}
const hasClass = (node, c) => String(node.className || '').split(/\s+/).includes(c);
function matchesCompound(node, compound) {
  return compoundOf(compound).every((p) => {
    if (p.tag) return node.tagName === p.tag.toUpperCase();
    if (p.cls) return hasClass(node, p.cls);
    if (p.attr) { const v = node.getAttribute(p.attr); return p.value === undefined ? v !== null : v === p.value; }
    if (p.not) return !p.not.some((s) => matchesSel(node, s));
    return p.is.some((s) => matchesSel(node, s));
  });
}
function matchesSel(node, sel) {
  const steps = stepsOf(sel);
  const from = (n, k) => {
    if (!matchesCompound(n, steps[k].compound)) return false;
    if (k === 0) return true;
    if (steps[k].comb === '>') return !!n.parent && from(n.parent, k - 1);
    for (let p = n.parent; p; p = p.parent) if (from(p, k - 1)) return true;
    return false;
  };
  return from(node, steps.length - 1);
}

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows) and the page's WF. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawChange() {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  return new Function('document', 'el', 'WF', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)(document, el, WF);
}
const SIGN = (k) => (k === '-' ? '−' : k === '+' ? '+' : '');
/* An edit's change with a line on each side of a hunk, a run of unchanged lines left out between two hunks. */
const EDIT = Object.freeze({ kind: 'edit', path: '/w/a.js', added: 2, removed: 1, more: 0, rows: Object.freeze([
  { k: ' ', t: 'const a = 1;', o: 1, n: 1 }, { k: '-', t: 'const b = 2;', o: 2 }, { k: '+', t: 'const b = 3;', n: 2 },
  { k: '~', count: 4 }, { k: ' ', t: 'const f = 6;', o: 7, n: 7 }, { k: '+', t: 'const g = 7;', n: 8 },
]) });
const NEW_FILE = Object.freeze({ kind: 'write', path: '/w/n.js', added: 2, removed: 0, more: 0, rows: Object.freeze([{ k: '+', t: 'let x;', n: 1 }, { k: '+', t: 'let y;', n: 2 }]) });

/*
 * A change drawn into the page: the body of a page of `agent` in theme `theme`, a call's row (.tool-diff) or a request
 * card's (.permission .tool-diff.perm-diff), `split` for its lines side by side, `notApplied` for a change not applied.
 */
function page(agent, theme, { card = false, split = false, notApplied = false, change = EDIT } = {}) {
  const body = el('body', `vscode-${theme}`);
  body.setAttribute('data-agent', agent);
  body.setAttribute('data-look', agent === 'Codex' ? 'codex' : 'panel');
  const log = el('div');
  log.id = 'log';
  const holder = card ? el('div', 'permission') : el('div', 'tool tl');
  const box = el('div', `tool-diff ${card ? 'perm-diff cc-card' : 'cc-row'}${notApplied ? ' not-applied' : ''}`);
  body.append(log);
  log.append(holder);
  holder.append(box);
  drawChange()(box, change, split, SIGN);
  return { body, box };
}
/* What rule `sel` reaches in drawn box `box`: each element's kind (its classes past "diff-") and its text. */
function reached(sel, box) {
  const all = [box, ...findAll(box, /./)];
  return all.filter((n) => matchesSel(n, sel)).map((n) => [n.className.replace(/\bdiff-/g, '').trim(), n.textContent]);
}

const FILL = '@media (forced-colors: none) & @supports (writing-mode: sideways-lr)';
const LIGHT = 'body.vscode-light[data-look="panel"] .tool-diff .diff-rows';
const DARK_CODE = 'body.vscode-dark[data-look="panel"] .tool-diff .diff-rows:not(.whole-file) :is(.d-add, .d-del) > .diff-text';
const DARK_CARD = 'body.vscode-dark[data-agent] .permission .perm-diff .diff-row:is(.d-add, .d-del, .d-ctx)';
/* The extra items a Codex page has besides LIGHT and DARK_CODE, which apply only to a request card's change. */
const CX_LIGHT = 'body.vscode-light[data-look="codex"] .perm-diff .diff-rows';
const CX_DARK_CODE = 'body.vscode-dark[data-look="codex"] .perm-diff .diff-rows:not(.whole-file) :is(.d-add, .d-del) > .diff-text';
const CHROMA = 'calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b)))';
const RULES = rulesOf(CSS);
const fillOf = (sel) => (RULES.find((r) => r.selector === sel && r.at === FILL) || { decl: {} }).decl['-webkit-text-fill-color'];

test("a change's text is drawn in the lightness and chroma the panel's new look holds it to, each piece from its own colour", () => {
  assert.equal(flat(fillOf(LIGHT)), flat('oklab(from currentColor min(l, .48) a b / alpha)'), 'a light theme: all of it at a lightness of at most .48');
  assert.equal(flat(fillOf(DARK_CODE)), flat(`oklab(from currentColor max(l, .78) ${CHROMA} / alpha)`),
    'a dark theme: the code of a line added or removed at a lightness of at least .78, a chroma of at most .15');
  assert.equal(flat(fillOf(DARK_CARD)), flat(`oklab(from currentColor max(l, .76) ${CHROMA} / alpha)`),
    "a dark theme: each line of a request card's change at a lightness of at least .76, a chroma of at most .15");
  const fills = RULES.filter((r) => r.decl['-webkit-text-fill-color']);
  assert.equal(fills.length, 5, 'only those three, and the two items of a Codex page\'s request card');
  assert.equal(flat(fillOf(CX_LIGHT)), flat(fillOf(LIGHT)), 'a Codex card\'s light fill is the same as on the other pages');
  assert.equal(flat(fillOf(CX_DARK_CODE)), flat(fillOf(DARK_CODE)), 'a Codex card\'s dark fill is the same as on the other pages');
  assert.ok(fills.every((r) => r.at === FILL), 'only where forced colours are off and a colour can be worked out from another');
  assert.ok(fills.every((r) => Object.keys(r.decl).length === 1 && /^oklab\(from currentColor /.test(r.decl['-webkit-text-fill-color'])),
    "each draws a piece from that piece's own colour, which leaves the colour of the text and of its code as they were");
});

test("in a light theme the rule reaches the rows of every change, whose code, numbers and marks take it from them", () => {
  for (const [card, split, change] of [[false, false, EDIT], [false, true, EDIT], [true, false, EDIT], [false, false, NEW_FILE], [true, false, NEW_FILE]]) {
    const { box } = page('Claude Code', 'light', { card, split, change });
    const rows = findAll(box, /\bdiff-rows\b/);
    assert.equal(rows.length, 1);
    assert.deepEqual(reached(LIGHT, box).map((r) => r[0]), [rows[0].className.replace(/\bdiff-/g, '')], `${card ? 'a card' : 'a row'}${split ? ' side by side' : ''}, ${change.kind}`);
    const pieces = findAll(box, /\bdiff-(n|sign|text)\b/);
    assert.ok(pieces.length > 0 && pieces.every((p) => rows[0].contains(p)), 'every number, mark and piece of code of the change is in them');
  }
  assert.deepEqual(reached(LIGHT, page('Claude Code', 'dark').box), [], 'not in a dark theme');
  assert.deepEqual(reached(LIGHT, page('Claude Code', 'high-contrast').box), [], 'nor in a high contrast one');
});

test("in a dark theme the code of a line added or removed is lifted, side by side too, not the code of an unchanged line, a number or a mark", () => {
  const want = [['text', 'const b = 2;'], ['text', 'const b = 3;'], ['text', 'const g = 7;']];
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'dark').box), want, "a row's change");
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'dark', { split: true }).box).sort(), [...want].sort(), 'side by side');
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'dark', { card: true }).box), want, "a request card's change");
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'dark', { notApplied: true }).box), want, 'a change not applied, as the panel draws one');
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'dark', { change: NEW_FILE }).box), [], "a whole file's text stays as it is");
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'light').box), [], 'not in a light theme');
  assert.deepEqual(reached(DARK_CODE, page('Claude Code', 'high-contrast').box), [], 'nor in a high contrast one');
});

test("in a dark theme every line of a request card's change is lifted, a whole file's too, but not a row's lines or the count of lines left out", () => {
  assert.deepEqual(reached(DARK_CARD, page('Claude Code', 'dark', { card: true }).box).map((r) => r[0]),
    ['row d-ctx', 'row d-del', 'row d-add', 'row d-ctx', 'row d-add'], "each line of the card's change, an unchanged one too");
  assert.deepEqual(reached(DARK_CARD, page('Claude Code', 'dark', { card: true, change: NEW_FILE }).box).map((r) => r[0]), ['row d-add', 'row d-add'], 'a new file on the card');
  assert.deepEqual(reached(DARK_CARD, page('Claude Code', 'dark', { card: true, notApplied: true }).box).length, 5, "Show Claude's version");
  assert.deepEqual(reached(DARK_CARD, page('Claude Code', 'dark').box), [], "a call's row is not a card");
  assert.deepEqual(reached(DARK_CARD, page('Claude Code', 'light', { card: true }).box), [], 'not in a light theme');
});

test('an OpenCode page draws its changes the same way, and a Codex page its request card\'s change, while keeping its own call rows', () => {
  assert.equal(reached(LIGHT, page('OpenCode', 'light').box).length, 1);
  assert.equal(reached(DARK_CODE, page('OpenCode', 'dark').box).length, 3);
  for (const [sel, theme, card] of [[LIGHT, 'light', false], [LIGHT, 'light', true], [DARK_CODE, 'dark', false], [DARK_CODE, 'dark', true],
    [CX_LIGHT, 'light', false], [CX_DARK_CODE, 'dark', false], [DARK_CARD, 'dark', false]]) {
    assert.deepEqual(reached(sel, page('Codex', theme, { card }).box), [], `${sel} on a Codex page's ${card ? 'card' : 'call row'}`);
  }
  /* A Codex page's card gets the same values as an OpenCode page's card, through items of its own. */
  for (const [codex, other, theme] of [[CX_LIGHT, LIGHT, 'light'], [CX_DARK_CODE, DARK_CODE, 'dark'], [DARK_CARD, DARK_CARD, 'dark']]) {
    assert.deepEqual(reached(codex, page('Codex', theme, { card: true }).box), reached(other, page('OpenCode', theme, { card: true }).box), codex);
  }
});

test("a removed line's mark keeps the lift the panel gives it of its own, over the card's", () => {
  const rules = rulesOf(COLORS_CSS);
  const mark = 'body.vscode-dark[data-look="panel"] .tool-diff:not(.not-applied) .d-del .diff-sign';
  const own = rules.find((r) => r.selector === mark && r.at === FILL);
  assert.ok(own && /max\(l, \.78\)/.test(own.decl['-webkit-text-fill-color']), 'a removed mark is drawn at .78 or more where it is, which an inherited .76 does not lower');
  const { box } = page('Claude Code', 'dark', { card: true });
  const sign = findAll(box, /\bd-del\b/)[0].children.find((c) => hasClass(c, 'diff-sign'));
  assert.ok(matchesSel(sign, mark) && !matchesSel(sign, DARK_CARD), "the card's removed mark is set by its own rule, the card's line around it by this sheet's");
});
