// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The space between the answers of an open request card on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look keeps it: 4px in a dark or a light theme, the card's usual 8px in a high contrast theme, dark or light, and
 * 8px over the answers in every theme. The request for a tool's call, a plan's request (its answers put in the same row,
 * media/chat.js paintChoices) and a question that asks to approve a call (createApproval) all have it. Worked out the way
 * the page's style sheets cascade (media/*.css in the order chat/src/ui/page-files.js loads them, each rule's
 * specificity, then its place), for the answer row under the page's body in each theme; a Codex page's request card has
 * it too, but not a Codex card that opens a link, whose answers stand side by side.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HC_RULE = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions';

/* The parts of `text` between the commas (or, with `sep` ' ' or '>', the combinators) outside brackets and quotes. */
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

/* Every rule of the page's own style sheets, in the page's order: { selector, decl, order } for each selector of each
   rule outside @media and @supports blocks; @keyframes and the like are left out. */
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

/* A compound selector as its parts: [{ kind: 'tag' | 'id' | 'class' | 'attr' | 'pseudo', ... }], or null for syntax this
   reader does not follow (a pseudo-element, a sibling combinator inside it). */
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
  const tokens = [];
  let rest = text.trim().replace(/\s*>\s*/g, ' > ');
  for (const t of split(rest, (c) => c === ' ')) tokens.push(t);
  const out = [];
  let comb = ' ';
  for (const t of tokens) {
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

/* Whether element `chain[at]` (chain from the root down, each { tag, id, classes, attrs }) matches compound `parts`;
   a pseudo-class other than :not, :is and :where (a state such as :hover) never does. */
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
    return false;
  });
}
/* Whether `chain[at]` matches selector `sel`, read from its last compound outwards. */
function matches(sel, chain, at, k = sel.length - 1) {
  if (!matchesCompound(sel[k].parts, chain, at)) return false;
  if (k === 0) return true;
  if (sel[k].comb === '>') return at > 0 && matches(sel, chain, at - 1, k - 1);
  for (let up = at - 1; up >= 0; up--) if (matches(sel, chain, up, k - 1)) return true;
  return false;
}

const RULES = pageRules().map((r) => ({ ...r, sel: complex(r.selector) })).filter((r) => r.sel);

/* The answer row of a card whose classes are `card`, on a page whose body has `bodyClasses` and data-agent `agent`. */
function answerRow(bodyClasses, agent, card) {
  return [
    { tag: 'html', id: '', classes: [], attrs: {} },
    { tag: 'body', id: '', classes: bodyClasses, attrs: { 'data-agent': agent } },
    { tag: 'div', id: 'log', classes: [], attrs: {} },
    { tag: 'div', id: '', classes: card, attrs: {} },
    { tag: 'div', id: '', classes: ['perm-actions'], attrs: {} },
  ];
}
/* The value of `property` on the last element of `chain` the page's sheets give it, and the rule that gives it. */
function cascaded(chain, property, rules = RULES) {
  let best = null;
  for (const r of rules) {
    if (!(property in r.decl) || !matches(r.sel, chain, chain.length - 1)) continue;
    const s = specificity(r.sel);
    const wins = !best || s[0] - best.s[0] || s[1] - best.s[1] || s[2] - best.s[2] || r.order - best.r.order;
    if (!best || wins > 0) best = { r, s };
  }
  return best ? { value: best.r.decl[property], rule: `${best.r.file}: ${best.r.selector}` } : null;
}

const THEMES = Object.freeze([
  ['Dark Modern', ['vscode-dark'], '4px'],
  ['Light Modern', ['vscode-light'], '4px'],
  ['High Contrast', ['vscode-high-contrast'], '8px'],
  ['High Contrast Light', ['vscode-high-contrast', 'vscode-high-contrast-light'], '8px'],
]);
const CARDS = Object.freeze([
  ['a request for a tool\'s call or a plan', ['permission']],
  ['a question that asks to approve a call', ['permission', 'q-approval']],
]);

test('this reader follows the page\'s rules for the answer row, the new rule among them', () => {
  assert.ok(RULES.length > 1000, `the page's sheets read as ${RULES.length} rules`);
  const hc = RULES.filter((r) => r.selector === HC_RULE);
  assert.equal(hc.length, 1, 'one rule for the answers of an open request card in a high contrast theme');
  assert.equal(hc[0].file, 'claude-look.css');
  assert.deepEqual(hc[0].decl, { gap: '8px' }, 'it sets only the space between the answers');
  assert.deepEqual(specificity(hc[0].sel), [0, 5, 1]);
});

for (const agent of ['Claude Code', 'OpenCode']) {
  for (const [theme, classes, gap] of THEMES) {
    for (const [what, card] of CARDS) {
      test(`${agent} page, ${theme}: the answers of ${what} are ${gap} apart, 8px under what is asked`, () => {
        const row = answerRow(classes, agent, card);
        const g = cascaded(row, 'gap');
        assert.equal(g && g.value, gap, g && g.rule);
        const m = cascaded(row, 'margin-top');
        assert.equal(m && m.value, '8px', m && m.rule);
      });
    }
  }
}

test('in a high contrast theme the gap of an answered card, and of a Codex link card, is what it was without the rule, and a Codex request card\'s answers are 8px apart', () => {
  const without = RULES.filter((r) => r.selector !== HC_RULE);
  for (const [, classes] of THEMES.filter((x) => x[2] === '8px')) {
    const codex = answerRow([...classes, 'cx-tl'], 'Codex', ['permission']);
    assert.ok(matches(complex(HC_RULE), codex, codex.length - 1), 'the rule reaches a Codex request card');
    assert.equal(cascaded(codex, 'gap').value, '8px', 'a Codex request card');
    for (const [chain, what] of [
      [answerRow(classes, 'Claude Code', ['permission', 'settled']), 'an answered request card'],
      [answerRow([...classes, 'cx-tl'], 'Codex', ['permission', 'cx-link']), 'a Codex link card'],
    ]) {
      assert.deepEqual(cascaded(chain, 'gap'), cascaded(chain, 'gap', without), what);
      assert.ok(!matches(complex(HC_RULE), chain, chain.length - 1), `the rule does not reach ${what}`);
    }
  }
});

test('a plan\'s answers go in the request card\'s answer row, and a question that asks to approve a call is a request card', () => {
  const choices = /function paintChoices\(entry, req\) \{[\s\S]*?\n {2}\}/.exec(PAGE);
  assert.ok(choices, 'paintChoices is in media/chat.js');
  assert.match(choices[0], /entry\.actions\.replaceChildren\(\.\.\.entry\.decide/);
  assert.match(PAGE, /function createApproval\(entry, item\) \{[\s\S]*?entry\.el = el\('div', 'permission q-approval'\);[\s\S]*?entry\.actions = el\('div', 'perm-actions'\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'permission'\);[\s\S]{0,1600}entry\.actions = el\('div', 'perm-actions'\);/);
});
