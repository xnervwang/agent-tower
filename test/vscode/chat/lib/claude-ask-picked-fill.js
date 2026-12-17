// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fill of the answers on Claude Code's question card, as the Claude Code panel's new look draws them (media/chat.css,
 * media/chat.js pageQuestions), for test/vscode/chat/run.js on the stand-in claude program (the turn of helper/stand-in-
 * turns/claude-ask-count.js, two questions headed Drink and Color):
 *   picked             a picked answer away from the pointer has no fill, in every theme
 *   under the pointer  the answer under the pointer, picked or not, on the panel's hover fill: 14% of its text colour
 *                      in Dark Modern, 11% in Light Modern, none in Default High Contrast
 *   just picked        an answer of the first question just picked is on the same fill until the card goes on to the
 *                      second; one of the second, the last, is not filled
 * A pick is a click on the answer from the page, read in the same task, before the card can go on; the pointer is away
 * from the card then. Colours are compared with the panel's formulas worked out from the theme's colours in the page, a
 * channel off by one at most. Each click on a header is followed by waiting for its question to show, a move of the
 * pointer by waiting for its fill; the theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const { pointerAway } = require('./pointer-away');

const [DRINK, COLOR] = ASK.questions;
/* [theme, the class the page's body has in it, the formulas of the panel's hover fill]. */
const THEMES = Object.freeze({
  dark: ['Default Dark Modern', 'vscode-dark', { P: EXPECT.dark.P, fill: 'color-mix(in srgb, $P 14%, transparent)' }],
  light: ['Default Light Modern', 'vscode-light', { P: EXPECT.light.P, fill: 'color-mix(in srgb, $P 11%, transparent)' }],
  hc: ['Default High Contrast', 'vscode-high-contrast', { P: 'var(--vscode-foreground)', fill: 'transparent' }],
});
const NONE = [0, 0, 0, 0];

/* In the page: the open question card's question shown, and each of its answers' name, whether it is picked, under the
   pointer or marked as just picked, and its fill. With `pick`, first a click on the answer named so, the answers then
   read at once. */
function readFill(pick) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const rows = box ? [...box.querySelectorAll('.q-option')] : [];
  const name = (r) => (r.querySelector('input:not(.q-other) + span') || r.querySelector('.q-other-name') || {}).textContent || '';
  if (pick) {
    const row = rows.find((r) => name(r) === pick);
    if (!row) return null;
    row.click();
  }
  return {
    question: box ? (box.querySelector('legend') || {}).textContent || '' : '',
    marked: [...card.querySelectorAll('.q-confirming')].map(name),
    rows: rows.map((r) => ({ name: name(r), picked: !!(r.querySelector('input:not(.q-other)') || {}).checked, hover: r.matches(':hover'), fill: rgba(getComputedStyle(r).backgroundColor) })),
  };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A colour with nothing showing: an alpha of 0, whatever its channels. */
const clear = (a) => !!a && a[3] === 0;
const fillOf = (r, name) => { const x = r && r.rows.find((y) => y.name === name); return x ? x.fill : null; };
/* Whether no answer of `r` but `except` is filled. */
const restClear = (r, except) => !!r && r.rows.every((x) => x.name === except || clear(x.fill));

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-picked-fill');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* Puts theme `th` on; the panel's hover fill there once the page has it. */
    let fillWas = null;
    const inTheme = async ([id, kind, formulas]) => {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k) && (k !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind))) return null;
        const w = await c.f.evaluate(inks, formulas);
        return w.fill && (fillWas === null || !same(w.fill, fillWas)) ? w : null;
      }, 15000, 200);
      check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className));
      fillWas = want && want.fill;
      await pointerAway(page, c.f, until);
      return want || {};
    };
    const now = (pick) => c.f.evaluate(readFill, pick || '');
    const shows = (question) => until(async () => { const r = await now(); return r && r.question === question ? r : null; }, 15000, 100);
    const header = async (name, question) => {
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-tab', { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return shows(question);
    };
    /* The pointer over answer `name`, then away onto the question's words over the answers (a move out of the page
       leaves the answer under the pointer as far as the page knows); the answers read once its fill is `fill`, and
       once it has none. */
    const hover = async (name, fill) => {
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: name }).first().hover();
      const over = await until(async () => { const r = await now(); const x = r && r.rows.find((y) => y.name === name); return x && x.hover && same(x.fill, fill) ? r : null; }, 15000, 100);
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) legend').first().hover();
      const away = await until(async () => { const r = await now(); const x = r && r.rows.find((y) => y.name === name); return x && !x.hover && clear(x.fill) ? r : null; }, 15000, 100);
      return { over: over || await now(), away: away || await now(), ok: !!over && !!away };
    };

    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await shows(DRINK.question);
    if (!check(!!first, 'the turn asks two questions, the card on the first', first || await now())) return;
    check(restClear(first, null), 'Dark Modern: nothing picked and the pointer away, no answer is filled', first);

    // P1. Dark Modern: the answer just picked on the hover fill until the card goes on; picked, no fill.
    const coffee = await now('Coffee');
    check(!!coffee && coffee.question === DRINK.question && same(fillOf(coffee, 'Coffee'), want.fill) && restClear(coffee, 'Coffee') && coffee.marked.join() === 'Coffee',
      `Dark Modern: Coffee just picked, before the card goes on, is on the panel's hover fill, 14% of the text colour; Tea and Other are not filled`, { r: coffee, want: want.fill });
    const on = await shows(COLOR.question);
    check(!!on && restClear(on, null) && on.marked.length === 0, 'the card goes on to the second question by itself, the mark gone and no answer filled', on || await now());
    const back = await header(DRINK.header, DRINK.question);
    check(!!back && back.rows.some((x) => x.name === 'Coffee' && x.picked) && restClear(back, null), `back on "${DRINK.question}" with the pointer away, Coffee is picked and not filled, nor is any other answer`, back);
    await shot('claude-ask-picked-fill-01-dark', { features: ['claude-ask-picked-fill'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box on its first question "Which drink?" with the headers "Drink" (underlined) and "Color". "2 Coffee" is picked, its round button filled, and its row is on the same dark ground as the card around it, like "1 Tea" and "3 Other". Not: a grey band behind the Coffee row or any other answer.' });
    const over = await hover('Coffee', want.fill);
    check(over.ok && restClear(over.over, 'Coffee') && restClear(over.away, null), 'the pointer over the picked Coffee puts it on the hover fill, and away takes the fill off it again', { over: over.over, away: over.away, want: want.fill });
    const tea = await hover('Tea', want.fill);
    check(tea.ok && restClear(tea.over, 'Tea'), 'the pointer over Tea, not picked, puts it on the same fill', tea.over);

    // P2. The last question: a pick there does not go on, and is not filled.
    await header(COLOR.header, COLOR.question);
    const blue = await now('Blue');
    check(!!blue && blue.question === COLOR.question && blue.rows.some((x) => x.name === 'Blue' && x.picked) && restClear(blue, null) && blue.marked.length === 0,
      'Blue just picked on the last question is not filled: the card does not go on from it', blue);

    // P3. Light Modern.
    want = await inTheme(THEMES.light);
    const lightBack = await header(DRINK.header, DRINK.question);
    check(!!lightBack && lightBack.rows.some((x) => x.name === 'Coffee' && x.picked) && restClear(lightBack, null), 'Light Modern: Coffee picked, the pointer away, no answer filled', lightBack);
    await shot('claude-ask-picked-fill-02-light', { features: ['claude-ask-picked-fill'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, on "Which drink?": "2 Coffee" picked, its round button filled, its row as white as the rows of "1 Tea" and "3 Other". Not: a light grey band behind the Coffee row or any other answer.' });
    const lightTea = await now('Tea');
    check(!!lightTea && same(fillOf(lightTea, 'Tea'), want.fill) && restClear(lightTea, 'Tea') && lightTea.marked.join() === 'Tea',
      'Light Modern: Tea just picked is on the hover fill, 11% of the text colour, until the card goes on', { r: lightTea, want: want.fill });
    const lightOn = await shows(COLOR.question);
    check(!!lightOn && restClear(lightOn, null) && lightOn.marked.length === 0, 'and the card goes on, no answer filled', lightOn || await now());
    await header(DRINK.header, DRINK.question);
    const lightOver = await hover('Tea', want.fill);
    check(lightOver.ok && restClear(lightOver.away, null), 'the pointer over the picked Tea puts it on the hover fill, and away takes it off', { over: lightOver.over, away: lightOver.away, want: want.fill });

    // P4. Default High Contrast: the panel's hover fill there is none.
    want = await inTheme(THEMES.hc);
    const hc = await shows(DRINK.question);
    check(!!hc && hc.rows.some((x) => x.name === 'Tea' && x.picked) && restClear(hc, null), 'Default High Contrast: Tea picked, no answer filled', hc);
    const hcCoffee = await now('Coffee');
    check(!!hcCoffee && clear(fillOf(hcCoffee, 'Coffee')) && restClear(hcCoffee, null) && hcCoffee.marked.join() === 'Coffee' && clear(want.fill),
      'Coffee just picked is marked as the others are, and not filled: the panel fills nothing there in a high contrast theme', { r: hcCoffee, want: want.fill });
    const hcOn = await shows(COLOR.question);
    check(!!hcOn && hcOn.marked.length === 0, 'the card goes on', hcOn || await now());
    const hcBack = await header(DRINK.header, DRINK.question);
    check(!!hcBack && hcBack.rows.some((x) => x.name === 'Coffee' && x.picked) && restClear(hcBack, null), 'back on the first question, Coffee picked and not filled', hcBack);
    await shot('claude-ask-picked-fill-03-hc', { features: ['claude-ask-picked-fill'], part: EDITOR,
      expect: 'The card in Default High Contrast on a black page, on "Which drink?": "2 Coffee" picked, its round button filled white with a black dot, every answer row on the same black as the card. Not: a grey or coloured band behind the Coffee row or any other answer.' });

    want = await inTheme(THEMES.dark);
    await c.f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the fill of the question card\'s answers');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFill };
