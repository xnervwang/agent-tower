// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the focus goes when a header of Claude Code's question card is clicked, as on the Claude Code panel (media/
 * chat.js pageQuestions), for test/vscode/chat/run.js on the stand-in claude program (the turn of helper/stand-in-
 * turns/claude-ask-count.js, two questions headed Drink and Color):
 *   another question   a click on its header shows it with the focus on its picked answer, else on its first, the
 *                      answer ringed: 1px of the panel's quiet ink inside its edge in Dark Modern and Light Modern, 2px
 *                      of the focus colour in Default High Contrast; no other answer ringed, the header not focused
 *   the one shown      a click on its header leaves the focus on the header
 *   from the keys      Space on a header does the same, the answer then ringed 1px in the page's accent
 * Colours are compared with the panel's formulas worked out from the theme's colours in the page, a channel off by one
 * at most; lengths within half a pixel. Each click is followed by waiting for its question to show; the theme and the
 * channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const { pointerAway } = require('./pointer-away');

const [DRINK, COLOR] = ASK.questions;
/* [name, theme, the class the page's body has in it, the formulas of the ring's colours]. */
const THEMES = Object.freeze({
  dark: ['dark', 'Default Dark Modern', 'vscode-dark', EXPECT.dark],
  light: ['light', 'Default Light Modern', 'vscode-light', EXPECT.light],
  hc: ['hc', 'Default High Contrast', 'vscode-high-contrast', { quiet: 'var(--vscode-focusBorder)', accent: 'var(--vscode-focusBorder)' }],
});

/* In the page: the open question card's question shown, its headers and where the focus is. */
function readFocus() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const rows = box ? [...box.querySelectorAll('.q-option')] : [];
  const a = document.activeElement;
  const header = a && a.closest ? a.closest('.q-tab') : null;
  const row = a && a.closest ? a.closest('.q-option') : null;
  const ring = (r) => { const c = getComputedStyle(r); return { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) }; };
  return {
    question: box ? (box.querySelector('legend') || {}).textContent || '' : '',
    header: header ? header.textContent.replace(/\s+/g, ' ').trim() : null,
    at: row ? rows.indexOf(row) : -1,
    on: a ? `${a.tagName}${a.type ? `:${a.type}` : ''}` : '',
    keys: !!a && a.matches(':focus-visible'),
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
  const c = await common.open(t, 'ask-tab-focus');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* Puts theme `th` on; the colours of its ring once the page has it. */
    let quietWas = null;
    const inTheme = async ([name, id, kind, formulas]) => {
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
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-tab', { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return shows(question);
    };
    const answer = async (name, question) => {
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return until(async () => { const r = await now(); return r && r.question === question && r.rows.some((x) => x.name === name && x.picked) ? r : null; }, 15000, 100);
    };
    /* Whether `r` has the focus on answer `at` alone, ringed `width` px of `color` `width` px inside its edge. */
    const ringed = (r, at, width, color) => !!r && r.at === at && !r.header && r.on === 'INPUT:radio'
      && r.rows[at].ring.style === 'solid' && SP.isEdge(r.rows[at].ring.width, width, PX) && near(r.rows[at].ring.offset, -SP.edge(width, PX)) && same(r.rows[at].ring.color, color)
      && r.rows.every((x, i) => i === at || x.ring.style === 'none');

    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await shows(DRINK.question);
    if (!check(!!first, 'the turn asks two questions, the card on the first', first || await now())) return;

    // F1. Nothing picked: the other question's header puts the focus on its first answer; its own header keeps it.
    const red = await header(COLOR.header, COLOR.question);
    check(ringed(red, 0, 1, want.quiet), `Dark Modern: a click on the header ${COLOR.header} shows "${COLOR.question}" with the focus on its first answer, Red, ringed 1px in the quiet ink inside its edge; the header not focused`, { r: red, want: want.quiet });
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-tab', { hasText: COLOR.header }).first().click();
    const kept = await now();
    check(!!kept && kept.question === COLOR.question && kept.header === COLOR.header && kept.at === -1, `a click on ${COLOR.header}, the header of the question shown, leaves the focus on that header`, kept);
    const tea = await header(DRINK.header, DRINK.question);
    check(ringed(tea, 0, 1, want.quiet), `a click on the header ${DRINK.header} shows "${DRINK.question}" with the focus on its first answer, Tea`, tea);

    // F2. Picked answers: each header puts the focus on its question's picked answer.
    /* A pick of the first question goes on to the second by itself: that it shows is the pick done. */
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: 'Coffee' }).first().click();
    await pointerAway(page, c.f, until);
    const on = await shows(COLOR.question);
    check(!!on, 'picking Coffee goes on to the second question by itself', on || await now());
    const picked = await answer('Blue', COLOR.question);
    check(!!picked, 'Blue is picked on the second question', picked || await now());
    const coffee = await header(DRINK.header, DRINK.question);
    check(ringed(coffee, 1, 1, want.quiet) && coffee.rows[1].picked, `with Coffee picked, a click on ${DRINK.header} puts the focus on Coffee, not on Tea`, coffee);
    await shot('claude-ask-tab-focus-01-dark', { features: ['claude-ask-tab-focus'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box on its first question "Which drink?", its headers "Drink" (underlined, the one shown) and "Color", both with a tick. "2 Coffee" is picked, its round button filled, and the whole Coffee row sits inside a thin grey ring. Not: a ring round "1 Tea", round either header, or round a round button on its own.' });
    const blue = await header(COLOR.header, COLOR.question);
    check(ringed(blue, 1, 1, want.quiet) && blue.rows[1].picked, `with Blue picked, a click on ${COLOR.header} puts the focus on Blue`, blue);

    // F3. The other themes: the same answer takes the focus, in the theme's ring.
    want = await inTheme(THEMES.light);
    const light = await header(DRINK.header, DRINK.question);
    check(ringed(light, 1, 1, want.quiet), `Light Modern: a click on ${DRINK.header} puts the focus on Coffee, ringed 1px in the quiet ink`, { r: light, want: want.quiet });
    await shot('claude-ask-tab-focus-02-light', { features: ['claude-ask-tab-focus'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, on "Which drink?": "2 Coffee" picked and its row inside a thin mid-grey ring. Not: a ring round "1 Tea" or round either header.' });
    want = await inTheme(THEMES.hc);
    const hc = await header(COLOR.header, COLOR.question);
    check(ringed(hc, 1, 2, want.quiet), `Default High Contrast: a click on ${COLOR.header} puts the focus on Blue, ringed 2px in the focus colour inside its edge`, { r: hc, want: want.quiet });
    await shot('claude-ask-tab-focus-03-hc', { features: ['claude-ask-tab-focus'], part: EDITOR,
      expect: 'The card in Default High Contrast on a black page, on its second question "Which colour?": "2 Blue" picked, its round button filled white with a black dot, and the Blue row inside a clear orange ring 2px thick. Not: a ring round "1 Red", or an orange or yellow outline round the header "Drink" or "Color".' });

    // F4. Space on a header, from the keys: the same answer takes the focus, ringed in the accent.
    want = await inTheme(THEMES.dark);
    await c.f.evaluate((name) => { const h = [...document.querySelectorAll('.question.cc-ask.docked:not(.settled) .q-tab')].find((x) => x.textContent.includes(name)); if (h) h.focus(); }, DRINK.header);
    const focused = await now();
    check(!!focused && focused.header === DRINK.header, `the header ${DRINK.header} has the focus before the key`, focused);
    await page.keyboard.press('Space');
    const keyed = await shows(DRINK.question);
    check(ringed(keyed, 1, 1, want.accent) && keyed.keys, `Space on the header ${DRINK.header} puts the focus on Coffee as the keys put it, ringed 1px in the page's accent`, { r: keyed, want: want.accent });

    await c.f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the focus on the question card');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFocus };
