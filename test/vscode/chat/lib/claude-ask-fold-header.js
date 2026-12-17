// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A header clicked on Claude Code's question card while the card is folded to its head, as on the Claude Code panel's
 * new look (media/chat.js pageQuestions, oneQuestionTab, ccAskCard), for test/vscode/chat/run.js on the stand-in claude
 * program (the turns of helper/stand-in-turns/claude-ask-count.js, two questions headed Drink and Color, and of
 * claude-other-box.js, one question headed Fruit):
 *   another question   the card opens, its fold button saying so, on that question with the focus on its picked
 *                      answer, else on its first, the answer ringed: 1px of the panel's quiet ink inside its edge in
 *                      Dark Modern and Light Modern, 2px of the focus colour in Default High Contrast
 *   the one shown      the card opens on it and the focus stays on the header
 *   from the keys      Space on a header of the folded card does the same, the answer then ringed 1px in the accent
 *   one question       its header is a button in the tab order only while the card is folded, with the pointer of a
 *                      link then; clicked, or Space on it, the card opens and the focus goes on to its fold button
 * Colours are compared with the panel's formulas worked out from the theme's colours in the page, a channel off by one
 * at most; lengths within half a pixel. Each fold and click is followed by waiting for the card to show it; the theme
 * and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const { ASK: ONE } = require('../helper/stand-in-turns/claude-other-box');
const { pointerAway } = require('./pointer-away');

const [DRINK, COLOR] = ASK.questions;
const [FRUIT] = ONE.questions;
/* [name, theme, the class the page's body has in it, the formulas of the ring's colours]. */
const THEMES = Object.freeze({
  dark: ['dark', 'Default Dark Modern', 'vscode-dark', EXPECT.dark],
  light: ['light', 'Default Light Modern', 'vscode-light', EXPECT.light],
  hc: ['hc', 'Default High Contrast', 'vscode-high-contrast', { quiet: 'var(--vscode-focusBorder)', accent: 'var(--vscode-focusBorder)' }],
});
const CARD = '.question.cc-ask.docked:not(.settled)';

/* In the page: the open question card, whether it is folded and what of it shows, its question shown, its headers
   and where the focus is. */
function readCard() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const fold = card.querySelector('.q-card-fold');
  const form = card.querySelector('.q-form');
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const rows = box ? [...box.querySelectorAll('.q-option')] : [];
  const a = document.activeElement;
  const header = a && a.closest ? a.closest('.q-tab') : null;
  const row = a && a.closest ? a.closest('.q-option') : null;
  const one = card.querySelector('.q-tab.q-tab-one');
  const ring = (r) => { const c = getComputedStyle(r); return { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) }; };
  return {
    folded: card.classList.contains('q-folded'),
    expanded: fold ? fold.getAttribute('aria-expanded') : null,
    open: !!form && form.getClientRects().length > 0,
    headers: [...card.querySelectorAll('.q-card-head .q-tab')].filter((h) => h.getClientRects().length).map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
    question: box ? (box.querySelector('legend') || {}).textContent || '' : '',
    header: header ? header.textContent.replace(/\s+/g, ' ').trim() : null,
    onFold: !!fold && a === fold,
    at: row ? rows.indexOf(row) : -1,
    on: a ? `${a.tagName}${a.type ? `:${a.type}` : ''}` : '',
    keys: !!a && a.matches(':focus-visible'),
    one: one ? { tag: one.tagName, tabIndex: one.tabIndex, cursor: getComputedStyle(one).cursor } : null,
    rows: rows.map((r) => ({ name: (r.querySelector('input:not(.q-other) + span') || {}).textContent || '', picked: !!(r.querySelector('input:not(.q-other)') || {}).checked, ring: ring(r) })),
  };
}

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
  const c = await common.open(t, 'ask-fold-header');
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
    const now = () => c.f.evaluate(readCard);
    /* The card open on `question`, or null after 15 s. */
    const opened = (question) => until(async () => { const r = await now(); return r && !r.folded && r.open && r.expanded === 'true' && r.question === question ? r : null; }, 15000, 100);
    /* The card folded with its fold button: that it shows its head alone is the click done. */
    const fold = async () => {
      await c.f.locator(`${CARD} .q-card-fold`).first().click();
      await pointerAway(page, c.f, until);
      const r = await until(async () => { const x = await now(); return x && x.folded && !x.open && x.expanded === 'false' ? x : null; }, 15000, 100);
      check(!!r, 'the fold button folds the card to its head, its headers still shown', r || await now());
      return r;
    };
    /* A click on header `name`: the card as it is once open on `question`. */
    const header = async (name, question) => {
      await c.f.locator(`${CARD} .q-tab`, { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return opened(question);
    };
    const answer = async (name, question) => {
      await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return until(async () => { const r = await now(); return r && r.question === question && r.rows.some((x) => x.name === name && x.picked) ? r : null; }, 15000, 100);
    };
    /* Whether `r` has the focus on answer `at` alone, ringed `width` px of `color` `width` px inside its edge. */
    const ringed = (r, at, width, color) => !!r && r.at === at && !r.header && r.on === 'INPUT:radio'
      && r.rows[at].ring.style === 'solid' && SP.isEdge(r.rows[at].ring.width, width, PX) && near(r.rows[at].ring.offset, -SP.edge(width, PX)) && same(r.rows[at].ring.color, color)
      && r.rows.every((x, i) => i === at || x.ring.style === 'none');
    /* Space on header `name` of the card, the focus put on that header first. */
    const space = async (name) => {
      await c.f.evaluate((n) => { const h = [...document.querySelectorAll('.question.cc-ask.docked:not(.settled) .q-tab')].find((x) => x.textContent.includes(n)); if (h) h.focus(); }, name);
      const on = await now();
      check(!!on && on.header === name && on.folded, `the header ${name} of the folded card has the focus before the key`, on);
      await page.keyboard.press('Space');
    };

    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await opened(DRINK.question);
    if (!check(!!first, 'the turn asks two questions, the card open on the first', first || await now())) return;

    // H1. Nothing picked: on the folded card the other question's header opens it, the focus on that question's first answer.
    const shut = await fold();
    check(!!shut && shut.headers.join(',') === `${DRINK.header},${COLOR.header}`, 'folded, the card still shows both headers', shut);
    const red = await header(COLOR.header, COLOR.question);
    check(ringed(red, 0, 1, want.quiet), `Dark Modern: a click on the header ${COLOR.header} of the folded card opens it on "${COLOR.question}" with the focus on its first answer, Red, ringed 1px in the quiet ink inside its edge; the header not focused`, { r: red, want: want.quiet });

    // H2. The header of the question shown opens the folded card and keeps the focus.
    await fold();
    const kept = await header(COLOR.header, COLOR.question);
    check(!!kept && kept.header === COLOR.header && kept.at === -1, `a click on ${COLOR.header}, the header of the question shown on the folded card, opens it and leaves the focus on that header`, kept);

    // H3. Picked answers: the other question's header opens the folded card on its picked answer.
    const tea = await header(DRINK.header, DRINK.question);
    check(!!tea, `on the open card ${DRINK.header} shows its question`, tea || await now());
    /* A pick of the first question goes on to the second by itself: that it shows is the pick done. */
    await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: 'Coffee' }).first().click();
    await pointerAway(page, c.f, until);
    const on = await opened(COLOR.question);
    check(!!on, 'picking Coffee goes on to the second question by itself', on || await now());
    const blue = await answer('Blue', COLOR.question);
    check(!!blue, 'Blue is picked on the second question', blue || await now());
    await fold();
    const coffee = await header(DRINK.header, DRINK.question);
    check(ringed(coffee, 1, 1, want.quiet) && coffee.rows[1].picked, `with Coffee picked, a click on ${DRINK.header} of the folded card opens it with the focus on Coffee, not on Tea`, { r: coffee, want: want.quiet });
    await shot('claude-ask-fold-header-01-dark', { features: ['claude-ask-fold-header'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box open again on its first question "Which drink?", its headers "Drink" (underlined, the one shown) and "Color", both with a tick, the answers and the Submit answers button showing under them. "2 Coffee" is picked, its round button filled, and the whole Coffee row sits inside a thin grey ring. Not: the card folded to its row of headers, a blue dot before the headers, a ring round "1 Tea", round either header, or round a round button on its own.' });

    // H4. The other themes: the same, in the theme's ring.
    want = await inTheme(THEMES.light);
    await fold();
    const light = await header(COLOR.header, COLOR.question);
    check(ringed(light, 1, 1, want.quiet), `Light Modern: a click on ${COLOR.header} of the folded card opens it with the focus on Blue, ringed 1px in the quiet ink`, { r: light, want: want.quiet });
    await shot('claude-ask-fold-header-02-light', { features: ['claude-ask-fold-header'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, open again on "Which colour?": "2 Blue" picked and its row inside a thin mid-grey ring. Not: the card folded to its headers, a ring round "1 Red" or round either header.' });
    want = await inTheme(THEMES.hc);
    await fold();
    const hc = await header(DRINK.header, DRINK.question);
    check(ringed(hc, 1, 2, want.quiet), `Default High Contrast: a click on ${DRINK.header} of the folded card opens it with the focus on Coffee, ringed 2px in the focus colour inside its edge`, { r: hc, want: want.quiet });
    await shot('claude-ask-fold-header-03-hc', { features: ['claude-ask-fold-header'], part: EDITOR,
      expect: 'The card in Default High Contrast on a black page, open again on its first question "Which drink?": "2 Coffee" picked, its round button filled white with a black dot, and the Coffee row inside a clear orange ring 2px thick. Not: the card folded to its headers, a ring round "1 Tea", or an orange or yellow outline round the header "Drink" or "Color".' });

    // H5. From the keys: Space on a header of the folded card does what a click does.
    want = await inTheme(THEMES.dark);
    await fold();
    await space(COLOR.header);
    const keyed = await opened(COLOR.question);
    check(ringed(keyed, 1, 1, want.accent) && keyed.keys, `Space on the header ${COLOR.header} of the folded card opens it with the focus on Blue as the keys put it, ringed 1px in the page's accent`, { r: keyed, want: want.accent });
    await fold();
    await space(COLOR.header);
    const stays = await opened(COLOR.question);
    check(!!stays && stays.header === COLOR.header && stays.at === -1 && stays.keys, `Space on ${COLOR.header}, the header of the question shown, opens the folded card and leaves the focus on that header`, stays);

    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));

    // H6. One question: its header opens the folded card and hands the focus on to the fold button.
    await c.send('[turn:claude-other-box] Ask one question.');
    const lone = await opened(FRUIT.question);
    if (!check(!!lone, 'the next turn asks one question, the card open on it', lone || await now())) return;
    check(!!lone.one && lone.one.tag === 'BUTTON' && lone.one.tabIndex === -1 && lone.one.cursor === 'default', `on the open card the header ${FRUIT.header} is out of the tab order, with the plain pointer`, lone.one);
    const loneShut = await fold();
    check(!!loneShut && !!loneShut.one && loneShut.one.tabIndex === 0 && loneShut.one.cursor === 'pointer', `folded, the header ${FRUIT.header} is in the tab order, with the pointer of a link`, loneShut && loneShut.one);
    await shot('claude-ask-fold-header-04-one-folded', { features: ['claude-ask-fold-header'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box folded to one row: a blue dot, the header "Fruit", and at the right end the fold button with its chevron and the cancel cross. Not: the question "Which fruit?", its answers or the Submit answer button.' });
    const fruit = await header(FRUIT.header, FRUIT.question);
    check(!!fruit && fruit.onFold && !fruit.keys && fruit.one.tabIndex === -1, `a click on the header ${FRUIT.header} of the folded card opens it and puts the focus on its fold button`, fruit);
    await shot('claude-ask-fold-header-05-one-opened', { features: ['claude-ask-fold-header'], part: EDITOR,
      expect: 'The same card open again in Dark Modern: the question "Which fruit?" on its first line with the chevron and × at the top right of that line, "1 Apple", "2 Banana" and "3 Other" under it, and "Submit answer" greyed. Not: the card still folded to one row, the header "Fruit" or the blue dot over the question, or a ring round any answer.' });
    await fold();
    await space(FRUIT.header);
    const loneKeys = await opened(FRUIT.question);
    check(!!loneKeys && loneKeys.onFold && loneKeys.keys, `Space on the header ${FRUIT.header} of the folded card opens it with the focus on its fold button, as the keys put it`, loneKeys);

    await answer('Apple', FRUIT.question);
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const done = await c.ended(`${ONE.done} Apple`);
    check(!!done, 'the turn ends once the question is answered', done && done.log.slice(-300));
    common.drewCleanly(check, done, 'a header of the folded question card');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCard };
