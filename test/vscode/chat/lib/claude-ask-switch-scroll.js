// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Claude Code's question card over the message box stands once it goes to another question, as on the Claude
 * Code panel (media/chat.js pageQuestions), for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-ask-long.js, two questions headed Alpha and Beta, each long enough for the card to
 * scroll in the card's questions' box, which alone scrolls, media/claude-ask-room.css). With the box scrolled down, each
 * way of going to another question puts the question, the box and every element around it up to the card back at their
 * top, the headers in view:
 *   a pick that goes on    Space on Alpha's first answer, the box at its end: Beta from its top, the focus on its
 *                          first answer with the box left there
 *   an arrow key           Left from Beta's first answer and, in Light Modern, Right from Alpha's
 *   Next question          the main button under the box at its end
 *   a header               a click on the other header, the box scrolled a little; a picked answer low on the question
 *                          it goes to is then brought into view with the focus on it
 * Scroll offsets are compared within half a pixel, or a screen pixel in a zoomed-out window, where a box scrolls by whole
 * screen pixels (lib/screen-px.js). How far the box scrolls is read once the card is laid out for its
 * view. Each move is followed by waiting for its question to show, which the page does in the same handler that
 * scrolls the box; the theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { ASK } = require('../helper/stand-in-turns/claude-ask-long');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

const [ALPHA, BETA] = ASK.questions;
const CARD = '.question.cc-ask.docked:not(.settled)';

/* In the page: the open card's question shown, how far the card, its questions' box (which scrolls) and each element
   from that question out to the box are scrolled, where the focus is, whether that answer is picked, whether it would be
   within the box's view with the box at its top, and whether the headers and that answer are within the card's and the
   box's view. */
function readScroll() {
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const scroller = card.querySelector('.q-form');
  const layers = [];
  for (let n = box; n && n !== scroller; n = n.parentElement) layers.push({ box: String(n.className || n.tagName).split(/\s+/)[0], top: n.scrollTop });
  const rows = box ? [...box.querySelectorAll('.q-option')] : [];
  const a = document.activeElement;
  const row = a && a.closest ? a.closest('.q-option') : null;
  const view = scroller.getBoundingClientRect();
  const cardView = card.getBoundingClientRect();
  const seen = (el, v = view) => { const b = el.getBoundingClientRect(); return b.top >= v.top - 0.5 && b.bottom <= v.bottom + 0.5; };
  const head = card.querySelector('.q-card-head');
  return {
    question: box ? ((box.querySelector('legend') || {}).textContent || '') : '',
    top: scroller.scrollTop,
    end: scroller.scrollHeight - scroller.clientHeight,
    cardTop: card.scrollTop,
    layers,
    at: row ? rows.indexOf(row) : -1,
    picked: !!a && !!a.checked,
    fits: !!row && row.getBoundingClientRect().bottom - view.top - scroller.clientTop + scroller.scrollTop <= scroller.clientHeight + 0.5,
    atSeen: !!row && seen(row),
    headSeen: !!head && seen(head, cardView),
  };
}

let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether every element inside the questions' box, from the question shown out, and the card are at 0. */
const innerAtTop = (r) => !!r && r.layers.length > 0 && r.layers.every((l) => near(l.top, 0)) && near(r.cardTop, 0);
/* Whether `r` shows its question from the top: the box and each element in it at 0, the headers in view. */
const atTop = (r) => innerAtTop(r) && near(r.top, 0) && r.headSeen;
/* Whether `r` stands as the panel leaves a question gone to: from the top, unless the focus went on to a picked answer
   that does not fit with the box at its top, which is then within the box's view. */
const fromTop = (r) => atTop(r) || (innerAtTop(r) && r.picked && !r.fits && r.atSeen);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-switch-scroll');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    const inTheme = async (id, kind) => {
      await theme(id);
      const on = await until(() => c.f.evaluate((k) => document.body.classList.contains(k), kind), 15000, 200);
      check(!!on, `the page follows ${id}`, await c.f.evaluate(() => document.body.className));
    };
    const now = () => c.f.evaluate(readScroll);
    const shows = (question) => until(async () => { const r = await now(); return r && r.question === question.question ? r : null; }, 15000, 50);
    /* The questions' box scrolled to `top`, or to its end when `top` is null: its state once it is there. */
    const scrollTo = async (top = null) => {
      await c.f.evaluate(([sel, to]) => { const box = document.querySelector(sel).querySelector('.q-form'); box.scrollTop = to === null ? box.scrollHeight : to; }, [CARD, top]);
      return until(async () => { const r = await now(); return r && (top === null ? r.top > 0 && near(r.top, r.end) : near(r.top, top)) ? r : null; }, 5000, 50);
    };
    /* The focus put on answer `at` of the question shown without scrolling the card. */
    const focusAnswer = (at) => c.f.evaluate(([sel, n]) => {
      const box = [...document.querySelector(sel).querySelectorAll('.q-field')].find((b) => !b.hidden);
      box.querySelectorAll('.q-option input[type="radio"]')[n].focus({ preventScroll: true });
    }, [CARD, at]);
    /* A click of the mouse in the middle of header `name`, which scrolls nothing into view first. */
    const clickHeader = async (name) => {
      const b = await c.f.locator(`${CARD} .q-tab`, { hasText: name }).first().boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await pointerAway(page, c.f, until);
    };

    await inTheme('Default Dark Modern', 'vscode-dark');
    await c.send('[turn:claude-ask-long] Ask two long questions.');
    /* The card on the first question once it is laid out for its view (claude-ask-room.js), which sets how far its
       questions' box scrolls; read then, before the box is scrolled, not as the question first shows. */
    const first = await shows(ALPHA) && await until(async () => {
      const laid = await c.f.evaluate((sel) => { const card = document.querySelector(sel); return !!card && card.hasAttribute('data-view-under'); }, CARD);
      return laid ? now() : null;
    }, 10000, 50);
    if (!check(!!first && first.question === ALPHA.question && first.end > 100, `the turn asks two long questions, the card on the first, its questions' box able to scroll by more than 100px once the card is laid out for its view`, first || await now())) return;

    // S1. A pick that goes on by itself: Space on Alpha's first answer with the box at its end.
    const end1 = await scrollTo();
    check(!!end1 && end1.headSeen && near(end1.cardTop, 0), 'the questions\' box scrolled to its end keeps the headers in view, the card itself not scrolled', end1);
    await focusAnswer(0);
    await page.keyboard.press('Space');
    const beta1 = await shows(BETA);
    check(atTop(beta1) && beta1.at === 0 && !beta1.picked, `Space on "${ALPHA.options[0].label}" goes on to the second question from the top of the card, every box in it at 0 and the headers in view, the focus on its first answer, "${BETA.options[0].label}", without scrolling the card to it`, beta1);

    // S2. Left from Beta's first answer, the box at its end: Alpha, whose picked answer is high on it.
    check(!!(await scrollTo()), 'the questions\' box is at its end on the second question', await now());
    await focusAnswer(0);
    await page.keyboard.press('ArrowLeft');
    const alpha2 = await shows(ALPHA);
    check(fromTop(alpha2), 'Left goes back to the first question from the top of the card', alpha2);
    await shot('claude-ask-switch-scroll-01-dark', { features: ['claude-ask-switch-scroll'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern with the question card over the message box, back on its first question and shown from its top: the headers "Alpha" (underlined, the one shown, with a tick) and "Beta" in the card\'s first row, then the first lines of the question, "Alpha line 01: filler text for a layout check. Alpha line 02: ...". The scrollbar of the questions\' box at the top of its track. Not: the card opened part way down, its headers or the question\'s first lines cut off at its top edge, or the answers "Alpha one" to "Alpha four" at the top with the words above them out of sight.' });

    // S3. Next question, the main button at the card's end: Beta is not answered yet.
    check(!!(await scrollTo()), 'the questions\' box is at its end on the first question', await now());
    await c.f.locator(`${CARD} button.q-submit`, { hasText: 'Next question' }).first().click();
    await pointerAway(page, c.f, until);
    const beta3 = await shows(BETA);
    check(atTop(beta3), 'Next question goes on to the second question from the top of the card', beta3);

    // S4. A header, the card scrolled 4px: Alpha, its picked answer in view at the top.
    check(!!(await scrollTo(4)), 'the questions\' box is scrolled 4px on the second question, the headers in view', await now());
    await clickHeader(ALPHA.header);
    const alpha4 = await shows(ALPHA);
    check(fromTop(alpha4) && alpha4.at === 0 && alpha4.picked, `a click on the header ${ALPHA.header} goes to the first question from the top of the card, the focus on its picked answer "${ALPHA.options[0].label}"`, alpha4);

    // S5. Light Modern: Right from Alpha's picked answer, the box at its end.
    await inTheme('Default Light Modern', 'vscode-light');
    check(!!(await scrollTo()), 'the questions\' box is at its end on the first question in Light Modern', await now());
    await focusAnswer(0);
    await page.keyboard.press('ArrowRight');
    const beta5 = await shows(BETA);
    check(atTop(beta5), 'Light Modern: Right goes on to the second question from the top of the card', beta5);
    await shot('claude-ask-switch-scroll-02-light', { features: ['claude-ask-switch-scroll'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, on its second question and shown from its top: the headers "Alpha" (with a tick) and "Beta" (underlined, the one shown) in the card\'s first row, then "Beta line 01: filler text for a layout check. Beta line 02: ...". The scrollbar of the questions\' box at the top of its track. Not: the card opened part way down with its headers or the question\'s first lines cut off, or the answers "Beta one" to "Beta four" at the top with the words above them out of sight.' });

    // S6. A picked answer low on the question gone to: after the top, brought into view with the focus on it.
    await inTheme('Default Dark Modern', 'vscode-dark');
    check(!!(await scrollTo()), 'the questions\' box is at its end on the second question', await now());
    await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: BETA.options[3].label }).first().click();
    await pointerAway(page, c.f, until);
    const four = await until(async () => { const r = await now(); return r && r.question === BETA.question && r.at === 3 ? r : null; }, 15000, 50);
    check(!!four, `"${BETA.options[3].label}" is picked on the second question`, four || await now());
    check(!!(await scrollTo(4)), 'the questions\' box is scrolled 4px on the second question', await now());
    await clickHeader(ALPHA.header);
    check(fromTop(await shows(ALPHA)), 'the header Alpha goes to the first question from the top of the card', await now());
    check(!!(await scrollTo(4)), 'the questions\' box is scrolled 4px on the first question', await now());
    await clickHeader(BETA.header);
    const low = await shows(BETA);
    check(fromTop(low) && low.at === 3 && low.picked && low.atSeen,
      `a click on the header ${BETA.header} puts the focus on its picked answer "${BETA.options[3].label}", within the box's view, the box at its top unless that answer does not fit there`, low);

    await c.f.locator(`${CARD} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the question card going between long questions');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readScroll };
