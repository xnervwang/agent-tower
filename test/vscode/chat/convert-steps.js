// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * node test/vscode/chat/convert-steps.js [--base <commit>] [--theirs <commit>] [--dry-run]
 *
 * Moves the chat window test's steps and features that are kept the older way into files of their own:
 *   - a step('<name>') of run.js with no file in steps/: a line `if (<backends> && step('<name>')) await ...;` at the
 *     top of run.js's steps, using names of the step context, goes into steps/<name>.js with its call, the comment
 *     above it and the order of its place (lib/steps.js says what such a file holds); any other step stays where it is
 *     in run.js and gets a file that gives its order and needs and says inline: true;
 *   - an entry of a NEEDS table in lib/steps.js (const NEEDS = { ... }) gives a new step its needs and its place;
 *   - each feature of ui-features.json goes into features/<id>.json.
 * The steps are numbered in tens from the first, a new one between the steps around it. run.js then gets a
 * stepFiles.before('<name>') where a step kept in run.js has steps of files to run before it, and stepFiles.rest()
 * after its last step.
 *
 * A step or feature that has its file already, found again the older way (a merge that kept both sides), is compared
 * with its file. The same, or unchanged from the merge base, the older copy goes; the file unchanged from the base, the
 * older copy is the change and the file takes it. Otherwise both stay, and the step or feature is named as left for
 * the person merging to settle. The merge base is the one of a merge under way (MERGE_HEAD), or --base <commit>.
 *
 * A step or feature the merge base had and the other side took out (its NEEDS table and ui-features.json, still the
 * older way, no longer list it) goes too when our file is unchanged from the base; when we changed it, it is left for
 * the person merging. The other side is MERGE_HEAD, or --theirs <commit>; this is done only when both it and the
 * base are known, and only for what the other side keeps the older way.
 *
 * Run it again and it changes nothing. --dry-run says what it would do and writes nothing.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const S = require('./lib/step-source');
const LICENSE = require('../../lib/license-header');

const HERE = __dirname;
const REL = 'test/vscode/chat';
/* What a step's file starts with: the license header (test/lib/license-header.js) of this year, or, for the file it
   writes again (`was`, its text), of the year that file was made and this one; then 'use strict'. */
const STRICT = "\n'use strict';\n";
const headerOf = (was = '') => {
  const year = LICENSE.thisYear();
  const had = was ? LICENSE.read(was) : null;
  return LICENSE.header(LICENSE.years(had ? had.made : year, year)) + STRICT;
};

/* ---- reading ---------------------------------------------------------------------------------------------------- */

/* The steps' files of `dir`/steps, read afresh: name -> { order, needs, runs, onlyPicked, inline, text }. */
function readStepFiles(dir) {
  const d = path.join(dir, 'steps');
  const out = {};
  if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.js')).sort()) {
    const file = path.join(d, f);
    delete require.cache[require.resolve(file)];
    const m = require(file);
    out[f.slice(0, -3)] = { order: m.order, needs: m.needs || [], runs: m.runs || null, onlyPicked: !!m.onlyPicked, inline: !!m.inline,
      text: fs.readFileSync(file, 'utf8') };
  }
  return out;
}

/* A NEEDS table written in `src` (lib/steps.js): its entries in order, and where the statement is. Null when none. */
function legacyNeeds(src) {
  const m = /^const NEEDS = \{/m.exec(src);
  if (!m) return null;
  const { tokens: t } = S.code(src);
  const k = t.findIndex((x) => x.start === m.index + m[0].length - 1);
  const close = t[k].match;
  const end = t[close + 1] && t[close + 1].value === ';' ? t[close + 1].end : t[close].end;
  // eslint-disable-next-line no-new-func
  const table = Function(`return (${src.slice(t[k].start, t[close].end)});`)();
  return { entries: Object.entries(table), start: m.index, end };
}

/* The step('<name>') lines of run.js that a file can take: those at the top of its steps, an if of backends and
   step() running one awaited call. Each is the site with { call, names, runs, onlyPicked, comment, from, to } added,
   `from`..`to` the whole lines of it and its comment; or with `why`, the reason it stays in run.js. */
function lineSteps(src, top) {
  const { tokens: t, comments } = S.code(src);
  const out = [];
  for (const s of S.sites(src).filter((x) => x.kind === 'step')) {
    const r = { site: s };
    out.push(r);
    const why = (w) => { r.why = w; };
    if (s.form !== 'line') { why(s.form === 'block' ? 'its if runs a block' : 'it is not an if of its own'); continue; }
    if (!top || s.blocks.length !== top.length || s.blocks.some((b, i) => b.open !== top[i].open)) { why('it is inside a block of run.js\'s steps'); continue; }
    const terms = s.cond ? s.cond.split('&&').map((x) => x.trim()) : [];
    const known = { '!real': 1, real: 1, picked: 1, [`picked.has('${s.name}')`]: 1 };
    if (terms.some((x) => !known[x]) || (terms.includes('real') && terms.includes('!real'))) { why(`its if tests ${s.cond}`); continue; }
    r.runs = terms.includes('!real') ? ['fake'] : terms.includes('real') ? ['real'] : ['fake', 'real'];
    r.onlyPicked = terms.includes(`picked.has('${s.name}')`);
    if (r.onlyPicked !== terms.includes('picked')) { why(`its if tests ${s.cond}`); continue; }
    const stmt = src.slice(s.stmt.start, s.stmt.end);
    if (!/^await\s/.test(stmt) || !stmt.endsWith(';')) { why('its line is not one awaited call'); continue; }
    const names = S.freeNames(t, s.stmt.from + 1, s.stmt.to - 1);
    if (['__dirname', '__filename', 'arguments', 'this'].some((n) => names.has(n))) { why('it reads run.js\'s own file names'); continue; }
    /* The whole lines: nothing else on the line of its if, nor after its end. */
    const lineStart = src.lastIndexOf('\n', s.start - 1) + 1;
    const after = src.indexOf('\n', s.end);
    if (src.slice(lineStart, s.start).trim() || src.slice(s.end, after < 0 ? src.length : after).trim()) { why('its line holds other code'); continue; }
    /* Its comment: the comments right above it, with no empty line between. */
    let from = lineStart;
    const above = comments.filter((c) => c.end <= s.start).reverse();
    for (const c of above) {
      const gap = src.slice(c.end, from);
      const cLine = src.lastIndexOf('\n', c.start - 1) + 1;
      if (!/^[ \t]*\n[ \t]*$/.test(gap) || src.slice(cLine, c.start).trim()) break;
      from = cLine;
    }
    r.comment = from < lineStart ? src.slice(from, lineStart) : '';
    r.from = from;
    r.to = after < 0 ? src.length : after + 1;
    r.indent = /^[ \t]*/.exec(src.slice(lineStart))[0];
    r.call = stmt.replace(/^await\s+/, '').replace(/;$/, '');
    r.names = names;
  }
  return out;
}

/* The names run.js declares, with where: [{ name, kind: const|let|var|function, at, scope }], `scope` the offset of
   the { of the block it is in (-1 at the top of the file). */
function declarations(src) {
  const { tokens: t } = S.code(src);
  const out = [];
  t.forEach((x, k) => {
    const scope = (() => { const b = x.around.filter((o) => t[o].value === '{'); return b.length ? t[b[b.length - 1]].start : -1; })();
    if (x.type === 'id' && x.value === 'function' && t[k + 1] && t[k + 1].type === 'id') out.push({ name: t[k + 1].value, kind: 'function', at: x.start, scope });
    if (!(x.type === 'id' && ['const', 'let', 'var'].includes(x.value))) return;
    const n = t[k + 1];
    if (!n) return;
    if (n.type === 'id') { out.push({ name: n.value, kind: x.value, at: x.start, scope }); return; }
    if (n.value !== '{' && n.value !== '[') return;
    for (let j = k + 2; j < n.match; j++) {
      if (t[j].type !== 'id' || t[j].around.length !== n.around.length + 1) continue;
      const prev = t[j - 1].value, next = t[j + 1].value;
      if (next === ':') continue;
      if (prev === '{' || prev === '[' || prev === ',' || prev === ':' || prev === '...') out.push({ name: t[j].value, kind: x.value, at: x.start, scope });
    }
  });
  return out;
}

/* ---- the files written ------------------------------------------------------------------------------------------ */

const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const list = (xs) => `[${xs.map(q).join(', ')}]`;

/* run.js's require() of a path of its own folder, as the same file from steps/. */
const fromSteps = (text) => text.replace(/require\('(\.{1,2}\/[^']*)'\)/g, (m, rel) => {
  const target = path.posix.normalize(path.posix.join(REL, rel));
  const back = path.posix.relative(`${REL}/steps`, target);
  return `require('${back.startsWith('.') ? back : `./${back}`}')`;
});

function stepFile({ order, needs, runs, onlyPicked, inline, comment = '', requires = [], params = [], call = '', was = '' }) {
  const lines = [headerOf(was).trimEnd()];
  if (comment) lines.push(comment.trimEnd());
  for (const [name, rel] of requires) lines.push(`const ${name} = require(${q(rel)});`);
  lines.push('module.exports = {', `  order: ${order},`, `  needs: ${list(needs)},`);
  if (inline) lines.push('  inline: true,');
  else {
    lines.push(`  runs: ${list(runs)},`);
    if (onlyPicked) lines.push('  onlyPicked: true,');
    lines.push(`  run: (${params.length ? `{ ${params.join(', ')} }` : '_'}) => ${call},`);
  }
  lines.push('};', '');
  return lines.join('\n');
}

/* The call a step's file makes, read back from the file as stepFile() writes it; null for a file of another shape. */
function callOf(text) {
  const m = /\n {2}run: \((?:\{ [^}]* \}|_)\) => ([\s\S]*),\n\};\n$/.exec(text);
  return m ? m[1] : null;
}

/* The comment of a step's file, as stepFile() writes it. */
const commentOf = (text) => {
  const had = LICENSE.read(text);
  const body = had && text.startsWith(STRICT, had.length) ? text.slice(had.length + STRICT.length) : text;
  return body.slice(0, Math.max(0, body.search(/^(?:module\.exports|const \w+ = require)/m)));
};
const norm = (x) => (x && typeof x.call === 'string' ? { ...x, call: x.call.replace(/\s+/g, ' ') } : x);

/* A step's line of run.js as the file it would be. */
function asFile(r, { order, needs, requireBindings, context, comment = null, was = '' }) {
  const requires = [];
  const params = [];
  for (const n of r.names) {
    if (context.has(n)) params.push(n);
    else if (requireBindings.has(n)) requires.push([n, fromSteps(`require('${requireBindings.get(n)}')`).slice(9, -2)]);
    else return null;
  }
  const dedent = (text, indent) => text.split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart())).join('\n');
  const call = fromSteps(r.call).split('\n').map((l, i) => (i ? `  ${l.startsWith(r.indent) ? l.slice(r.indent.length) : l.trimStart()}` : l)).join('\n');
  return { text: stepFile({ order, needs, runs: r.runs, onlyPicked: r.onlyPicked, comment: comment === null ? dedent(r.comment, r.indent) : comment, requires, params, call, was }), call };
}

/* ---- three ways ------------------------------------------------------------------------------------------------- */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* What a value becomes when ours, theirs and the base (undefined without one) are put together: { value } or
   { conflict: true }. */
function threeWay(ours, theirs, base) {
  if (same(ours, theirs)) return { value: ours };
  if (base !== undefined && same(theirs, base)) return { value: ours };
  if (base !== undefined && same(ours, base)) return { value: theirs };
  return { conflict: true };
}

/* The merge base's text of `rel` (under the repository), or null. */
function baseText(root, base, rel) {
  if (!base) return null;
  const r = cp.spawnSync('git', ['-C', root, 'show', `${base}:${rel}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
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

/* ---- the order of new steps ------------------------------------------------------------------------------------- */

/* Orders for the names of `seq` that `known` has no order for, each between the known ones around it: in tens after
   the last, evenly between two. A known order that `seq` does not list, as of a step whose line has gone into its
   file, bounds them too. */
function placeOrders(seq, known) {
  const out = {};
  const taken = Object.values(known).sort((a, b) => a - b);
  let last = 0;
  for (let i = 0; i < seq.length;) {
    if (known[seq[i]] !== undefined) { last = Math.max(last, known[seq[i]]); i++; continue; }
    let j = i;
    while (j < seq.length && known[seq[j]] === undefined) j++;
    const run = seq.slice(i, j);
    const above = taken.find((o) => o > last);
    const next = Math.min(j < seq.length ? known[seq[j]] : Infinity, above === undefined ? Infinity : above);
    run.forEach((n, k) => {
      if (next === Infinity) out[n] = last + 10 * (k + 1);
      else {
        const step = (next - last) / (run.length + 1);
        const v = last + step * (k + 1);
        out[n] = step >= 1 ? Math.round(v) : Math.round(v * 1000) / 1000;
      }
    });
    if (run.length) last = out[run[run.length - 1]];
    i = j;
  }
  return out;
}

/* ---- the conversion --------------------------------------------------------------------------------------------- */

/* `readBase` and `readTheirs`, given, read the merge base's and the other side's files in place of git: (a path under
   the chat test folder) -> its text or null. */
function convert(dir = HERE, { base: given = '', theirs: givenTheirs = '', dryRun = false, log = console.log, readBase = null, readTheirs = null } = {}) {
  const root = path.resolve(dir, '..', '..', '..');
  const base = readBase ? 'given' : mergeBase(root, given);
  const fromBase = readBase || ((rel) => baseText(root, base, `${REL}/${rel}`));
  const other = readTheirs ? 'given' : otherSide(root, givenTheirs);
  const fromTheirs = readTheirs || ((rel) => baseText(root, other, `${REL}/${rel}`));
  const runFile = path.join(dir, 'run.js');
  const stepsFile = path.join(dir, 'lib', 'steps.js');
  const featuresFile = path.join(dir, 'ui-features.json');
  let run = fs.readFileSync(runFile, 'utf8');
  let stepsSrc = fs.readFileSync(stepsFile, 'utf8');
  const files = readStepFiles(dir);
  const writes = new Map();
  const removes = [];
  /* Files of steps/ and features/ to take out: what the other side took out since the merge base. */
  const gone = [];
  const left = [];
  const said = { moved: [], inline: [], dropped: [], updated: [], features: 0 };
  const known = Object.fromEntries(Object.entries(files).map(([n, f]) => [n, f.order]));

  const baseRun = fromBase('run.js');
  const baseSteps = fromBase('lib/steps.js');
  const baseFeatures = fromBase('ui-features.json');
  const baseLegacy = baseSteps ? legacyNeeds(baseSteps) : null;
  const baseNeeds = baseLegacy ? Object.fromEntries(baseLegacy.entries) : null;
  const baseCalls = {};
  if (baseRun) for (const r of lineSteps(baseRun, null)) if (r.site.stmt && r.site.form === 'line') baseCalls[r.site.name] = baseRun.slice(r.site.stmt.start, r.site.stmt.end).replace(/^await\s+/, '').replace(/;$/, '');

  const legacy = legacyNeeds(stepsSrc);
  const legacyMap = legacy ? Object.fromEntries(legacy.entries) : {};
  const all = S.sites(run);
  const sites = all.filter((s) => s.kind === 'step');
  /* The blocks around the steps: those of stepFiles.rest() once there is one, which ends them, else of run.js's first
     step. */
  const anchor = all.find((s) => s.kind === 'rest') || sites[0];
  const top = anchor ? anchor.blocks : null;
  const rows = lineSteps(run, top);
  const requireBindings = S.requireBindings(run);
  const decls = declarations(run);
  let context = S.contextKeys(run);
  const making = !context;

  /* Names run.js starts more than once. */
  const seen = new Map();
  for (const s of sites) seen.set(s.name, (seen.get(s.name) || 0) + 1);

  /* Steps with no file that the merge base had: our side took them out since, and the other side's copy goes when it
     is the base's and stays for the person merging when the other side changed it. */
  const callAt = (n) => { const r = rows.find((x) => x.site.name === n); return r && r.site.stmt ? run.slice(r.site.stmt.start, r.site.stmt.end).replace(/^await\s+/, '').replace(/;$/, '') : undefined; };
  const removed = new Set();
  const fresh = [...new Set([...sites.map((s) => s.name), ...(legacy ? legacy.entries.map(([n]) => n) : [])])].filter((n) => !files[n]);
  for (const n of fresh) {
    if (!((baseNeeds && n in baseNeeds) || baseCalls[n] !== undefined)) continue;
    const r = rows.find((x) => x.site.name === n);
    const unchanged = (!legacy || !legacyMap[n] || (baseNeeds && same(legacyMap[n], baseNeeds[n])))
      && (!r || (r.site.form === 'line' && callAt(n) !== undefined && norm({ call: callAt(n) }).call === norm({ call: baseCalls[n] || '' }).call));
    if (unchanged && (!r || !r.why)) { removed.add(n); said.dropped.push(`${n} (taken out on our side since the merge base)`); } else left.push(`${n}: taken out on our side since the merge base, and changed on the other side`);
  }
  /* The order of the steps: the NEEDS table's when there is one, else run.js's. */
  const seq = [...new Set(legacy ? legacy.entries.map(([n]) => n) : sites.map((s) => s.name))].filter((n) => !removed.has(n));
  for (const n of fresh.filter((x) => !removed.has(x) && !left.some((l) => l.startsWith(`${x}:`)))) {
    if (legacy && !legacyMap[n]) left.push(`${n}: run.js starts it, and the NEEDS table in lib/steps.js does not list it; add it there or give it a file in steps/`);
    if (!sites.some((s) => s.name === n)) left.push(`${n}: the NEEDS table lists it, and run.js does not start it`);
  }
  const orders = placeOrders(seq, known);

  /* The names a moved step may take from run.js: when run.js has no step context yet, those the lines use. */
  if (making) {
    context = new Set();
    for (const r of rows) {
      if (r.why || files[r.site.name]) continue;
      for (const n of r.names) if (!requireBindings.has(n) || decls.some((d) => d.name === n && d.scope >= 0)) context.add(n);
    }
  }
  const shadowed = new Set(decls.filter((d) => d.scope >= 0 && requireBindings.has(d.name)).map((d) => d.name));
  const bindings = new Map([...requireBindings].filter(([n]) => !shadowed.has(n)));

  /* run.js's lines. */
  for (const r of rows) {
    const name = r.site.name;
    const file = files[name];
    if (!file) {
      if (removed.has(name)) { removes.push([r.from, r.to]); continue; }
      if (left.some((l) => l.startsWith(`${name}:`))) continue;
      const order = orders[name];
      const needs = legacyMap[name] || [];
      const made = !r.why && asFile(r, { order, needs, requireBindings: bindings, context });
      if (made && seen.get(name) === 1) {
        writes.set(`steps/${name}.js`, made.text);
        removes.push([r.from, r.to]);
        said.moved.push(name);
      } else {
        const why = r.why || (seen.get(name) > 1 ? 'run.js starts it more than once' : `it uses ${[...r.names].filter((n) => !context.has(n) && !bindings.has(n)).join(', ')}, which the step context of run.js does not give`);
        writes.set(`steps/${name}.js`, stepFile({ order, needs, inline: true }));
        said.inline.push(`${name} (${why})`);
      }
      files[name] = { order, needs, inline: !made, pending: true };
      known[name] = order;
      continue;
    }
    if (file.inline || file.pending) continue;
    /* A line for a step that has a file: the older copy of a merge. */
    if (r.why) { left.push(`${name}: run.js starts it at line ${r.site.line} too, and it has a file in steps/`); continue; }
    const theirs = { runs: r.runs, onlyPicked: r.onlyPicked, call: fromSteps(r.call) };
    const ours = { runs: file.runs, onlyPicked: file.onlyPicked, call: callOf(file.text) };
    const before = baseCalls[name] !== undefined ? { runs: ours.runs, onlyPicked: ours.onlyPicked, call: fromSteps(baseCalls[name]) } : undefined;
    const got = ours.call === null ? { conflict: true } : threeWay(norm(ours), norm(theirs), norm(before));
    if (got.conflict) { left.push(`${name}: its line in run.js (line ${r.site.line}) and steps/${name}.js differ`); continue; }
    if (!same(got.value, norm(ours))) {
      const made = asFile(r, { order: file.order, needs: file.needs, requireBindings: bindings, context, comment: commentOf(file.text), was: file.text });
      if (!made) { left.push(`${name}: its line in run.js uses names the step context does not give`); continue; }
      writes.set(`steps/${name}.js`, made.text);
      said.updated.push(`${name} (its call, from run.js)`);
    } else said.dropped.push(name);
    removes.push([r.from, r.to]);
  }

  /* The NEEDS table's entries for steps that have files. */
  const keepEntries = [];
  if (legacy) {
    for (const [name, needs] of legacy.entries) {
      const file = files[name];
      if (!file || file.pending) continue;
      const got = threeWay(file.needs, needs, baseNeeds ? baseNeeds[name] : undefined);
      if (got.conflict) { keepEntries.push([name, needs]); left.push(`${name}: the NEEDS table gives it ${list(needs)}, steps/${name}.js ${list(file.needs)}`); continue; }
      if (!same(got.value, file.needs)) {
        const text = writes.get(`steps/${name}.js`) || file.text;
        writes.set(`steps/${name}.js`, LICENSE.restamp(text.replace(/^ {2}needs: .*,$/m, `  needs: ${list(got.value)},`)));
        said.updated.push(`${name} (its needs, from the NEEDS table)`);
      }
    }
    for (const [name, needs] of legacy.entries) if (!files[name] && left.some((l) => l.startsWith(`${name}:`))) keepEntries.push([name, needs]);
    const keep = keepEntries.length ? `const NEEDS = {\n${keepEntries.map(([n, v]) => `  ${/^[a-z]\w*$/.test(n) ? n : q(n)}: ${list(v)},`).join('\n')}\n};` : '';
    const lineStart = stepsSrc.lastIndexOf('\n', legacy.start - 1) + 1;
    const lineEnd = stepsSrc.indexOf('\n', legacy.end);
    stepsSrc = stepsSrc.slice(0, lineStart) + (keep ? `${keep}\n` : '') + stepsSrc.slice(lineEnd < 0 ? stepsSrc.length : lineEnd + 1);
  }

  /* Steps the merge base had and the other side took out: its NEEDS table, still the older way, no longer lists them.
     Our file goes when it is the base's: the same needs, and the base's call for a step that has one, or, for a step
     kept in run.js, its block gone from run.js with the merge. */
  const theirsLegacy = base && other ? (() => { const src = fromTheirs('lib/steps.js'); return src ? legacyNeeds(src) : null; })() : null;
  if (theirsLegacy && baseNeeds) {
    const theirsNames = new Set(theirsLegacy.entries.map(([n]) => n));
    for (const name of Object.keys(baseNeeds)) {
      const file = files[name];
      if (theirsNames.has(name) || !file || file.pending) continue;
      const asBase = same(file.needs, baseNeeds[name]) && (file.inline
        ? !sites.some((s) => s.name === name)
        : baseCalls[name] !== undefined && same(norm({ call: callOf(file.text) }), norm({ call: fromSteps(baseCalls[name]) })));
      if (asBase) {
        gone.push(`steps/${name}.js`);
        delete files[name];
        said.dropped.push(`${name} (taken out on the other side since the merge base)`);
      } else left.push(`${name}: taken out on the other side since the merge base, and changed on our side`);
    }
  }

  /* ui-features.json. */
  let featuresLeft = null;
  if (fs.existsSync(featuresFile)) {
    const theirs = JSON.parse(fs.readFileSync(featuresFile, 'utf8'));
    const before = baseFeatures ? Object.fromEntries(JSON.parse(baseFeatures).map((f) => [f.id, f])) : null;
    featuresLeft = [];
    for (const f of theirs) {
      const file = path.join(dir, 'features', `${f.id}.json`);
      const ours = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
      const b = before ? before[f.id] : undefined;
      if (!ours) {
        if (b && same(b, f)) { said.dropped.push(`feature ${f.id} (taken out on our side since the merge base)`); continue; }
        if (b) { featuresLeft.push(f); left.push(`feature ${f.id}: taken out on our side since the merge base, and changed on the other side`); continue; }
        writes.set(`features/${f.id}.json`, `${JSON.stringify(f, null, 2)}\n`);
        said.features++;
        continue;
      }
      const keys = [...new Set([...Object.keys(ours), ...Object.keys(f)])];
      const merged = {};
      let conflict = false;
      for (const k of keys) {
        const got = threeWay(ours[k], f[k], b ? b[k] : undefined);
        if (got.conflict) conflict = true; else if (got.value !== undefined) merged[k] = got.value;
      }
      if (conflict) { featuresLeft.push(f); left.push(`feature ${f.id}: ui-features.json and features/${f.id}.json differ`); continue; }
      if (!same(merged, ours)) { writes.set(`features/${f.id}.json`, `${JSON.stringify(merged, null, 2)}\n`); said.updated.push(`feature ${f.id}`); }
    }
  }
  /* Features the merge base had and the other side took out: its ui-features.json, still the older way, no longer
     lists them. Our file goes when it is the base's. */
  const theirsFeatures = base && other && baseFeatures ? fromTheirs('ui-features.json') : null;
  if (theirsFeatures) {
    const theirsIds = new Set(JSON.parse(theirsFeatures).map((f) => f.id));
    for (const b of JSON.parse(baseFeatures)) {
      const file = path.join(dir, 'features', `${b.id}.json`);
      if (theirsIds.has(b.id) || !fs.existsSync(file)) continue;
      if (same(JSON.parse(fs.readFileSync(file, 'utf8')), b)) {
        gone.push(`features/${b.id}.json`);
        said.dropped.push(`feature ${b.id} (taken out on the other side since the merge base)`);
      } else left.push(`feature ${b.id}: taken out on the other side since the merge base, and changed on our side`);
    }
  }

  /* run.js: the lines moved out, then the step context and the calls of the runner. */
  for (const [a, b] of removes.sort((x, y) => y[0] - x[0])) run = run.slice(0, a) + run.slice(b);
  if (making && said.moved.length) run = addContext(run, context);
  run = placeRunner(run, files, left);

  if (dryRun) log('dry run: nothing written');
  else {
    for (const [rel, text] of writes) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
    for (const rel of gone) fs.rmSync(path.join(dir, rel), { force: true });
    fs.writeFileSync(runFile, run);
    fs.writeFileSync(stepsFile, stepsSrc);
    if (featuresLeft) {
      if (featuresLeft.length) fs.writeFileSync(featuresFile, `${JSON.stringify(featuresLeft, null, 2)}\n`);
      else fs.rmSync(featuresFile);
    }
  }
  log(`moved into steps/: ${said.moved.length}; kept in run.js with a file of their own: ${said.inline.length}; features into features/: ${said.features}`);
  for (const x of said.inline) log(`  kept in run.js: ${x}`);
  if (said.dropped.length) log(`older copies taken out: ${said.dropped.length}`);
  for (const x of said.updated) log(`  updated: ${x}`);
  if (base) log(`compared with the merge base ${base}`);
  for (const x of left) log(`  LEFT  ${x}`);
  return { ...said, left, writes: [...writes.keys()], gone };
}

/* run.js with the step context and the runner made before its first step: each name as itself when it is a const
   declared above that point, else a getter that reads it when a step runs. */
function addContext(run, context) {
  const decls = declarations(run);
  const first = S.sites(run).find((s) => s.kind === 'step');
  const lineStart = run.lastIndexOf('\n', first.start - 1) + 1;
  /* Above the comment of the first step, if it has one. */
  let at = lineStart;
  const { comments } = S.code(run);
  for (const c of comments.filter((x) => x.end <= first.start).reverse()) {
    const cLine = run.lastIndexOf('\n', c.start - 1) + 1;
    if (!/^[ \t]*\n[ \t]*$/.test(run.slice(c.end, at)) || run.slice(cLine, c.start).trim()) break;
    at = cLine;
  }
  const indent = /^[ \t]*/.exec(run.slice(lineStart))[0];
  const open = new Set(first.blocks.map((b) => b.open));
  const plain = (n) => decls.some((d) => d.name === n && (d.kind === 'const' || d.kind === 'function') && d.at < at && (d.scope === -1 || open.has(d.scope)));
  const parts = [...context].map((n) => (plain(n) ? n : `get ${n}() { return ${n}; }`));
  const lines = [];
  let line = `${indent}const stepContext = {`;
  for (const p of parts) {
    if (line.length + p.length + 2 > 118) { lines.push(line); line = `${indent}  `; } else if (!line.endsWith('{')) line += ' ';
    else line += ' ';
    line += `${p},`;
  }
  lines.push(`${line.replace(/,$/, '')} };`);
  const text = [
    `${indent}/* What the steps kept in steps/ are given, each run() taking the names it uses (lib/steps.js runner()). A getter`,
    `${indent}   reads a name set further down, when the step runs. */`,
    ...lines,
    `${indent}const stepFiles = stepFilter.runner({ step, real, picked, context: stepContext });`,
    '',
    '',
  ].join('\n');
  return run.slice(0, at) + text + run.slice(at);
}

/* run.js with stepFiles.before('<name>') above each step it starts whose files' steps would run late, and
   stepFiles.rest() after its last step. */
function placeRunner(run, steps, left) {
  const fileSteps = Object.entries(steps).filter(([, s]) => !s.inline).sort((a, b) => a[1].order - b[1].order);
  if (!fileSteps.length) return run;
  const sites = S.sites(run);
  const { comments } = S.code(run);
  const inserts = [];
  let next = 0;
  let restAt = -1;
  const top = sites.find((s) => s.kind === 'step');
  for (let i = 0; i < sites.length; i++) {
    const s = sites[i];
    if (s.kind === 'rest') { next = fileSteps.length; restAt = i; continue; }
    const order = steps[s.name] && steps[s.name].order;
    if (s.kind === 'before') { while (next < fileSteps.length && fileSteps[next][1].order < order) next++; continue; }
    if (!steps[s.name] || !steps[s.name].inline) continue;
    const late = [];
    while (next < fileSteps.length && fileSteps[next][1].order < order) late.push(fileSteps[next++][0]);
    if (!late.length) continue;
    if (s.blocks.slice(top.blocks.length).some((b) => !['try', 'finally', 'block'].includes(b.kind))) {
      left.push(`${late.join(', ')}: their order puts them before ${s.name}, which run.js starts inside a block that does not always run`);
      continue;
    }
    const lineStart = run.lastIndexOf('\n', s.start - 1) + 1;
    let at = lineStart;
    for (const c of comments.filter((x) => x.end <= s.start).reverse()) {
      const cLine = run.lastIndexOf('\n', c.start - 1) + 1;
      if (!/^[ \t]*\n[ \t]*$/.test(run.slice(c.end, at)) || run.slice(cLine, c.start).trim()) break;
      at = cLine;
    }
    const indent = /^[ \t]*/.exec(run.slice(lineStart))[0];
    inserts.push([at, `${indent}await stepFiles.before('${s.name}');\n`]);
  }
  if (restAt < 0 && top) {
    /* The end of the block run.js's steps are in. */
    const block = top.blocks[top.blocks.length - 1];
    const lineStart = run.lastIndexOf('\n', block.close - 1) + 1;
    const indent = /^[ \t]*/.exec(run.slice(lineStart))[0];
    inserts.push([lineStart, `${indent}  await stepFiles.rest();\n`]);
  }
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) run = run.slice(0, at) + text + run.slice(at);
  return run;
}

/* What of the older way is left in `dir`: one line each, for the checks. */
function olderWay(dir = HERE) {
  const out = [];
  const files = readStepFiles(dir);
  const run = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  for (const s of S.sites(run).filter((x) => x.kind === 'step')) {
    if (!files[s.name]) out.push(`run.js:${s.line} starts ${s.name}, which has no file in steps/`);
    else if (!files[s.name].inline) out.push(`run.js:${s.line} starts ${s.name}, whose file steps/${s.name}.js runs it`);
  }
  const legacy = legacyNeeds(fs.readFileSync(path.join(dir, 'lib', 'steps.js'), 'utf8'));
  if (legacy) out.push(`lib/steps.js has a NEEDS table of ${legacy.entries.length} step(s)`);
  if (fs.existsSync(path.join(dir, 'ui-features.json'))) out.push('ui-features.json is there');
  return out;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--base');
  const base = i >= 0 ? args[i + 1] : '';
  const j = args.indexOf('--theirs');
  const theirs = j >= 0 ? args[j + 1] : '';
  const r = convert(HERE, { base, theirs, dryRun: args.includes('--dry-run') });
  process.exitCode = r.left.length ? 1 : 0;
}

module.exports = { convert, olderWay, legacyNeeds, lineSteps, placeOrders, threeWay, stepFile, callOf, commentOf };
