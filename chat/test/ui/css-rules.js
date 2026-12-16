// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A style sheet's rules and selectors' specificity, for the checks that a sheet sets what it should and wins over the
 * sheet whose rules it replaces: rulesOf(css) the rules outside @media blocks, of(rules, selector) what the rules for a
 * selector set, specificity(selector) and compare(a, b) as the browser counts and orders them.
 */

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

/* The sheet's rules outside @media blocks, in order: { selector, decl } for each selector of each rule, `decl` its
   declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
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
        const c = part.indexOf(':');
        if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
      }
      for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
    }
    i = j;
  }
  return out;
}

/* What the rules of `rules` for `selector` set, the later over the earlier. */
const of = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));

function compare(x, y) { return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }

/* A selector's specificity [ids, classes, types]: :is(), :not() and :has() count their most specific argument,
   :where() nothing. */
function specificity(sel) {
  let a = 0, b = 0, c = 0, i = 0;
  const word = () => { let w = ''; while (i < sel.length && /[\w-]/.test(sel[i])) w += sel[i++]; return w; };
  while (i < sel.length) {
    const ch = sel[i];
    if (ch === '#') { i++; word(); a++; } else if (ch === '.') { i++; word(); b++; } else if (ch === '[') { i = sel.indexOf(']', i) + 1; b++; } else if (ch === ':' && sel[i + 1] === ':') {
      i += 2; word(); c++;
    } else if (ch === ':') {
      i++;
      const name = word();
      if (sel[i] !== '(') { b++; continue; }
      let depth = 1, j = i + 1;
      while (depth) { if (sel[j] === '(') depth++; else if (sel[j] === ')') depth--; j++; }
      const inner = sel.slice(i + 1, j - 1);
      i = j;
      if (name === 'where') continue;
      if (['is', 'not', 'has'].includes(name)) {
        const most = topLevel(inner).map((s) => specificity(s.trim())).sort(compare).pop();
        a += most[0]; b += most[1]; c += most[2];
      } else b++;
    } else if (/[a-zA-Z]/.test(ch)) { word(); c++; } else i++;
  }
  return [a, b, c];
}

module.exports = { topLevel, rulesOf, of, specificity, compare };
