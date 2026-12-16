// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a long command's box (media/command-lines.js and .css, which lay it out in lines, words and steps) and the row
 * under it (media/claude-command-cap.js and .css, which hold it to its height) meet, as on the Claude Code panel's new
 * look:
 *
 * - the row reads the command from the box's line blocks, which hold no line break of their own, so that a command of
 *   many lines is counted by its lines and its end is its last line;
 * - one hooked arrow marks a line going on in the box, in the command's end under the row, and before the row's button;
 *   with forced colours all three take the text's colour;
 * - the card tries its takes in the panel's order, the third letting the steps of the command's chains wrap (`rows`),
 *   and reckons whether a command may be given more room with each of its chains one row high.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const L = require('../../media/command-lines.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const CARD = `${P} .permission:not(.settled)`;
const LINE = 19.305;
const read = (file) => fs.readFileSync(path.join(MEDIA, file), 'utf8');

/* The rules of style sheet `css`, { at, selector, decl }, read into @media and @container blocks. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const split = (head) => {
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of head) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    return [...parts, cur].map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  };
  const walk = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|container|supports)\b/.test(head)) walk(inner, [...at, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of split(head)) out.push({ at, selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
const CAP = rulesOf(read('claude-command-cap.css'));
const LINES_CSS = rulesOf(read('command-lines.css'));
const declOf = (rules, selector, at = []) => Object.assign({}, ...rules.filter((r) => r.selector === selector && r.at.join('|') === at.join('|')).map((r) => r.decl));

/* The specificity of a selector as [ids, classes, types]: :not(), :is() and :has() count their argument, a pseudo
   element counts as a type. Enough for the selectors of these sheets. */
function specificity(selector) {
  let s = selector;
  for (let k = 0; k < 4; k++) s = s.replace(/:(?:not|is|has)\(([^()]*)\)/g, ' $1');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const attrs = (s.match(/\[[^\]]*\]/g) || []).length;
  s = s.replace(/\[[^\]]*\]/g, '');
  const pseudoEls = (s.match(/::[\w-]+/g) || []).length;
  s = s.replace(/::[\w-]+/g, '');
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/:[\w-]+/g) || []).length;
  const types = (s.replace(/[.#:][\w-]+/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, attrs + classes, types + pseudoEls];
}
const above = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/* ---------- a small page ---------- */

/* Elements with children, classes, attributes, a style and measures; querySelectorAll knows the selectors the row uses
   for the box's lines and its chains. Frame callbacks are run by flush(). */
function page({ innerHeight = 899, log = 864, bar = 135 } = {}) {
  const frames = [];
  class Text { constructor(t) { this.data = String(t); this.parent = null; } get textContent() { return this.data; } }
  const doc = {
    activeElement: null,
    createElement: (tag) => node(tag),
    createTextNode: (t) => new Text(t),
    createTreeWalker: (root) => {
      const texts = [];
      const visit = (n) => { for (const c of n.childNodes) { if (c instanceof Text) texts.push(c); else visit(c); } };
      visit(root);
      return { nextNode: () => texts.shift() || null };
    },
    getElementById: (id) => (id === 'log' ? { clientHeight: log } : id === 'bottom' ? { offsetHeight: bar } : null),
  };
  doc.defaultView = {
    innerHeight,
    getComputedStyle: (e) => ({ lineHeight: `${LINE}px`, fontSize: e.mono ? '12.87px' : '13px', paddingTop: '5px', paddingBottom: '5px' }),
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
  };
  const classesOf = (e) => String(e.className).split(/\s+/).filter(Boolean);
  function node(tag, cls = '') {
    const e = {
      ownerDocument: doc, tagName: tag.toUpperCase(), className: cls, childNodes: [], parent: null, attrs: {}, dataset: {}, hidden: false, listeners: {},
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
      rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetWidth: 334,
      scrollWidth: 0, clientWidth: 0,
      get isConnected() { return true; },
      get children() { return this.childNodes.filter((c) => !(c instanceof Text)); },
      get firstChild() { return this.childNodes[0] || null; },
      get textContent() { return this.childNodes.map((c) => c.textContent).join(''); },
      set textContent(t) { this.replaceChildren(new Text(t)); },
      get classList() { return { contains: (c) => classesOf(this).includes(c) }; },
      get nextElementSibling() { const p = this.parent; if (!p) return null; const k = p.children; return k[k.indexOf(this) + 1] || null; },
      append(...kids) { for (const k of kids) { const n = typeof k === 'string' ? new Text(k) : k; n.parent = this; this.childNodes.push(n); } },
      replaceChildren(...kids) { this.childNodes = []; this.append(...kids); },
      after(k) { const p = this.parent; k.parent = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, k); },
      before(...kids) { const p = this.parent; for (const k of kids) { k.parent = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, k); } },
      remove() { const p = this.parent; if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parent = null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      hasAttribute(k) { return k in this.attrs; },
      toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      querySelector: () => null,
      querySelectorAll(sel) {
        if (sel === C.LINES) return this.children.filter((c) => 'data-line' in c.attrs || classesOf(c).includes('cmd-line'));
        if (sel === '.cmd-chain') {
          const out = [];
          const visit = (n) => { for (const c of n.children) { if (classesOf(c).includes('cmd-chain')) out.push(c); visit(c); } };
          visit(this);
          return out;
        }
        return [];
      },
      getClientRects() { return this.hidden ? [] : [this.rect]; },
      getBoundingClientRect() { return this.rect; },
    };
    return e;
  }
  const card = node('div', 'permission');
  const box = node('div', 'perm-what mono');
  box.mono = true;
  card.append(node('div', 'perm-title'), box, node('div', 'perm-desc'));
  const flush = () => { while (frames.length) frames.shift()(); };
  return { doc, card, box, node, flush };
}
/* Fills the page's box with `command` as the chat page does, in lines, words and steps. */
const fill = (p, command) => L.fill(p.box, command);

/* ---------- the command read from its line blocks ---------- */

test('the row reads the command back from the box\'s line blocks, a line break between two, whatever the command holds', () => {
  const commands = [
    'cd notes && grep --line-number alpha-beta file-one.txt | sort --numeric-sort | head -n 20 ; echo done > out-1.txt',
    "cat > notes.txt <<'END'\nline one of the notes file\n\n  indented line\nEND\n",
    'make build\n# built\n# done',
    'echo "a && b" \'c | d\' && x\t--tab-flag',
    Array.from({ length: L.SHAPED_LINES + 3 }, (_, i) => `l${i} && a-b`).join('\n'),
    `echo ${'x'.repeat(L.SHAPED_CHARS + 20)} && y`,
  ];
  for (const command of commands) {
    const p = page();
    fill(p, command);
    assert.ok(p.box.children.length > 1 || !command.includes('\n'), 'the box is in blocks, one a line');
    assert.equal(p.box.textContent.includes('\n'), false, 'which hold no line break of their own');
    assert.equal(C.textOf(p.box), command);
  }
  const plain = page();
  plain.box.textContent = 'ls -la\necho done';
  assert.equal(C.textOf(plain.box), 'ls -la\necho done', 'a box of one run of text, as for a screen reader, as it is');
});

test('the row finds the line blocks as the command\'s lines, and the panel\'s marked lines too', () => {
  const p = page();
  fill(p, 'one\ntwo && three\nfour');
  assert.deepEqual(C.linesOf(p.box, p.doc).map((e) => e.textContent), ['one', 'two && three', 'four']);
  assert.equal(C.LINES, ':scope > [data-line], :scope > .cmd-line');
  const q = page();
  const marked = ['a', 'b'].map((t) => { const d = q.node('div'); d.setAttribute('data-line', ''); d.textContent = t; return d; });
  q.box.append(...marked);
  assert.deepEqual(C.linesOf(q.box, q.doc), marked);
  assert.equal(C.textOf(q.box), 'a\nb');
});

/* A box holding a command of `n` one-row lines, `shown` of its height showing, its row under it. */
function holdLines(p, lines) {
  fill(p, lines.join('\n'));
  p.box.children.forEach((d, k) => { d.rect = { top: 256.61 + k * LINE, bottom: 256.61 + (k + 1) * LINE, left: 29, right: 363, width: 334, height: LINE }; });
  p.box.rect = { top: 250.61, bottom: 511.25, left: 29, right: 363, width: 334, height: 260.64 };
  Object.assign(p.box, { scrollHeight: 10 + lines.length * LINE, clientHeight: 259 });
  p.card.rect = { top: 212.61, bottom: 771.5, left: 20, right: 372, width: 352, height: 558.89 };
  Object.assign(p.card, { scrollHeight: 557, clientHeight: 557 });
}

test('a command of many lines in blocks is counted by its lines, and its end is its last line', () => {
  const p = page();
  const lines = ["cat > notes.txt <<'END'", ...Array.from({ length: 40 }, (_, i) => `line ${i} of the notes file`), 'END'];
  holdLines(p, lines);
  C.paint(p.card, p.box, p.doc);
  p.flush();
  const row = p.box.nextElementSibling;
  assert.equal(row.className, 'cmd-row');
  assert.equal(row.hidden, false);
  const [more] = row.children;
  assert.equal(more.children[0].textContent, '29 more lines', 'the 29 of its 42 lines under the 13 that show');
  const ends = row.children.filter((c) => c.className === 'cmd-end');
  assert.deepEqual(ends.map((e) => e.textContent), ['END']);
});

test('a command ending in comments, in blocks, shows its last other line, how many are between, and the last', () => {
  const p = page();
  holdLines(p, [...Array.from({ length: 30 }, (_, i) => `make part-${i}`), '# first note', '# second note', '# last note']);
  C.paint(p.card, p.box, p.doc);
  p.flush();
  const ends = p.box.nextElementSibling.children.filter((c) => c.className === 'cmd-end');
  assert.deepEqual(ends.map((e) => e.textContent), ['make part-29', '… +2 lines', '# last note']);
  const words = ends[0].children[0].children.filter((c) => c.className === 'cmd-word').map((c) => c.textContent);
  assert.deepEqual(words, ['part-29'], 'a hyphenated word of the end kept whole');
});

/* ---------- the takes ---------- */

test('the card tries its takes in the panel\'s order, the steps of the chains wrapping in the third', () => {
  assert.deepEqual(C.TAKES, ['room', 'room top', 'room top rows', '']);
});

test('whether a command may be given more room counts each of its chains one row high, as the panel does', () => {
  const p = page();
  fill(p, 'cd a && make all\necho one\nls -la | sort --reverse');
  const [chainA, plain, chainB] = p.box.children;
  chainA.clientHeight = 4 * LINE;
  plain.clientHeight = 2 * LINE;
  chainB.clientHeight = LINE;
  p.box.scrollHeight = 10 + 7 * LINE;
  assert.ok(Math.abs(C.fullOf(p.box, p.doc) - (10 + 4 * LINE)) < 1e-9, 'the first chain\'s three rows more left out, the plain line\'s kept');
  assert.equal(C.wantsRoom(C.fullOf(p.box, p.doc), 767), true);
  const q = page();
  fill(q, 'echo a\necho b');
  q.box.scrollHeight = 600;
  assert.equal(C.fullOf(q.box, q.doc), 600, 'a command with no chain at its whole height');
});

test('a chained command too tall with its steps whole is given the rows, and shown without a row', () => {
  const p = page();
  const steps = Array.from({ length: 23 }, (_, i) => `${i ? '&& ' : ''}echo ${'b'.repeat(i ? 12 : 15)}`).join(' ');
  fill(p, steps);
  const [chain] = p.box.children;
  assert.equal(chain.className, 'cmd-line cmd-chain');
  /* With its steps whole each takes a row of its own, 23 rows; with them wrapping, 13. */
  const rows = () => (/\brows\b/.test(p.card.dataset.commandTakes || '') ? 13 : 23);
  Object.defineProperty(chain, 'clientHeight', { get: () => rows() * LINE });
  Object.defineProperty(p.box, 'scrollHeight', { get: () => 10 + rows() * LINE });
  Object.defineProperty(p.box, 'clientHeight', { get: () => Math.min(10 + rows() * LINE, /room/.test(p.card.dataset.commandTakes || '') ? 396 : 297) });
  chain.rect = { top: 256.61, bottom: 256.61 + 13 * LINE, left: 29, right: 363, width: 334, height: 13 * LINE };
  p.box.rect = { top: 250.61, bottom: 523, left: 29, right: 363, width: 334, height: 272 };
  p.card.rect = { top: 106, bottom: 600, left: 20, right: 372, width: 352, height: 494 };
  Object.assign(p.card, { scrollHeight: 492, clientHeight: 492 });
  C.paint(p.card, p.box, p.doc);
  p.flush();
  assert.equal(p.card.dataset.commandTakes, 'room top rows');
  assert.equal(p.box.hasAttribute('data-full'), false);
  assert.equal(p.box.nextElementSibling.hidden, true);
});

test('a chained command that does not fit with its rows either takes none and scrolls', () => {
  const p = page();
  fill(p, Array.from({ length: 5 }, () => Array.from({ length: 20 }, (_, i) => `${i ? '&& ' : ''}echo ${'c'.repeat(12)}`).join(' ')).join('\n'));
  for (const chain of p.box.children) chain.clientHeight = 13 * LINE;
  p.box.scrollHeight = 10 + 65 * LINE;
  p.box.clientHeight = 297;
  p.box.children.forEach((d, k) => { d.rect = { top: 256.61 + k * 13 * LINE, bottom: 256.61 + (k + 1) * 13 * LINE, left: 29, right: 363, width: 334, height: 13 * LINE }; });
  p.box.rect = { top: 250.61, bottom: 549, left: 29, right: 363, width: 334, height: 298 };
  p.card.rect = { top: 212.61, bottom: 771.5, left: 20, right: 372, width: 352, height: 558.89 };
  Object.assign(p.card, { scrollHeight: 557, clientHeight: 557 });
  C.paint(p.card, p.box, p.doc);
  p.flush();
  assert.equal(p.card.dataset.commandTakes, undefined, 'each take tried, the box still over, none kept');
  assert.equal(p.box.hasAttribute('data-full'), true);
  assert.equal(p.box.nextElementSibling.hidden, false);
});

test('with the rows, every sized step of a chain wraps as its line does, over the rules that keep it whole', () => {
  const rule = `${CARD}[data-command-takes~="rows"] .perm-what.mono:not([data-too-wide]) > .cmd-chain > .cmd-step.cmd-step`;
  assert.equal(declOf(LINES_CSS, rule)['white-space'], 'inherit');
  const whole = LINES_CSS.filter((r) => r.decl['white-space'] === 'pre' && /\.cmd-step\[data-up-to=/.test(r.selector));
  assert.equal(whole.length, L.STEP_WIDTHS.length);
  for (const r of whole) assert.ok(above(specificity(rule), specificity(r.selector)) > 0, `${rule} over ${r.selector}`);
  assert.deepEqual(specificity(rule), [0, 10, 1]);
});

/* ---------- the one hooked arrow ---------- */

test('the box\'s wrapped lines, the command\'s end and the row\'s button share one hooked arrow', () => {
  const sheets = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).map((f) => [f, read(f)]);
  const defined = sheets.flatMap(([f, css]) => (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/--cc-goes-on[\w-]*\s*:/g) || []).map((m) => `${f} ${m.replace(/\s*:$/, '')}`));
  assert.deepEqual(defined, ['command-lines.css --cc-goes-on-sign'], 'one arrow, defined once');
  assert.match(declOf(LINES_CSS, P)['--cc-goes-on-sign'], /^url\("data:image\/svg\+xml,.*viewBox='0 -4 16 26'/);
  const box = declOf(LINES_CSS, `${CARD} .perm-what.mono > .cmd-line::after`);
  const end = declOf(CAP, `${CARD} .cmd-end > span::after`);
  const more = declOf(CAP, `${CARD} > .cmd-row[data-goes-on] > .cmd-more::before`);
  assert.equal(box.mask, 'var(--cc-goes-on-sign) 0 0 / 100% 1lh repeat-y');
  assert.equal(end.mask, box.mask, 'a line the end wraps onto, as one in the box');
  assert.equal(more.mask, 'var(--cc-goes-on-sign) center / 100% no-repeat');
  for (const k of ['position', 'inset', 'width', 'background', 'pointer-events']) assert.equal(end[k], box[k], `the end's ${k}`);
  assert.deepEqual([more.width, more['margin-right'], more.inset, more.background], ['1.1em', '1px', '0 100% 0 auto', 'var(--cc-control-border)']);
  assert.deepEqual([declOf(CAP, `${CARD} .cmd-end > span`)['padding-left'], declOf(LINES_CSS, `${CARD} .perm-what.mono > .cmd-line`)['padding-left']], ['2ch', '2ch']);
  assert.equal(declOf(CAP, `${CARD} .cmd-end .cmd-word`)['white-space'], 'pre');
});

test('with forced colours every hooked arrow is in the text\'s colour', () => {
  const FC = ['@media (forced-colors: active)'];
  for (const [rules, selector] of [[LINES_CSS, `${CARD} .perm-what.mono > .cmd-line::after`], [CAP, `${CARD} .cmd-end > span::after`], [CAP, `${CARD} > .cmd-row[data-goes-on] > .cmd-more::before`]]) {
    const d = declOf(rules, selector, FC);
    assert.deepEqual([d['forced-color-adjust'], d.background], ['none', 'CanvasText'], selector);
  }
  /* The forced colours come after the rules they change, which are no more specific. */
  const text = read('claude-command-cap.css');
  assert.ok(text.indexOf('@media (forced-colors: active)') > text.indexOf('.cmd-end > span::after {'));
  assert.ok(text.indexOf('@media (forced-colors: active)') > text.indexOf('.cmd-more::before {'));
});
