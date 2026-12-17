// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Enter on the buttons of Claude Code's question card, as the Claude Code panel leaves it to them (media/chat.js, the
 * page's Enter for the card), for test/vscode/chat/run.js on the stand-in claude program (the turn of helper/stand-in-
 * turns/claude-ask-count.js, two questions headed Drink and Color), with both questions answered and so the card
 * ready to send:
 *   another question's header   Enter shows that question with the focus on its picked answer, ringed as the keys
 *                               ring it: 1px of the page's accent inside its edge in Dark Modern and Light Modern, 2px
 *                               of the focus colour in Default High Contrast; nothing is sent
 *   the shown question's header Enter leaves the card and the focus as they are
 *   the fold button             Enter folds the card to its title, and opens it again
 *   the cancel button           Enter cancels the question, which stops the turn there as on the panel: the row
 *                               Declined, "Interrupted" under it and no reply after it
 * Colours are compared with the panel's formulas worked out from the theme's colours in the page, a channel off by one
 * at most; lengths within half a pixel. Each key is followed by waiting for what it does to show; the theme is put back
 * as it was.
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

/* In the page: whether the open question card is folded, by its fold button and its class; null with no card open. */
function readFold() {
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card) return null;
  const fold = card.querySelector('.q-card-fold');
  return { folded: card.classList.contains('q-folded'), expanded: fold ? fold.getAttribute('aria-expanded') : null, focused: document.activeElement === fold };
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
  const c = await common.open(t, 'ask-tab-enter');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* Puts theme `th` on; the colours of its ring once the page has it. */
    let accentWas = null;
    const inTheme = async ([name, id, kind, formulas]) => {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k) && (k !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind))) return null;
        const w = await c.f.evaluate(inks, formulas);
        return w.accent && !same(w.accent, accentWas) ? w : null;
      }, 15000, 200);
      check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className));
      accentWas = want && want.accent;
      await pointerAway(page, c.f, until);
      return want || {};
    };
    const now = () => c.f.evaluate(readFocus);
    const shows = (question) => until(async () => { const r = await now(); return r && r.question === question ? r : null; }, 15000, 100);
    /* Puts the focus on the card's button `sel`, the header named `name` when given, as the Tab key would. */
    const focusOn = (sel, name) => c.f.evaluate(([s, n]) => {
      const b = [...document.querySelectorAll(`.question.cc-ask.docked:not(.settled) ${s}`)].find((x) => !n || x.textContent.includes(n));
      if (b) b.focus();
      return !!b && document.activeElement === b;
    }, [sel, name || '']);
    const enterOnHeader = async (name) => {
      const on = await focusOn('.q-tab', name);
      check(on, `the header ${name} has the focus before Enter`, await now());
      await page.keyboard.press('Enter');
    };
    /* Whether `r` has the focus on answer `at` alone, ringed `width` px of `color` `width` px inside its edge, from the
       keys. */
    const ringed = (r, at, width, color) => !!r && r.at === at && !r.header && r.on === 'INPUT:radio' && r.keys
      && r.rows[at].ring.style === 'solid' && SP.isEdge(r.rows[at].ring.width, width, PX) && near(r.rows[at].ring.offset, -SP.edge(width, PX)) && same(r.rows[at].ring.color, color)
      && r.rows.every((x, i) => i === at || x.ring.style === 'none');
    const pickRow = async (name, question) => {
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return until(async () => { const r = await now(); return r && r.question === question && r.rows.some((x) => x.name === name && x.picked) ? r : null; }, 15000, 100);
    };
    const ready = () => c.f.evaluate(() => { const b = document.querySelector('.question.cc-ask.docked:not(.settled) .q-submit'); return !!b && !b.disabled && /Submit answers/.test(b.textContent); });

    let want = await inTheme(THEMES.dark);
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const first = await shows(DRINK.question);
    if (!check(!!first, 'the turn asks two questions, the card on the first', first || await now())) return;
    /* A pick of the first question goes on to the second by itself: that it shows with Coffee picked is the pick done. */
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: 'Coffee' }).first().click();
    await pointerAway(page, c.f, until);
    check(!!(await shows(COLOR.question)), 'picking Coffee goes on to the second question by itself', await now());
    const blue = await pickRow('Blue', COLOR.question);
    check(!!blue && await ready(), 'Blue picked, both are answered and the card is ready to send', blue || await now());

    // E1. Another question's header: Enter goes to it, the focus on its picked answer, and sends nothing.
    await enterOnHeader(DRINK.header);
    const coffee = await shows(DRINK.question);
    check(ringed(coffee, 1, 1, want.accent) && coffee.rows[1].picked, `Dark Modern: Enter on the header ${DRINK.header} shows "${DRINK.question}" with the focus on Coffee, picked, ringed 1px in the page's accent inside its edge; the header not focused`, { r: coffee, want: want.accent });
    check(await ready(), 'the card is still open, its answers not sent', await now());
    await shot('claude-ask-tab-enter-01-dark', { features: ['claude-ask-tab-enter'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern, the question card over the message box on its first question "Which drink?", its headers "Drink" (underlined, the one shown) and "Color", both with a tick. "2 Coffee" is picked, its round button filled, and the whole Coffee row sits inside a thin blue ring; the main button reads Submit answers. Not: the card folded or gone, a line saying the questions were answered, a ring round "1 Tea", or a ring round either header.' });
    await enterOnHeader(COLOR.header);
    const back = await shows(COLOR.question);
    check(ringed(back, 1, 1, want.accent) && back.rows[1].picked, `Enter on the header ${COLOR.header} shows "${COLOR.question}" with the focus on Blue`, back);

    // E2. The shown question's header: Enter leaves the card and the focus as they are.
    await enterOnHeader(COLOR.header);
    const kept = await now();
    check(!!kept && kept.question === COLOR.question && kept.header === COLOR.header && kept.at === -1 && await ready(), `Enter on ${COLOR.header}, the header of the question shown, keeps that question and the focus on its header`, kept);

    // E3. The fold button: Enter folds the card to its title and opens it again.
    check(await focusOn('.q-card-fold'), 'the fold button has the focus', await c.f.evaluate(readFold));
    await page.keyboard.press('Enter');
    const folded = await until(async () => { const r = await c.f.evaluate(readFold); return r && r.folded ? r : null; }, 15000, 100);
    check(!!folded && folded.expanded === 'false' && folded.focused, 'Enter on the fold button folds the card to its title, the focus kept on the button', folded || await c.f.evaluate(readFold));
    await page.keyboard.press('Enter');
    const unfolded = await until(async () => { const r = await c.f.evaluate(readFold); return r && !r.folded ? r : null; }, 15000, 100);
    check(!!unfolded && unfolded.expanded === 'true' && await ready(), 'Enter again opens it, its answers not sent', unfolded || await c.f.evaluate(readFold));

    // E4. The other themes: Enter on another header puts the focus on its picked answer, in the theme's ring.
    want = await inTheme(THEMES.light);
    await enterOnHeader(DRINK.header);
    const light = await shows(DRINK.question);
    check(ringed(light, 1, 1, want.accent), `Light Modern: Enter on ${DRINK.header} puts the focus on Coffee, ringed 1px in the page's accent`, { r: light, want: want.accent });
    await shot('claude-ask-tab-enter-02-light', { features: ['claude-ask-tab-enter'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, on "Which drink?": "2 Coffee" picked and its row inside a thin dark-blue ring; the main button reads Submit answers. Not: the card gone, a ring round "1 Tea" or round either header.' });
    want = await inTheme(THEMES.hc);
    await enterOnHeader(COLOR.header);
    const hc = await shows(COLOR.question);
    check(ringed(hc, 1, 2, want.accent), `Default High Contrast: Enter on ${COLOR.header} puts the focus on Blue, ringed 2px in the focus colour inside its edge`, { r: hc, want: want.accent });
    await shot('claude-ask-tab-enter-03-hc', { features: ['claude-ask-tab-enter'], part: EDITOR,
      expect: 'The card in Default High Contrast on a black page, on its second question "Which colour?": "2 Blue" picked and the Blue row inside a clear orange ring 2px thick. Not: the card gone, a ring round "1 Red", or an orange outline round the header "Drink" or "Color".' });

    // E5. The cancel button: Enter cancels the question rather than sending its answers.
    await inTheme(THEMES.dark);
    check(await focusOn('.q-card-close'), 'the cancel button has the focus', await now());
    await page.keyboard.press('Enter');
    /* Cancelled, the question tells the program to stop the turn (src/engines/claude/conversation.js), as the panel's
       card does: the turn ends at the declined row with "Interrupted" under it, and the model does not reply. */
    const ended = await c.ended('Interrupted');
    const cut = ended && await c.f.evaluate(() => {
      const row = document.querySelector('.question.cc-ask.settled');
      const end = document.querySelector('.interrupted-row');
      return { row: !!row, after: !!row && !!end && !!(row.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING), words: end ? end.textContent.trim() : '' };
    });
    check(!!ended && !!cut && cut.after && cut.words === 'Interrupted' && !ended.log.includes(ASK.refused),
      'Enter on the cancel button cancels the question: the turn stops there, "Interrupted" under the declined row and no reply', { cut, log: ended && ended.log.slice(-300) });
    common.drewCleanly(check, ended, 'Enter on the question card');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run };
