// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a page's style sheets give an element, worked out as the browser cascades them: for the checks that a page's
 * colours come out the same whichever sheet the rules that give them are in. Every selector of the sheets is read, and
 * one this file cannot read throws rather than being left out.
 *
 *   rulesOf(css, file)       the sheet's rules in order, those of @supports blocks among them and none of an @media,
 *                            @container or @keyframes block: { file, selector, parsed, decl } for each selector of a
 *                            rule's list, `decl` its declarations as [{ name, value, important }]
 *   el(tag, opts, kids)      an element: opts { id, classes, attrs, states }, `states` the dynamic pseudo-classes it is
 *                            in (hover, focus-visible, disabled); `kids` its children, whose parent it becomes
 *   pseudo(e, name)          e's ::before or ::after, which inherits from e
 *   cascade(rules, opts)     computed(e, name): e's value of property `name` with every var() in it worked out, undefined
 *                            where it has none or the value is invalid; opts.outside(name) gives a custom property no
 *                            rule sets (VS Code sets its theme's colours on the page's root)
 *   colours(value)           the value with each colour in it that can be worked out written as rgba(r, g, b, a)
 */

/* The parts of `s` between its commas outside brackets. */
function topLevel(s, sep = ',') {
  const out = [];
  let depth = 0, cur = '', quote = '';
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}

/* ---------- selectors ---------- */

const DYNAMIC = new Set(['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'checked', 'disabled', 'enabled',
  'placeholder-shown', 'open', 'popover-open', 'target', 'visited', 'link', 'any-link', 'indeterminate', 'read-only',
  'invalid', 'valid', 'required', 'autofill', 'user-invalid', 'fullscreen', 'modal', 'defined', 'paused', 'playing']);
const STRUCTURAL = new Set(['root', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type',
  'only-of-type', 'empty']);
const SELECTOR_ARGS = new Set(['is', 'not', 'where', 'has']);
const RAW_ARGS = new Set(['nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type', 'dir', 'lang', 'state']);

/* Selector list `text` as [complex selector], each [{ comb, c }] from left to right, `comb` the combinator before
   compound `c` (null for the first; for a :has() argument the combinator it starts with). */
function parseSelectors(text) {
  let i = 0;
  const peek = () => text[i];
  const ws = () => { while (/\s/.test(text[i] || '')) i++; };
  const fail = (why) => { throw new Error(`${why} at ${i} in "${text}"`); };
  const ident = () => {
    const m = /^-?(?:[\w-]|\\.)+/.exec(text.slice(i));
    if (!m) fail('no name');
    i += m[0].length;
    return m[0].replace(/\\(.)/g, '$1');
  };
  const raw = () => {
    let depth = 1;
    const from = i;
    while (i < text.length && depth) { if (text[i] === '(') depth++; else if (text[i] === ')') depth--; i++; }
    if (depth) fail('no )');
    return text.slice(from, i - 1).trim();
  };
  function compound() {
    const c = { tag: null, ids: [], classes: [], attrs: [], pseudos: [], element: null };
    if (peek() === '*') i++;
    else if (/[a-z]/i.test(peek() || '')) c.tag = ident().toLowerCase();
    for (;;) {
      const ch = peek();
      if (ch === '.') { i++; c.classes.push(ident()); } else if (ch === '#') { i++; c.ids.push(ident()); } else if (ch === '[') {
        const end = text.indexOf(']', i);
        const m = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([\w-]+))\s*(i|s)?\s*)?\]$/.exec(text.slice(i, end + 1));
        if (!m) fail('an attribute selector this file cannot read');
        c.attrs.push({ name: m[1], op: m[2] || null, value: m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5], fold: m[6] === 'i' });
        i = end + 1;
      } else if (ch === ':' && text[i + 1] === ':') {
        i += 2;
        const name = ident();
        let arg = null;
        if (peek() === '(') { i++; arg = raw(); }
        if (c.element) fail('two pseudo-elements');
        c.element = { name, arg };
      } else if (ch === ':') {
        i++;
        const name = ident();
        let arg = null;
        if (peek() === '(') {
          i++;
          if (SELECTOR_ARGS.has(name)) { arg = list(name === 'has'); ws(); if (peek() !== ')') fail('no )'); i++; } else if (RAW_ARGS.has(name)) arg = raw();
          else fail(`:${name}()`);
        } else if (SELECTOR_ARGS.has(name) || RAW_ARGS.has(name)) fail(`:${name} with no argument`);
        if (!SELECTOR_ARGS.has(name) && !RAW_ARGS.has(name) && !DYNAMIC.has(name) && !STRUCTURAL.has(name)) fail(`:${name}`);
        (c.element ? (c.after = c.after || []) : c.pseudos).push({ name, arg });
      } else break;
    }
    return c;
  }
  function complex(relative) {
    const parts = [];
    ws();
    let comb = null;
    if (relative) { if (/[>+~]/.test(peek())) { comb = peek(); i++; ws(); } else comb = ' '; }
    for (;;) {
      const before = i;
      const c = compound();
      if (i === before) fail('nothing to match');
      parts.push({ comb, c });
      const end = i;
      ws();
      const ch = peek();
      if (ch === undefined || ch === ',' || ch === ')') break;
      if (/[>+~]/.test(ch)) { comb = ch; i++; ws(); } else if (i > end) comb = ' '; else fail('no combinator');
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

const kids = (e) => (e.parent ? e.parent.children : [e]);
const elementsBefore = (e) => { const s = kids(e); return s.slice(0, s.indexOf(e)); };
const elementsAfter = (e) => { const s = kids(e); return s.slice(s.indexOf(e) + 1); };

/* Whether An+B `formula` (odd, even, 3, 2n+1, -n+3; an "of S" part is not read) takes place `n`, counted from 1. */
function nth(formula, n) {
  const f = formula.replace(/\s+/g, '');
  if (/\bof\b/.test(formula)) throw new Error(`:nth-*(${formula}): "of" is not read`);
  if (f === 'odd') return n % 2 === 1;
  if (f === 'even') return n % 2 === 0;
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(f);
  if (!m) return n === Number(f);
  const a = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
  const b = Number(m[2] || 0);
  if (a === 0) return n === b;
  return (n - b) / a >= 0 && Number.isInteger((n - b) / a);
}

function matchAttr(e, a) {
  const v = e.attrs[a.name];
  if (v === undefined) return false;
  if (!a.op) return true;
  const have = a.fold ? String(v).toLowerCase() : String(v), want = a.fold ? a.value.toLowerCase() : a.value;
  switch (a.op) {
    case '=': return have === want;
    case '~=': return have.split(/\s+/).includes(want);
    case '|=': return have === want || have.startsWith(`${want}-`);
    case '^=': return !!want && have.startsWith(want);
    case '$=': return !!want && have.endsWith(want);
    default: return !!want && have.includes(want);
  }
}

function matchPseudo(e, p) {
  const n = p.name;
  if (n === 'is' || n === 'where') return p.arg.some((s) => matchComplex(e, s));
  if (n === 'not') return !p.arg.some((s) => matchComplex(e, s));
  if (n === 'has') return p.arg.some((s) => hasRelative(e, s));
  if (n === 'root') return !e.parent;
  if (n === 'empty') return !e.children.length && !e.text;
  if (n === 'first-child') return !!e.parent && kids(e)[0] === e;
  if (n === 'last-child') return !!e.parent && kids(e)[kids(e).length - 1] === e;
  if (n === 'only-child') return !!e.parent && kids(e).length === 1;
  const sameTag = (list) => list.filter((x) => x.tag === e.tag);
  if (n === 'first-of-type') return !!e.parent && sameTag(kids(e))[0] === e;
  if (n === 'last-of-type') return !!e.parent && sameTag(kids(e)).pop() === e;
  if (n === 'only-of-type') return !!e.parent && sameTag(kids(e)).length === 1;
  if (n === 'nth-child') return !!e.parent && nth(p.arg, kids(e).indexOf(e) + 1);
  if (n === 'nth-last-child') return !!e.parent && nth(p.arg, kids(e).length - kids(e).indexOf(e));
  if (n === 'nth-of-type') return !!e.parent && nth(p.arg, sameTag(kids(e)).indexOf(e) + 1);
  if (n === 'nth-last-of-type') return !!e.parent && nth(p.arg, sameTag(kids(e)).length - sameTag(kids(e)).indexOf(e));
  if (n === 'dir') return p.arg === 'ltr';
  if (n === 'lang' || n === 'state') return false;
  if (n === 'enabled') return /^(button|input|select|textarea)$/.test(e.tag) && !e.states.has('disabled');
  return e.states.has(n);
}

function matchCompound(e, c) {
  if (c.tag && e.tag !== c.tag) return false;
  if (!c.ids.every((x) => e.id === x)) return false;
  if (!c.classes.every((x) => e.classes.includes(x))) return false;
  if (!c.attrs.every((a) => matchAttr(e, a))) return false;
  return c.pseudos.every((p) => matchPseudo(e, p));
}

/* Whether the compounds of `parts` up to `k` match from element `e` leftwards. */
function matchFrom(e, parts, k) {
  if (!matchCompound(e, parts[k].c)) return false;
  if (k === 0) return true;
  const comb = parts[k].comb;
  if (comb === '>') return !!e.parent && matchFrom(e.parent, parts, k - 1);
  if (comb === '+') { const b = elementsBefore(e); return !!b.length && matchFrom(b[b.length - 1], parts, k - 1); }
  if (comb === '~') return elementsBefore(e).some((x) => matchFrom(x, parts, k - 1));
  for (let x = e.parent; x; x = x.parent) if (matchFrom(x, parts, k - 1)) return true;
  return false;
}
/* Whether complex selector `parts` matches element `e`: one whose last compound names no pseudo-element. */
const matchComplex = (e, parts) => !parts.some((p) => p.c.element) && matchFrom(e, parts, parts.length - 1);

function hasRelative(anchor, parts) {
  const under = (x) => x.children.flatMap((c) => [c, ...under(c)]);
  const step = (x, comb) => (comb === '+' ? elementsAfter(x).slice(0, 1) : comb === '~' ? elementsAfter(x) : comb === '>' ? x.children : under(x));
  const go = (x, j) => step(x, parts[j].comb).some((y) => matchCompound(y, parts[j].c) && (j === parts.length - 1 || go(y, j + 1)));
  return go(anchor, 0);
}

/* Whether complex selector `parts` matches target `t`, an element or one of its pseudo-elements. */
function matches(t, parts) {
  const last = parts[parts.length - 1].c;
  if (!t.pseudo) return matchComplex(t, parts);
  if (!last.element || last.element.name !== t.pseudo || parts.slice(0, -1).some((p) => p.c.element)) return false;
  if ((last.after || []).some((p) => !t.states.has(p.name))) return false;
  return matchFrom(t.host, parts, parts.length - 1);
}

const add = (a, b) => a.map((x, i) => x + b[i]);
const more = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
const most = (list) => list.map(specOf).reduce((m, s) => (more(s, m) ? s : m), [0, 0, 0]);
/* Specificity [ids, classes / attributes / pseudo-classes, types / pseudo-elements]: :is(), :not() and :has() count
   their most specific argument, :where() nothing. */
function specOf(parts) {
  return parts.reduce((s, { c }) => {
    let x = [c.ids.length, c.classes.length + c.attrs.length, (c.tag ? 1 : 0) + (c.element ? 1 : 0)];
    for (const p of [...c.pseudos, ...(c.after || [])]) {
      if (p.name === 'where') continue;
      x = add(x, SELECTOR_ARGS.has(p.name) ? most(p.arg) : [0, 1, 0]);
    }
    return add(s, x);
  }, [0, 0, 0]);
}

/* ---------- sheets ---------- */

function declarations(body) {
  const out = [];
  for (const part of topLevel(body, ';')) {
    const k = part.indexOf(':');
    if (k <= 0) continue;
    const name = part.slice(0, k).trim();
    let value = part.slice(k + 1).trim().replace(/\s+/g, ' ');
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/\s*!\s*important\s*$/i, '');
    out.push({ name: name.startsWith('--') ? name : name.toLowerCase(), value, important });
  }
  return out;
}

function rulesOf(css, file = '') {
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
      if (/^@supports\b/.test(head)) walk(inner);
      else if (head.startsWith('@')) { /* @media, @container, @keyframes, @font-face: not this view's */ } else {
        const decl = declarations(inner);
        if (decl.length) {
          for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) {
            let parsed;
            try { parsed = parseSelectors(selector); } catch (e) { throw new Error(`${file}: ${e.message}`); }
            out.push({ file, selector, parsed, decl });
          }
        }
      }
      i = j;
    }
  };
  walk(text);
  return out;
}

/* ---------- elements ---------- */

function el(tag, opts = {}, children = []) {
  const e = {
    tag: String(tag).toLowerCase(), id: opts.id || '', classes: [...(opts.classes || [])], attrs: { ...(opts.attrs || {}) },
    states: new Set(opts.states || []), text: opts.text || '', parent: null, children: [], pseudo: null,
  };
  if (e.id) e.attrs.id = e.id;
  if (e.classes.length) e.attrs.class = e.classes.join(' ');
  for (const c of children) { c.parent = e; e.children.push(c); }
  return e;
}
const pseudo = (host, name, states = []) => ({ tag: '', pseudo: name, host, parent: host, children: [], states: new Set(states), classes: [], attrs: {} });

/* ---------- values ---------- */

/* `value` with each var() in it replaced by look(name) or its fallback; null when one has neither. */
function substitute(value, look) {
  let out = '', i = 0;
  while (i < value.length) {
    const at = value.indexOf('var(', i);
    if (at < 0 || (at > 0 && /[\w-]/.test(value[at - 1]))) {
      if (at < 0) { out += value.slice(i); break; }
      out += value.slice(i, at + 4); i = at + 4; continue;
    }
    out += value.slice(i, at);
    let depth = 1, j = at + 4;
    while (j < value.length && depth) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; j++; }
    const inner = value.slice(at + 4, j - 1);
    const comma = topLevel(inner)[0].length;
    const name = inner.slice(0, comma).trim();
    const fallback = comma < inner.length ? inner.slice(comma + 1).trim() : null;
    let got = look(name);
    if (got === undefined || got === null) got = fallback === null ? null : substitute(fallback, look);
    if (got === null) return null;
    out += got;
    i = j;
  }
  return out;
}

const INHERITED = new Set(['color', 'fill', 'stroke', 'visibility', 'cursor', 'font-family', 'font-size', 'font-weight', 'line-height', 'stroke-width']);

function cascade(rules, { outside = () => undefined } = {}) {
  const ordered = rules.map((r, order) => ({ ...r, order }));
  const won = new Map();
  /* The winning declaration of each property on `t`. */
  function declared(t) {
    if (won.has(t)) return won.get(t);
    const hits = [];
    for (const r of ordered) {
      const ok = r.parsed.filter((s) => matches(t, s));
      if (ok.length) hits.push({ r, spec: most(ok) });
    }
    const out = new Map();
    for (const important of [false, true]) {
      const sorted = hits.slice().sort((a, b) => (more(a.spec, b.spec) ? 1 : more(b.spec, a.spec) ? -1 : a.r.order - b.r.order));
      for (const { r } of sorted) for (const d of r.decl) if (d.important === important) out.set(d.name, d.value);
    }
    won.set(t, out);
    return out;
  }
  const customs = new Map();
  /* t's computed custom properties: name -> value with its var()s worked out, null where invalid. */
  function custom(t) {
    if (customs.has(t)) return customs.get(t);
    const up = t.parent ? custom(t.parent) : null;
    const own = declared(t);
    const done = new Map();
    const busy = new Set();
    const look = (name) => {
      if (done.has(name)) return done.get(name);
      let v;
      if (own.has(name)) {
        const raw = own.get(name);
        if (raw === 'inherit' || raw === 'unset') v = up ? up.get(name) : outside(name);
        else if (raw === 'initial') v = null;
        else if (busy.has(name)) v = null;
        else { busy.add(name); v = substitute(raw, look); busy.delete(name); }
      } else v = up ? up.get(name) : outside(name);
      if (v === undefined) v = null;
      done.set(name, v);
      return v;
    };
    const api = { get: look };
    customs.set(t, api);
    return api;
  }
  /* t's value of `name`, with its var()s worked out; undefined where it has none. */
  function computed(t, name) {
    if (name.startsWith('--')) { const v = custom(t).get(name); return v === null ? undefined : v; }
    const own = declared(t);
    if (own.has(name)) {
      const raw = own.get(name);
      if (raw === 'inherit') return t.parent ? computed(t.parent, name) : undefined;
      const v = substitute(raw, custom(t).get);
      if (v !== null) return v;
    }
    return INHERITED.has(name) && t.parent ? computed(t.parent, name) : undefined;
  }
  return { computed, declared };
}

/* ---------- colours ---------- */

const NAMED = { black: [0, 0, 0, 1], white: [255, 255, 255, 1], transparent: [0, 0, 0, 0] };
const num = (s) => (/%$/.test(s) ? parseFloat(s) / 100 : parseFloat(s));

/* Colour `s` as [r, g, b, a], r, g and b in 0-255; null when it cannot be worked out here. */
function colourOf(s) {
  const t = s.trim().toLowerCase();
  if (NAMED[t]) return NAMED[t];
  let m = /^#([0-9a-f]{3,8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const v = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
    return [...v, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
  }
  m = /^rgba?\((.*)\)$/.exec(t);
  if (m) {
    const body = m[1].trim();
    const from = /^from\s+(.+)\s+r\s+g\s+b(?:\s*\/\s*(\S+))?$/.exec(body);
    if (from) {
      const base = colourOf(from[1]);
      if (!base) return null;
      const a = from[2] === undefined ? base[3] : from[2] === 'alpha' ? base[3] : num(from[2]);
      return Number.isFinite(a) ? [base[0], base[1], base[2], a] : null;
    }
    const parts = body.includes(',') ? body.split(',').map((x) => x.trim()) : body.replace(/\s*\/\s*/, ' / ').split(/\s+/).filter((x) => x !== '/');
    if (parts.length < 3 || parts.length > 4) return null;
    const ch = parts.slice(0, 3).map((x) => (/%$/.test(x) ? parseFloat(x) * 2.55 : parseFloat(x)));
    const a = parts[3] === undefined ? 1 : num(parts[3]);
    return [...ch, a].every(Number.isFinite) ? [...ch, a] : null;
  }
  m = /^color-mix\(in srgb\s*,(.*)\)$/.exec(t);
  if (m) {
    const args = topLevel(m[1]);
    if (args.length !== 2) return null;
    const read = (x) => { const w = /^(.*?)(?:\s+(\d+(?:\.\d+)?)%)?$/.exec(x.trim()); return { c: colourOf(w[1]), p: w[2] === undefined ? null : Number(w[2]) / 100 }; };
    const [a, b] = args.map(read);
    if (!a.c || !b.c) return null;
    let p1 = a.p, p2 = b.p;
    if (p1 === null && p2 === null) { p1 = 0.5; p2 = 0.5; } else if (p1 === null) p1 = 1 - p2; else if (p2 === null) p2 = 1 - p1;
    const sum = p1 + p2;
    if (sum <= 0) return null;
    const w1 = p1 / sum, w2 = p2 / sum;
    const alpha = a.c[3] * w1 + b.c[3] * w2;
    const rgb = alpha === 0 ? [0, 0, 0] : [0, 1, 2].map((k) => (a.c[k] * a.c[3] * w1 + b.c[k] * b.c[3] * w2) / alpha);
    return [...rgb, alpha * Math.min(1, sum)];
  }
  return null;
}

const round = (x) => Number(x.toFixed(3));
/* `value` with each colour in it that colourOf() works out written as rgba(r, g, b, a). */
function colours(value) {
  if (value === undefined || value === null) return value;
  const write = (c) => `rgba(${c.slice(0, 3).map(round).join(', ')}, ${round(c[3])})`;
  /* Innermost first: a colour function whose arguments are worked out becomes one rgba(). */
  let v = String(value).replace(/#[0-9a-fA-F]{3,8}\b/g, (h) => { const c = colourOf(h); return c ? write(c) : h; });
  v = v.replace(/(?<![\w-])(?:black|white|transparent)(?![\w-])/g, (w) => write(NAMED[w]));
  for (let again = true; again;) {
    again = false;
    v = v.replace(/\b(rgba?|color-mix)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g, (whole) => {
      const c = colourOf(whole);
      if (!c) return whole;
      const out = write(c);
      if (out !== whole) again = true;
      return out;
    });
  }
  return v;
}

module.exports = { topLevel, parseSelectors, rulesOf, el, pseudo, cascade, colourOf, colours, specOf, matches, substitute };
