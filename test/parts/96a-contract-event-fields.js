// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The AgentEvent list of src/engines/contract.js against what the engines send: every field an engine's `compaction`
 * or `other` event is written with, and every field of the Claude engine's `context` event (the account it gives
 * after a switch of model, src/engines/claude/conversation.js readWindow()), is one the list gives that event. The
 * events are read from the source, object literals that start with their type; a spread (...fields(x)) is the engine's
 * own and not read.
 */
const fs = require('fs');
const path = require('path');

/* The part of `text` from its `{` at `from` to the `}` that closes it. */
function braced(text, from) {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(from, i + 1);
  }
  return text.slice(from);
}

/* The names of the fields at the top level of the object `obj`, written out or shorthand
   ('{ a: 1, b?: { c: 2 }, ...d(e), f }' gives a, b and f; a spread is skipped). */
function fieldsOf(obj) {
  const out = [];
  let depth = 0;
  let head = false;
  for (let i = 0; i < obj.length; i++) {
    const c = obj[i];
    if (c === "'" || c === '"' || c === '`') { i = obj.indexOf(c, i + 1); if (i < 0) break; head = false; continue; }
    if (c === '{' || c === '(' || c === '[') { depth++; head = depth === 1; continue; }
    if (c === '}' || c === ')' || c === ']') { depth--; head = false; continue; }
    if (depth !== 1) continue;
    if (c === ',') { head = true; continue; }
    if (!head || /[\s*]/.test(c)) continue;
    head = false;
    const m = /^([A-Za-z_$][\w$]*)\??\s*([:,}])/.exec(obj.slice(i));
    if (m && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/* The object literals of type `type` in `text`: each `{ type: '<type>'` to its closing brace. */
const literalsOf = (text, type) => [...text.matchAll(new RegExp(`\\{ type: '${type}'`, 'g'))].map((m) => braced(text, m.index));

/* The .js files under `dir`, tests and fixtures left out. */
function sources(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

module.exports = async ({ eq, bad, root }) => {
  const ENGINES = path.join(root, 'src', 'engines');
  const contract = fs.readFileSync(path.join(ENGINES, 'contract.js'), 'utf8');
  const start = contract.indexOf(' * @typedef {(\n *   { type: \'turnStart\'');
  const end = contract.indexOf(')} AgentEvent', start);
  if (start < 0 || end < 0) { bad('contract.js has its AgentEvent list'); return; }
  const list = contract.slice(start, end);
  /* The fields the list gives event `type`, from each of its entries for that type. */
  const listed = (type) => literalsOf(list, type).flatMap((l) => fieldsOf(l.replace(/\n \*/g, ' ')));

  eq(fieldsOf("{ type: 'x', a: 1, b?: { c: 2 }, ...d(e), s: 'p, q: r', f }"), ['type', 'a', 'b', 's', 'f'], 'the reader of fields takes the top-level names, shorthand too, and skips spreads, nested fields and strings');

  /* Every field an engine writes a compaction event with. */
  const sent = new Map();
  for (const f of sources(ENGINES)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const l of literalsOf(text, 'compaction')) for (const k of fieldsOf(l)) if (!sent.has(k)) sent.set(k, path.relative(root, f).split(path.sep).join('/'));
  }
  eq(['status', 'at'].every((k) => sent.has(k)), true, `the engines' compaction events are read (${[...sent.keys()].join(', ')})`);
  const compaction = listed('compaction');
  const missing = [...sent].filter(([k]) => !compaction.includes(k)).map(([k, f]) => `${k} (${f})`);
  eq(missing, [], 'the AgentEvent list gives a compaction event every field an engine writes it with');
  eq(compaction.includes('at'), true, 'a compaction event carries the time it happened, as the Claude engine writes it live and replayed');

  /* Every field an engine writes an other event with, such as `withdrawn` on the row of a suggestion taken back. */
  const others = new Map();
  for (const f of sources(ENGINES)) {
    if (path.basename(f) === 'contract.js') continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const l of literalsOf(text, 'other')) for (const k of fieldsOf(l)) if (!others.has(k)) others.set(k, path.relative(root, f).split(path.sep).join('/'));
  }
  eq(['kind', 'title', 'at', 'withdrawn'].every((k) => others.has(k)), true, `the engines' other events are read (${[...others.keys()].join(', ')})`);
  const other = listed('other');
  eq([...others].filter(([k]) => !other.includes(k)).map(([k, f]) => `${k} (${f})`), [], 'the AgentEvent list gives an other event every field an engine writes it with');

  /* The Claude engine's account of the context after a switch of model. */
  const conv = fs.readFileSync(path.join(ENGINES, 'claude', 'conversation.js'), 'utf8');
  const emitted = literalsOf(conv, 'context');
  eq(emitted.length > 0, true, "the Claude engine sends a context event (readWindow())");
  /* `...(r.model ? { model: r.model } : {})` names a field it gives only sometimes. */
  const given = [...new Set(emitted.flatMap((l) => [...fieldsOf(l), ...[...l.matchAll(/\.\.\.\([^?]*\? \{ ([A-Za-z_$][\w$]*):/g)].map((m) => m[1])]))];
  const context = listed('context');
  eq(given.filter((k) => !context.includes(k)), [], `the AgentEvent list has a context event with every field the Claude engine gives it (${given.join(', ')})`);
  eq(context.length > 0 && !context.includes('used'), true, 'one that counts nothing: no used count in it');
};
