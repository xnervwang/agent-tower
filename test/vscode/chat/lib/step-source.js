// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads where test/vscode/chat/run.js starts its steps, without running it: a tokenizer for the JavaScript of the
 * window test, enough to tell code from strings, templates, regular expressions and comments and to pair brackets.
 *
 * sites(src) lists, in source order, each step('<name>') run.js makes and each stepFiles.before('<name>') and
 * stepFiles.rest() of lib/steps.js runner(): where it is, the condition of its own if, the conditions of the blocks
 * around it, and for a step the statement its if runs. list-steps.js, convert-steps.js and the checks read run.js
 * through it; the tokens also give the names a statement uses (freeNames()), which convert-steps.js needs to move a
 * step's line into a file of its own.
 */

const BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'await', 'yield']);
const PUNCT = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.',
  '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '**',
  '{', '}', '(', ')', '[', ']', ';', ',', '<', '>', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~', '?', ':', '=', '.', '@', '#'];

/* The tokens of `src` from `from`: { type: id|num|str|tpl|regex|punct|comment, value, start, end }; a template's
   tokens of each ${} are in its `parts`. With `inside`, stops at the } that closes a template's ${ and returns its
   position as `end`. */
function tokenize(src, from = 0, inside = false) {
  const out = [];
  let i = from, depth = 0;
  const last = () => { for (let k = out.length - 1; k >= 0; k--) if (out[k].type !== 'comment') return out[k]; return null; };
  const regexHere = () => {
    const p = last();
    if (!p) return true;
    if (p.type === 'id') return BEFORE_REGEX.has(p.value);
    if (p.type !== 'punct') return false;
    return !(p.value === ')' || p.value === ']' || p.value === '}' || p.value === '++' || p.value === '--');
  };
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    const start = i;
    if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i);
      i = e < 0 ? src.length : e;
      out.push({ type: 'comment', value: src.slice(start, i), start, end: i });
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) throw new Error(`a comment is not closed at ${start}`);
      i = e + 2;
      out.push({ type: 'comment', value: src.slice(start, i), start, end: i });
      continue;
    }
    if (c === '"' || c === "'") {
      i++;
      while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; }
      i++;
      out.push({ type: 'str', value: src.slice(start, i), start, end: i });
      continue;
    }
    if (c === '`') {
      const parts = [];
      i++;
      while (i < src.length && src[i] !== '`') {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === '$' && src[i + 1] === '{') { const r = tokenize(src, i + 2, true); parts.push(...r.tokens); i = r.end + 1; continue; }
        i++;
      }
      i++;
      out.push({ type: 'tpl', value: src.slice(start, i), start, end: i, parts });
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      while (i < src.length && /[\w$]/.test(src[i])) i++;
      out.push({ type: 'id', value: src.slice(start, i), start, end: i });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      while (i < src.length && /[\w.]/.test(src[i])) i++;
      out.push({ type: 'num', value: src.slice(start, i), start, end: i });
      continue;
    }
    if (c === '/' && regexHere()) {
      i++;
      let cls = false;
      while (i < src.length && src[i] !== '\n') {
        const d = src[i];
        if (d === '\\') { i += 2; continue; }
        if (d === '[') cls = true;
        else if (d === ']') cls = false;
        else if (d === '/' && !cls) break;
        i++;
      }
      i++;
      while (i < src.length && /[a-z]/.test(src[i])) i++;
      out.push({ type: 'regex', value: src.slice(start, i), start, end: i });
      continue;
    }
    const p = PUNCT.find((x) => src.startsWith(x, i));
    if (!p) throw new Error(`unexpected ${JSON.stringify(c)} at ${i}`);
    if (inside && p === '{') depth++;
    if (inside && p === '}') { if (!depth) return { tokens: out, end: i }; depth--; }
    i += p.length;
    out.push({ type: 'punct', value: p, start, end: i });
  }
  if (inside) throw new Error('a template\'s ${ is not closed');
  return { tokens: out, end: i };
}

/* The code tokens of `src`, comments left out, each bracket with `match`, the index of its pair, and `around`, the
   indices of the brackets it is in. */
function code(src) {
  const all = tokenize(src).tokens;
  const t = all.filter((x) => x.type !== 'comment');
  const stack = [];
  const pair = { ')': '(', ']': '[', '}': '{' };
  t.forEach((x, k) => {
    x.around = stack.slice();
    if (x.type !== 'punct') return;
    if (x.value === '(' || x.value === '[' || x.value === '{') stack.push(k);
    else if (pair[x.value]) {
      const o = stack.pop();
      if (o === undefined || t[o].value !== pair[x.value]) throw new Error(`a ${x.value} at ${x.start} closes nothing it opened`);
      t[o].match = k;
      x.match = o;
      x.around = stack.slice();
    }
  });
  if (stack.length) throw new Error(`a ${t[stack[stack.length - 1]].value} at ${t[stack[stack.length - 1]].start} is not closed`);
  return { tokens: t, comments: all.filter((x) => x.type === 'comment') };
}

const lineAt = (src, pos) => { let n = 1; for (let i = 0; i < pos; i++) if (src.charCodeAt(i) === 10) n++; return n; };

/* What opens the block whose { is t[o]: { kind: if|else|try|finally|catch|other, cond } with the if's condition. */
function opener(src, t, o) {
  const p = t[o - 1];
  if (p && p.value === ')' && t[p.match - 1] && t[p.match - 1].type === 'id') {
    const kw = t[p.match - 1].value;
    const cond = src.slice(t[p.match].end, p.start).trim();
    if (kw === 'if') return { kind: 'if', cond, at: p.match - 1 };
    if (kw === 'catch') return { kind: 'catch' };
    return { kind: 'other', what: kw };
  }
  if (p && p.type === 'id' && (p.value === 'try' || p.value === 'finally' || p.value === 'else')) {
    if (p.value !== 'else') return { kind: p.value };
    /* The if this else belongs to: the } before it closes that if's block. */
    const close = t[o - 2];
    if (close && close.value === '}') {
      const ifOpen = opener(src, t, close.match);
      if (ifOpen.kind === 'if') return { kind: 'else', cond: ifOpen.cond };
    }
    return { kind: 'other', what: 'else' };
  }
  if (p && (p.value === ';' || p.value === '{' || p.value === '}')) return { kind: 'block' };
  return { kind: 'other', what: p ? p.value : 'start' };
}

/*
 * Each step('<name>') and stepFiles.before('<name>') / stepFiles.rest() of run.js's text, in source order:
 *   { kind: 'step' | 'before' | 'rest', name, line, depth, blocks, cond, form, start, end, stmt }
 * `blocks` are the blocks around it, outermost first: { kind, cond, open, close } each, with the offsets of its
 * braces. For a step, `cond` is what its if tests besides step() (empty for none, null for a test step() is not the
 * last of), `form` 'line' (its if runs one statement), 'block' (a block), 'bare' (step() is a statement of its own)
 * or 'other'; `start` and `end` span its if and that statement, and `stmt` the statement alone, as offsets in `src`.
 * The await in front of a step() is the call's own (run.js awaits each step, which first puts back what the step
 * before left): `if (!real && await step('x'))` tests !real, and `await step('x');` is bare.
 */
function sites(src) {
  const { tokens: t } = code(src);
  const out = [];
  t.forEach((x, k) => {
    if (x.type !== 'id' || !t[k + 1] || t[k + 1].value !== '(') return;
    const prev = t[k - 1];
    let kind = null;
    if (x.value === 'step' && !(prev && (prev.value === '.' || prev.value === '?.' || prev.value === 'function'))) kind = 'step';
    else if (prev && prev.value === '.' && t[k - 2] && t[k - 2].value === 'stepFiles' && (x.value === 'before' || x.value === 'rest')) kind = x.value;
    if (!kind) return;
    const close = t[k + 1].match;
    const arg = t[k + 2];
    if (kind !== 'rest' && !(arg && arg.type === 'str' && close === k + 3)) return;
    if (kind === 'rest' && close !== k + 2) return;
    const name = kind === 'rest' ? '' : arg.value.slice(1, -1);
    const braces = x.around.filter((o) => t[o].value === '{');
    const blocks = braces.map((o) => ({ ...opener(src, t, o), open: t[o].start, close: t[t[o].match].start }));
    const site = { kind, name, line: lineAt(src, x.start), depth: braces.length, blocks, tokenAt: k };
    if (kind === 'step') {
      /* The call's first token: its await, when it has one. */
      const lead = prev && prev.type === 'id' && prev.value === 'await' ? k - 1 : k;
      const before = t[lead - 1];
      const paren = x.around[x.around.length - 1];
      const head = paren !== undefined && t[paren].value === '(' && t[paren - 1] && t[paren - 1].value === 'if' ? paren : undefined;
      if (head !== undefined && t[head].match === close + 1) {
        const ifAt = head - 1;
        const condEnd = lead > head + 1 ? before : null;
        site.cond = condEnd ? src.slice(t[head].end, before.value === '&&' ? before.start : before.end).trim() : '';
        if (condEnd && before.value !== '&&') site.cond = null;
        const from = t[head].match + 1;
        let to;
        if (t[from].value === '{') { to = t[from].match; site.form = 'block'; } else {
          to = from;
          const level = t[from].around.length;
          while (to < t.length && !(t[to].value === ';' && t[to].around.length === level)) to++;
          site.form = 'line';
        }
        site.start = t[ifAt].start;
        site.end = t[to].end;
        site.stmt = { start: t[from].start, end: t[to].end, from, to };
      } else if (before && (before.value === ';' || before.value === '{' || before.value === '}') && t[close + 1] && t[close + 1].value === ';') {
        site.form = 'bare';
        site.cond = '';
        site.start = t[lead].start;
        site.end = t[close + 1].end;
      } else {
        site.form = 'other';
        site.cond = null;
      }
    } else {
      site.start = (t[k - 3] && t[k - 3].value === 'await' ? t[k - 3] : t[k - 2]).start;
      site.end = t[close + 1] && t[close + 1].value === ';' ? t[close + 1].end : t[close].end;
    }
    out.push(site);
  });
  return out;
}

const GLOBALS = new Set(['require', 'process', 'console', 'Date', 'JSON', 'Math', 'Object', 'Array', 'Promise', 'Number', 'String',
  'Boolean', 'RegExp', 'Error', 'TypeError', 'Buffer', 'Map', 'Set', 'WeakMap', 'Symbol', 'setTimeout', 'clearTimeout', 'setInterval',
  'clearInterval', 'undefined', 'NaN', 'Infinity', 'isNaN', 'parseInt', 'parseFloat', 'encodeURIComponent', 'decodeURIComponent', 'globalThis', 'URL']);
const KEYWORDS = new Set(['await', 'async', 'true', 'false', 'null', 'new', 'typeof', 'instanceof', 'in', 'of', 'void', 'delete', 'this',
  'function', 'return', 'if', 'else', 'const', 'let', 'var', 'for', 'while', 'do', 'try', 'catch', 'finally', 'throw', 'break', 'continue',
  'switch', 'case', 'default', 'class', 'extends', 'super', 'yield', 'import', 'export']);

/* The names the tokens t[from..to] use and do not bind themselves: not property names after a dot, not keys of an
   object literal, not an arrow function's own parameters, and not JavaScript's own words and globals. */
function freeNames(t, from, to) {
  const flat = [];
  for (let k = from; k <= to; k++) {
    flat.push(t[k]);
    if (t[k].type === 'tpl') for (const p of t[k].parts) if (p.type !== 'comment') flat.push(p);
  }
  /* The brackets again, over the flattened list (a template's parts bring their own). */
  const stack = [];
  flat.forEach((x) => {
    x.within = stack.length ? stack[stack.length - 1] : null;
    if (x.type !== 'punct') return;
    if (x.value === '(' || x.value === '[' || x.value === '{') stack.push(x);
    else if (x.value === ')' || x.value === ']' || x.value === '}') { stack.pop(); x.within = stack.length ? stack[stack.length - 1] : null; }
  });
  /* Arrow functions: their parameters, and the tokens of their bodies. */
  const bound = [];
  const paramAt = new Set();
  flat.forEach((x, k) => {
    if (x.value !== '=>') return;
    const params = [];
    const a = k - 1;
    if (flat[a] && flat[a].type === 'id') { params.push(flat[a].value); paramAt.add(a); } else if (flat[a] && flat[a].value === ')') {
      let depth = 0, b = a;
      for (; b >= 0; b--) { if (flat[b].value === ')') depth++; else if (flat[b].value === '(') { depth--; if (!depth) break; } }
      for (let c = b + 1; c < a; c++) {
        if (flat[c].type === 'id' && ['(', ',', '...'].includes(flat[c - 1].value)) { params.push(flat[c].value); paramAt.add(c); }
      }
    }
    let e = k + 1, depth = 0;
    for (; e < flat.length; e++) {
      const v = flat[e].type === 'punct' ? flat[e].value : '';
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') { if (!depth) break; depth--; } else if (!depth && (v === ',' || v === ';')) break;
    }
    bound.push({ from: k + 1, to: e - 1, params });
  });
  const names = new Set();
  flat.forEach((x, k) => {
    if (x.type !== 'id' || KEYWORDS.has(x.value) || GLOBALS.has(x.value) || paramAt.has(k)) return;
    const prev = flat[k - 1], next = flat[k + 1];
    if (prev && (prev.value === '.' || prev.value === '?.')) return;
    if (next && next.value === ':' && x.within && x.within.value === '{' && prev && (prev.value === '{' || prev.value === ',')) return;
    if (bound.some((b) => b.params.includes(x.value) && k >= b.from && k <= b.to)) return;
    names.add(x.value);
  });
  return names;
}

/* run.js's top-level const <name> = require('<path>') lines, as a Map of name to path. */
function requireBindings(src) {
  return new Map([...src.matchAll(/^const (\w+) = require\('([^']+)'\);$/gm)].map((m) => [m[1], m[2]]));
}

/* The keys of run.js's step context, the object given to stepFiles: its shorthand and named keys and its getters. */
function contextKeys(src) {
  const at = src.indexOf('const stepContext = {');
  if (at < 0) return null;
  const { tokens: t } = code(src);
  const k = t.findIndex((x) => x.start === src.indexOf('{', at));
  const keys = new Set();
  for (let j = k + 1; j < t[k].match; j++) {
    if (t[j].around.length !== t[k].around.length + 1) continue;
    const prev = t[j - 1];
    if (t[j].type !== 'id' || !(prev.value === '{' || prev.value === ',' || (prev.value === 'get' && (t[j - 2].value === '{' || t[j - 2].value === ',')))) continue;
    if (t[j].value === 'get' && t[j + 1].type === 'id') continue;
    keys.add(t[j].value);
  }
  return keys;
}

module.exports = { tokenize, code, sites, freeNames, requireBindings, contextKeys, lineAt };
