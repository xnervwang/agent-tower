// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads the code of the core window test's steps without running it, for convert-steps.js and the checks of the steps'
 * files (test/parts/95w-window-step-files.js, 95x-window-step-split.js):
 *
 *   freeNames(code)    the names a piece of JavaScript uses and does not bind itself. esbuild, which builds the
 *                      package, replaces a name given in its `define` only where nothing in the code binds it, so each
 *                      name of the code is defined as a marked name and the marked names in what esbuild gives back are
 *                      the free ones: a parser's scopes, with no parser of our own.
 *   declarations(src)  the names a script declares with const, let, var, function or class, each with the block it is
 *                      in, as offsets of the { of that block (-1 at the top of the file).
 *   stepFile(), readStepFile()   a step's file as convert-steps.js writes it, and read back: its comment, order, window,
 *                      needs and body, the lines between the line that opens its run() and the one that closes it.
 *                      stepFile() heads the file with the license header of this year (test/lib/license-header.js), or,
 *                      given `was`, the text of the file it writes again, of the year that file was made and this one.
 *   contexts(src)      the names ui.js gives the steps of each window: those of its stepContext, and of a blockContext
 *                      over it for a window of a block of its own.
 *   blobId(text)       the id git gives a file of this text, to say which ui.js the steps were split from.
 */
const crypto = require('crypto');
const path = require('path');
const S = require('../chat/lib/step-source');
const LICENSE = require('../../lib/license-header');

const RUN_OPEN = "  run: (context) => { with (context) return (async () => { 'use strict';";
const RUN_CLOSE = '  })(); },';
/* The names Node gives a module of its own, which a step's file would otherwise take for ui.js's. */
const MODULE_NAMES = ['require', '__dirname', '__filename', 'module', 'exports'];
const RESERVED = new Set(['break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum',
  'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'implements',
  'interface', 'package', 'private', 'protected', 'public', 'await', 'async', 'of', 'get', 'set', '__proto__', 'constructor']);

let esbuild = null;
function bundler() {
  if (!esbuild) {
    try { esbuild = require(path.join(__dirname, '..', '..', '..', 'node_modules', 'esbuild')); } catch (e) {
      throw new Error(`esbuild, which finds the names a step uses, is not installed (npm ci): ${e.message}`);
    }
  }
  return esbuild;
}

/* The names `code` uses and does not bind, a Set: JavaScript's own globals among them. Throws when esbuild cannot
   read the code. */
function freeNames(code) {
  let mark = '__free_';
  while (code.includes(mark)) mark += '_';
  const define = {};
  for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g)) if (!RESERVED.has(m[0])) define[m[0]] = `${mark}${m[0]}`;
  const out = bundler().transformSync(code, { loader: 'js', define, logLevel: 'silent' }).code;
  const re = new RegExp(`${mark.replace(/\$/g, '\\$')}([A-Za-z_$][\\w$]*)`, 'g');
  return new Set([...out.matchAll(re)].map((m) => m[1]));
}

/* The binding names of the pattern of tokens t[from..] (an id, or an object or array pattern): [names, the index after
   it]. Defaults (= ...) are passed over. */
function patternNames(t, from) {
  const x = t[from];
  if (!x) return [[], from];
  if (x.type === 'id') return [[x.value], from + 1];
  if (x.value !== '{' && x.value !== '[') return [[], from + 1];
  const names = [];
  const close = x.match;
  let j = from + 1;
  while (j < close) {
    if (t[j].value === ',') { j++; continue; }
    if (t[j].value === '...') { const [n, e] = patternNames(t, j + 1); names.push(...n); j = e; continue; }
    let target = j;
    if (x.value === '{') {
      /* key: pattern, [computed]: pattern, or a shorthand key. */
      if (t[j].value === '[') { target = t[j].match + 2; } else if (t[j + 1] && t[j + 1].value === ':') target = j + 2;
    }
    const [n, e] = patternNames(t, target);
    names.push(...n);
    j = e;
    /* Its default, up to the next comma of this pattern. */
    while (j < close && t[j].value !== ',') j = t[j].match !== undefined && t[j].match > j ? t[j].match + 1 : j + 1;
  }
  return [names, close + 1];
}

/* The names `src` declares: [{ name, kind, at, end, scope }], `kind` const, let, var, function, class or param (of a
   function declaration), `at` and `end` the offsets of its declaration (for a parameter, of its function), `scope` the
   offset of the { of the block it is in, or of the body of the function whose parameter it is (-1 at the top of the
   file). */
function declarations(src) {
  const { tokens: t } = S.code(src);
  const out = [];
  const scopeOf = (x) => { const b = x.around.filter((o) => t[o].value === '{'); return b.length ? t[b[b.length - 1]].start : -1; };
  t.forEach((x, k) => {
    if (x.type !== 'id') return;
    const prev = t[k - 1];
    if (prev && (prev.value === '.' || prev.value === '?.')) return;
    if ((x.value === 'function' || x.value === 'class') && t[k + 1] && t[k + 1].type === 'id') {
      const scope = scopeOf(x);
      /* A function or class written as a value (const f = function g() {}) binds its name only inside itself. */
      if (prev && !['{', '}', ';', 'async'].includes(prev.value) && !(prev.value === ')' && x.value === 'function')) return;
      let open = k + 2;
      while (open < t.length && t[open].value !== '{') open = t[open].match !== undefined && t[open].match > open ? t[open].match + 1 : open + 1;
      const end = t[open] ? t[t[open].match].end : src.length;
      out.push({ name: t[k + 1].value, kind: x.value, at: x.start, end, scope });
      if (x.value === 'function' && t[k + 2] && t[k + 2].value === '(') {
        const body = t[t[k + 2].match + 1];
        let j = k + 3;
        while (j < t[k + 2].match) {
          if (t[j].value === ',' || t[j].value === '...') { j++; continue; }
          const [n, e] = patternNames(t, j);
          for (const name of n) out.push({ name, kind: 'param', at: x.start, end, scope: body ? body.start : -1 });
          j = e;
          while (j < t[k + 2].match && t[j].value !== ',') j = t[j].match !== undefined && t[j].match > j ? t[j].match + 1 : j + 1;
        }
      }
      return;
    }
    if (!['const', 'let', 'var'].includes(x.value)) return;
    if (!t[k + 1] || !(t[k + 1].type === 'id' || t[k + 1].value === '{' || t[k + 1].value === '[')) return;
    /* The binding of a for (const x ...) is the loop's own, not of the block around it. */
    if (x.around.length && t[x.around[x.around.length - 1]].value === '(') return;
    const scope = scopeOf(x);
    const level = x.around.length;
    let j = k + 1;
    const found = [];
    for (;;) {
      const [n, e] = patternNames(t, j);
      for (const name of n) found.push({ name, kind: x.value, at: x.start, scope });
      j = e;
      /* Past its initializer, to the comma of the next declarator or the end of the statement. */
      while (j < t.length && !(t[j].around.length === level && (t[j].value === ',' || t[j].value === ';'))) {
        j = t[j].match !== undefined && t[j].match > j ? t[j].match + 1 : j + 1;
      }
      if (!t[j] || t[j].value !== ',') break;
      j++;
    }
    const end = t[j] ? t[j].end : src.length;
    for (const f of found) out.push({ ...f, end });
  });
  return out;
}

const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const list = (xs) => `[${xs.map(q).join(', ')}]`;

/* A step's file: the comment above its step in ui.js (at the left edge, or ''), and its body, the lines of its async
   function, at four spaces. */
function stepFile({ comment = '', order, window, needs, body, was = '' }) {
  const year = LICENSE.thisYear();
  const had = was ? LICENSE.read(was.replace(/\r\n/g, '\n')) : null;
  const lines = [LICENSE.header(LICENSE.years(had ? had.made : year, year))];
  if (comment) lines.push(comment.replace(/\n+$/, ''));
  lines.push('module.exports = {', `  order: ${order},`, `  window: ${q(window)},`, `  needs: ${list(needs)},`, RUN_OPEN, body, RUN_CLOSE, '};', '');
  return lines.join('\n');
}

/* A step's file read back: { comment, order, window, needs, body }, or null for a file of another shape. */
function readStepFile(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const at = lines.indexOf('module.exports = {');
  const open = lines.indexOf(RUN_OPEN);
  const close = lines.lastIndexOf(RUN_CLOSE);
  if (at < 0 || open !== at + 4 || close < open || lines.slice(close + 1).join('\n') !== '};\n') return null;
  const head = lines.slice(0, at);
  let from = 0;
  while (from < head.length && /^\/\/ /.test(head[from])) from++;
  if (head[from] === '') from++;
  const order = /^ {2}order: (-?[\d.]+),$/.exec(lines[at + 1]);
  const window = /^ {2}window: '((?:[^'\\]|\\.)*)',$/.exec(lines[at + 2]);
  const needs = /^ {2}needs: \[(.*)\],$/.exec(lines[at + 3]);
  if (!order || !window || !needs) return null;
  const names = needs[1] ? [...needs[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1')) : [];
  const comment = head.slice(from).join('\n');
  return { comment: comment ? `${comment}\n` : '', order: Number(order[1]), window: window[1].replace(/\\(.)/g, '$1'), needs: names, body: lines.slice(open + 1, close).join('\n') };
}

/* The steps' needs('…') calls in `body`, in their order, each once. */
const needsOf = (body) => [...new Set([...body.matchAll(/\bneeds\('((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1].replace(/\\(.)/g, '$1')))];

/* The free names of a step's body, as it runs: the body of an async function. */
const bodyNames = (body) => freeNames(`(async () => {\n${body}\n})`);

/*
 * The objects of `src` (ui.js) that give the steps' files their names, and which window takes which:
 * { contexts: { stepContext: Set, blockContext@<offset>: Set }, windows: { <label>: Set of the names its steps are
 * given } }, a blockContext's names being its own and stepContext's (it is made over it, __proto__: stepContext).
 */
function contexts(src) {
  const { tokens: t } = S.code(src);
  const own = new Map();
  t.forEach((x, k) => {
    if (x.value !== 'const' || !t[k + 1] || !['stepContext', 'blockContext'].includes(t[k + 1].value) || t[k + 2].value !== '=' || t[k + 3].value !== '{') return;
    const o = t[k + 3];
    const keys = new Set();
    for (let j = k + 4; j < o.match; j++) {
      if (t[j].around.length !== o.around.length + 1) continue;
      if ((t[j].value === 'get' || t[j].value === 'set') && t[j + 1] && t[j + 1].type === 'id' && t[j + 2] && t[j + 2].value === '(') keys.add(t[j + 1].value);
    }
    const block = x.around.filter((b) => t[b].value === '{');
    own.set(`${t[k + 1].value}@${block.length ? t[block[block.length - 1]].start : -1}`, { name: t[k + 1].value, keys, block: block.length ? t[block[block.length - 1]].start : -1 });
  });
  const base = [...own.values()].find((c) => c.name === 'stepContext');
  const windows = {};
  t.forEach((x, k) => {
    if (x.value !== 'stepFiles' || !t[k + 1] || t[k + 1].value !== '.' || !t[k + 2] || t[k + 2].value !== 'window' || t[k + 3].value !== '(') return;
    const label = t[k + 4] && t[k + 4].type === 'str' ? t[k + 4].value.slice(1, -1) : '';
    const ctx = t[k + 6] && t[k + 6].type === 'id' ? t[k + 6].value : '';
    const block = x.around.filter((b) => t[b].value === '{');
    const blocks = block.map((b) => t[b].start);
    const found = [...own.values()].filter((c) => c.name === ctx && blocks.includes(c.block)).sort((a, b) => b.block - a.block)[0];
    const names = new Set(found ? found.keys : []);
    if (found && found.name === 'blockContext' && base) for (const n of base.keys) names.add(n);
    windows[label] = names;
  });
  return { contexts: Object.fromEntries([...own].map(([k, v]) => [k, v.keys])), windows };
}

/* The id git gives a file of `text` (git hash-object). */
const blobId = (text) => crypto.createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest('hex');

module.exports = { RUN_OPEN, RUN_CLOSE, MODULE_NAMES, freeNames, bodyNames, declarations, patternNames, stepFile, readStepFile, needsOf, contexts, blobId };
