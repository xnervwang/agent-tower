// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The kinds the names and marks of a change's code and of a reply's code block are coloured in, as the Claude Code
 * panel's new look tells them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-code-kinds.js; chat/media/claude-code-kinds.js):
 *
 *   a variable          RATE, LIMIT, items, page, x, and module, console and document of a script
 *   a property          exports, size and title after a dot
 *   a function          map, total, log
 *   an operator         = and *
 *   a declaration       a script's arrow =>
 *   a number            an unchanged 2.5, 2 or 3; a changed number is drawn in the strong ink of a changed character
 *
 * The cards of an Edit of a Python file and of a JavaScript file are read before they are answered, the two calls' rows
 * once their results are in, and the reply's code block, in Dark Modern and again in Light Modern. Each piece's colour
 * is compared with the theme's colour of its kind, the variable the page sets resolved in the same line; a changed
 * character's with the strong ink. The theme and the tabs are put back.
 */
const path = require('path');
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-code-kinds] Raise the rate and the limit.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* The kinds whose colours a line is read against, and the strong ink of a changed character. */
const KINDS = ['variable', 'property', 'function', 'operator', 'declaration', 'number', 'self'];

/* The pieces of the line of `place` ('card', 'row' or 'block') that holds `has`, a row's of kind `k` ('add', 'del' or
   'ctx') and of the row for file `file`: [{ text, kind, mark, color }] for each run of text but spaces, `kind` its
   cc-code- kind ('' for none), `mark` whether it is a changed character; with the colours `kinds` resolve to in that
   line (`inks`, `strong` for the strong ink) and the theme. Null when no such line shows. */
function readLine({ place, file, k, has, kinds }) {
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  let text = null;
  if (place === 'block') {
    text = [...document.querySelectorAll('#log .md pre code')].filter(shown).find((c) => c.textContent.includes(has)) || null;
  } else {
    const box = place === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) .perm-diff')].find(shown)
      : [...document.querySelectorAll('#log .tool')].map((t) => (((t.querySelector('.tool-head') || t).textContent.includes(file)) ? t.querySelector('.tool-diff') : null)).find(shown);
    const rows = box ? [...box.querySelectorAll('.diff-row')].filter((r) => !r.classList.contains('d-none')) : [];
    const kindOf = (r) => (r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx');
    const row = rows.find((r) => kindOf(r) === k && r.querySelector('.diff-text') && r.querySelector('.diff-text').textContent.includes(has));
    text = row ? row.querySelector('.diff-text') : null;
  }
  if (!text) return null;
  const all = place === 'block' ? text.textContent.split('\n').find((l) => l.includes(has)) : text.textContent;
  const pieces = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 1) { walk(c); continue; }
      if (c.nodeType !== 3) continue;
      const p = c.parentElement;
      const kindEl = p.closest('[class^="cc-code-"]');
      for (const m of c.textContent.matchAll(/\S+/g)) {
        pieces.push({ text: m[0], kind: kindEl && text.contains(kindEl) ? kindEl.className.replace(/^cc-code-/, '') : '', mark: !!p.closest('.cc-word'), color: getComputedStyle(p).color });
      }
    }
  };
  walk(text);
  const probe = (expr) => { const s = document.createElement('span'); s.style.color = expr; text.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const inks = Object.fromEntries(kinds.map((x) => [x, probe(`var(--cc-code-${x})`)]));
  return { line: all, pieces, inks, strong: probe('var(--at-ink-strong)'), theme: document.body.dataset.vscodeThemeId || '', light: document.body.classList.contains('vscode-light') };
}

/* Scrolls the log so that the row for file `name`, or the reply's code block when `name` is '', is in the middle. */
function bringIn(name) {
  const el = name
    ? [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(name); })
    : [...document.querySelectorAll('#log .md pre code')].pop();
  if (el) el.scrollIntoView({ block: 'center' });
  return !!el;
}

/* What line `got` (readLine's) lacks of `want`: [text, kind] pairs, each a piece of that text and kind in that kind's
   colour, 'mark' for a changed character in the strong ink and not in the colour of numbers; [] when it has them all. */
function lacks(got, want) {
  if (!got) return want.map(([t, k]) => `${t}:${k} (no line)`);
  return want.filter(([t, k]) => {
    if (k === 'mark') return !got.pieces.some((p) => p.text.includes(t) && p.mark && p.color === got.strong && p.color !== got.inks.number);
    return !got.pieces.some((p) => p.text === t && p.kind === k && p.color === got.inks[k]);
  }).map(([t, k]) => `${t}:${k}`);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { PY, JS } = C.turnOf('claude-code-kinds');
  C.putFiles(folder, { [PY.file]: PY.before, [JS.file]: JS.before });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    name === undefined ? null : name);
  const conv = await C.open(t, { channel: 'Stand-in kinds' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  /* Line `q` once it shows with a piece of code coloured, the page drawn in a light theme when `light` is true and in
     a dark one when it is false. */
  const lineOf = async (q, light) => {
    if (q.place !== 'card') await f.evaluate(bringIn, q.place === 'block' ? '' : q.file);
    const read = () => f.evaluate(readLine, { ...q, kinds: KINDS });
    return (await until(async () => { const x = await read(); return x && x.pieces.some((p) => p.kind) && x.light === light ? x : null; }, 20000, 300)) || read();
  };
  const py = path.basename(PY.file);
  const js = path.basename(JS.file);
  /* The lines read on the rows and in the block, with what each must have. */
  /* A row shows the first three lines of its change: line 1 removed and added, and line 2. */
  const ROWS = [
    [{ place: 'row', file: py, k: 'add', has: 'RATE = 4' }, [['RATE', 'variable'], ['=', 'operator'], ['4', 'mark']]],
    [{ place: 'row', file: py, k: 'ctx', has: 'LIMIT = 2.5' }, [['LIMIT', 'variable'], ['=', 'operator'], ['2.5', 'number']]],
    [{ place: 'row', file: js, k: 'add', has: 'LIMIT = 12' }, [['const', 'declaration'], ['LIMIT', 'variable'], ['=', 'operator'], ['12', 'mark']]],
    [{ place: 'row', file: js, k: 'ctx', has: 'let page' }, [['page', 'variable'], ['items', 'variable'], ['x', 'variable'], ['=', 'operator'], ['*', 'operator'], ['=>', 'declaration'], ['2', 'number']]],
    [{ place: 'block', has: 'module.exports' }, [['module', 'variable'], ['exports', 'property'], ['=', 'operator'], ['total', 'variable'], ['LIMIT', 'variable']]],
    [{ place: 'block', has: 'console.log' }, [['console', 'variable'], ['log', 'function'], ['this', 'self'], ['size', 'property'], ['document', 'variable'], ['title', 'property']]],
  ];
  /* Checks every line of ROWS in the theme named `label`, a light one when `light` is true; resolves to the lines read. */
  const judgeRows = async (label, light) => {
    const out = [];
    for (const [q, want] of ROWS) {
      const got = await lineOf(q, light);
      const miss = lacks(got, want);
      check(miss.length === 0, `${label}: on ${q.place === 'block' ? "the reply's code block" : `the row of ${q.file}`}, "${got ? got.line.trim() : q.has}" colours ${want.map(([x, k]) => `${x} as ${k === 'mark' ? 'a changed character' : k}`).join(', ')}`,
        { miss, got });
      out.push(got);
    }
    return out;
  };
  let changedTheme = false;
  try {
    changedTheme = true;
    await theme(DARK);
    await C.send(f, MESSAGE);

    // CK1. The cards, read before they are answered.
    const pyCard = await cardWith((x) => x.label === 'Make this edit to' && x.tool === `${py}?`);
    if (!check(!!pyCard, `the Edit of ${py} asks with its card`, await f.evaluate(C.readCards))) return;
    for (const [k, digit] of [['del', '1'], ['add', '4']]) {
      const got = await lineOf({ place: 'card', k, has: 'RATE' }, false);
      const miss = lacks(got, [['RATE', 'variable'], ['=', 'operator'], [digit, 'mark']]);
      check(miss.length === 0, `Dark Modern: on the card of ${py}, the ${k === 'del' ? 'removed' : 'added'} line "RATE = ${digit}" colours RATE as a variable and = as an operator, and draws ${digit} in the strong ink of a changed character`, { miss, got });
    }
    const def = await lineOf({ place: 'card', k: 'del', has: 'def total(' }, false);
    const defMiss = lacks(def, [['def', 'declaration'], ['total', 'function'], ['items', 'variable'], ['scale', 'variable'], ['=', 'operator'], ['3', 'mark']]);
    check(defMiss.length === 0, `Dark Modern: on the card of ${py}, the removed line "def total(items, scale=3):" colours its parameters items and scale as variables and = as an operator`,
      { miss: defMiss, got: def });
    await answer(pyCard.request);
    const jsCard = await cardWith((x) => x.label === 'Make this edit to' && x.tool === `${js}?`);
    if (!check(!!jsCard, `the Edit of ${js} asks with its card`, await f.evaluate(C.readCards))) return;
    const ctx = await lineOf({ place: 'card', k: 'ctx', has: 'let page' }, false);
    const cardWant = [['let', 'declaration'], ['page', 'variable'], ['items', 'variable'], ['map', 'function'], ['x', 'variable'], ['=', 'operator'], ['=>', 'declaration'], ['*', 'operator'], ['2', 'number']];
    const cardMiss = lacks(ctx, cardWant);
    check(cardMiss.length === 0, `Dark Modern: on the card of ${js}, the unchanged line "let page = items.map((x) => x * 2);" colours page, items and x as variables, = and * as operators, => as a declaration and 2 as a number`,
      { miss: cardMiss, got: ctx });
    const limit = await lineOf({ place: 'card', k: 'add', has: 'LIMIT' }, false);
    const limitMiss = lacks(limit, [['LIMIT', 'variable'], ['=', 'operator'], ['12', 'mark']]);
    check(limitMiss.length === 0, `Dark Modern: on the card of ${js}, the added line colours LIMIT as a variable and = as an operator, and draws 12 in the strong ink of a changed character`, { miss: limitMiss, got: limit });
    await shot('code-kinds-01-card-dark', { features: ['claude-code-kinds'], part: C.EDITOR,
      expect: 'The card "Make this edit to sample.js?" in Dark Modern: "const LIMIT = 10;" on red and "const LIMIT = 12;" on green, then the unchanged "let page = items.map((x) => x * 2);". On it page, items and x are light blue, map pale yellow, let and the arrow => blue, = and * light grey, 2 pale green; on the red and green lines LIMIT is light blue and 10 and 12 are white on their stronger fill. Not: page, items, x or the arrow in the plain grey of the text around them.' });
    await answer(jsCard.request);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit are raised') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, PY.file) === PY.before.replace(PY.old, PY.new) && C.fileText(folder, JS.file) === JS.before.replace(JS.old, JS.new), 'the two edits were made',
      { py: C.fileText(folder, PY.file), js: C.fileText(folder, JS.file) });

    // CK2. The rows and the code block in Dark Modern.
    const dark = await judgeRows('Dark Modern', false);
    await f.evaluate(bringIn, py);
    await shot('code-kinds-02-rows-dark', { features: ['claude-code-kinds'], part: C.EDITOR,
      expect: 'In Dark Modern the rows "Edit sample.py" and "Edit sample.js", open. On sample.py: "RATE = 1" on red and "RATE = 4" on green, RATE light blue, = light grey, the digits 1 and 4 white on a stronger fill; then "LIMIT = 2.5" with LIMIT light blue and 2.5 pale green; then "def total(items, scale=3):" on red and its "scale=5" on green, items and scale light blue, total pale yellow, def blue. On sample.js, three lines: "const LIMIT = 10;" and "const LIMIT = 12;", const blue and LIMIT light blue; then "let page = items.map((x) => x * 2);" with page, items and x light blue, map pale yellow, the arrow => blue, = and * light grey, 2 pale green. Below, the reply with its code block, module, total, LIMIT, console and document light blue, exports, size and title light blue too, this blue. Not: a name in the plain grey of the text around it.' });

    // CK3. Light Modern: the same kinds, in its colours.
    await theme(LIGHT);
    const light = await judgeRows('Light Modern', true);
    const pairs = dark.map((d, i) => [d, light[i]]).filter(([d, l]) => d && l);
    check(pairs.length === ROWS.length && pairs.every(([d, l]) => l.light && l.inks.variable !== d.inks.variable && l.inks.operator !== d.inks.operator),
      "Light Modern's colours of variables and operators are not Dark Modern's", pairs.map(([d, l]) => ({ dark: d.inks, light: l.inks })));
    await f.evaluate(bringIn, js);
    await shot('code-kinds-03-rows-light', { features: ['claude-code-kinds'], part: C.EDITOR,
      expect: 'The window in Light Modern. The rows of sample.py and sample.js: RATE, LIMIT, items, scale, page and x dark blue, = and * black, the arrow => and const blue, map brown, 2.5 and 2 dark green, the changed digits dark on their fill. Below, the reply with its code block "module.exports = { total, LIMIT };" and "console.log(this.size, document.title);", module, console and document dark blue like the other names, this blue, log brown. Not: a name in the grey of the text around it.' });
  } finally {
    if (changedTheme) await theme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readLine, lacks };
