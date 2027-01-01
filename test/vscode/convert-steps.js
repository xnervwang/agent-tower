// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * node test/vscode/convert-steps.js [--base <commit>] [--theirs <commit>] [--dry-run]
 *
 * Moves the steps of the core window test that are written the older way into files of their own. Each
 * `await step('<name>', async () => { … });` of ui.js, at the top of openWindows() or of an if there that opens a
 * window of its own, goes into steps/<name>.js (lib/steps.js says what such a file holds) with the comments right
 * above it, the window it runs in (that of the last await open('<window>', …) before it), the steps its needs('…')
 * calls name, and an order: in tens from the first step, a step added later between the steps around it. Its body
 * goes word for word; a step of an if, indented two spaces more in ui.js, two spaces to the left, but for a line that
 * starts inside a string or template, which stays as it is. ui.js then runs the steps of each window with
 * `await stepFiles.window('<window>', <context>);` where the window's last step was: the statements between a
 * window's steps, which have to be declarations that wait for nothing, come before its first step now.
 *
 * ui.js also gets, once: stepFiles and stepContext after viaUi; the steps to run read from the steps' files
 * (steps.table() for steps.namesIn(__filename) and steps.needsIn(__filename)); for an if that opens a window of its
 * own, the test stepFiles.wanted('<window>') in place of one of picked that names exactly the steps of that window;
 * and a paragraph in its header. On every run stepContext is written again: a getter for each name of ui.js that some
 * step's file uses (found by esbuild, lib/step-code.js), a setter beside it for one declared with let; and for a window
 * whose steps use names of its if, a blockContext over stepContext right before its stepFiles.window().
 *
 * A step found in ui.js that has its file already (a merge that kept both sides) is compared with its file, its
 * comment, window and body each, and with the merge base's ui.js: the same, or unchanged from the base, the copy in
 * ui.js goes; the file unchanged from the base, the copy is the change and the file takes it; otherwise both stay, and
 * the step is named as left for the person merging. While ui.js is still the older way it lists every step of its
 * side: a step of the merge base it no longer has was taken out there, and its file goes when unchanged from the base
 * (when not, it is left); a step of the base it has but whose file is gone was taken out on the side of the files, and
 * its copy goes when unchanged from the base. A new step of ui.js goes between the steps around it there; one found in
 * a ui.js that is already the new way goes last in its window, which the output says. The merge base is that of a
 * merge under way (MERGE_HEAD), or --base <commit>.
 *
 * A conversion of a ui.js still the older way writes split-steps.json beside it: the git id of the ui.js it read and
 * of each step's file it left, from which test/parts/95x-window-step-split.js checks that the files run the same steps
 * with the same code. Run it again and it changes nothing; --dry-run says what it would do and writes nothing. It
 * exits 1 when something is left for the person merging.
 *
 * The features go the same way: each feature of ui-features.json, the feature list kept the older way, goes into
 * features/<id>.json (lib/features.js), and ui-features.json goes once none of its features is left in it. A feature
 * that has its file already is compared with it key by key, and with the merge base's ui-features.json: a key the
 * same on both, or unchanged on one since the base, takes the other's value, and the feature's entry goes; a key
 * changed on both leaves the entry in ui-features.json, named for the person merging. A feature of the merge base
 * whose file is gone was taken out on the side of the files, and its entry goes when unchanged from the base. One of
 * the base that the side keeping the features the older way no longer lists was taken out there, and its file goes
 * when unchanged from the base; that side's list is its own ui-features.json, read from git: the other side's
 * (MERGE_HEAD, or --theirs <commit>) when it has one, else HEAD's, and this is done only when the base and the other
 * side are known. Either changed since is left.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const util = require('util');
const S = require('./chat/lib/step-source');
const C = require('./lib/step-code');
const { WINDOWS } = require('./lib/steps');
const { placeOrders } = require('./chat/convert-steps');

const HERE = __dirname;
const REL = 'test/vscode';
const RECORD = 'split-steps.json';
const RECORD_KIND = 'agent-tower-core-steps-split';
const MARK = 'Each step is a file of its own in steps/';
const HEADER_NOTE = [
  ` * ${MARK} (lib/steps.js), which runs in its window where stepFiles.window() is,`,
  ' * given the names of this file it uses through stepContext; convert-steps.js moves a step written here the older way',
  ' * into its file.',
];

/* ---- reading ui.js ---------------------------------------------------------------------------------------------- */

/* The line (from 0) of the offset `pos` of `src`, by the offsets where its lines start, which are worked out once. */
const starts = new Map();
const lineOf = (src, pos) => {
  let at = starts.get(src);
  if (!at) {
    at = [0];
    for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) at.push(i + 1);
    if (starts.size > 8) starts.clear();
    starts.set(src, at);
  }
  let lo = 0, hi = at.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (at[mid] <= pos) lo = mid; else hi = mid - 1; }
  return lo;
};

/*
 * Where ui.js (`src`) runs its steps: { lines, body, steps, opens, calls, blocks, viaUi, context, stepFiles, older }:
 * line numbers from 0. A step: { name, line, last, from (its first line, its comment's if it has one), indent,
 * block (null at the top of openWindows(), else the if's), comment, body (its lines), why (why it cannot move) }.
 */
function layout(src) {
  const { tokens: t, comments } = S.code(src);
  const all = S.tokenize(src).tokens.filter((x) => x.type === 'str' || x.type === 'tpl');
  const lines = src.split('\n');
  const fi = t.findIndex((x, k) => x.value === 'function' && t[k + 1] && t[k + 1].value === 'openWindows');
  if (fi < 0) throw new Error('ui.js has no function openWindows()');
  const bodyAt = t[fi + 2].match + 1;
  const body = { token: bodyAt, open: t[bodyAt].start, close: t[t[bodyAt].match].start };
  const braces = (k) => t[k].around.filter((o) => t[o].value === '{');
  const blocks = new Map();
  /* The if around the statement at t[k] in openWindows(): undefined at its top, null in some other place. */
  const blockOf = (k) => {
    const b = braces(k);
    if (b[0] !== bodyAt) return null;
    if (b.length === 1) return undefined;
    if (b.length !== 2) return null;
    const o = b[1];
    const p = t[o - 1];
    if (!(p && p.value === ')' && t[p.match - 1] && t[p.match - 1].value === 'if')) return null;
    if (!blocks.has(o)) blocks.set(o, { token: o, open: t[o].start, close: t[t[o].match].start, cond: src.slice(t[p.match].end, p.start), condStart: t[p.match].end, condEnd: p.start,
      line: lineOf(src, t[p.match - 1].start) });
    return blocks.get(o);
  };
  const insideString = (pos) => all.some((x) => x.start < pos && pos < x.end);
  const commentAbove = (start) => {
    let from = src.lastIndexOf('\n', start - 1) + 1;
    for (const c of comments.filter((x) => x.end <= start).reverse()) {
      const cLine = src.lastIndexOf('\n', c.start - 1) + 1;
      if (!/^[ \t]*\n[ \t]*$/.test(src.slice(c.end, from)) || src.slice(cLine, c.start).trim()) break;
      from = cLine;
    }
    return from;
  };
  const steps = [];
  const opens = [];
  const calls = [];
  t.forEach((x, k) => {
    if (x.value === 'step' && t[k - 1] && t[k - 1].value === 'await' && t[k + 1] && t[k + 1].value === '(' && t[k + 2] && t[k + 2].type === 'str') {
      const name = t[k + 2].value.slice(1, -1).replace(/\\(.)/g, '$1');
      const s = { name, line: lineOf(src, t[k - 1].start) };
      steps.push(s);
      const why = (w) => { s.why = w; };
      const block = blockOf(k - 1);
      if (block === null) { why('it is not at the top of openWindows() or of an if there'); return; }
      s.block = block || null;
      const shape = [',', 'async', '(', ')', '=>', '{'];
      if (shape.some((v, i) => !t[k + 3 + i] || t[k + 3 + i].value !== v)) { why('it is not await step(\'<name>\', async () => { … });'); return; }
      const open = k + 8, close = t[open].match;
      if (!(t[close + 1] && t[close + 1].value === ')' && t[close + 1].match === k + 1 && t[close + 2] && t[close + 2].value === ';')) { why('its call does not end with });'); return; }
      const first = s.line, last = lineOf(src, t[close].start);
      s.last = last;
      s.indent = /^[ \t]*/.exec(lines[first])[0];
      if (lines[first].slice(s.indent.length) !== src.slice(t[k - 1].start, t[open].end)) { why('its first line holds more than await step(\'<name>\', async () => {'); return; }
      if (lines[last] !== `${s.indent}});`) { why('its last line is not }); at the indent of its first'); return; }
      const fromPos = commentAbove(t[k - 1].start);
      s.from = lineOf(src, fromPos);
      s.comment = lines.slice(s.from, first).map((l) => (l.startsWith(s.indent) ? l.slice(s.indent.length) : l.trimStart())).join('\n');
      if (s.comment) s.comment += '\n';
      const shift = s.indent.length + 2 - 4;
      if (shift < 0) { why('it is indented less than the steps at the top of openWindows()'); return; }
      const out = [];
      let pos = src.indexOf('\n', t[open].end) + 1;
      for (let i = first + 1; i < last; i++) {
        const l = lines[i];
        if (insideString(pos) || !shift) out.push(l);
        else if (l.startsWith(' '.repeat(shift))) out.push(l.slice(shift));
        else if (!l.trim()) out.push(l);
        else { why(`line ${i + 1} of its body is left of the step's body`); return; }
        pos += l.length + 1;
      }
      s.body = out.join('\n');
      s.stmtEnd = close + 2;
      s.stmtStart = k - 1;
      return;
    }
    if (x.value === 'open' && t[k - 1] && t[k - 1].value === 'await' && t[k + 1] && t[k + 1].value === '(' && t[k + 2] && t[k + 2].type === 'str') {
      const block = blockOf(k - 1);
      if (block === null) return;
      opens.push({ label: t[k + 2].value.slice(1, -1), line: lineOf(src, x.start), block: block || null, pos: x.start });
      return;
    }
    if (x.value === 'stepFiles' && t[k + 1] && t[k + 1].value === '.' && t[k + 2] && t[k + 2].value === 'window' && t[k + 3] && t[k + 3].value === '(') {
      const block = blockOf(k - 1);
      calls.push({ label: t[k + 4] && t[k + 4].type === 'str' ? t[k + 4].value.slice(1, -1) : '', ctx: t[k + 6] && t[k + 6].type === 'id' ? t[k + 6].value : '',
        line: lineOf(src, x.start), block: block || null, pos: x.start });
    }
  });
  /* A step's window: that of the last window opened before it, in its block or around it. */
  for (const s of steps) {
    const before = opens.filter((o) => o.line < s.line && (!o.block || (s.block && o.block.open === s.block.open)));
    s.window = before.length ? before[before.length - 1].label : '';
  }
  /* The statements the step machinery adds, and where they go: after the declaration of viaUi. */
  const decl = (name) => {
    const k = t.findIndex((x, j) => x.value === 'const' && t[j + 1] && t[j + 1].value === name && braces(j).length === 1 && braces(j)[0] === bodyAt);
    if (k < 0) return null;
    let e = k;
    while (e < t.length && !(t[e].value === ';' && t[e].around.length === t[k].around.length)) e++;
    return { from: lineOf(src, commentAbove(t[k].start)), line: lineOf(src, t[k].start), last: lineOf(src, t[e].start) };
  };
  return { src, t, lines, body, steps, opens, calls, blocks: [...blocks.values()], viaUi: decl('viaUi'), stepContext: decl('stepContext'), stepFiles: decl('stepFiles'),
    older: src.includes('steps.namesIn(__filename)'), declarations: C.declarations(src) };
}

/* The statements of openWindows() between the lines `a` and `b` (exclusive) at the level of `block` that are not
   declarations waiting for nothing, as their first lines. */
function notDeclarations(L, a, b, block) {
  const { t } = L;
  const level = block ? L.t[block.token].around.length + 1 : L.t[L.body.token].around.length + 1;
  const out = [];
  let k = t.findIndex((x) => lineOf(L.src, x.start) > a);
  while (k >= 0 && k < t.length && lineOf(L.src, t[k].start) < b) {
    if (t[k].around.length !== level) { k++; continue; }
    const first = t[k];
    const fn = first.value === 'function' || first.value === 'class' || (first.value === 'async' && t[k + 1] && t[k + 1].value === 'function');
    let e = k;
    if (fn) { while (e < t.length && !(t[e].value === '{' && t[e].around.length === level)) e++; e = t[e].match; } else {
      while (e < t.length && !(t[e].value === ';' && t[e].around.length === level)) e++;
    }
    const part = t.slice(k, e + 1);
    const declares = fn || ['const', 'let', 'var'].includes(first.value);
    const waits = part.some((x) => x.value === 'await') && !part.some((x) => x.value === '=>' || x.value === 'function');
    if (!declares || waits) out.push(lineOf(L.src, first.start) + 1);
    k = e + 1;
  }
  return out;
}

/* ---- the steps' files ------------------------------------------------------------------------------------------- */

function readFiles(dir) {
  const d = path.join(dir, 'steps');
  const out = {};
  if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.js')).sort()) {
    const text = fs.readFileSync(path.join(d, f), 'utf8');
    out[f.slice(0, -3)] = { ...(C.readStepFile(text) || { bad: true }), text };
  }
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function threeWay(ours, theirs, base) {
  if (same(ours, theirs)) return { value: ours };
  if (base !== undefined && same(theirs, base)) return { value: ours };
  if (base !== undefined && same(ours, base)) return { value: theirs };
  return { conflict: true };
}

function gitShow(root, rev, rel) {
  if (!rev) return null;
  const r = cp.spawnSync('git', ['-C', root, 'show', `${rev}:${rel}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout : null;
}

function mergeBase(root, given) {
  if (given) return given;
  const head = cp.spawnSync('git', ['-C', root, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'], { encoding: 'utf8' });
  if (head.status !== 0) return '';
  const r = cp.spawnSync('git', ['-C', root, 'merge-base', 'HEAD', 'MERGE_HEAD'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}

/* The other side of a merge under way (MERGE_HEAD), or `given`, or ''. */
function otherSide(root, given) {
  if (given) return given;
  const head = cp.spawnSync('git', ['-C', root, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'], { encoding: 'utf8' });
  return head.status === 0 ? head.stdout.trim() : '';
}

/* ---- the context ------------------------------------------------------------------------------------------------ */

/* Where `name` is declared for a step of `block` (null at the top): 'block', 'run' (openWindows()), 'module', or ''
   for none, a name of JavaScript, Node or the page; with the kind of its declaration. */
function placeOf(L, name, block) {
  const at = (scope) => L.declarations.filter((d) => d.name === name && d.scope === scope);
  if (block) { const d = at(block.open); if (d.length) return { where: 'block', kind: d[0].kind, at: d[0].at }; }
  const r = at(L.body.open);
  if (r.length) return { where: 'run', kind: r[0].kind, at: r[0].at };
  const m = at(-1);
  if (m.length) return { where: 'module', kind: m[0].kind, at: m[0].at };
  if (C.MODULE_NAMES.includes(name)) return { where: 'module', kind: 'const', at: -1 - (C.MODULE_NAMES.length - C.MODULE_NAMES.indexOf(name)) };
  return { where: '', kind: '' };
}

/* The text of a context object: `const <name> = { <over>getters and setters };` at `indent`, in lines of at most 118. */
function contextText(name, entries, indent, over = '') {
  const parts = over ? [`__proto__: ${over},`] : [];
  for (const e of entries) {
    const to = e.name === 'to' ? 'value' : 'to';
    parts.push(`get ${e.name}() { return ${e.name}; },`);
    if (e.kind === 'let' || e.kind === 'var') parts.push(`set ${e.name}(${to}) { ${e.name} = ${to}; },`);
  }
  const lines = [];
  let line = `${indent}const ${name} = {`;
  for (const p of parts) {
    if (line.length + p.length + 1 > 118 && !line.endsWith('{')) { lines.push(line); line = `${indent}  ${p}`; } else line += ` ${p}`;
  }
  lines.push(`${line.replace(/,$/, '')} };`);
  return lines;
}

/* ---- the features ----------------------------------------------------------------------------------------------- */

const FEATURES_FILE = 'ui-features.json';
const FEATURE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const featureText = (f) => `${JSON.stringify(f, null, 2)}\n`;
/* A key of a feature as threeWay() compares it: { v } when the feature has the key, {} when it has not. */
const keyOf = (f, k) => (Object.prototype.hasOwnProperty.call(f, k) ? { v: f[k] } : {});

/* The features of ui-features.json in `dir` moved into features/<id>.json, against `baseText`, the merge base's
   ui-features.json, and `sideText`, the ui-features.json of the side of the merge that keeps the features the older way
   (each null when not known): { writes, gone, left, moved, updated, dropped, keep, rewrite }, `keep` the features that
   stay in ui-features.json (null when there is no ui-features.json) and `rewrite` whether that differs from what it
   lists now. */
function moveFeatures(dir, baseText, sideText) {
  const out = { writes: new Map(), gone: [], left: [], moved: [], updated: [], dropped: [], keep: null, rewrite: false };
  const listFile = path.join(dir, FEATURES_FILE);
  if (!fs.existsSync(listFile)) return out;
  let listed;
  try { listed = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch (e) { out.left.push(`${FEATURES_FILE} is not JSON: ${e.message}`); return out; }
  if (!Array.isArray(listed)) { out.left.push(`${FEATURES_FILE} is not a list of features`); return out; }
  const before = baseText ? JSON.parse(baseText) : null;
  const base = Array.isArray(before) ? new Map(before.filter((f) => f && FEATURE_ID.test(f.id)).map((f) => [f.id, f])) : null;
  const fileOf = (id) => path.join(dir, 'features', `${id}.json`);
  const readFile = (id) => (fs.existsSync(fileOf(id)) ? JSON.parse(fs.readFileSync(fileOf(id), 'utf8')) : null);
  const count = new Map();
  for (const f of listed) count.set(f && f.id, (count.get(f && f.id) || 0) + 1);
  out.keep = [];
  for (const f of listed) {
    const id = f && f.id;
    if (typeof id !== 'string' || !FEATURE_ID.test(id)) {
      out.keep.push(f);
      out.left.push(`feature ${JSON.stringify(id)}: its id is not lower-case words and digits joined by hyphens`);
      continue;
    }
    if (count.get(id) > 1) {
      out.keep.push(f);
      if (!out.left.some((l) => l.startsWith(`feature ${id}: `))) out.left.push(`feature ${id}: ${FEATURES_FILE} lists it ${count.get(id)} times`);
      continue;
    }
    const ours = readFile(id);
    const b = base ? base.get(id) : undefined;
    if (!ours) {
      if (b && util.isDeepStrictEqual(b, f)) { out.dropped.push(`feature ${id} (taken out on the side of the files since the merge base)`); continue; }
      if (b) { out.keep.push(f); out.left.push(`feature ${id}: taken out on the side of the files since the merge base, and changed in ${FEATURES_FILE}`); continue; }
      out.writes.set(`features/${id}.json`, featureText(f));
      out.moved.push(id);
      continue;
    }
    const merged = {};
    let conflict = false;
    for (const k of [...new Set([...Object.keys(ours), ...Object.keys(f)])]) {
      const got = threeWay(keyOf(ours, k), keyOf(f, k), b ? keyOf(b, k) : undefined);
      if (got.conflict) conflict = true; else if ('v' in got.value) merged[k] = got.value.v;
    }
    if (conflict) { out.keep.push(f); out.left.push(`feature ${id}: ${FEATURES_FILE} and features/${id}.json differ`); continue; }
    if (util.isDeepStrictEqual(merged, ours)) out.dropped.push(`feature ${id}`);
    else { out.writes.set(`features/${id}.json`, featureText(merged)); out.updated.push(`feature ${id} (from ${FEATURES_FILE})`); }
  }
  /* Features of the merge base that the side keeping them the older way no longer lists: taken out there. Its own
     ui-features.json is read, as the one in `dir` loses the features moved out of it. */
  const side = sideText ? JSON.parse(sideText) : null;
  if (base && Array.isArray(side)) {
    const sideIds = new Set(side.map((f) => f && f.id));
    for (const [id, b] of base) {
      if (sideIds.has(id) || count.has(id)) continue;
      const ours = readFile(id);
      if (!ours) continue;
      if (util.isDeepStrictEqual(ours, b)) { out.gone.push(`features/${id}.json`); out.dropped.push(`feature ${id} (taken out in ${FEATURES_FILE} since the merge base)`); } else {
        out.left.push(`feature ${id}: taken out in ${FEATURES_FILE} since the merge base, and features/${id}.json changed since`);
      }
    }
  }
  out.rewrite = !out.keep.length || !util.isDeepStrictEqual(out.keep, listed);
  return out;
}

/* ui-features.json in `dir` as moveFeatures() leaves it, and the files it moved and took out. */
function writeFeatures(dir, F) {
  for (const [rel, text] of F.writes) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
  for (const rel of F.gone) fs.rmSync(path.join(dir, rel), { force: true });
  if (!F.keep || !F.rewrite) return;
  if (F.keep.length) fs.writeFileSync(path.join(dir, FEATURES_FILE), `${JSON.stringify(F.keep, null, 2)}\n`);
  else fs.rmSync(path.join(dir, FEATURES_FILE));
}

/* ---- the conversion --------------------------------------------------------------------------------------------- */

/* `readBase`, `readTheirs` and `readOurs`, given, read the files of the merge base, of the other side and of this
   side (HEAD) in place of git: (a path under test/vscode) -> its text or null. */
function convert(dir = HERE, { base: given = '', theirs: givenTheirs = '', dryRun = false, log = console.log, readBase = null, readTheirs = null, readOurs = null } = {}) {
  const root = path.resolve(dir, '..', '..');
  const base = readBase ? 'given' : mergeBase(root, given);
  const fromBase = readBase || ((rel) => gitShow(root, base, `${REL}/${rel}`));
  const other = readTheirs ? 'given' : otherSide(root, givenTheirs);
  const fromTheirs = readTheirs || ((rel) => gitShow(root, other, `${REL}/${rel}`));
  const fromOurs = readOurs || ((rel) => gitShow(root, 'HEAD', `${REL}/${rel}`));
  const uiFile = path.join(dir, 'ui.js');
  const read = fs.readFileSync(uiFile, 'utf8');
  const L = layout(read);
  const files = readFiles(dir);
  const writes = new Map();
  const gone = [];
  const left = [];
  const said = { moved: [], dropped: [], updated: [], placed: [] };

  const baseUi = base ? fromBase('ui.js') : null;
  const B = baseUi ? layout(baseUi) : null;
  const baseSteps = B ? Object.fromEntries(B.steps.filter((s) => !s.why).map((s) => [s.name, s])) : null;
  const asFields = (s) => ({ comment: s.comment, window: s.window, body: s.body });
  const anyFiles = Object.keys(files).length > 0;

  const seen = new Map();
  for (const s of L.steps) seen.set(s.name, (seen.get(s.name) || 0) + 1);
  for (const [n, c] of seen) if (c > 1) left.push(`${n}: ui.js starts it ${c} times`);
  for (const [n, f] of Object.entries(files)) if (f.bad) left.push(`${n}: steps/${n}.js is not of the shape convert-steps.js writes`);

  /* Each step of ui.js: moved, merged into its file, or left. */
  const moving = [];
  for (const s of L.steps) {
    if (seen.get(s.name) > 1) continue;
    if (s.why) { left.push(`${s.name}: ui.js:${s.line + 1} starts it, and ${s.why}`); continue; }
    if (!s.window) { left.push(`${s.name}: ui.js:${s.line + 1} starts it before any window is open`); continue; }
    const file = files[s.name];
    const b = baseSteps && baseSteps[s.name] ? asFields(baseSteps[s.name]) : undefined;
    if (!file) {
      if (L.older && anyFiles && b) {
        if (same(asFields(s), b)) { said.dropped.push(`${s.name} (taken out on the side of the files since the merge base)`); moving.push({ s, drop: true }); } else {
          left.push(`${s.name}: taken out on the side of the files since the merge base, and changed in ui.js`);
        }
        continue;
      }
      moving.push({ s, fresh: true });
      continue;
    }
    if (file.bad) continue;
    const got = threeWay(asFields(file), asFields(s), b);
    if (got.conflict) { left.push(`${s.name}: its step in ui.js (line ${s.line + 1}) and steps/${s.name}.js differ`); continue; }
    if (!same(got.value, asFields(file))) moving.push({ s, update: got.value }); else { moving.push({ s, drop: true }); said.dropped.push(s.name); }
  }

  /* Files of steps the older ui.js no longer has: taken out on its side. */
  const inUi = new Set(L.steps.map((s) => s.name));
  if (L.older) {
    for (const [n, f] of Object.entries(files)) {
      if (inUi.has(n) || f.bad) continue;
      if (!baseSteps) { left.push(`${n}: steps/${n}.js is there and ui.js, still the older way, does not start it; with no merge base this cannot tell which side took it out or added it`); continue; }
      if (!baseSteps[n]) continue;
      if (same(asFields(f), asFields(baseSteps[n]))) { gone.push(`steps/${n}.js`); said.dropped.push(`${n} (taken out in ui.js since the merge base)`); } else {
        left.push(`${n}: taken out in ui.js since the merge base, and steps/${n}.js changed since`);
      }
    }
  }

  /* The steps after the conversion, with their orders. */
  const kept = Object.fromEntries(Object.entries(files).filter(([n, f]) => !f.bad && !gone.includes(`steps/${n}.js`)));
  const known = Object.fromEntries(Object.entries(kept).map(([n, f]) => [n, f.order]));
  const fresh = moving.filter((m) => m.fresh).map((m) => m.s);
  let orders = {};
  if (L.older) {
    const seq = L.steps.filter((s) => !s.why && seen.get(s.name) === 1 && !moving.some((m) => m.drop && m.s.name === s.name && !kept[s.name])).map((s) => s.name);
    orders = placeOrders(seq, known);
    /* A kept file whose order is out of its place in ui.js. */
    let last = -Infinity;
    for (const n of seq) {
      const o = known[n] !== undefined ? known[n] : orders[n];
      if (o === undefined) continue;
      if (o <= last && known[n] !== undefined) left.push(`${n}: steps/${n}.js has the order ${o}, and ui.js starts it after a step of a later order`);
      last = Math.max(last, o);
    }
  } else {
    const lastIn = {};
    for (const s of fresh) {
      const mine = Object.values(kept).filter((f) => f.window === s.window).map((f) => f.order);
      const later = Object.values(kept).filter((f) => WINDOWS.indexOf(f.window) > WINDOWS.indexOf(s.window)).map((f) => f.order);
      const earlier = Object.values(kept).filter((f) => WINDOWS.indexOf(f.window) < WINDOWS.indexOf(s.window)).map((f) => f.order);
      const top = Math.max(0, ...earlier, ...mine, lastIn[s.window] || 0);
      const next = later.length ? Math.min(...later) : Infinity;
      orders[s.name] = next === Infinity ? top + 10 : Math.round(((top + next) / 2) * 1000) / 1000;
      lastIn[s.window] = orders[s.name];
      said.placed.push(`${s.name} (last in the window ${s.window}, at ${orders[s.name]}: give it its place among the steps of that window by its order)`);
    }
  }
  for (const m of moving) {
    const { s } = m;
    if (m.drop) continue;
    const order = m.fresh ? orders[s.name] : kept[s.name].order;
    const fields = m.update || asFields(s);
    writes.set(`steps/${s.name}.js`, C.stepFile({ comment: fields.comment, order, window: fields.window, needs: C.needsOf(fields.body), body: fields.body, was: m.fresh ? '' : kept[s.name].text }));
    if (m.fresh) said.moved.push(s.name); else said.updated.push(`${s.name} (from its step in ui.js)`);
  }

  /* The windows: each window whose steps leave ui.js gets its stepFiles.window() where its last step was. */
  const leaving = new Set(moving.map((m) => m.s.name));
  const lines = L.lines.slice();
  const del = new Set();
  const before = new Map();
  const put = (i, text) => before.set(i, [...(before.get(i) || []), ...text]);
  const replaceIn = [];
  const steps = L.steps.filter((s) => leaving.has(s.name));
  /* A window of a ui.js that has no stepFiles.window() for it yet moves only as a whole: its steps then run where its
     last step was, which only declarations may stand between. */
  const blocked = new Set();
  for (const w of [...new Set(steps.map((s) => s.window))]) {
    const own = L.steps.filter((s) => s.window === w);
    const go = own.filter((s) => leaving.has(s.name));
    if (L.calls.some((c) => c.label === w)) { for (const s of go) for (let i = s.from; i <= s.last; i++) del.add(i); continue; }
    if (go.length !== own.length) {
      left.push(`the window ${w}: ${own.filter((s) => !leaving.has(s.name)).map((s) => s.name).join(', ')} stay in ui.js, so its other steps stay with them`);
      blocked.add(w);
      continue;
    }
    const stray = [];
    for (let i = 0; i + 1 < own.length; i++) stray.push(...notDeclarations(L, own[i].last, own[i + 1].from, own[i].block));
    if (stray.length) {
      left.push(`the window ${w}: ui.js has statements between its steps that are not declarations, or that wait (lines ${stray.join(', ')}); they would run before its first step`);
      blocked.add(w);
      continue;
    }
    for (const s of go) for (let i = s.from; i <= s.last; i++) del.add(i);
    const lastStep = own[own.length - 1];
    put(lastStep.from, [`${lastStep.indent}await stepFiles.window('${w}', ${lastStep.block ? '\0' : 'stepContext'});`]);
  }
  /* The steps of a window that stays as it is keep their place in ui.js, and get no file. */
  for (const s of steps) {
    if (!blocked.has(s.window)) continue;
    writes.delete(`steps/${s.name}.js`);
    said.moved = said.moved.filter((n) => n !== s.name);
    said.updated = said.updated.filter((n) => !n.startsWith(`${s.name} `));
  }

  /* The final steps, for the context. */
  const final = { ...Object.fromEntries(Object.entries(kept).map(([n, f]) => [n, { window: f.window, body: f.body }])) };
  for (const [rel, text] of writes) { const f = C.readStepFile(text); final[rel.slice(6, -3)] = { window: f.window, body: f.body }; }

  /* The block each window is opened in, and the names its steps use. */
  const blockOfWindow = (w) => { const o = L.opens.find((x) => x.label === w) || L.calls.find((x) => x.label === w); return o ? o.block : null; };
  const runNames = new Map();
  const blockNames = new Map();
  for (const [n, f] of Object.entries(final)) {
    const block = blockOfWindow(f.window);
    let names;
    try { names = C.bodyNames(f.body); } catch (e) { left.push(`${n}: esbuild could not read its body: ${e.message.split('\n')[0]}`); continue; }
    for (const name of names) {
      const p = placeOf(L, name, block);
      if (p.where === 'block') { const m = blockNames.get(f.window) || new Map(); m.set(name, p); blockNames.set(f.window, m); } else if (p.where) runNames.set(name, p);
    }
  }
  const entries = (m) => [...m].map(([name, p]) => ({ name, ...p })).sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1));

  /* The machinery, once, in a ui.js still the older way. */
  const runIndent = '  ';
  const ctxLines = contextText('stepContext', entries(runNames), runIndent);
  if (!L.stepContext) {
    if (!L.viaUi) left.push('ui.js: openWindows() declares no viaUi, after which stepFiles and stepContext go');
    else {
      put(L.viaUi.last + 1, ['', `${runIndent}/* The steps' files (lib/steps.js): stepFiles.window() runs the steps of a window, each through step() above, and`,
        `${runIndent}   gives each stepContext, a getter for each name of this file the steps use and a setter for each such name declared`,
        `${runIndent}   with let, so that a step reads and sets them as it did when it was written here. convert-steps.js writes it. */`,
        `${runIndent}const stepFiles = steps.runner({ step, picked });`, ...ctxLines]);
    }
  } else {
    for (let i = L.stepContext.line; i <= L.stepContext.last; i++) del.add(i);
    put(L.stepContext.line, ctxLines);
  }
  if (L.older) {
    lines.forEach((l, i) => {
      if (l.includes('steps.namesIn(__filename)') || l.includes('steps.needsIn(__filename)')) {
        replaceIn.push([i, (x) => x.replace('steps.namesIn(__filename)', 'steps.table().names').replace('steps.needsIn(__filename)', 'steps.table().needs')]);
      }
    });
  }
  /* The ifs that open windows of their own. */
  const finalNames = Object.keys(final);
  for (const block of L.blocks) {
    const opened = L.opens.filter((o) => o.block && o.block.open === block.open);
    if (!opened.length) continue;
    const w = opened[0].label;
    const mine = Object.entries(final).filter(([, f]) => f.window === w).map(([n]) => n).sort();
    const cond = block.cond.trim();
    const has = /^!picked \|\| picked\.has\('([^']+)'\)$/.exec(cond);
    const pre = /^!picked \|\| \[\.\.\.picked\]\.some\(\((\w+)\) => \1\.startsWith\('([^']+)'\)\)$/.exec(cond);
    const wanted = `stepFiles.wanted('${w}')`;
    if (cond === wanted) continue;
    const fits = (has && same([has[1]], mine)) || (pre && mine.length && same(finalNames.filter((n) => n.startsWith(pre[2])).sort(), mine));
    if (!fits) { left.push(`the window ${w}: the if that opens it (ui.js:${block.line + 1}) tests ${cond}; make it ${wanted}`); continue; }
    replaceIn.push([block.line, (x) => x.replace(`(${block.cond})`, `(${wanted})`)]);
  }
  /* The blockContext of each window of an if. */
  for (const w of WINDOWS) {
    const block = blockOfWindow(w);
    if (!block) continue;
    const call = L.calls.find((c) => c.label === w);
    const pending = [...before].find(([, text]) => text.some((x) => x.includes(`stepFiles.window('${w}', \0)`)));
    if (!call && !pending) continue;
    const m = blockNames.get(w);
    const indent = '    ';
    const text = m && m.size ? [`${indent}/* The names of this block the steps of the window ${w} use, over stepContext. */`, ...contextText('blockContext', entries(m), indent, 'stepContext')] : [];
    const ctx = text.length ? 'blockContext' : 'stepContext';
    if (pending) { before.set(pending[0], [...text, ...pending[1].map((x) => x.replace('\0', ctx))]); continue; }
    /* A ui.js already the new way: its blockContext (with the comment above it) and its call, written again. */
    const callLine = call.line;
    let from = callLine;
    const ctxDecl = L.t.findIndex((x, j) => x.value === 'const' && L.t[j + 1] && L.t[j + 1].value === 'blockContext' && x.start > block.open && x.start < block.close);
    if (ctxDecl >= 0) from = lineOf(L.src, L.src.lastIndexOf('\n', L.t[ctxDecl].start) + 1) - (/^\s*\/\*.*\*\/$/.test(lines[lineOf(L.src, L.t[ctxDecl].start) - 1] || '') ? 1 : 0);
    for (let i = from; i <= callLine; i++) del.add(i);
    put(from, [...text, `${indent}await stepFiles.window('${w}', ${ctx});`]);
  }
  /* The header. */
  if (!read.includes(MARK)) {
    const close = lines.findIndex((l, i) => i > 4 && l === ' */');
    const at = lines.findIndex((l) => l.startsWith(' * The feature list check'));
    if (close < 0) left.push('ui.js: no header comment to note the steps\' files in');
    else put(at > 0 && at < close ? at : close, at > 0 && at < close ? [...HEADER_NOTE, ' *'] : [' *', ...HEADER_NOTE]);
  }

  /* ui.js written again: the lines taken out, those put in, an empty line where two would meet. */
  for (const [i, f] of replaceIn) lines[i] = f(lines[i]);
  const out = [];
  for (let i = 0; i <= lines.length; i++) {
    if (before.has(i)) out.push(...before.get(i));
    if (i === lines.length) break;
    if (del.has(i)) continue;
    if (!lines[i].trim() && out.length && !out[out.length - 1].trim() && del.has(i - 1)) continue;
    out.push(lines[i]);
  }
  const ui = out.join('\n');

  const record = L.older ? `${JSON.stringify({ kind: RECORD_KIND, from: C.blobId(read), files: Object.fromEntries(Object.entries(final).map(([n]) => n).filter((n) => writes.has(`steps/${n}.js`) || kept[n]).sort((a, b) => ((orders[a] ?? (kept[a] || {}).order) - (orders[b] ?? (kept[b] || {}).order)))
    .map((n) => [n, C.blobId(writes.get(`steps/${n}.js`) || kept[n].text)])) }, null, 2)}\n` : null;

  /* The features, and the side that keeps them the older way: the other side when it has ui-features.json, else this
     one. */
  const side = base && other && fs.existsSync(path.join(dir, FEATURES_FILE)) ? fromTheirs(FEATURES_FILE) || fromOurs(FEATURES_FILE) : null;
  const F = moveFeatures(dir, base ? fromBase(FEATURES_FILE) : null, side);

  if (dryRun) log('dry run: nothing written');
  else {
    for (const [rel, text] of writes) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
    for (const rel of gone) fs.rmSync(path.join(dir, rel), { force: true });
    if (ui !== read) fs.writeFileSync(uiFile, ui);
    if (record && !left.length && (said.moved.length || said.updated.length || gone.length || said.dropped.length)) fs.writeFileSync(path.join(dir, RECORD), record);
    writeFeatures(dir, F);
  }
  said.dropped.push(...F.dropped);
  said.updated.push(...F.updated);
  gone.push(...F.gone);
  left.push(...F.left);
  log(`moved into steps/: ${said.moved.length}; ui.js ${ui === read ? 'unchanged' : `${read.split('\n').length} -> ${ui.split('\n').length} lines`}`);
  if (F.keep) log(`features into features/: ${F.moved.length}; ${FEATURES_FILE} ${F.keep.length ? `keeps ${F.keep.length}` : 'taken out'}`);
  for (const x of said.placed) log(`  placed: ${x}`);
  if (said.dropped.length) log(`older copies taken out: ${said.dropped.length}`);
  for (const x of said.updated) log(`  updated: ${x}`);
  for (const x of gone) log(`  gone: ${x}`);
  if (base) log(`compared with the merge base ${base}`);
  for (const x of left) log(`  LEFT  ${x}`);
  return { ...said, features: F.moved, left, writes: [...writes.keys(), ...F.writes.keys()], gone, ui, changed: ui !== read };
}

/* What of the older way is left in `dir`: one line each, for the checks. */
function olderWay(dir = HERE) {
  const src = fs.readFileSync(path.join(dir, 'ui.js'), 'utf8');
  const L = layout(src);
  const out = L.steps.map((s) => `ui.js:${s.line + 1} starts ${s.name} the older way`);
  if (L.older) out.push('ui.js picks its steps with steps.namesIn(__filename), not from the steps\' files');
  if (!L.stepContext) out.push('ui.js has no stepContext');
  if (fs.existsSync(path.join(dir, FEATURES_FILE))) out.push(`${FEATURES_FILE} is there`);
  return out;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--base');
  const j = args.indexOf('--theirs');
  const r = convert(HERE, { base: i >= 0 ? args[i + 1] : '', theirs: j >= 0 ? args[j + 1] : '', dryRun: args.includes('--dry-run') });
  process.exitCode = r.left.length ? 1 : 0;
}

module.exports = { convert, olderWay, layout, contextText, RECORD, RECORD_KIND };
