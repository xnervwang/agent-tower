// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The underline of the characters a changed line changed (.cc-word), on a request card and in a call's row of a Claude
 * Code or OpenCode page, as the Claude Code panel's new look draws it (media/claude-card-diff.css): in a high contrast
 * theme, dark or light, a 2px line 3px under the text, through the letters' descenders, in the panel's green of an
 * added line, the theme's added files' colour turned towards green (--cc-diff-add), or its red of a removed one, the
 * theme's deleted files' colour (--cc-diff-del), the colours the line's bar is drawn in; in the text's own colour on a
 * change not applied; none in a dark or light theme. A Codex page has none of these boxes.
 *
 * The changes are drawn by the page's own drawChange with the painter of a call's row (cut out of media/chat.js as
 * claude-row-diff.test.js does), and the rules of the page's style sheets that set a changed character's underline or
 * the panel's green and red are matched against each marked character, its boxes and the page's body, and cascaded by
 * specificity and order, the sheets in the order the page loads them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl, el, findAll } = require('./codex-fake-page');
const { STYLES } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const read = (file) => fs.readFileSync(path.join(MEDIA, file), 'utf8');
const PAGE = chatText.script();
/* highlight.js's browser build, as the page loads it; without it the marks are drawn all the same, uncoloured. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;

const doc = () => ({ createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });

/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), run on the fake page's elements. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawChange(...args) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  return new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)(document, el)(...args);
}

/* An Edit of plan.py renaming the plan: a removed and an added line, their changed characters marked, between
   unchanged lines. */
const EDIT = Object.freeze({
  kind: 'edit', path: '/w/plan.py', more: 0,
  rows: [
    { k: ' ', t: 'RATE = 0.05', o: 1, n: 1 },
    { k: '-', t: 'NAME = "budget"', o: 2 },
    { k: '+', t: 'NAME = "planner"', n: 2 },
    { k: ' ', t: 'LIMIT = 100', o: 3, n: 3 },
  ],
});

/* The page's body in each theme, as VS Code's webview marks it, a high contrast light theme also high contrast. */
const THEMES = Object.freeze({
  dark: ['vscode-dark'], light: ['vscode-light'],
  hc: ['vscode-high-contrast'], hcLight: ['vscode-high-contrast', 'vscode-high-contrast-light'],
});
const KIND_OF = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast', hcLight: 'vscode-high-contrast-light' };
const HIGH = ['hc', 'hcLight'];

/* ---------- the rules ---------- */

/* What the check reads of a rule: a character's underline, and the panel's green and red it takes. */
const PROPS = /^(text-decoration(-(line|style|color|thickness|skip-ink))?|text-underline-offset|--cc-diff-(add|del))$/;

/* The parts of `text` between its `sep` characters outside brackets and quotes. */
function split(text, sep) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (sep === ' ' ? /\s/.test(ch) : ch === sep)) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* The rules of style sheet `css` that may reach a changed character or set the panel's green and red, in order, those
   of @supports and @container blocks among them and those of an @media block with the block's condition: { file,
   media, selector, decl } for each selector of a rule's list, `decl` the declarations PROPS names, by property, each
   { value, important }. */
function rulesOf(css, file) {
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
      if (/^@(container|supports)\b/.test(head)) walk(inner, media);
      else if (/^@media\b/.test(head)) walk(inner, head.replace(/^@media\s*/, '').replace(/\s+/g, ' '));
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of split(inner, ';')) {
          const k = part.indexOf(':');
          const name = k > 0 ? part.slice(0, k).trim() : '';
          if (!PROPS.test(name)) continue;
          const raw = part.slice(k + 1).trim().replace(/\s+/g, ' ');
          decl[name] = { value: raw.replace(/\s*!important$/, ''), important: /!important$/.test(raw) };
        }
        if (Object.keys(decl).length) {
          const sets = Object.keys(decl).some((p) => p.startsWith('--'));
          for (const selector of split(head, ',').map((s) => s.replace(/\s+/g, ' '))) {
            if ((sets || /\bcc-word\b/.test(selector)) && !selector.includes('::')) out.push({ file, media, selector, decl });
          }
        }
      }
      i = j;
    }
  };
  walk(text, null);
  return out;
}

/* Selector list `text` as [complex selector], each [{ comb, c }] from left to right, `comb` the combinator before
   compound `c` (null for the first). Only what the page's rules for a changed character use; anything else throws, so
   that a rule this check cannot read fails it rather than being left out. */
function parseSelectors(text) {
  let i = 0;
  const peek = () => text[i];
  const ws = () => { while (/\s/.test(text[i] || '')) i++; };
  const fail = (why) => { throw new Error(`${why} at ${i} in "${text}"`); };
  const ident = () => { const m = /^-?[\w-]+/.exec(text.slice(i)); if (!m) fail('no name'); i += m[0].length; return m[0]; };
  function compound() {
    const c = { tag: null, classes: [], attrs: [], pseudos: [] };
    if (peek() === '*') { i++; c.tag = '*'; } else if (/[a-z]/i.test(peek() || '')) c.tag = ident().toLowerCase();
    for (;;) {
      const ch = peek();
      if (ch === '.') { i++; c.classes.push(ident()); } else if (ch === '[') {
        i++;
        ws();
        const name = ident();
        ws();
        let op = null, value = null;
        const m = /^([\^$*~|]?=)/.exec(text.slice(i));
        if (m) {
          op = m[1];
          i += op.length;
          ws();
          const q = peek();
          if (q === '"' || q === "'") { const end = text.indexOf(q, i + 1); if (end < 0) fail('open string'); value = text.slice(i + 1, end); i = end + 1; } else value = ident();
          ws();
        }
        if (peek() !== ']') fail('no ]');
        i++;
        c.attrs.push({ name, op, value });
      } else if (ch === ':' && text[i + 1] !== ':') {
        i++;
        const name = ident().toLowerCase();
        if (!['is', 'not', 'where'].includes(name) || peek() !== '(') fail(`:${name} is not read here`);
        i++;
        const list = selectorList(')');
        if (peek() !== ')') fail('no )');
        i++;
        c.pseudos.push({ name, list });
      } else break;
    }
    if (!c.tag && !c.classes.length && !c.attrs.length && !c.pseudos.length) fail('empty compound');
    return c;
  }
  function complex(end) {
    const parts = [{ comb: null, c: compound() }];
    for (;;) {
      const at = i;
      ws();
      const ch = peek();
      if (ch === undefined || ch === ',' || ch === end) { i = at; ws(); return parts; }
      let comb = ' ';
      if (ch === '>') { comb = '>'; i++; ws(); } else if (ch === '+' || ch === '~') fail(`combinator ${ch} is not read here`);
      parts.push({ comb, c: compound() });
    }
  }
  function selectorList(end) {
    const list = [];
    ws();
    list.push(complex(end));
    while (peek() === ',') { i++; ws(); list.push(complex(end)); }
    return list;
  }
  const list = selectorList(undefined);
  if (i < text.length) fail('left over');
  return list;
}

/* The specificity of a complex selector, [ids, classes, tags]; :is() and :not() count their most specific argument,
   :where() nothing. */
function specificity(parts) {
  const out = [0, 0, 0];
  for (const { c } of parts) {
    if (c.tag && c.tag !== '*') out[2]++;
    out[1] += c.classes.length + c.attrs.length;
    for (const p of c.pseudos) {
      if (p.name === 'where') continue;
      const best = p.list.map(specificity).reduce((a, b) => (cmp(a, b) >= 0 ? a : b), [0, 0, 0]);
      for (let k = 0; k < 3; k++) out[k] += best[k];
    }
  }
  return out;
}
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/* Whether compound `c` matches element `chain[at]` of `chain`, the element's ancestors before it, each { tag, classes,
   attrs }. */
function matchCompound(c, chain, at) {
  const e = chain[at];
  if (c.tag && c.tag !== '*' && c.tag !== e.tag) return false;
  if (!c.classes.every((x) => e.classes.includes(x))) return false;
  for (const a of c.attrs) {
    const v = a.name === 'class' ? e.classes.join(' ') : e.attrs[a.name];
    if (v === undefined) return false;
    if (a.op === '=' && v !== a.value) return false;
    if (a.op === '^=' && !v.startsWith(a.value)) return false;
    if (a.op === '$=' && !v.endsWith(a.value)) return false;
    if (a.op === '*=' && !v.includes(a.value)) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.value)) return false;
    if (a.op === '|=' && v !== a.value && !v.startsWith(`${a.value}-`)) return false;
  }
  for (const p of c.pseudos) {
    const any = p.list.some((s) => matchComplex(s, chain, at));
    if (p.name === 'not' ? any : !any) return false;
  }
  return true;
}
/* Whether complex selector `parts` matches element `chain[at]`. */
function matchComplex(parts, chain, at) {
  const step = (k, i) => {
    if (!matchCompound(parts[k].c, chain, i)) return false;
    if (k === 0) return true;
    if (parts[k].comb === '>') return i > 0 && step(k - 1, i - 1);
    for (let j = i - 1; j >= 0; j--) if (step(k - 1, j)) return true;
    return false;
  };
  return step(parts.length - 1, at);
}

const SHEETS = STYLES.filter((s) => s[0] === 'media').map((s) => s[1]);
const RULES = SHEETS.flatMap((f) => rulesOf(read(f), f)).map((r, order) => {
  const parsed = parseSelectors(r.selector);
  assert.equal(parsed.length, 1, `one selector at a time: ${r.selector}`);
  return { ...r, order, parts: parsed[0], spec: specificity(parsed[0]) };
});

/* `text-decoration` as its longhands, those it leaves out at their initial values. */
function longhands(value) {
  const out = { 'text-decoration-line': 'none', 'text-decoration-style': 'solid', 'text-decoration-color': 'currentcolor', 'text-decoration-thickness': 'auto' };
  const lines = [];
  for (const t of split(value, ' ')) {
    if (/^(none|underline|overline|line-through|blink)$/.test(t)) lines.push(t);
    else if (/^(solid|double|dotted|dashed|wavy)$/.test(t)) out['text-decoration-style'] = t;
    else if (/^(auto|from-font|[\d.]+(px|em|%)?)$/.test(t)) out['text-decoration-thickness'] = t;
    else out['text-decoration-color'] = /^currentcolor$/i.test(t) ? 'currentcolor' : t;
  }
  if (lines.length) out['text-decoration-line'] = lines.join(' ');
  return out;
}

/* What the rules give element `chain[at]` (no inheriting), by property: the declaration of the matching rule that wins
   by importance, specificity and order, `text-decoration` read as its longhands. `forced` says forced colours are on. */
function cascade(chain, at, forced = false) {
  const won = {};
  for (const r of RULES) {
    if (r.media && r.media !== '(forced-colors: active)') throw new Error(`a rule under @media ${r.media} is not read here: ${r.selector}`);
    if (r.media && !forced) continue;
    if (!matchComplex(r.parts, chain, at)) continue;
    for (const [prop, d] of Object.entries(r.decl)) {
      const set = prop === 'text-decoration' ? Object.entries(longhands(d.value)) : [[prop, /^currentcolor$/i.test(d.value) ? 'currentcolor' : d.value]];
      for (const [p, v] of set) {
        const was = won[p];
        const beats = !was || (d.important !== was.important ? d.important : cmp(r.spec, was.spec) > 0 || (cmp(r.spec, was.spec) === 0 && r.order > was.order));
        if (beats) won[p] = { value: v, important: d.important, spec: r.spec, order: r.order, rule: `${r.file}: ${r.selector}` };
      }
    }
  }
  return won;
}

/* The panel's green and red as element `chain[at]` takes them, custom properties inheriting. */
function colours(chain, at) {
  const out = { '--cc-diff-add': null, '--cc-diff-del': null };
  for (let i = 0; i <= at; i++) {
    const own = cascade(chain, i);
    for (const k of Object.keys(out)) if (own[k]) out[k] = own[k].value;
  }
  return out;
}

/* An element of the page as a link of a chain: its tag, classes and attributes. */
const link = (tag, classes = [], attrs = {}) => ({ tag, classes, attrs });
const linkOf = (e) => link(e.tagName.toLowerCase(), String(e.className || '').split(/\s+/).filter(Boolean),
  Object.fromEntries(Object.entries(e.attrs || {}).map(([k, v]) => [k, String(v)])));

/* The page's body for agent `agent` in theme `theme`. */
const bodyOf = (agent, theme) => link('body', THEMES[theme], { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel', 'data-vscode-theme-kind': KIND_OF[theme] });

/* The change drawn in a box with classes `box` (in one column, or side by side when `sides`), on agent `agent`'s page in
   theme `theme`: each marked character as { k ('+' or '-'), text, chain }, `chain` from the root to it. */
function words({ agent = 'Claude Code', theme = 'hc', box = ['tool-diff', 'cc-row'], sides = false } = {}) {
  const b = el('div', box.join(' '));
  drawChange(b, EDIT, sides, null, CD.changePainter(hl, EDIT, doc()));
  const holder = box.includes('perm-diff') ? link('div', ['permission']) : link('div', ['tool']);
  const top = [link('html'), bodyOf(agent, theme), link('div', [], { id: 'log' }), holder];
  return findAll(b, /\bcc-word\b/).map((w) => {
    const up = [];
    for (let x = w; x; x = x.parent) up.unshift(linkOf(x));
    const row = up.find((l) => l.classes.includes('d-add') || l.classes.includes('d-del'));
    return { k: row && row.classes.includes('d-add') ? '+' : row && row.classes.includes('d-del') ? '-' : '', text: w.textContent, chain: [...top, ...up] };
  });
}

/* How character `w` is underlined: line, thickness, colour (the panel's green and red written out), skip-ink and
   offset, and the rules they come from. */
function underlineOf(w, forced = false) {
  const at = w.chain.length - 1;
  const c = cascade(w.chain, at, forced);
  const vars = colours(w.chain, at);
  const get = (p) => (c[p] ? c[p].value : null);
  let colour = get('text-decoration-color');
  const m = /^var\((--cc-diff-(?:add|del))\)$/.exec(colour || '');
  if (m) colour = vars[m[1]];
  return {
    line: get('text-decoration-line'), thickness: get('text-decoration-thickness'), colour, skipInk: get('text-decoration-skip-ink'),
    offset: get('text-underline-offset'), from: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.rule])),
  };
}

/* The panel's green and red on a high contrast page: the new look's own (body[data-look=new], and html for the red,
   as a high contrast page is not vscode-dark), the theme's added files' colour turned towards green and its deleted
   files' colour as it is. */
const GREEN = 'oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground, #5fb983) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1)))';
const RED = /^var\(--vscode-gitDecoration-deletedResourceForeground, /;

/* ---------- the checks ---------- */

test('the change has characters marked on both its removed and its added line, in one column and side by side', () => {
  for (const sides of [false, true]) {
    const all = words({ sides });
    assert.ok(all.some((w) => w.k === '-') && all.some((w) => w.k === '+'), `a mark on each of the two lines${sides ? ', side by side' : ''}`);
    assert.ok(all.every((w) => w.k), 'every mark is in a removed or an added line');
    assert.ok(all.filter((w) => w.k === '-').every((w) => w.chain[w.chain.length - 1].tag === 'del'), 'a removed line marks its characters in del');
    assert.ok(all.filter((w) => w.k === '+').every((w) => w.chain[w.chain.length - 1].tag === 'ins'), 'an added line in ins');
  }
});

test('in a high contrast theme, dark or light, a changed character is underlined 2px, 3px under the text, through its descenders, in the panel\'s green on an added line and its red on a removed one', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const theme of HIGH) {
      for (const [box, sides] of [[['perm-diff', 'cc-card'], false], [['tool-diff', 'cc-row'], false], [['tool-diff', 'cc-row'], true]]) {
        const where = `${agent}, ${theme}, ${box.join('.')}${sides ? ' side by side' : ''}`;
        for (const w of words({ agent, theme, box, sides })) {
          const u = underlineOf(w);
          assert.equal(u.line, 'underline', `${where}: "${w.text}" underlined (${JSON.stringify(u.from)})`);
          assert.equal(u.thickness, '2px', `${where}: 2px`);
          assert.equal(u.offset, '3px', `${where}: 3px under the text`);
          assert.equal(u.skipInk, 'none', `${where}: through the descenders`);
          if (w.k === '+') assert.equal(u.colour, GREEN, `${where}: "${w.text}" in the panel's green, the added files' colour turned towards green`);
          else assert.match(u.colour, RED, `${where}: "${w.text}" in the panel's red, the deleted files' colour`);
        }
      }
    }
  }
});

test('the red of a removed character in a high contrast theme is the deleted files\' colour as the theme gives it, not the hue a dark theme turns it to', () => {
  const [del] = words({ theme: 'hc' }).filter((w) => w.k === '-');
  const [darkDel] = words({ theme: 'dark' }).filter((w) => w.k === '-');
  const hc = colours(del.chain, del.chain.length - 1)['--cc-diff-del'];
  const dark = colours(darkDel.chain, darkDel.chain.length - 1)['--cc-diff-del'];
  assert.match(hc, RED);
  assert.notEqual(hc, dark, 'a dark theme turns its hue, a high contrast one does not');
  assert.equal(underlineOf(del).colour, hc);
});

test('in a high contrast theme a change not applied underlines its characters in the text\'s own colour', () => {
  for (const theme of HIGH) {
    for (const box of [['perm-diff', 'cc-card', 'not-applied'], ['tool-diff', 'cc-row', 'not-applied']]) {
      const all = words({ theme, box });
      assert.ok(all.length >= 2);
      for (const w of all) {
        const u = underlineOf(w);
        assert.equal(u.line, 'underline', `${theme}, ${box.join('.')}: "${w.text}" underlined`);
        assert.equal(u.thickness, '2px');
        assert.equal(u.colour, 'currentcolor', `${theme}, ${box.join('.')}: "${w.text}" in the text's colour (${u.from['text-decoration-color']})`);
      }
    }
  }
});

test('a dark or light theme underlines no changed character; forced colours underline each 2px in the text\'s colour', () => {
  for (const theme of ['dark', 'light']) {
    for (const box of [['perm-diff', 'cc-card'], ['tool-diff', 'cc-row'], ['tool-diff', 'cc-row', 'not-applied']]) {
      for (const w of words({ theme, box })) assert.equal(underlineOf(w).line, 'none', `${theme}, ${box.join('.')}: "${w.text}" not underlined`);
      for (const w of words({ theme, box })) {
        const u = underlineOf(w, true);
        assert.deepEqual([u.line, u.thickness, u.colour], ['underline', '2px', 'currentcolor'], `${theme}, ${box.join('.')} under forced colours: "${w.text}"`);
      }
    }
  }
});

test('the underline takes the same green and red as the high contrast bar of its line', () => {
  const CARD = read('claude-card-diff.css');
  assert.match(CARD, /body\.vscode-high-contrast[^{]*\.diff-row:is\(\.d-add, \.d-del\) \{\n\s*border-left: 3px solid var\(--cc-diff-add\);/, 'the bar of a changed line in --cc-diff-add');
  assert.match(CARD, /body\.vscode-high-contrast[^{]*\.diff-row\.d-del \{\n\s*border-left-color: var\(--cc-diff-del\);/, 'that of a removed one in --cc-diff-del');
  const [add] = words({ theme: 'hcLight' }).filter((w) => w.k === '+');
  assert.equal(colours(add.chain, add.chain.length - 1)['--cc-diff-add'], GREEN, 'the green on a high contrast light page');
});

test('a Codex page draws none of these boxes, and a box of its own underlines nothing', () => {
  assert.match(PAGE, /const CD = LOOK === 'panel' && window\.ClaudeCardDiff \? window\.ClaudeCardDiff : null;/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('cc-row', !!CD\);/, 'a row is a cc-row only where the painter is');
  assert.match(PAGE, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
  assert.match(PAGE, /const file = RC && NEW_LOOK && !decided \? fileCardOf\(entry, req, change\) \|\| RC\.readCard\(req, winCwds\.length > 0\) : null;/);
  assert.match(PAGE, /entry\.cardDiff\.classList\.toggle\('cc-card', !!file\);/, 'a card is a cc-card only on a Claude Code page');
  for (const theme of HIGH) {
    for (const w of words({ agent: 'Codex', theme, box: ['tool-diff'] })) assert.notEqual(underlineOf(w).line, 'underline', `Codex, ${theme}: "${w.text}"`);
  }
});
