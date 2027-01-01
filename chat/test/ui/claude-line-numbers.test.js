// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colour of a change's line numbers on a Claude Code or OpenCode page, as the Claude Code panel's new look draws
 * them (media/claude-diff-colors.css over media/chat.css .diff-n): every number, in a call's row and on a request card,
 * in the panel's quiet ink (--cc-quiet, claude-look.css), fully opaque; on a request card the numbers of the lines
 * added and removed in the text colour (claude-card-numbers.test.js). A Codex page keeps the page's own colour for a
 * number, at .7.
 *
 * The rules of the page's own style sheets that style a number are matched against the elements the page draws a
 * number in (drawChange in media/chat.js), in the order the page loads the sheets, to find the colour and opacity each
 * number ends up with.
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

/* The parts of `text` between its commas outside brackets and quotes. */
function topLevel(text) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur.trim()] : out;
}
/* The rules of sheet `css` in order: { at, selector, decl } for each selector of each rule, `at` the conditions of the
   @media and @supports blocks it is in ('' for none), `decl` its declarations by property. Each sheet is read once and
   its rules are shared, frozen, by every caller: cascade() asks for every sheet on each of its few hundred calls. */
const RULES = new Map();
function rulesOf(css) {
  if (!RULES.has(css)) RULES.set(css, Object.freeze(readRules(css).map((r) => Object.freeze({ ...r, decl: Object.freeze(r.decl) }))));
  return RULES.get(css);
}
function readRules(css) {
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
      if (/^@(media|supports|container|layer)/.test(head)) walk(inner, [...conds, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.replace(/\s+/g, ' '))) out.push({ at: conds.join(' & '), selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}

/* ---------- a small selector engine, enough for the selectors that style a number ---------- */

/* Selector `s` as its compounds from left to right, each { parts, comb }: `comb` the combinator before it (' ' or '>',
   '' for the first), `parts` its simple selectors ({ t: 'tag' | 'class' | 'id' | 'attr' | 'is' | 'not' | 'where' |
   'element', ... }). Throws on anything else, so that a rule this engine cannot read is not silently left out. */
function parse(s) {
  const out = [];
  let i = 0, comb = '';
  const name = () => { const m = /^-?[A-Za-z_][\w-]*/.exec(s.slice(i)); if (!m) throw new Error(`cannot read "${s}" at ${i}`); i += m[0].length; return m[0]; };
  while (i < s.length) {
    const parts = [];
    while (i < s.length && !/[\s>+~]/.test(s[i])) {
      const c = s[i];
      if (c === '.') { i++; parts.push({ t: 'class', v: name() }); } else if (c === '#') { i++; parts.push({ t: 'id', v: name() }); } else if (c === '*') { i++; } else if (c === '[') {
        const j = s.indexOf(']', i);
        const m = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*))\s*)?\]$/.exec(s.slice(i, j + 1));
        if (!m) throw new Error(`cannot read the attribute of "${s}"`);
        parts.push({ t: 'attr', k: m[1], op: m[2] || '', v: m[3] ?? m[4] ?? m[5] ?? '' });
        i = j + 1;
      } else if (s.startsWith('::', i)) { i += 2; parts.push({ t: 'element', v: name() }); } else if (c === ':') {
        i++;
        const p = name();
        if (!['is', 'not', 'where'].includes(p) || s[i] !== '(') throw new Error(`no ":${p}" in this engine: "${s}"`);
        let depth = 1, j = i + 1;
        while (j < s.length && depth) { if (s[j] === '(') depth++; else if (s[j] === ')') depth--; j++; }
        parts.push({ t: p, list: topLevel(s.slice(i + 1, j - 1)).map(parse) });
        i = j;
      } else parts.push({ t: 'tag', v: name() });
    }
    out.push({ parts, comb });
    const m = /^\s*([>+~])?\s*/.exec(s.slice(i));
    if (m[1] === '+' || m[1] === '~') throw new Error(`no sibling combinators in this engine: "${s}"`);
    comb = m[1] || ' ';
    i += m[0].length;
  }
  return out;
}
/* Its specificity as [ids, classes, tags]: :is() and :not() count their most specific argument, :where() nothing. */
function specificity(sel) {
  const add = (a, b) => a.map((x, k) => x + b[k]);
  const more = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
  let out = [0, 0, 0];
  for (const c of sel) for (const p of c.parts) {
    if (p.t === 'id') out = add(out, [1, 0, 0]);
    else if (p.t === 'class' || p.t === 'attr') out = add(out, [0, 1, 0]);
    else if (p.t === 'tag' || p.t === 'element') out = add(out, [0, 0, 1]);
    else if (p.t !== 'where') out = add(out, p.list.map(specificity).reduce((a, b) => (more(b, a) ? b : a), [0, 0, 0]));
  }
  return out;
}
/* Whether element `e` ({ tag, cls: Set, attrs, id }) has the simple selectors of compound `c`, the elements above it
   being `up` (for the selectors inside :is() and :not()). */
function hasCompound(c, e, up) {
  return c.parts.every((p) => {
    if (p.t === 'tag') return e.tag === p.v;
    if (p.t === 'class') return e.cls.has(p.v);
    if (p.t === 'id') return e.id === p.v;
    if (p.t === 'element') return false;
    if (p.t === 'attr') {
      if (!(p.k in e.attrs)) return false;
      const v = e.attrs[p.k];
      return !p.op || (p.op === '=' && v === p.v) || (p.op === '~=' && v.split(/\s+/).includes(p.v));
    }
    const any = p.list.some((sel) => matches(sel, [...up, e]));
    return p.t === 'not' ? !any : any;
  });
}
/* Whether selector `sel` (parse) matches the last element of `chain`, the elements from the root down to it. */
function matches(sel, chain) {
  const go = (ci, ei) => {
    if (!hasCompound(sel[ci], chain[ei], chain.slice(0, ei))) return false;
    if (ci === 0) return true;
    if (sel[ci].comb === '>') return ei > 0 && go(ci - 1, ei - 1);
    for (let k = ei - 1; k >= 0; k--) if (go(ci - 1, k)) return true;
    return false;
  };
  return chain.length > 0 && go(sel.length - 1, chain.length - 1);
}
/* An element of a chain from its tag and its class attribute, with attributes `attrs`. */
const E = (tag, cls = '', attrs = {}) => ({ tag, cls: new Set(cls.split(/\s+/).filter(Boolean)), attrs, id: attrs.id || '' });

/* The value property `prop` of the last element of `chain` takes from the page's sheets outside any @media or
   @supports block: the declaration of the most specific matching rule, the last one among equals, an !important one
   over the others; with the rule it comes from. null when no rule sets it. */
function cascade(chain, prop) {
  let best = null;
  SHEETS.forEach((s, si) => rulesOf(s.css).forEach((r, ri) => {
    if (r.at || !(prop in r.decl) || !/\.diff-n(?![\w-])/.test(r.selector)) return;
    const sel = parse(r.selector);
    if (!matches(sel, chain)) return;
    const important = /!important$/.test(r.decl[prop]);
    /* Importance, then specificity, then the place in the page's order: compared in that order. */
    const key = [important ? 1 : 0, ...specificity(sel), si, ri];
    const k = best ? key.findIndex((x, j) => x !== best.key[j]) : -1;
    if (!best || (k >= 0 && key[k] > best.key[k])) best = { key, value: r.decl[prop].replace(/\s*!important$/, ''), file: s.file, selector: r.selector };
  }));
  return best;
}

/* The chains of the elements the page draws a line's number in, on a page for agent `agent` in theme class `theme`:
   in a call's row (.tool .tool-diff) and on a request card (.permission .tool-diff.perm-diff), in one column and side
   by side, for a line unchanged, added and removed, and the lines of a whole file. */
function numbers(agent, theme) {
  const body = [E('html'), E('body', theme, { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel' }), E('div', '', { id: 'log' })];
  const row = [...body, E('div', 'tool tl state-done open'), E('div', 'tool-diff cc-row')];
  const card = [...body, E('div', 'permission'), E('div', 'tool-diff perm-diff')];
  const out = [];
  for (const [where, box] of [['row', row], ['card', card]]) {
    for (const k of ['ctx', 'add', 'del']) {
      out.push({ where, k, split: false, chain: [...box, E('div', 'diff-rows'), E('div', `diff-row d-${k}`), E('span', 'diff-n')] });
      out.push({ where, k, split: true, chain: [...box, E('div', 'diff-rows'), E('div', 'diff-split'), E('div', `diff-row diff-cell d-${k}`), E('span', 'diff-n')] });
    }
    out.push({ where, k: 'add', whole: true, chain: [...box, E('div', 'diff-rows whole-file'), E('div', 'diff-row d-add'), E('span', 'diff-n')] });
  }
  return out;
}
const THEMES = ['vscode-dark', 'vscode-light', 'vscode-high-contrast', 'vscode-high-contrast-light'];
const P = 'body[data-look="panel"]';

test('a line number in a call\'s row and on a request card is in the quiet ink, fully opaque, on a Claude Code or OpenCode page', () => {
  const mine = rulesOf(sheet('claude-diff-colors.css')).filter((r) => r.selector === `${P} .diff-n`);
  assert.equal(mine.length, 1, 'one rule of the sheet of diff colours draws them');
  assert.equal(mine[0].at, '', 'in every theme, forced colours or not');
  assert.deepEqual(mine[0].decl, { color: 'var(--cc-quiet)', opacity: '1' });
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const theme of THEMES) {
      for (const n of numbers(agent, theme)) {
        const color = cascade(n.chain, 'color');
        const opacity = cascade(n.chain, 'opacity');
        const tag = `${agent}, ${theme}, ${n.where}${n.split ? ' side by side' : ''}${n.whole ? ' whole file' : ''}, ${n.k}`;
        const card = n.where === 'card' && n.k !== 'ctx';
        /* A whole file's number takes its quiet ink with the page's colour as a fallback (claude-whole-file.css). */
        assert.ok(color && (card ? color.value === 'var(--cc-primary)' : /^var\(--cc-quiet\b/.test(color.value)), `${tag}: ${JSON.stringify(color)}`);
        assert.ok(opacity && opacity.value === '1', `${tag}: opaque, ${JSON.stringify(opacity)}`);
      }
    }
  }
});

test("a Codex page keeps the page's colour at .7 for a line number in a call's row; its request card's numbers look like an OpenCode card's", () => {
  const base = rulesOf(sheet('chat.css')).filter((r) => r.selector === '.diff-n' && r.at === '');
  assert.deepEqual(base.map((r) => [r.decl.color, r.decl.opacity]), [['var(--muted)', '0.7']]);
  for (const theme of THEMES) {
    const oc = numbers('OpenCode', theme).filter((n) => n.where === 'card');
    numbers('Codex', theme).filter((n) => n.where === 'card').forEach((n, i) => {
      assert.deepEqual(['color', 'opacity'].map((p) => (cascade(n.chain, p) || {}).value), ['color', 'opacity'].map((p) => (cascade(oc[i].chain, p) || {}).value), `${theme}, card, ${n.k}`);
    });
    for (const n of numbers('Codex', theme).filter((x) => x.where === 'row')) {
      assert.deepEqual([cascade(n.chain, 'color'), cascade(n.chain, 'opacity')].map((d) => d && [d.file, d.value]), [['chat.css', 'var(--muted)'], ['chat.css', '0.7']],
        `${theme}, ${n.where}, ${n.k}`);
    }
  }
});

test('the quiet ink is the panel\'s in each theme, and nothing between the page and a number gives it another value', () => {
  const look = rulesOf(sheet('claude-look.css'));
  const want = {
    [P]: 'rgb(from color-mix(in srgb, oklab(from var(--cc-faded) min(l, .72) a b / 1) 67%, var(--cc-lift)) r g b / 1)',
    'body.vscode-light[data-look="panel"]': 'oklab(from var(--cc-faded) clamp(.49, l, .51) a b / 1)',
    'body.vscode-high-contrast[data-look="panel"]': 'var(--vscode-descriptionForeground)',
  };
  for (const [s, v] of Object.entries(want)) {
    assert.deepEqual(look.filter((r) => r.selector === s && r.at === '' && r.decl['--cc-quiet']).map((r) => r.decl['--cc-quiet']), [v], `${s} sets the quiet ink`);
  }
  /* The rules that set it are all on the page's body: no row, card, box or line of a change sets it again. */
  const setters = SHEETS.flatMap((s) => rulesOf(s.css).filter((r) => '--cc-quiet' in r.decl).map((r) => ({ ...r, file: s.file })));
  for (const n of numbers('Claude Code', 'vscode-dark')) {
    for (let k = 2; k < n.chain.length; k++) {
      const hit = setters.filter((r) => { try { return matches(parse(r.selector), n.chain.slice(0, k + 1)); } catch (_) { return false; } });
      assert.deepEqual(hit.map((r) => `${r.file}: ${r.selector}`), [], `nothing sets the quiet ink on ${[...n.chain[k].cls].join('.') || n.chain[k].tag}`);
    }
  }
});

test('the sheet of diff colours comes after the page\'s own, and no rule in a @media or @supports block colours a number', () => {
  assert.ok(at('claude-diff-colors.css') > at('chat.css') && at('claude-look.css') >= 0);
  const conditional = SHEETS.flatMap((s) => rulesOf(s.css).filter((r) => r.at && /\.diff-n(?![\w-])/.test(r.selector) && ('color' in r.decl || 'opacity' in r.decl))
    .map((r) => `${s.file}: ${r.at} ${r.selector}`));
  assert.deepEqual(conditional, []);
  /* Every rule for a number's colour or opacity is one the engine above can read. */
  for (const s of SHEETS) for (const r of rulesOf(s.css)) {
    if (/\.diff-n(?![\w-])/.test(r.selector) && ('color' in r.decl || 'opacity' in r.decl)) assert.doesNotThrow(() => parse(r.selector), `${s.file}: ${r.selector}`);
  }
});

test('the engine reads selectors as a browser does', () => {
  const chain = [E('html'), E('body', 'vscode-dark', { 'data-agent': 'Claude Code', 'data-look': 'panel' }), E('div', 'permission'), E('div', 'tool-diff perm-diff'), E('div', 'diff-row d-add'), E('span', 'diff-n')];
  const yes = (s) => matches(parse(s), chain);
  assert.ok(yes('.diff-n') && yes(`${P} .diff-n`) && yes(`${P} .permission .perm-diff :is(.d-add, .d-del) .diff-n`) && yes('.d-add > .diff-n'));
  assert.ok(!yes('body:not([data-agent="Claude Code"]) .diff-n') && !yes('.d-del .diff-n') && !yes('.permission > .diff-n') && !yes('.diff-n::before') && !yes(':where(.d-ctx) .diff-n'));
  assert.deepEqual(specificity(parse(`${P} .diff-n`)), [0, 2, 1]);
  assert.deepEqual(specificity(parse(`${P} .permission .perm-diff :is(.d-add, .d-del) .diff-n`)), [0, 5, 1]);
  assert.deepEqual(specificity(parse(':where(.a .b) .diff-n')), [0, 1, 0]);
  assert.throws(() => parse('.diff-n:hover'));
  assert.throws(() => parse('.d-add + .diff-n'));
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

test('the page draws a call\'s row and a card with the elements the rules are matched against', () => {
  /* An edit's account as the program gives it, numbered as the lines stand in the file (engines/claude/edit-patch.js). */
  const change = { kind: 'edit', path: '/w/config.js', rows: [
    { k: ' ', t: 'const NAME = "expense-tracker";', o: 2, n: 2 }, { k: '-', t: 'const VERSION = "0.4.0";', o: 3 },
    { k: '+', t: 'const VERSION = "0.5.0";', n: 3 }, { k: ' ', t: 'const LIMIT = 10;', o: 4, n: 4 }] };
  for (const split of [false, true]) {
    const box = el('div', 'tool-diff');
    drawChange()(box, change, split);
    const list = box.children[0];
    assert.equal(list.className, 'diff-rows');
    const lines = findAll(box, /\bdiff-row\b/).filter((r) => !/\bd-none\b/.test(r.className));
    assert.ok(lines.length >= 4);
    for (const r of lines) {
      const k = (/\bd-(add|del|ctx)\b/.exec(r.className) || [])[1];
      assert.ok(k, r.className);
      assert.equal(r.children[0].className, 'diff-n', 'the number first in its line');
      if (split) assert.match(r.parentNode.className, /\bdiff-split\b/, 'side by side, each cell in a pair');
    }
  }
  /* A call's row draws its change in .tool-diff inside the row, a card in .tool-diff.perm-diff inside the card. */
  assert.match(PAGE, /entry\.el = el\('div', 'tool tl'\);/);
  assert.match(PAGE, /entry\.diffBox = el\('div', 'tool-diff'\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'permission'\);/);
  assert.match(PAGE, /entry\.cardDiff = el\('div', 'tool-diff perm-diff'\);/);
  assert.match(PAGE, /const list = el\('div', whole \? 'diff-rows whole-file' : 'diff-rows'\);/);
});
