// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a stretch of Claude Code's request card for an Edit that begins, after unchanged lines left out,
 * inside a string running over several lines, as the Claude Code panel's new look colours its card the way it colours a
 * call's row: each stretch between the card's counts of lines left out by itself, from the line above it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-row-above.js).
 *
 * The card of an Edit of total.py, lines 1 and 7, its docstring closing on line 6, shows line 1 removed and added,
 * line 2, "3 unchanged lines", line 6 (the docstring's closing quotes) and line 7 removed and added. The closing quotes
 * are in the theme's colour of strings, and on line 7 return is in its colour of control words and sum in that of
 * functions, nothing in the colour of strings. The card of an Edit of page.js, lines 1 and 6, its template closing on
 * line 5: on line 6 render is in the colour of functions and the 10 and the 12 in that of numbers, nothing in that of
 * strings. Each colour is the theme's, the variable the page sets resolved on the card; in a dark and in a light theme.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-row-above] Raise the rate and the limit.';

/* How the open request `request` draws its change: each row's kind ('ctx' | 'add' | 'del' | 'gap'), text and coloured
   pieces ({ kind, text, color }); whether it is drawn as not applied; the colours the page's variables of strings,
   control words, functions and numbers resolve to on it, and the theme. Null while the card shows no change. */
function readCard(request) {
  const yes = document.querySelector(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const card = yes && yes.closest('.permission');
  const diff = card && card.querySelector('.perm-diff');
  if (!diff || diff.hidden) return null;
  const rows = [...diff.querySelectorAll('.diff-row')].map((r) => {
    const text = r.querySelector('.diff-text');
    const k = r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx';
    return { k, t: text ? text.textContent : r.textContent.trim(),
      code: text ? [...text.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent, color: getComputedStyle(s).color })) : [] };
  });
  const probe = (expr) => { const s = document.createElement('span'); s.style.color = expr; diff.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  return { rows, plain: diff.classList.contains('not-applied'), theme: document.body.dataset.vscodeThemeId || '', light: document.body.classList.contains('vscode-light'),
    ink: { string: probe('var(--cc-code-string)'), control: probe('var(--cc-code-control)'), function: probe('var(--cc-code-function)'), number: probe('var(--cc-code-number)') } };
}

const said = (card) => card.rows.map((r) => `${r.k}:${r.t}`);
const lineOf = (card, k, has) => (card ? card.rows.find((r) => r.k === k && r.t.includes(has)) : null);
const piece = (line, kind, text) => (line ? line.code.find((c) => c.kind === kind && c.text === text) : null);
const inkOf = (line, kind, text, ink) => !!piece(line, kind, text) && piece(line, kind, text).color === ink;
const noString = (line, ink) => !!line && !line.code.some((c) => c.kind === 'string' || c.color === ink);

/* The total.py card (readCard's): its closing quotes and the code after them against the theme's colours. */
function judgeTotal(card) {
  const close = lineOf(card, 'ctx', '"""');
  const quotes = close ? close.code.find((c) => c.kind === 'string' && c.text.includes('"""')) : null;
  const lines = [lineOf(card, 'add', 'return'), lineOf(card, 'del', 'return')];
  return {
    quotes: !!quotes && quotes.color === card.ink.string,
    code: lines.every((l) => inkOf(l, 'control', 'return', card.ink.control) && inkOf(l, 'function', 'sum', card.ink.function) && noString(l, card.ink.string)),
    seen: { close, lines, ink: card.ink },
  };
}
/* The page.js card: the code after the template's closing backquote. */
function judgePage(card) {
  const lines = [[lineOf(card, 'add', 'render(page, 12)'), '12'], [lineOf(card, 'del', 'render(page, 10)'), '10']];
  return {
    code: lines.every(([l, n]) => inkOf(l, 'number', n, card.ink.number) && inkOf(l, 'function', 'render', card.ink.function) && noString(l, card.ink.string)),
    seen: { lines: lines.map(([l]) => l), ink: card.ink },
  };
}

const TOTAL_ROWS = ['del:RATE = 1', 'add:RATE = 2', 'ctx:def total(items):', 'gap:3 unchanged lines', 'ctx:    """', 'del:    return sum(items) * RATE', 'add:    return sum(items) * RATE + 1'];
const PAGE_ROWS = ['del:const LIMIT = 10;', 'add:const LIMIT = 12;', 'ctx:const page = `', 'gap:2 unchanged lines', 'ctx:`;', 'del:render(page, 10);', 'add:render(page, 12);'];

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { TOTAL, PAGE } = C.turnOf('claude-row-above');
  C.putFiles(folder, { [TOTAL.file]: TOTAL.before, [PAGE.file]: PAGE.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in card above' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  /* The card of `request` once its line with `has` is coloured and `more` (given the card) holds. */
  const colouredCard = (request, has, more = () => true) => until(async () => {
    const x = await f.evaluate(readCard, request);
    return x && x.rows.some((r) => r.t.includes(has) && r.code.length) && more(x) ? x : null;
  }, 20000, 300);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // CA1. The total.py card in the first theme: the stretch after its count coloured from the line above it.
    const tc = await cardWith((x) => x.label === 'Make this edit to' && x.tool === 'total.py?');
    if (!check(!!tc, 'the Edit of total.py asks with its card', await f.evaluate(C.readCards))) return;
    const total = await colouredCard(tc.request, 'return') || await f.evaluate(readCard, tc.request);
    check(!!total && !total.plain && JSON.stringify(said(total)) === JSON.stringify(TOTAL_ROWS),
      "the card of total.py shows lines 1 and 2, a count of three, then the docstring's closing line 6 and line 7", total && said(total));
    const j1 = total ? judgeTotal(total) : null;
    check(!!j1 && j1.quotes, "on the card the docstring's closing quotes are in the theme's colour of strings", j1 && j1.seen.close);
    check(!!j1 && j1.code, "on the card's line 7, return is in the theme's colour of control words and sum in that of functions, nothing in that of strings", j1 && j1.seen);
    await shot('card-above-01-dark', { features: ['claude-card-above'],
      expect: 'Over the message box the card "Make this edit to total.py?". Its box: "− RATE = 1" on red and "RATE = 2" on green, "def total(items):" with def blue, a thin row "3 unchanged lines", a line holding only """ in the orange-brown of strings, then "− return sum(items) * RATE" on red and "return sum(items) * RATE + 1" on green, return purple and sum pale yellow on both. Not: the two return lines all in the orange-brown of strings.' });

    // CA2. A light theme: the total.py card in its colours, then the page.js card.
    const light = await call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
      .find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || ""));
      return x ? (x.id || x.label) : null;`);
    let pageDone = false;
    if (check(!!light, 'VS Code has its light theme to pick', light) && total) {
      changedTheme = true;
      await setTheme(light);
      const turned = (x) => x.theme === light && x.light && x.ink.string !== total.ink.string;
      const lt = await colouredCard(tc.request, 'return', turned);
      const jl = lt ? judgeTotal(lt) : null;
      check(!!jl && jl.quotes && jl.code, `with the light theme ${light} the card's closing quotes in its colour of strings, return and sum in theirs, nothing after them a string`, jl ? jl.seen : lt);
      check(!!lt && lt.ink.control !== total.ink.control, "its colour of control words is not the dark theme's", lt && { light: lt.ink, dark: total.ink });
      await shot('card-above-02-light', { features: ['claude-card-above'],
        expect: 'The window in a light theme. The card "Make this edit to total.py?": the line """ in dark red, after it the two return lines with return magenta and sum brown. Not: the two return lines all in dark red.' });
      await answer(tc.request);
      const pc = await cardWith((x) => x.label === 'Make this edit to' && x.tool === 'page.js?');
      if (check(!!pc, 'the Edit of page.js asks with its card', await f.evaluate(C.readCards))) {
        const lp = await colouredCard(pc.request, 'render(page, 12)', (x) => x.light);
        check(!!lp && JSON.stringify(said(lp)) === JSON.stringify(PAGE_ROWS),
          "the card of page.js shows lines 1 and 2, a count of two, then the template's closing line 5 and line 6", lp && said(lp));
        const jp = lp ? judgePage(lp) : null;
        check(!!jp && jp.code, "in the light theme, on the card's line 6 render is in the colour of functions and 12 and 10 in that of numbers, nothing in that of strings", jp ? jp.seen : lp);
        await setTheme(themeWas);
        changedTheme = false;
        const dp = await colouredCard(pc.request, 'render(page, 12)', (x) => !x.light && x.ink.string === total.ink.string);
        const jd = dp ? judgePage(dp) : null;
        check(!!jd && jd.code, "with the first theme back, the page.js card's line 6 in its colours: render a function, 12 and 10 numbers, nothing a string", jd ? jd.seen : dp);
        await shot('card-above-03-dark-page', { features: ['claude-card-above'],
          expect: 'The window in its dark theme again. The card "Make this edit to page.js?": "const LIMIT = 10;" and "const LIMIT = 12;", "const page = `", a thin row "2 unchanged lines", a line "`;" with the backquote orange-brown, then "render(page, 10);" on red and "render(page, 12);" on green, render pale yellow and the 10 and the 12 each on a stronger red or green patch. Not: the two render lines all in the orange-brown of strings.' });
        await answer(pc.request);
        pageDone = true;
      }
    }
    if (!pageDone) {
      for (const tool of ['total.py?', 'page.js?']) {
        const c = (await f.evaluate(C.readCards)).cards.find((x) => x.tool === tool);
        if (c) await answer(c.request);
      }
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit are raised') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, TOTAL.file) === TOTAL.before.replace(TOTAL.old, TOTAL.new) && C.fileText(folder, PAGE.file) === PAGE.before.replace(PAGE.old, PAGE.new),
      'Yes on the two cards made the two edits', { total: C.fileText(folder, TOTAL.file), page: C.fileText(folder, PAGE.file) });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readCard };
