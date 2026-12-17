// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the number of an answer stands on an open request card of a Claude Code or OpenCode page, as the Claude Code
 * panel's new look puts it: at the answer's top, inside its 5px top padding, one line of the words high, so that it is
 * level with the first line of an answer whose words wrap onto two or more lines. The answer stays a row whose words,
 * Esc and arrow keep to its middle; only the number goes to its top (media/claude-look.css). Worked out the way the
 * page's style sheets cascade (media/*.css in the order chat/src/ui/page-files.js loads them, each rule's specificity,
 * then its place), for an answer of each kind of card in each theme; a Codex page's request card has it too, but not a
 * Codex card that opens a link, whose answers stand side by side unnumbered.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const P = 'body[data-agent]';
const ANSWER = `${P} .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]`;
const NUMBER = `${ANSWER}::before`;

/* The parts of `text` between the characters `at` picks, outside brackets and quotes. */
function split(text, at) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && at(ch)) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/* Every rule of the page's own style sheets, in the page's order: { file, selector, decl, order } for each selector of
   each rule outside @media and @supports blocks. */
function pageRules() {
  const out = [];
  for (const [folder, file] of pageFiles.STYLES) {
    if (folder !== 'media' || !file.endsWith('.css')) continue;
    const text = fs.readFileSync(path.join(ROOT, 'media', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      if (!head.startsWith('@')) {
        const decl = {};
        for (const part of text.slice(open + 1, j - 1).split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of split(head, (c) => c === ',')) out.push({ file, selector: selector.replace(/\s+/g, ' '), decl, order: out.length });
      }
      i = j;
    }
  }
  return out;
}

/* A compound selector as its parts, or null for syntax this reader does not follow (a pseudo-element, :has()). */
function compound(text) {
  const parts = [];
  let i = 0;
  const name = () => { const m = /^[-\w]+/.exec(text.slice(i)); i += m ? m[0].length : 0; return m ? m[0] : ''; };
  const group = () => {
    let depth = 0, j = i;
    for (; j < text.length; j++) { if (text[j] === '(') depth++; else if (text[j] === ')') { depth--; if (!depth) break; } }
    const inner = text.slice(i + 1, j);
    i = j + 1;
    return inner;
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '*') { i++; continue; }
    if (/[-\w]/.test(ch)) { parts.push({ kind: 'tag', name: name() }); continue; }
    if (ch === '#') { i++; parts.push({ kind: 'id', name: name() }); continue; }
    if (ch === '.') { i++; parts.push({ kind: 'class', name: name() }); continue; }
    if (ch === '[') {
      const end = text.indexOf(']', i);
      const m = /^\[\s*([-\w]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([-\w]+)))?\s*\]$/.exec(text.slice(i, end + 1));
      if (!m) return null;
      parts.push({ kind: 'attr', name: m[1], op: m[2] || '', value: m[3] ?? m[4] ?? m[5] ?? '' });
      i = end + 1;
      continue;
    }
    if (ch === ':') {
      if (text[i + 1] === ':') return null;
      i++;
      const fn = name();
      if (text[i] === '(') {
        const arg = group();
        if (!['not', 'is', 'where'].includes(fn)) return null;
        const list = split(arg, (c) => c === ',').map(complex);
        if (list.some((x) => !x)) return null;
        parts.push({ kind: 'pseudo', fn, list });
      } else parts.push({ kind: 'pseudo', fn, list: null });
      continue;
    }
    return null;
  }
  return parts;
}
/* A selector as its compounds from the outermost in, each with the combinator before it (' ' or '>'), or null. */
function complex(text) {
  const out = [];
  let comb = ' ';
  for (const t of split(text.trim().replace(/\s*>\s*/g, ' > '), (c) => c === ' ')) {
    if (t === '>') { comb = '>'; continue; }
    if (t === '+' || t === '~') return null;
    const c = compound(t);
    if (!c) return null;
    out.push({ comb, parts: c });
    comb = ' ';
  }
  return out.length ? out : null;
}

/* A selector's specificity as [ids, classes, tags]. */
function specificity(sel) {
  const total = [0, 0, 0];
  for (const { parts } of sel) {
    for (const p of parts) {
      if (p.kind === 'id') total[0]++;
      else if (p.kind === 'tag') total[2]++;
      else if (p.kind === 'class' || p.kind === 'attr') total[1]++;
      else if (p.kind === 'pseudo' && p.fn === 'where') continue;
      else if (p.kind === 'pseudo' && p.list) {
        const most = p.list.map(specificity).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
        for (let k = 0; k < 3; k++) total[k] += most[k];
      } else total[1]++;
    }
  }
  return total;
}

/* Whether element `chain[at]` (chain from the root down, each { tag, id, classes, attrs }) matches compound `parts`; a
   state such as :hover or :focus never does, the answer being read at rest. */
function matchesCompound(parts, chain, at) {
  const e = chain[at];
  return parts.every((p) => {
    if (p.kind === 'tag') return e.tag === p.name;
    if (p.kind === 'id') return e.id === p.name;
    if (p.kind === 'class') return e.classes.includes(p.name);
    if (p.kind === 'attr') {
      if (!(p.name in e.attrs)) return false;
      const v = String(e.attrs[p.name]);
      if (!p.op) return true;
      if (p.op === '=') return v === p.value;
      if (p.op === '~=') return v.split(/\s+/).includes(p.value);
      return false;
    }
    if (p.fn === 'not') return !p.list.some((s) => matches(s, chain, at));
    if (p.fn === 'is' || p.fn === 'where') return p.list.some((s) => matches(s, chain, at));
    if (p.fn === 'first-child') return at > 0 && chain[at].first === true;
    return false;
  });
}
function matches(sel, chain, at, k = sel.length - 1) {
  if (!matchesCompound(sel[k].parts, chain, at)) return false;
  if (k === 0) return true;
  if (sel[k].comb === '>') return at > 0 && matches(sel, chain, at - 1, k - 1);
  for (let up = at - 1; up >= 0; up--) if (matches(sel, chain, up, k - 1)) return true;
  return false;
}

const ALL = pageRules();
/* The rules for elements, and the rules for a ::before (or :before), read without it: each with its selector parsed. */
const ON_ELEMENT = ALL.map((r) => ({ ...r, sel: complex(r.selector) })).filter((r) => r.sel);
const ON_BEFORE = ALL.filter((r) => /::?before$/.test(r.selector))
  .map((r) => ({ ...r, sel: complex(r.selector.replace(/::?before$/, '')) })).filter((r) => r.sel);

/* The properties each declaration sets, with the value it gives each: a shorthand gives its longhands theirs. */
const SIDES = (v) => { const p = v.split(' '); return { top: p[0], right: p[1] ?? p[0], bottom: p[2] ?? p[0], left: p[3] ?? p[1] ?? p[0] }; };
function longhands(property, value) {
  if (property === 'padding' || property === 'margin') {
    const s = SIDES(value);
    return { [`${property}-top`]: s.top, [`${property}-right`]: s.right, [`${property}-bottom`]: s.bottom, [`${property}-left`]: s.left };
  }
  if (property === 'padding-block' || property === 'margin-block') {
    const p = value.split(' '), base = property.split('-')[0];
    return { [`${base}-top`]: p[0], [`${base}-bottom`]: p[1] ?? p[0] };
  }
  if (property === 'padding-block-start' || property === 'margin-block-start') return { [`${property.split('-')[0]}-top`]: value };
  if (property === 'inset') return { top: SIDES(value).top };
  if (property === 'flex-flow') { const d = value.split(' ').find((x) => /^(row|column)/.test(x)); return d ? { 'flex-direction': d } : {}; }
  if (property === 'font') {
    if (/^(inherit|initial|unset|revert)$/.test(value)) return { 'font-size': value, 'line-height': value };
    const m = /([\d.]+(?:px|em|rem|%)|calc\([^)]*\)|var\([^)]*\))(?:\s*\/\s*(\S+))?\s+\S/.exec(value);
    return { 'font-size': m ? m[1] : value, 'line-height': m && m[2] ? m[2] : 'normal' };
  }
  return { [property]: value };
}

/* The value the page's sheets give `property` on the last element of `chain` (on its ::before with `before`), with the
   rule that gives it; null when no rule does. */
function cascaded(chain, property, before = false) {
  let best = null;
  for (const r of before ? ON_BEFORE : ON_ELEMENT) {
    let value;
    for (const [k, v] of Object.entries(r.decl)) { const l = longhands(k, v); if (property in l) value = l[property]; }
    if (value === undefined || !matches(r.sel, chain, chain.length - 1)) continue;
    const s = specificity(r.sel);
    const wins = !best || s[0] - best.s[0] || s[1] - best.s[1] || s[2] - best.s[2] || r.order - best.r.order;
    if (!best || wins > 0) best = { r, s, value };
  }
  return best ? { value: best.value, rule: `${best.r.file}: ${best.r.selector}` } : null;
}

/* An answer of a card whose classes are `card`, on a page whose body has `bodyClasses` and data-agent `agent`. */
function answer(bodyClasses, agent, card, decision, extra = {}) {
  const keys = { allowOnce: '1', allowSession: '2', deny: '3' };
  return [
    { tag: 'html', id: '', classes: [], attrs: {} },
    { tag: 'body', id: '', classes: bodyClasses, attrs: { 'data-agent': agent } },
    { tag: 'div', id: 'log', classes: [], attrs: {} },
    { tag: 'div', id: '', classes: card, attrs: {} },
    { tag: 'div', id: '', classes: ['perm-actions'], attrs: {} },
    { tag: 'button', id: '', classes: extra.classes || [], attrs: { type: 'button', 'data-decision': decision, 'data-key': keys[decision], ...(extra.attrs || {}) },
      first: decision === 'allowOnce' },
  ];
}

const THEMES = Object.freeze([
  ['Dark Modern', ['vscode-dark']],
  ['Light Modern', ['vscode-light']],
  ['High Contrast', ['vscode-high-contrast']],
  ['High Contrast Light', ['vscode-high-contrast', 'vscode-high-contrast-light']],
]);
const CARDS = Object.freeze([
  ['a request for a tool\'s call or a plan', ['permission']],
  ['a question that asks to approve a call', ['permission', 'q-approval']],
]);
const ANSWERS = Object.freeze([
  ['the first answer, lit', 'allowOnce', { classes: ['primary'] }],
  ['the second answer', 'allowSession', {}],
  ['No, with Esc at its right', 'deny', { attrs: { 'data-esc': 'Esc' } }],
]);

test('the rule puts the number at the answer\'s top, and the reader follows the page\'s rules for it', () => {
  assert.ok(ON_ELEMENT.length > 1000 && ON_BEFORE.length > 50, `the page's sheets read as ${ON_ELEMENT.length} rules, ${ON_BEFORE.length} for a ::before`);
  const mine = ALL.filter((r) => r.selector === NUMBER);
  assert.equal(mine.length, 1, 'one rule for the number of an answer of an open request card');
  assert.equal(mine[0].file, 'claude-look.css');
  assert.equal(mine[0].decl['align-self'], 'flex-start', 'it puts the number at the top of the answer');
  for (const p of ['line-height', 'font', 'font-size', 'padding', 'padding-top', 'margin', 'margin-top', 'position', 'top']) {
    assert.ok(!(p in mine[0].decl), `it leaves ${p} as it was, the number one line of the words high where the words start`);
  }
  assert.ok(NUMBER.startsWith(P) && NUMBER.includes(':not(.settled, .cx-link)'), 'every page, but a Codex card that opens a link');
});

for (const agent of ['Claude Code', 'OpenCode']) {
  for (const [theme, classes] of THEMES) {
    for (const [what, card] of CARDS) {
      for (const [which, decision, extra] of ANSWERS) {
        test(`${agent} page, ${theme}, ${what}: ${which} has its number level with its first line`, () => {
          const chain = answer(classes, agent, card, decision, extra);
          const got = (p, before) => { const c = cascaded(chain, p, before); return c ? c.value : null; };
          const why = (p, before) => { const c = cascaded(chain, p, before); return c ? c.rule : 'no rule'; };
          /* The answer: a row of the number and the words, with the words, Esc and the arrow in its middle. */
          assert.equal(got('display'), 'flex', why('display'));
          assert.ok([null, 'row'].includes(got('flex-direction')), `the answer lays out in a row: ${why('flex-direction')}`);
          assert.equal(got('align-items'), 'center', `its words, Esc and arrow keep to its middle: ${why('align-items')}`);
          /* Its top padding and its line, which the panel's number is placed by: top 5px, one line of calc(1em + 5px). */
          assert.equal(got('padding-top'), '5px', why('padding-top'));
          assert.equal(got('line-height'), 'calc(1em + 5px)', why('line-height'));
          /* The number: at the top of the row, so on the line of the first words; one line of the words high, in their
             size; no position, offset or margin of its own. */
          assert.equal(got('align-self', true), 'flex-start', why('align-self', true));
          for (const p of ['line-height', 'font-size', 'position', 'top', 'margin-top', 'padding-top']) {
            assert.equal(got(p, true), null, `the number keeps the answer's ${p}: ${why(p, true)}`);
          }
        });
      }
    }
  }
}

test('no rule for the number reaches a Codex link card or an answered card, and a Codex request card has it', () => {
  const rule = complex(NUMBER.replace(/::before$/, ''));
  for (const [, classes] of THEMES) {
    const codex = answer([...classes, 'cx-tl'], 'Codex', ['permission'], 'allowSession');
    assert.ok(matches(rule, codex, codex.length - 1), 'the rule reaches a Codex request card');
    assert.equal(cascaded(codex, 'align-self', true).value, 'flex-start', 'a Codex request card has its number at the top');
    for (const [chain, what] of [
      [answer([...classes, 'cx-tl'], 'Codex', ['permission', 'cx-link'], 'allowSession'), 'a Codex link card'],
      [answer(classes, 'Claude Code', ['permission', 'settled'], 'allowSession'), 'an answered request card'],
    ]) {
      assert.ok(!matches(rule, chain, chain.length - 1), `the rule does not reach ${what}`);
      const a = cascaded(chain, 'align-self', true);
      assert.ok(!a || a.value !== 'flex-start', `${what} gets no number at the top from another rule: ${a && a.rule}`);
    }
  }
});

test('the page gives each answer its number in data-key and its words as the button\'s own content', () => {
  const made = /const button = \(decision, label, cls\) => \{[\s\S]*?\n {8}\};/.exec(PAGE);
  assert.ok(made, 'the request card makes its answers in media/chat.js');
  assert.match(made[0], /const b = el\('button', cls, label\);/);
  assert.match(made[0], /b\.dataset\.decision = decision;/);
  assert.match(made[0], /b\.dataset\.key = KEYS\[decision\];/);
  const base = ALL.filter((r) => r.file === 'chat.css' && r.selector === '.perm-actions button[data-key]::before');
  assert.equal(base.length, 1, 'chat.css draws the number from data-key');
  assert.equal(base[0].decl.content, 'attr(data-key)');
});
