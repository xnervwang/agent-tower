// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The numbers of a change's lines on a request card of a Claude Code or OpenCode page, as the Claude Code panel's new
 * look draws them (media/claude-diff-colors.css, drawChange in media/chat.js): the number of a line added or removed in
 * the text colour, fully opaque, whether or not the change is applied, a whole file's as that of a write that replaces
 * lines; the number of an unchanged line, and every number in a call's row, in the quiet ink for a number
 * (claude-line-numbers.test.js). An edit's card numbers no line (claude-request-card.js fileCard), as the panel's
 * does. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STYLES, FOLDERS, OWN } = require('../../src/ui/page-files');
const { fakeEl, findAll } = require('./codex-fake-page');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
/* Each of the page's own style sheets, in the order the page loads them: { file, css }. */
const SHEETS = STYLES.filter((e) => OWN.has(e[0])).map((e) => ({ file: e[1], css: chatText.sheet(e[1]) ?? fs.readFileSync(path.join(ROOT, ...FOLDERS[e[0]], e[1]), 'utf8') }));
const sheet = (file) => (SHEETS.find((s) => s.file === file) || {}).css || '';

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
/* The rules of sheet `css` in order, { at, selector, decl } for each selector of each rule: `at` the conditions of the
   @media and @supports blocks it is in, joined with " & " ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, conds) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) walk(inner, [...conds, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: conds.join(' & '), selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}

/* The specificity of selector `s` as [ids, classes, elements]: :is() and :not() count their most specific argument,
   :where() nothing. Enough for the selectors of these sheets. */
function specificity(s) {
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const more = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
  let out = [0, 0, 0], rest = '';
  for (let i = 0; i < s.length; i++) {
    const m = /^:(is|not|where)\(/.exec(s.slice(i));
    if (!m) { rest += s[i]; continue; }
    let depth = 1, j = i + m[0].length;
    while (j < s.length && depth) { if (s[j] === '(') depth++; else if (s[j] === ')') depth--; j++; }
    if (m[1] !== 'where') out = add(out, topLevel(s.slice(i + m[0].length, j - 1)).map((x) => specificity(x.trim())).reduce((a, b) => (more(b, a) ? b : a), [0, 0, 0]));
    rest += ' ';
    i = j - 1;
  }
  rest = rest.replace(/\[[^\]]*\]/g, () => { out[1]++; return ' '; }).replace(/::[\w-]+/g, () => { out[2]++; return ' '; })
    .replace(/#[\w-]+/g, () => { out[0]++; return ' '; }).replace(/[.:][\w-]+/g, () => { out[1]++; return ' '; });
  rest.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, () => { out[2]++; return ''; });
  return out;
}
const beats = (a, b) => { const x = specificity(a), y = specificity(b); return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0; };

const P = 'body[data-look="panel"]';
/* Drawn this way on the request card of every page, Codex included. */
const NUMBER = 'body[data-agent] .permission .perm-diff :is(.d-add, .d-del) .diff-n';
const WHOLE_QUIET = `${P} .diff-rows.whole-file .diff-n`;

test('on a request card the number of a line added or removed is in the text colour, fully opaque', () => {
  const mine = rulesOf(sheet('claude-diff-colors.css')).filter((r) => r.selector === NUMBER);
  assert.equal(mine.length, 1, 'one rule of the sheet of diff colours draws them');
  assert.equal(mine[0].at, '', 'in every theme, forced colours or not');
  assert.deepEqual(mine[0].decl, { color: 'var(--cc-primary)', opacity: '1' });
  assert.ok(!/not-applied/.test(NUMBER), 'a change applied or not, as the panel draws its card');
  assert.ok(NUMBER.startsWith('body[data-agent] '), 'on every page\'s card');
  const look = rulesOf(sheet('claude-look.css'));
  for (const s of [P, 'body.vscode-light[data-look="panel"]', 'body.vscode-high-contrast[data-look="panel"]']) {
    assert.ok(look.some((r) => r.selector === s && r.decl['--cc-primary']), `${s} has its text colour`);
  }
});

test("it wins over the page's colour for a number and over a whole file's quiet ink, which comes after it", () => {
  const base = rulesOf(sheet('chat.css')).filter((r) => r.selector === '.diff-n' && r.at === '');
  assert.deepEqual(base.map((r) => [r.decl.color, r.decl.opacity]), [['var(--muted)', '0.7']], "the page's number: its quiet colour, at .7");
  assert.ok(beats(NUMBER, '.diff-n'));
  assert.ok(rulesOf(sheet('claude-whole-file.css')).some((r) => r.selector === WHOLE_QUIET && r.decl.color === 'var(--cc-quiet, var(--muted))'));
  assert.ok(at('claude-whole-file.css') > at('claude-diff-colors.css') && beats(NUMBER, WHOLE_QUIET),
    "a whole file's line on the card is added: its number in the text colour too, though the whole file's sheet comes later");
  /* Any other rule of the page's sheets for a number's colour or opacity loses to it, or gives a card's line added
     the same colour. */
  const others = SHEETS.flatMap((s) => rulesOf(s.css).map((r) => ({ ...r, file: s.file })))
    .filter((r) => /\.diff-n(?![\w-])/.test(r.selector) && r.selector !== NUMBER && ('color' in r.decl || 'opacity' in r.decl));
  assert.ok(others.length >= 2, 'the page and the whole file have theirs');
  assert.deepEqual(others.filter((r) => !beats(NUMBER, r.selector) && !/^var\(--cc-primary\b/.test(r.decl.color || '')).map((r) => `${r.file}: ${r.selector}`), []);
});

test("a call's row and an unchanged line keep the quiet ink for a number", () => {
  assert.match(NUMBER, /\.permission \.perm-diff /, "only a request card's change");
  assert.match(NUMBER, /:is\(\.d-add, \.d-del\) \.diff-n$/, 'only the numbers of the lines added and removed');
  /* The card's change is a box of its own in the card; a call's row draws its change in .tool-diff, not in a card. */
  assert.match(PAGE, /entry\.el = el\('div', 'permission'\);/);
  assert.match(PAGE, /entry\.cardDiff = el\('div', 'tool-diff perm-diff'\);/);
  assert.match(PAGE, /entry\.el\.append\([^)]*\bentry\.cardDiff\b[^)]*\);/);
});

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), as the page's checks run it alone. */
function drawChange() {
  const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
  const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
  const from = PAGE.indexOf('  function diffCell(');
  const to = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && from > 0 && to > from, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  return new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(from, to)}\nreturn drawChange;`)(document, el);
}

test("the card draws each line's number in a part of its own inside the line, which names the line's kind", () => {
  /* A write that replaces a line of a file that is there, as a request's texts give it (view-model.js changeOfTexts):
     numbered lines. */
  const change = { kind: 'edit', path: '/w/total.js', rows: [
    { k: ' ', t: '  let sum = 0;', o: 2, n: 2 }, { k: '-', t: '  for (const item of items) sum += item.price;', o: 3 },
    { k: '+', t: '  for (const item of items) sum += item.price * item.count;', n: 3 }, { k: ' ', t: '  return sum;', o: 4, n: 4 }] };
  for (const split of [false, true]) {
    const box = el('div', 'tool-diff perm-diff');
    drawChange()(box, change, split, (k) => (k === '-' ? '−' : k === '+' ? '+' : ''));
    const lines = findAll(box, /\bdiff-row\b/).filter((r) => !/\bd-none\b/.test(r.className))
      .map((r) => [(/\bd-(add|del|ctx)\b/.exec(r.className) || [])[1], r.children[0] && r.children[0].className, r.children[0] && r.children[0].textContent]);
    const want = split
      ? [['ctx', 'diff-n', '2'], ['ctx', 'diff-n', '2'], ['del', 'diff-n', '3'], ['add', 'diff-n', '3'], ['ctx', 'diff-n', '4'], ['ctx', 'diff-n', '4']]
      : [['ctx', 'diff-n', '2'], ['del', 'diff-n', '3'], ['add', 'diff-n', '3'], ['ctx', 'diff-n', '4']];
    assert.deepEqual(lines, want, split ? 'side by side' : 'in one column, as the card draws it');
  }
});
