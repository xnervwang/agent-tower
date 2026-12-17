// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the focus goes when Next question or Left and Right change the question shown on Claude Code's question card,
 * as on the Claude Code panel (media/chat.js pageQuestions), for test/vscode/chat/run.js on the stand-in claude program
 * (the turn of helper/stand-in-turns/claude-ask-count.js, two questions headed Drink and Color):
 *   Next question   a click on it shows the unanswered question with the focus on its first answer, ringed 1px of the
 *                   panel's quiet ink inside its edge in Dark Modern and Light Modern, 2px of the focus colour in
 *                   Default High Contrast; no other answer ringed, no header focused
 *   Left, Right     each shows the question beside with the focus on its picked answer, else on its first, ringed 1px
 *                   in the page's accent as the keys put it; the keys go on working from there; Right on the last
 *                   question leaves the focus where it is
 * Colours are compared with the panel's formulas worked out from the theme's colours in the page, a channel off by one
 * at most; lengths within half a pixel. Each click and key is followed by waiting for its question to show; the theme
 * is put back as it was.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { readFocus } = require('./claude-ask-tab-focus');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const { pointerAway } = require('./pointer-away');

const [DRINK, COLOR] = ASK.questions;
/* [name, theme, the class the page's body has in it, the formulas of the ring's colours]. */
const THEMES = Object.freeze({
  dark: ['dark', 'Default Dark Modern', 'vscode-dark', EXPECT.dark],
  light: ['light', 'Default Light Modern', 'vscode-light', EXPECT.light],
  hc: ['hc', 'Default High Contrast', 'vscode-high-contrast', { quiet: 'var(--vscode-focusBorder)', accent: 'var(--vscode-focusBorder)' }],
});
const CARD = '.question.cc-ask.docked:not(.settled)';

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const SP = require('./screen-px');
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-turn-focus');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* Puts theme `th` on; the colours of its ring once the page has it. */
    let quietWas = null;
    const inTheme = async ([, id, kind, formulas]) => {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k) && (k !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind))) return null;
        const w = await c.f.evaluate(inks, formulas);
        return w.quiet && !same(w.quiet, quietWas) ? w : null;
      }, 15000, 200);
      check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className));
      quietWas = want && want.quiet;
      await pointerAway(page, c.f, until);
      return want || {};
    };
    const now = () => c.f.evaluate(readFocus);
    const shows = (question) => until(async () => { const r = await now(); return r && r.question === question ? r : null; }, 15000, 100);
    const header = async (name, question) => {
      await c.f.locator(`${CARD} .q-tab`, { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return shows(question);
    };
    /* A click on the main button while it says Next question; the question it shows. */
    const nextQuestion = async (question) => {
      const b = c.f.locator(`${CARD} .perm-actions button.q-submit`).first();
      const said = (await b.innerText()).replace(/\s+/g, ' ').trim();
      check(said.startsWith('Next question'), 'the main button says Next question', said);
      await b.click();
      await pointerAway(page, c.f, until);
      return shows(question);
    };
    const press = async (key, question) => { await page.keyboard.press(key); return shows(question); };
    /* Whether `r` has the focus on answer `at` alone, ringed `width` px of `color` `width` px inside its edge, as the
       keys put it (`keys`) or not. */
    const ringed = (r, at, width, color, keys) => !!r && r.at === at && !r.header && r.on === 'INPUT:radio' && r.keys === keys
      && r.rows[at].ring.style === 'solid' && SP.isEdge(r.rows[at].ring.width, width, PX) && near(r.rows[at].ring.offset, -SP.edge(width, PX)) && same(r.rows[at].ring.color, color)
      && r.rows.every((x, i) => i === at || x.ring.style === 'none');

    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await shows(DRINK.question);
    if (!check(!!first, 'the turn asks two questions, the card on the first', first || await now())) return;
    /* A pick of the first question goes on to the second by itself: that it shows is the pick done. */
    await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: 'Coffee' }).first().click();
    await pointerAway(page, c.f, until);
    const on = await shows(COLOR.question);
    check(!!on, 'picking Coffee goes on to the second question by itself', on || await now());
    const back = await header(DRINK.header, DRINK.question);
    check(!!back && back.rows[1].picked, `a click on ${DRINK.header} shows "${DRINK.question}" again, Coffee picked`, back);

    // N1. Next question: the unanswered question with the focus on its first answer, in the quiet ink.
    const red = await nextQuestion(COLOR.question);
    check(ringed(red, 0, 1, want.quiet, false), `Dark Modern: Next question shows "${COLOR.question}" with the focus on its first answer, Red, ringed 1px in the quiet ink inside its edge; the focus not lost to the page`, { r: red, want: want.quiet });
    await shot('claude-ask-turn-focus-01-dark-next', { features: ['claude-ask-turn-focus'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box on its second question "Which colour?", its headers "Drink" (with a tick) and "Color" (underlined, the one shown). Neither answer is picked, and the whole "1 Red" row sits inside a thin grey ring. Not: a ring round "2 Blue", round either header or round the main button, nor a card with no ring at all.' });

    // K1. Left and Right: the question beside with the focus on its picked answer, else its first, in the accent.
    const coffee = await press('ArrowLeft', DRINK.question);
    check(ringed(coffee, 1, 1, want.accent, true) && coffee.rows[1].picked, `Left on Red shows "${DRINK.question}" with the focus on its picked answer, Coffee, ringed 1px in the page's accent as the keys put it`, { r: coffee, want: want.accent });
    await shot('claude-ask-turn-focus-02-dark-left', { features: ['claude-ask-turn-focus'], part: EDITOR,
      expect: 'The same card on its first question "Which drink?": "2 Coffee" picked, its round button filled, and the whole Coffee row inside a thin blue ring. Not: a ring round "1 Tea" or round either header, nor a card with no ring at all.' });
    const again = await press('ArrowRight', COLOR.question);
    check(ringed(again, 0, 1, want.accent, true), `Right on Coffee goes on to "${COLOR.question}" with the focus on Red, the keys still working`, { r: again, want: want.accent });
    await page.keyboard.press('ArrowRight');
    const last = await now();
    check(!!last && last.question === COLOR.question && last.at === 0 && last.on === 'INPUT:radio', `Right on the last question shows it still, the focus left on Red`, last);

    // N2. The other themes: Next question puts the focus on Red, in the theme's ring.
    want = await inTheme(THEMES.light);
    await header(DRINK.header, DRINK.question);
    const light = await nextQuestion(COLOR.question);
    check(ringed(light, 0, 1, want.quiet, false), `Light Modern: Next question puts the focus on Red, ringed 1px in the quiet ink`, { r: light, want: want.quiet });
    await shot('claude-ask-turn-focus-03-light', { features: ['claude-ask-turn-focus'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, on "Which colour?": no answer picked and the "1 Red" row inside a thin mid-grey ring. Not: a ring round "2 Blue", round either header or round the main button.' });
    want = await inTheme(THEMES.hc);
    await header(DRINK.header, DRINK.question);
    const hc = await nextQuestion(COLOR.question);
    check(ringed(hc, 0, 2, want.quiet, false), `Default High Contrast: Next question puts the focus on Red, ringed 2px in the focus colour inside its edge`, { r: hc, want: want.quiet });
    const hcLeft = await press('ArrowLeft', DRINK.question);
    check(ringed(hcLeft, 1, 2, want.quiet, true), `Default High Contrast: Left puts the focus on Coffee, ringed 2px in the focus colour`, { r: hcLeft, want: want.quiet });
    await shot('claude-ask-turn-focus-04-hc', { features: ['claude-ask-turn-focus'], part: EDITOR,
      expect: 'The card in Default High Contrast on a black page, on its first question "Which drink?": "2 Coffee" picked, its round button filled white with a black dot, and the Coffee row inside a clear orange ring 2px thick. Not: a ring round "1 Tea", or an orange or yellow outline round the header "Drink" or "Color".' });

    await press('ArrowRight', COLOR.question);
    await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: 'Blue' }).first().click();
    await until(async () => { const r = await now(); return r && r.rows.some((x) => x.name === 'Blue' && x.picked) ? r : null; }, 15000, 100);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the focus on the question card');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run };
