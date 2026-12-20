// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode pages, media/claude-card-diff.css follows the official Claude Code panel's design for
 * applied changes in call rows and request cards. Each line's text starts 10px from the left edge. Added and removed
 * lines reserve 2px of that inset for a transparent border. In a high contrast theme, the border is a 3px bar: green
 * for additions and red for removals. In a single column, each run of removed lines has a 1px red line above the first
 * line and below the last, except where that line would coincide with the box's edge. The last removed line has 2px of
 * extra space below it. These styles do not apply to whole-file text or unapplied changes. The Codex page uses the same
 * styles for request cards and keeps its own line styles for call rows. The test renders changes with the page's
 * drawChange function, extracted from media/chat.js as in claude-whole-file.test.js. It matches the page's border and
 * spacing rules against the rendered lines and resolves them by specificity and source order, using the same stylesheet
 * load order as the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const WF = require('../../media/claude-whole-file.js');
const { fakeEl, findAll } = require('./codex-fake-page');
const { STYLES } = require('../../src/ui/page-files');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const PAGE = chatText.script();
const read = (file) => fs.readFileSync(path.join(MEDIA, file), 'utf8');

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), the page's WF given. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
const drawChange = (() => {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  const body = `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`;
  return new Function('document', 'el', 'WF', body)(document, el, WF);
})();

/* ---------- the rules ---------- */

/* What the check reads of a rule: a line's padding, its left edge, its shadow and the custom properties the shadow takes. */
const PROPS = /^(padding(-(top|right|bottom|left))?|border(-left(-(width|style|color))?)?|box-shadow|--cc-del-(over|under))$/;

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
/* The rules of style sheet `css` that may reach a change's lines, in order, those in @container and @supports blocks
   among them and none of an @media block: { file, selector, decl } for each selector of a rule's list, `decl` the
   declarations PROPS names, by property. */
function rulesOf(css, file) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(container|supports)\b/.test(head)) walk(inner);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          const name = k > 0 ? part.slice(0, k).trim() : '';
          if (PROPS.test(name)) decl[name] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        if (Object.keys(decl).length) {
          for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) {
            if (/\bdiff-(row|cell|split|rows)\b/.test(selector) && !selector.includes('::')) out.push({ file, selector, decl });
          }
        }
      }
      i = j;
    }
  };
  walk(text);
  return out;
}
const SHEETS = STYLES.filter((s) => s[0] === 'media').map((s) => s[1]);
const RULES = SHEETS.flatMap((f) => rulesOf(read(f), f)).map((r, order) => ({ ...r, order, parsed: parseSelectors(r.selector) }));

/* Selector list `text` as [complex selector], each [{ comb, c }] from left to right, `comb` the combinator before compound
   `c` (null for the first, the combinator a :has() argument starts with for its first). Only what the page's rules for a
   change's lines use; anything else throws, so that a rule this check cannot read fails it rather than being left out. */
function parseSelectors(text) {
  let i = 0;
  const peek = () => text[i];
  const ws = () => { while (/\s/.test(text[i] || '')) i++; };
  const fail = (why) => { throw new Error(`${why} at ${i} in "${text}"`); };
  const ident = () => { const m = /^-?[\w-]+/.exec(text.slice(i)); if (!m) fail('no name'); i += m[0].length; return m[0]; };
  function compound() {
    const c = { tag: null, classes: [], attrs: [], pseudos: [] };
    if (/[a-z]/i.test(peek() || '')) c.tag = ident().toLowerCase();
    for (;;) {
      const ch = peek();
      if (ch === '.') { i++; c.classes.push(ident()); } else if (ch === '[') {
        const end = text.indexOf(']', i);
        const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(text.slice(i, end + 1));
        if (!m) fail('an attribute this check cannot read');
        c.attrs.push({ name: m[1], value: m[2] });
        i = end + 1;
      } else if (ch === ':' && text[i + 1] !== ':') {
        i++;
        const name = ident();
        let arg = null;
        if (peek() === '(') { i++; arg = list(name === 'has'); ws(); if (peek() !== ')') fail('no )'); i++; }
        if (!['is', 'not', 'has', 'first-child', 'last-child', 'root'].includes(name)) fail(`:${name}`);
        c.pseudos.push({ name, arg });
      } else break;
    }
    if (!c.tag && !c.classes.length && !c.attrs.length && !c.pseudos.length) fail('nothing to match');
    return c;
  }
  function complex(relative) {
    const parts = [];
    ws();
    let comb = null;
    if (relative) { if (/[>+~]/.test(peek())) { comb = peek(); i++; ws(); } else comb = ' '; }
    for (;;) {
      parts.push({ comb, c: compound() });
      const before = i;
      ws();
      const ch = peek();
      if (ch === undefined || ch === ',' || ch === ')') break;
      if (/[>+~]/.test(ch)) { comb = ch; i++; ws(); } else if (i > before) comb = ' '; else fail('no combinator');
    }
    return parts;
  }
  function list(relative) {
    const out = [complex(relative)];
    ws();
    while (peek() === ',') { i++; out.push(complex(relative)); ws(); }
    return out;
  }
  const out = list(false);
  ws();
  if (i !== text.length) fail('more than a selector list');
  return out;
}

const classesOf = (e) => String(e.className || '').split(/\s+/).filter(Boolean);
const kids = (e) => (e.parent ? e.parent.children : [e]);
function matchCompound(e, c) {
  if (c.tag && e.tagName.toLowerCase() !== c.tag) return false;
  const cls = classesOf(e);
  if (!c.classes.every((x) => cls.includes(x))) return false;
  if (!c.attrs.every((a) => { const v = e.getAttribute(a.name); return a.value === undefined ? v !== null : v === a.value; })) return false;
  return c.pseudos.every((p) => {
    if (p.name === 'is') return p.arg.some((s) => matchComplex(e, s));
    if (p.name === 'not') return !p.arg.some((s) => matchComplex(e, s));
    if (p.name === 'has') return p.arg.some((s) => hasRelative(e, s));
    if (p.name === 'first-child') return !!e.parent && kids(e)[0] === e;
    if (p.name === 'last-child') return !!e.parent && kids(e)[kids(e).length - 1] === e;
    return !e.parent;
  });
}
function matchFrom(e, parts, k) {
  if (!matchCompound(e, parts[k].c)) return false;
  if (k === 0) return true;
  const comb = parts[k].comb;
  if (comb === '>') return !!e.parent && matchFrom(e.parent, parts, k - 1);
  if (comb === '+') return !!e.previousElementSibling && matchFrom(e.previousElementSibling, parts, k - 1);
  if (comb === '~') { for (let x = e.previousElementSibling; x; x = x.previousElementSibling) if (matchFrom(x, parts, k - 1)) return true; return false; }
  for (let x = e.parent; x; x = x.parent) if (matchFrom(x, parts, k - 1)) return true;
  return false;
}
const matchComplex = (e, parts) => matchFrom(e, parts, parts.length - 1);
function hasRelative(anchor, parts) {
  const after = (x) => { const s = kids(x); return s.slice(s.indexOf(x) + 1); };
  const under = (x) => x.children.flatMap((c) => [c, ...under(c)]);
  const step = (x, comb) => (comb === '+' ? after(x).slice(0, 1) : comb === '~' ? after(x) : comb === '>' ? x.children : under(x));
  const go = (x, j) => step(x, parts[j].comb).some((y) => matchCompound(y, parts[j].c) && (j === parts.length - 1 || go(y, j + 1)));
  return go(anchor, 0);
}
/* Specificity [ids, classes / attributes / pseudo-classes, types]; :is(), :not() and :has() count their most specific
   argument. */
const add = (a, b) => a.map((x, i) => x + b[i]);
const more = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
const most = (list) => list.map(specOf).reduce((m, s) => (more(s, m) ? s : m), [0, 0, 0]);
function specOf(parts) {
  return parts.reduce((s, { c }) => {
    let x = [0, c.classes.length + c.attrs.length, c.tag ? 1 : 0];
    for (const p of c.pseudos) x = add(x, p.arg ? most(p.arg) : [0, 1, 0]);
    return add(s, x);
  }, [0, 0, 0]);
}

/* The values of a property's words, outside brackets. */
function words(v) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of v) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ' ' && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  return cur ? [...out, cur] : out;
}
const STYLE_WORDS = /^(none|hidden|solid|dashed|dotted|double)$/;
/* `decl` laid onto computed values `out`, its shorthands written out. */
function apply(out, decl) {
  for (const [k, v] of Object.entries(decl)) {
    if (k === 'padding') {
      const w = words(v);
      const [t, r = t, b = t, l = r] = w;
      Object.assign(out, { 'padding-top': t, 'padding-right': r, 'padding-bottom': b, 'padding-left': l });
    } else if (k === 'border' || k === 'border-left') {
      const w = words(v);
      out['border-left-width'] = w.find((x) => /^\d/.test(x)) || 'medium';
      out['border-left-style'] = w.find((x) => STYLE_WORDS.test(x)) || 'none';
      out['border-left-color'] = w.find((x) => !/^\d/.test(x) && !STYLE_WORDS.test(x)) || 'currentColor';
    } else out[k] = v;
  }
  return out;
}

/* What line `e` is drawn with on page `body`: its kind; its left edge { width, style, color } (width 0 where it has no
   style); its padding at the left and at the bottom in px; the 1px lines its shadow rules over and under it, and their
   colour; the rules that set its edge. */
function drawn(e) {
  const hit = RULES.filter((r) => r.parsed.some((s) => matchComplex(e, s)))
    .map((r) => ({ r, spec: most(r.parsed.filter((s) => matchComplex(e, s))) }))
    .sort((a, b) => (more(a.spec, b.spec) ? 1 : more(b.spec, a.spec) ? -1 : a.r.order - b.r.order));
  const v = hit.reduce((o, h) => apply(o, h.r.decl), {});
  const px = (x) => (x === undefined ? 0 : parseFloat(x));
  const style = v['border-left-style'] || 'none';
  const width = style === 'none' || style === 'hidden' ? 0 : px(v['border-left-width']);
  const custom = (s) => String(s || '').replace(/var\((--cc-del-(?:over|under))\)/g, (_, n) => v[n] || '0px');
  /* The left cell of two side by side draws the line between them as a shadow out to its right (chat.css
     .diff-split); that one is the divider, not a line over or under the change's lines. */
  const all = v['box-shadow'] ? custom(v['box-shadow']) : '';
  const divider = /^1px 0 var\(--at-hairline\)$/.test(all);
  const shadow = divider ? '' : all;
  const m = /^inset 0 (\S+) (var\([\w-]+\)), inset 0 calc\(-1 \* (\S+)\) (var\([\w-]+\))$/.exec(shadow);
  if (shadow && !m) throw new Error(`a shadow this check cannot read: ${shadow}`);
  return {
    kind: classesOf(e).find((c) => /^d-/.test(c)),
    edge: { width, style: width ? style : 'none', color: width ? v['border-left-color'] : '' },
    left: px(v['padding-left']), bottom: px(v['padding-bottom']),
    over: m ? px(m[1]) : 0, under: m ? px(m[3]) : 0, shadow: m ? m[2] : '', divider,
    by: hit.filter((h) => /^border/.test(Object.keys(h.r.decl).join(' '))).map((h) => `${h.r.file}: ${h.r.selector}`),
  };
}

/* ---------- the changes, drawn ---------- */

const BODY = Object.freeze({ dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast', hcLight: 'vscode-high-contrast vscode-high-contrast-light' });
/* A page of `agent` in a theme of kind `theme` (BODY), and in it the box a change is drawn in: a call's row's ('row')
   or a request card's ('card'), with `extra` classes ('not-applied'). */
function boxOn({ agent = 'Claude Code', theme = 'hc', where = 'row', extra = '' } = {}) {
  const body = el('body', BODY[theme]);
  body.setAttribute('data-agent', agent);
  body.setAttribute('data-look', agent === 'Codex' ? 'codex' : 'panel');
  let box;
  if (where === 'card') {
    const card = el('div', 'permission');
    box = el('div', `tool-diff perm-diff ${agent === 'Claude Code' ? 'cc-card' : ''} ${extra}`.trim().replace(/\s+/g, ' '));
    card.append(box);
    body.append(card);
  } else {
    const log = el('div', 'log');
    const row = el('div', 'tool tl state-done');
    box = el('div', `tool-diff ${agent === 'Codex' ? '' : 'cc-row'} ${extra}`.trim().replace(/\s+/g, ' '));
    row.append(box);
    log.append(row);
    body.append(log);
  }
  return box;
}
/* The lines of `change` drawn in `box`, one column unless `split`: each as drawn() gives it, with its text. */
function linesOf(box, change, split = false) {
  drawChange(box, change, split, null, null);
  return findAll(box, /\bdiff-row\b/).filter((r) => /\bd-(add|del|ctx)\b/.test(r.className)).map((r) => {
    const t = r.children.find((c) => /\bdiff-text\b/.test(c.className));
    const pair = r.parent && /\bdiff-split\b/.test(r.parent.className) ? r.parent : null;
    return { t: t ? t.textContent : '', side: pair ? (pair.children[0] === r ? 'left' : 'right') : '', ...drawn(r) };
  });
}
const line = (lines, t, side = '') => lines.find((l) => l.t === t && l.side === side);
/* The text's distance from the line's left side: its edge and the padding after it. */
const textAt = (l) => l.edge.width + l.left;

/* An edit replacing two lines with one, an unchanged line on each side of it. */
const EDIT = Object.freeze({ kind: 'edit', path: '/w/plan.py', added: 1, removed: 2, more: 0, rows: Object.freeze([
  { k: ' ', t: 'RATE = 0.05', o: 1, n: 1 }, { k: '-', t: 'def monthly(total):', o: 2 }, { k: '-', t: '    return total / 12', o: 3 },
  { k: '+', t: 'monthly = lambda total: total / 12', n: 2 }, { k: ' ', t: 'LIMIT = 100', o: 4, n: 3 }]) });
/* An edit's change as a request card shows it: the line removed, then the line added. */
const ONE = Object.freeze({ kind: 'edit', path: '/w/pyproject.toml', added: 1, removed: 1, more: 0, rows: Object.freeze([
  { k: '-', t: 'version = "0.4.0"' }, { k: '+', t: 'version = "0.5.0"' }]) });
/* Two runs of removed lines parted by unchanged lines left out, the box's first and last lines. */
const RUNS = Object.freeze({ kind: 'edit', path: '/w/notes.txt', added: 0, removed: 3, more: 0, rows: Object.freeze([
  { k: '-', t: 'alpha', o: 1 }, { k: '-', t: 'bravo', o: 2 }, { k: '~', count: 4 }, { k: '-', t: 'golf', o: 7 }]) });
/* A new file's text as the call's input gives it: every line added, none numbered (claude-whole-file.js). */
const NEW_FILE = Object.freeze({ kind: 'write', path: '/w/total.js', added: 2, removed: 0, more: 0, rows: Object.freeze([
  { k: '+', t: 'function total(items) {' }, { k: '+', t: '}' }]) });

const RED = 'var(--cc-diff-del)';
const GREEN = 'var(--cc-diff-add)';

/* ---------- the checks ---------- */

test('every rule this check reads is one it can match, and the sheet that draws the edges loads after chat.css', () => {
  assert.ok(RULES.length >= 15, `the page's rules for a change's lines are read (${RULES.length})`);
  const own = RULES.filter((r) => r.file === 'claude-card-diff.css');
  assert.equal(own.length, 17, "a card's lines' start, the clear edges in one column and side by side, the bars, the red lines, their ends and the 2px under them, and a Codex card's items of the last eight");
  for (const r of own) assert.match(r.selector, /^body(\.vscode-high-contrast)?(\[data-look="panel"\]|\[data-agent\]|\[data-look="codex"\] \.permission \.perm-diff:not\(\.not-applied\)) /, r.selector);
  const rows = own.filter((r) => r.selector.includes('.tool-diff.cc-row'));
  for (const r of rows) assert.ok(r.selector.includes('[data-look="panel"]'), `${r.selector}: a Codex page's call row keeps its own lines`);
  assert.ok(at('claude-card-diff.css') > at('chat.css') && at('chat.css') >= 0);
  assert.ok(at('claude-whole-file.css') > at('claude-card-diff.css'), "a whole file's lines are drawn after them");
});

test('in a dark or a light theme a line added or removed has a clear 2px edge and its text starts 10px in, as an unchanged one', () => {
  for (const theme of ['dark', 'light']) {
    for (const where of ['row', 'card']) {
      const lines = linesOf(boxOn({ theme, where }), EDIT);
      for (const l of lines) assert.equal(textAt(l), 10, `${theme} ${where}: "${l.t}" starts 10px in (${JSON.stringify(l)})`);
      for (const t of ['def monthly(total):', '    return total / 12', 'monthly = lambda total: total / 12']) {
        assert.deepEqual(line(lines, t).edge, { width: 2, style: 'solid', color: 'transparent' }, `${theme} ${where}: "${t}" has the clear 2px edge`);
        assert.equal(line(lines, t).left, 8);
        assert.deepEqual([line(lines, t).over, line(lines, t).under, line(lines, t).bottom], [0, 0, 0], 'and no red lines over or under it');
      }
      assert.equal(line(lines, 'RATE = 0.05').edge.width, 0, 'an unchanged line has no edge');
      assert.equal(line(lines, 'RATE = 0.05').left, 10);
    }
  }
});

test('a request card\'s lines start 10px in like a row\'s, where chat.css starts them 8px in', () => {
  const lines = linesOf(boxOn({ theme: 'dark', where: 'card' }), EDIT);
  assert.equal(line(lines, 'LIMIT = 100').left, 10);
  /* The values each line ends up with, whichever rule item set them. */
  const drawnOf = (agent, theme) => linesOf(boxOn({ agent, theme, where: 'card' }), EDIT).map(({ by, ...l }) => l);
  const codex = drawnOf('Codex', 'dark');
  assert.deepEqual(codex, drawnOf('OpenCode', 'dark'), "a Codex page's card has an OpenCode page's lines");
  assert.equal(line(codex, 'LIMIT = 100').left, 10);
  for (const theme of ['hc', 'hcLight']) assert.deepEqual(drawnOf('Codex', theme), drawnOf('OpenCode', theme), `${theme}: its bars and red lines too`);
});

test('in a high contrast theme a line added has a 3px green bar and one removed a 3px red bar, its text still 10px in', () => {
  for (const theme of ['hc', 'hcLight']) {
    for (const where of ['row', 'card']) {
      const lines = linesOf(boxOn({ theme, where }), EDIT);
      const add = line(lines, 'monthly = lambda total: total / 12');
      assert.deepEqual(add.edge, { width: 3, style: 'solid', color: GREEN }, `${theme} ${where}: the added line's bar (${add.by.join(' | ')})`);
      for (const t of ['def monthly(total):', '    return total / 12']) assert.deepEqual(line(lines, t).edge, { width: 3, style: 'solid', color: RED }, `${theme} ${where}: "${t}"`);
      for (const l of lines) assert.equal(textAt(l), 10, `${theme} ${where}: "${l.t}" starts 10px in`);
      assert.equal(line(lines, 'LIMIT = 100').edge.width, 0);
    }
  }
});

test('in one column a run of removed lines has a red line over its first and under its last, and 2px more under the last', () => {
  for (const where of ['row', 'card']) {
    const lines = linesOf(boxOn({ where }), EDIT);
    const first = line(lines, 'def monthly(total):');
    const last = line(lines, '    return total / 12');
    assert.deepEqual([first.over, first.under, first.bottom, first.shadow], [1, 0, 0, RED], `${where}: over the first, an unchanged line above it`);
    assert.deepEqual([last.over, last.under, last.bottom, last.shadow], [0, 1, 2, RED], `${where}: under the last, an added line below it, 2px more under it`);
    const added = line(lines, 'monthly = lambda total: total / 12');
    assert.deepEqual([added.over, added.under, added.bottom], [0, 0, 0], 'an added line has none');
  }
});

test("on a card's change of one line removed and one added, the removed line is 2px higher, as the panel's card is", () => {
  const lines = linesOf(boxOn({ where: 'card' }), ONE);
  const del = line(lines, 'version = "0.4.0"');
  assert.deepEqual([del.over, del.under, del.bottom], [0, 1, 2], 'no red line over it at the box\'s top, one under it, 2px more under it');
  const dark = linesOf(boxOn({ theme: 'dark', where: 'card' }), ONE);
  assert.equal(line(dark, 'version = "0.4.0"').bottom, 0, 'a dark theme adds nothing');
});

test("a red line is not drawn at the box's edge, and lines left out between two removed ones part their runs", () => {
  const lines = linesOf(boxOn(), RUNS);
  const [alpha, bravo, golf] = ['alpha', 'bravo', 'golf'].map((t) => line(lines, t));
  assert.deepEqual([alpha.over, alpha.under, alpha.bottom], [0, 0, 0], 'the first line of the box, a removed one under it');
  assert.deepEqual([bravo.over, bravo.under, bravo.bottom], [0, 1, 2], 'the last of the first run, the lines left out under it');
  assert.deepEqual([golf.over, golf.under, golf.bottom], [1, 0, 6], "the box's last line, the lines left out over it: its fill reaches the box's edge, no 2px more");
});

test('side by side each line has its bar in a high contrast theme but no red lines, and in a dark theme the clear edge, the left column drawing the line between the two', () => {
  const hc = linesOf(boxOn(), EDIT, true);
  const left = line(hc, 'def monthly(total):', 'left');
  const right = line(hc, 'monthly = lambda total: total / 12', 'right');
  assert.ok(left && right, 'the removed line on the left, the added one on the right');
  assert.deepEqual(left.edge, { width: 3, style: 'solid', color: RED });
  assert.deepEqual(right.edge, { width: 3, style: 'solid', color: GREEN });
  assert.equal(textAt(left), 10);
  assert.equal(textAt(right), 10);
  const dark = linesOf(boxOn({ theme: 'dark' }), EDIT, true);
  for (const l of hc) {
    assert.deepEqual([l.over, l.under, l.shadow], [0, 0, ''], `"${l.t}" on the ${l.side} has no red lines`);
    assert.equal(l.bottom, line(dark, l.t, l.side).bottom, `nor more space under it than in a dark theme ("${l.t}" on the ${l.side})`);
  }
  assert.deepEqual(line(dark, 'monthly = lambda total: total / 12', 'right').edge, { width: 2, style: 'solid', color: 'transparent' },
    'in a dark theme the right column has the clear 2px edge of a line added or removed');
  assert.deepEqual(line(dark, 'def monthly(total):', 'left').edge, { width: 2, style: 'solid', color: 'transparent' }, 'and so does the left');
  assert.ok(line(dark, 'def monthly(total):', 'left').divider && !line(dark, 'monthly = lambda total: total / 12', 'right').divider,
    'the left column draws the line between the two as its shadow (chat.css .diff-split)');
});

test("a whole file's text and a change not applied have no edge, their lines 10px in", () => {
  for (const theme of ['hc', 'dark']) {
    for (const where of ['row', 'card']) {
      const whole = linesOf(boxOn({ theme, where }), NEW_FILE);
      assert.ok(whole.length === 2 && whole.every((l) => l.kind === 'd-add' && l.edge.width === 0 && l.left === 10 && !l.shadow),
        `${theme} ${where}: a new file's lines (${JSON.stringify(whole)})`);
      const plain = linesOf(boxOn({ theme, where, extra: 'not-applied' }), EDIT);
      assert.ok(plain.every((l) => l.edge.width === 0 && l.left === 10 && !l.shadow && l.bottom === 0), `${theme} ${where} not applied (${JSON.stringify(plain)})`);
    }
  }
});

test("an OpenCode page's lines are drawn so too, and a Codex page's keep chat.css's", () => {
  const oc = linesOf(boxOn({ agent: 'OpenCode' }), EDIT);
  assert.deepEqual(line(oc, 'def monthly(total):').edge, { width: 3, style: 'solid', color: RED });
  assert.deepEqual(line(oc, 'def monthly(total):').over, 1);
  const codex = linesOf(boxOn({ agent: 'Codex' }), EDIT);
  assert.ok(codex.every((l) => l.edge.width === 0 && l.left === 8 && !l.shadow), `a Codex page's row (${JSON.stringify(codex)})`);
});

test("the bars are the panel's green and red: the theme's added files' colour turned towards green and its deleted files' colour", () => {
  const look = read('claude-look.css');
  /* The value the first rule of claude-look.css for `sel` that sets `name` gives it. */
  const decl = (sel, name) => {
    for (let i = look.indexOf(`\n${sel} {\n`); i >= 0; i = look.indexOf(`\n${sel} {\n`, i + 1)) {
      const m = new RegExp(`\\n {2}${name}: ([^;]+);`).exec(look.slice(i, look.indexOf('\n}', i)));
      if (m) return m[1];
    }
    return undefined;
  };
  const P = 'body[data-look="panel"]';
  assert.equal(decl(P, '--cc-diff-add'), 'oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground, #5fb983) l calc(a * 128) calc(b * 128)) l calc(c / 128) calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1)))');
  assert.match(decl(P, '--cc-diff-del'), /^var\(--vscode-gitDecoration-deletedResourceForeground, /);
  /* Only a dark theme's page turns its red, a high contrast page not being given vscode-dark; and a page drawn on the
     editor's background or by the other kind's rules (body[data-ground]) takes the success and error marks. */
  const all = SHEETS.map(read).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const setters = [...all.matchAll(/([^{}]+)\{[^{}]*--cc-diff-(?:add|del):/g)].map((m) => m[1].trim().replace(/\s+/g, ' '));
  /* A Codex page's request card is given them by an item of its own beside each (claude-look.css). */
  const CX = '[data-look="codex"] .permission';
  assert.deepEqual(setters, [`body${CX}, ${P}`, `body.vscode-dark${CX}, body.vscode-dark${P.slice(4)}`,
    `body[data-ground="editor"]${CX}, body[data-ground="both"]${CX}, body[data-ground="editor"]${P.slice(4)}, body[data-ground="both"]${P.slice(4)}`], 'no other rule sets them');
});
