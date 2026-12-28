// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys and the folding of Claude Code's question card over the message box, as on the Claude Code panel's new look
 * (media/chat.js pageQuestions, ccAskCard; media/claude-folded-ask.css), for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-ask-three.js: Drink, Sides of several answers, Color):
 *   K1  Shift, Ctrl and Alt with Right and Left turn the questions, the focus on the answer of the one shown
 *   K2  a second pick in the 300 ms is the answer while the mark stays on the first; Next question cannot be pressed
 *       in them after a pick that answered the question; a header shown in them, and the card then goes on from the
 *       question picked
 *   K3  folded with the mouse, the focus is in the message box, a screen reader is told the box is back, the card has
 *       no ×, says "Waiting for your answer…" and is one row, its parts whole and clear of each other on one line; Left
 *       and Right turn nothing; folded from a key the
 *       focus stays on the fold button; a letter typed on the folded card goes to the box
 *   K4  Other picked on Drink: its row has no fill with the pointer away
 *   K5  Enter on the answer of several just unticked sends without ticking it again; on a second card, Enter on one
 *       ticked sends it with the others
 * Each key or click is followed by waiting for what it changes; colours are compared as the page resolves its theme's
 * inks, positions within half a pixel; the theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { ASK } = require('../helper/stand-in-turns/claude-ask-three');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const CARD = '.question.cc-ask.docked:not(.settled)';
const [DRINK, SIDES, COLOR] = ASK.questions;

/* In the page: the open card, its question shown, the focus, the marks and picks, the main button, the folded parts. */
function readCard() {
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const a = document.activeElement;
  const words = (row) => (row.querySelector(':scope > span:not(.q-num):not(.q-hint)') || {}).textContent || '';
  const wait = card.querySelector('.q-card-wait');
  const close = card.querySelector('.q-card-close');
  const say = document.querySelector('.live-say');
  const rgb = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; return x.fillStyle; };
  const ink = (v) => { const s = document.createElement('span'); s.style.color = `var(${v})`; card.append(s); const c = getComputedStyle(s).color; s.remove(); return rgb(c); };
  const after = wait ? getComputedStyle(wait, '::after') : null;
  const other = box && box.querySelector('.q-other-row');
  return {
    shown: box ? (box.querySelector('legend') || {}).textContent : '',
    folded: card.classList.contains('q-folded'),
    focus: a === document.getElementById('input') ? 'box' : a && a.closest && a.closest('.question') === card ? (a.closest('.q-option') ? `answer:${words(a.closest('.q-option'))}` : a.className) : a ? a.tagName : '',
    marked: [...card.querySelectorAll('.q-option.q-confirming')].map(words),
    picked: [...card.querySelectorAll('.q-option input:checked')].map((i) => words(i.closest('.q-option'))),
    next: card.querySelector('button.q-submit').textContent, nextOff: card.querySelector('button.q-submit').disabled,
    height: card.getBoundingClientRect().height,
    close: close ? getComputedStyle(close).display : null,
    wait: wait && { display: getComputedStyle(wait).display, width: wait.getBoundingClientRect().width, words: after.content, color: rgb(getComputedStyle(wait).color), size: getComputedStyle(wait).fontSize },
    quiet: ink('--at-ink-quiet'),
    said: say ? say.textContent : '',
    input: (document.getElementById('input') || {}).value,
    otherFill: other ? rgb(getComputedStyle(other).backgroundColor) : null,
    em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    /* The folded row's parts that show: the headers, the waiting words and the fold button, and the card's box. */
    row: (() => {
      const box = (e) => { const b = e.getBoundingClientRect(); return { name: e.className, x: b.left, y: b.top, right: b.right, bottom: b.bottom, mid: b.top + b.height / 2 }; };
      const parts = [...card.querySelectorAll('.q-tab, .q-card-wait, .q-card-fold')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden');
      return { card: box(card), parts: parts.map(box), waitCut: !!wait && wait.scrollWidth > wait.clientWidth + 1 };
    })(),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-keys-fold');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    await theme('Default Dark Modern');
    check(!!(await until(() => c.f.evaluate(() => document.body.classList.contains('vscode-dark')), 15000, 200)), 'the page follows Dark Modern');
    const now = () => c.f.evaluate(readCard);
    const when = (test, ms = 15000) => until(async () => { const r = await now(); return r && test(r) ? r : null; }, ms, 50);
    const answerRow = (label) => c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: label }).first();
    const focusAnswer = (label) => answerRow(label).locator('input').first().focus();
    const tab = (name) => c.f.locator(`${CARD} .q-tab`, { hasText: name }).first();
    const away = async () => { const b = await c.f.locator(`${CARD} .q-field:not([hidden]) legend`).first().boundingBox(); if (b) await page.mouse.move(b.x + 4, b.y + b.height / 2); };

    await c.send('[turn:claude-ask-three] Ask three questions.');
    if (!check(!!(await when((r) => r.shown === DRINK.question)), 'the turn asks three questions, the card on the first', await now())) return;

    // K1. Left and Right with a key held.
    for (const [combo, to, from] of [['Shift+ArrowRight', SIDES, DRINK], ['Control+ArrowLeft', DRINK, SIDES], ['Alt+ArrowRight', SIDES, DRINK], ['Shift+ArrowLeft', DRINK, SIDES]]) {
      await focusAnswer(from.options[0].label);
      await page.keyboard.press(combo);
      const r = await when((x) => x.shown === to.question);
      check(!!r && r.focus === `answer:${to.options[0].label}` && !r.picked.length, `${combo} on "${from.options[0].label}" turns to ${to.header} with the focus on "${to.options[0].label}", picking nothing`, r || await now());
    }

    // K2. The 300 ms after a pick.
    const timeline = await c.f.evaluate(async ([sel, tea, coffee]) => {
      const card = document.querySelector(sel);
      const row = (w) => [...card.querySelectorAll('.q-field:not([hidden]) label.q-option')].find((l) => l.textContent.includes(w));
      const words = (l) => (l.querySelector(':scope > span:not(.q-num):not(.q-hint)') || {}).textContent || '';
      const snap = () => ({ shown: [...card.querySelectorAll('.q-field')].findIndex((b) => !b.hidden), marked: [...card.querySelectorAll('.q-option.q-confirming')].map(words),
        nextOff: card.querySelector('button.q-submit').disabled });
      row(tea).querySelector('input').click();
      const a = snap();
      row(coffee).querySelector('input').click();
      const b = snap();
      const t0 = performance.now();
      while (snap().shown === 0 && performance.now() - t0 < 2000) await new Promise((r) => setTimeout(r, 10));
      return { afterFirst: a, afterSecond: b, picked: words([...card.querySelectorAll('.q-field')][0].querySelector('input:checked').closest('.q-option')), after: snap() };
    }, [CARD, DRINK.options[0].label, DRINK.options[1].label]);
    check(timeline.afterFirst.nextOff && timeline.afterFirst.marked.join() === DRINK.options[0].label, `a pick of "${DRINK.options[0].label}" on the unanswered Drink marks it, and Next question cannot be pressed while the card waits to go on`, timeline);
    check(timeline.afterSecond.marked.join() === DRINK.options[0].label && timeline.picked === DRINK.options[1].label && timeline.after.shown === 1,
      `a second pick, "${DRINK.options[1].label}", is the answer while the mark stays on the first pick; the card then goes on to Sides`, timeline);
    const jump = await c.f.evaluate(async ([sel, tea]) => {
      const card = document.querySelector(sel);
      const tabs = [...card.querySelectorAll('.q-tab')];
      tabs[0].click();
      const row = [...card.querySelectorAll('.q-field:not([hidden]) label.q-option')].find((l) => l.textContent.includes(tea));
      row.querySelector('input').click();
      const changed = !card.querySelector('button.q-submit').disabled;
      tabs[2].click();
      const shownNow = [...card.querySelectorAll('.q-field')].findIndex((b) => !b.hidden);
      const t0 = performance.now();
      while ([...card.querySelectorAll('.q-field')].findIndex((b) => !b.hidden) === 2 && performance.now() - t0 < 2000) await new Promise((r) => setTimeout(r, 10));
      return { changed, shownNow, then: [...card.querySelectorAll('.q-field')].findIndex((b) => !b.hidden) };
    }, [CARD, DRINK.options[0].label]);
    check(jump.changed && jump.shownNow === 2 && jump.then === 1, 'a pick that changes Drink\'s answer leaves Next question to be pressed; the header Color shown in the 300 ms, the card then goes on from Drink to Sides', jump);

    // K3. Folding.
    const fold = c.f.locator(`${CARD} .q-card-fold`).first();
    await focusAnswer(SIDES.options[0].label);
    const fb = await fold.boundingBox();
    await page.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
    const folded = await when((r) => r.folded && r.focus === 'box');
    check(!!folded, 'a click of the mouse on the fold button folds the card and hands the focus on to the message box', folded || await now());
    if (folded) {
      check(folded.close === 'none' && folded.wait && folded.wait.display === 'flex' && folded.wait.width > 100 && /Waiting for your answer…/.test(folded.wait.words)
        && folded.wait.color === folded.quiet && parseFloat(folded.wait.size) >= folded.em * 0.75 && parseFloat(folded.wait.size) <= folded.em + tol(0.5),
      'folded, the card has no ×, says "Waiting for your answer…" in the quiet ink, no larger than the chat\'s words, beside its fold button', folded);
      /* Folded to one row: its parts on one line, whole, clear of each other and inside the card, which is no taller than
         a few lines of the chat's words. */
      const parts = folded.row.parts, mids = parts.map((p) => p.mid);
      const apart = parts.every((a, i) => parts.every((b, j) => j <= i || Math.min(a.right, b.right) - Math.max(a.x, b.x) <= 0.5));
      const inCard = parts.every((p) => p.x >= folded.row.card.x - tol(0.5) && p.right <= folded.row.card.right + tol(0.5) && p.y >= folded.row.card.y - tol(0.5) && p.bottom <= folded.row.card.bottom + tol(0.5));
      check(parts.length >= 3 && Math.max(...mids) - Math.min(...mids) <= 2 && apart && inCard && !folded.row.waitCut && folded.height <= folded.em * 4,
        'folded, the card is one row: its headers, the waiting words and the fold button on one line, whole, clear of each other and inside the card', folded.row);
      check(!!(await when((r) => r.said === 'Waiting for your answer. The message box is back.')), 'a screen reader is told the message box is back', await now());
    }
    await pointerAway(page, c.f, until);
    await shot('claude-ask-keys-fold-01-folded-dark', { features: ['claude-ask-keys-fold'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern. Right above the message box the question card folded to one thin row: a small blue dot, the headers "Drink", "Sides" (underlined) and "Color", then at the right end "Waiting for your answer…" in grey and the fold arrow. The message box under it has the focus. Not: a × at the right end, the card\'s edge in the focus colour, a question or its answers under the row.' });
    await tab(SIDES.header).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowLeft');
    const still = await now();
    check(!!still && still.folded && still.shown === SIDES.question, 'Left and Right on a header of the folded card turn nothing', still);
    await fold.focus();
    await page.keyboard.press('Enter');
    check(!!(await when((r) => !r.folded)), 'Enter on the fold button opens the card');
    await page.keyboard.press('Enter');
    const keyFold = await when((r) => r.folded);
    check(!!keyFold && keyFold.focus.includes('q-card-fold'), 'Enter on the fold button folds the card again, the focus staying on the fold button', keyFold);
    await page.keyboard.press('x');
    const typed = await when((r) => r.focus === 'box' && r.input === 'x');
    check(!!typed, 'a letter typed on the folded card goes into the message box', typed || await now());
    await c.f.fill('#input', '');
    await tab(DRINK.header).click();
    check(!!(await when((r) => !r.folded && r.shown === DRINK.question)), 'a click on a header of the folded card opens it on that question');

    // K4. Other on Drink, the pointer away.
    await answerRow('Other').click();
    await away();
    const other = await when((r) => r.otherFill !== null && r.picked.includes('Other'));
    check(!!other && other.otherFill === 'rgba(0, 0, 0, 0)', 'Other picked on Drink, its row has no fill with the pointer away', other);

    // K5. Enter on the answer of several just unticked.
    await answerRow(DRINK.options[0].label).click();
    check(!!(await when((r) => r.shown === SIDES.question)), `"${DRINK.options[0].label}" answering Drink, the card goes on to Sides`, await now());
    await tab(COLOR.header).click();
    await answerRow(COLOR.options[0].label).click();
    await tab(SIDES.header).click();
    await answerRow(SIDES.options[0].label).click();
    await answerRow(SIDES.options[1].label).click();
    await answerRow(SIDES.options[1].label).click();
    const unticked = await when((r) => r.picked.includes(SIDES.options[0].label) && !r.picked.includes(SIDES.options[1].label));
    check(!!unticked && unticked.focus === `answer:${SIDES.options[1].label}`, `"${SIDES.options[1].label}" ticked and unticked again, the focus on it`, unticked || await now());
    await page.keyboard.press('Enter');
    const sent = await c.ended(ASK.done);
    const sides = (log) => { const m = new RegExp(`${SIDES.header}=\\[([^\\]]*)\\]`).exec(log || ''); return m ? m[1].split(/,\s*/).filter(Boolean) : null; };
    check(!!sent && JSON.stringify(sides(sent.log.slice(sent.log.lastIndexOf(ASK.done)))) === JSON.stringify([SIDES.options[0].label]), `Enter on "${SIDES.options[1].label}" just unticked sends the answers without ticking it again: Sides is "${SIDES.options[0].label}" alone`, sent && sent.log.slice(-300));

    // K5b. A second card: Enter on an answer of several ticked sends it with the others.
    await c.send('[turn:claude-ask-three] Ask three questions again.');
    if (!check(!!(await when((r) => r.shown === DRINK.question)), 'the second turn asks the three questions again', await now())) return;
    await answerRow(DRINK.options[1].label).click();
    await when((r) => r.shown === SIDES.question);
    await tab(COLOR.header).click();
    await answerRow(COLOR.options[1].label).click();
    await tab(SIDES.header).click();
    await answerRow(SIDES.options[0].label).click();
    await answerRow(SIDES.options[2].label).click();
    await focusAnswer(SIDES.options[2].label);
    await page.keyboard.press('Enter');
    const sent2 = await until(async () => { const s = await c.state(); return s && s.status === 'idle' && s.log.split(ASK.done).length > 2 ? s : null; }, 60000, 300);
    const tail = sent2 ? sent2.log.slice(sent2.log.lastIndexOf(ASK.done)) : '';
    check(JSON.stringify((sides(tail) || []).sort()) === JSON.stringify([SIDES.options[0].label, SIDES.options[2].label].sort()), `Enter on "${SIDES.options[2].label}" ticked sends it with "${SIDES.options[0].label}"`, tail || (sent2 && sent2.log.slice(-300)));
    common.drewCleanly(check, sent2, 'the question card\'s keys and folding');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCard };
