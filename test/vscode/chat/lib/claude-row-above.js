// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a stretch of an edit's row that begins, after unchanged lines left out, inside a string running over
 * several lines, as the Claude Code panel's new look colours it from the line above it, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-row-above.js).
 *
 * An Edit of total.py, lines 1 and 7, its docstring closing on line 6: the row shows line 1 removed and added, line 2,
 * "3 unchanged lines", line 6 (the docstring's closing quotes) and line 7 removed and added. The closing quotes are in
 * the theme's colour of strings, and on line 7 return is in its colour of control words and sum in that of functions,
 * nothing in the colour of strings. An Edit of page.js, lines 1 and 6, its template closing on line 5: on line 6 the 10
 * and the 12 are in the colour of numbers, nothing in that of strings. Each colour is the theme's, the variable the page
 * sets resolved there; with a light theme picked the same, in that theme's colours.
 */
const path = require('path');
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-row-above] Raise the rate and the limit.';

/* The row for file `name`: its rows in order ({ k: 'ctx' | 'add' | 'del' | 'gap', n, t, code: [{ kind, text, color }] }),
   an unchanged line drawn on both sides once; the colours the page's variables of strings, control words, functions
   and numbers resolve to in it, and the theme. Null when no row for that file shows a change. */
function readRow(name) {
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => {
    const d = t.querySelector('.tool-diff');
    return d && !d.hidden && d.getClientRects().length && (t.querySelector('.tool-head') || t).textContent.includes(name);
  });
  if (!tool) return null;
  const diff = tool.querySelector('.tool-diff');
  const rows = [];
  for (const r of diff.querySelectorAll('.diff-row')) {
    if (r.classList.contains('d-none')) continue;
    const pair = r.closest('.diff-split');
    const right = !!pair && pair.lastElementChild === r && pair.firstElementChild !== r;
    const k = r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx';
    if (right && k === 'ctx') continue;
    const n = r.querySelector('.diff-n');
    const t = r.querySelector('.diff-text');
    const code = t ? [...t.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent, color: getComputedStyle(s).color })) : [];
    rows.push({ k, n: n ? n.textContent.trim() : '', t: t ? t.textContent : r.textContent.trim(), code });
  }
  const probe = (expr) => { const s = document.createElement('span'); s.style.color = expr; diff.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  return { rows, coloured: diff.classList.contains('cc-row'), theme: document.body.dataset.vscodeThemeId || '', light: document.body.classList.contains('vscode-light'),
    ink: { string: probe('var(--cc-code-string)'), control: probe('var(--cc-code-control)'), function: probe('var(--cc-code-function)'), number: probe('var(--cc-code-number)') } };
}

/* Scrolls the log so that the row for file `name` is in the middle. */
function bringIn(name) {
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(name); });
  if (tool) tool.scrollIntoView({ block: 'center' });
  return !!tool;
}

const said = (rows) => rows.map((r) => `${r.k}:${r.n}:${r.t}`);
const lineOf = (row, k, has) => (row ? row.rows.find((r) => r.k === k && r.t.includes(has)) : null);
const piece = (line, kind, text) => (line ? line.code.find((c) => c.kind === kind && c.text === text) : null);

/* What rows `total` and `page` (readRow's) show of the stretch after their count of lines left out, each piece's colour
   against the theme's colour of its kind. */
function judge(total, page) {
  const close = lineOf(total, 'ctx', '"""');
  const added = lineOf(total, 'add', 'return');
  const removed = lineOf(total, 'del', 'return');
  const twelve = lineOf(page, 'add', 'render(page, 12)');
  const ten = lineOf(page, 'del', 'render(page, 10)');
  const quotes = close ? close.code.find((c) => c.kind === 'string' && c.text.includes('"""')) : null;
  return {
    quotes: !!quotes && quotes.color === total.ink.string,
    code: [added, removed].every((l) => !!piece(l, 'control', 'return') && piece(l, 'control', 'return').color === total.ink.control
      && !!piece(l, 'function', 'sum') && piece(l, 'function', 'sum').color === total.ink.function && !l.code.some((c) => c.kind === 'string' || c.color === total.ink.string)),
    numbers: !!piece(twelve, 'number', '12') && piece(twelve, 'number', '12').color === page.ink.number && !!piece(ten, 'number', '10')
      && [twelve, ten].every((l) => !l.code.some((c) => c.kind === 'string' || c.color === page.ink.string)),
    seen: { close, added, removed, twelve, ten, ink: total.ink },
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { TOTAL, PAGE } = C.turnOf('claude-row-above');
  C.putFiles(folder, { [TOTAL.file]: TOTAL.before, [PAGE.file]: PAGE.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in above' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const rowOf = (name) => f.evaluate(readRow, name);
  /* The row for file `name` once it is in view and its line with `has` is coloured, and `more` (given the row) holds. */
  const colouredRow = async (name, has, more = () => true) => {
    await f.evaluate(bringIn, name);
    return until(async () => { const x = await rowOf(name); return x && x.rows.some((r) => r.t.includes(has) && r.code.length) && more(x) ? x : null; }, 20000, 300);
  };
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    for (const tool of ['total.py?', 'page.js?']) {
      const c = await cardWith((x) => x.label === 'Make this edit to' && x.tool === tool);
      if (!check(!!c, `the Edit of ${tool.replace('?', '')} asks with its card`, await f.evaluate(C.readCards))) return;
      await answer(c.request);
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit are raised') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, TOTAL.file) === TOTAL.before.replace(TOTAL.old, TOTAL.new) && C.fileText(folder, PAGE.file) === PAGE.before.replace(PAGE.old, PAGE.new),
      'the two edits were made', { total: C.fileText(folder, TOTAL.file), page: C.fileText(folder, PAGE.file) });

    // RA1. The rows: the second stretch of each begins with the line that closes the string, after a count.
    const pageRow = await colouredRow(path.basename(PAGE.file), 'render(page, 12)') || await rowOf('page.js');
    const total = await colouredRow(path.basename(TOTAL.file), 'return') || await rowOf('total.py');
    check(!!total && total.coloured && JSON.stringify(said(total.rows)) === JSON.stringify(['del:1:RATE = 1', 'add:1:RATE = 2', 'ctx:2:def total(items):', 'gap::3 unchanged lines',
      'ctx:6:    """', 'del:7:    return sum(items) * RATE', 'add:7:    return sum(items) * RATE + 1']),
    "the Edit of total.py shows lines 1 and 2, a count of three, then the docstring's closing line 6 and line 7", total && said(total.rows));
    check(!!pageRow && JSON.stringify(said(pageRow.rows)) === JSON.stringify(['del:1:const LIMIT = 10;', 'add:1:const LIMIT = 12;', 'ctx:2:const page = `', 'gap::2 unchanged lines',
      'ctx:5:`;', 'del:6:render(page, 10);', 'add:6:render(page, 12);']),
    "the Edit of page.js shows lines 1 and 2, a count of two, then the template's closing line 5 and line 6", pageRow && said(pageRow.rows));

    // RA2. The stretch after the count, coloured as the rest of the string and the code after it.
    const j = total && pageRow ? judge(total, pageRow) : null;
    check(!!j && j.quotes, "the docstring's closing quotes are in the theme's colour of strings", j && j.seen.close);
    check(!!j && j.code, "on line 7, return is in the theme's colour of control words and sum in that of functions, nothing in that of strings", j && j.seen);
    check(!!j && j.numbers, "on line 6 of page.js, 12 and 10 are in the theme's colour of numbers, nothing in that of strings", j && j.seen);
    await f.evaluate(bringIn, 'total.py');
    await shot('row-above-01-dark', { features: ['claude-row-above'], part: C.EDITOR,
      expect: 'In the conversation, two Edit rows, open. Edit total.py: line 1 "RATE = 1" removed and "RATE = 2" added, line 2 "def total(items):" with def blue, a thin row "3 unchanged lines", line 6 holding only """ in the orange-brown of strings, then line 7 "return sum(items) * RATE" removed and "return sum(items) * RATE + 1" added, return purple and sum pale yellow on both. Edit page.js: lines 1 and 2, "2 unchanged lines", line 5 `; and line 6 "render(page, 10);" and "render(page, 12);" with 10 and 12 light green. Not: line 7 or line 6 of page.js all in the orange-brown of strings.' });

    // RA3. A light theme: the same, in its colours.
    const light = await call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
      .find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || ""));
      return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const turned = (x) => x.theme === light && x.light && x.ink.string !== total.ink.string;
      const lp = await colouredRow(path.basename(PAGE.file), 'render(page, 12)', turned);
      const lt = await colouredRow(path.basename(TOTAL.file), 'return', turned);
      const jl = lt && lp ? judge(lt, lp) : null;
      check(!!jl && jl.quotes && jl.code && jl.numbers, `with the light theme ${light} the closing quotes in its colour of strings, return, sum and the numbers in theirs`, jl ? jl.seen : { lt, lp });
      check(!!lt && lt.ink.control !== total.ink.control, 'its colour of control words is not the dark theme\'s', lt && { light: lt.ink, dark: total.ink });
      await f.evaluate(bringIn, 'total.py');
      await shot('row-above-02-light', { features: ['claude-row-above'], part: C.EDITOR,
        expect: 'The window in a light theme. The Edit row of total.py: line 6 """ in dark red, line 7 with return magenta and sum brown; the Edit row of page.js below it with 10 and 12 dark green. Not: line 7 or line 6 of page.js all in dark red.' });
      await setTheme(themeWas);
      changedTheme = false;
      const back = await until(async () => { const x = await rowOf('total.py'); return x && x.ink.string === total.ink.string ? x : null; }, 20000, 300);
      check(!!back, 'with the first theme back the row has its colours again', back || await rowOf('total.py'));
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
