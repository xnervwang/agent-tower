// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room of Claude Code's question card over the message box, as on the Claude Code panel's new look
 * (media/claude-ask-room.js and .css), for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-ask-long.js, two questions long enough to scroll):
 *   R1  only the questions' box scrolls: the card does not, its headers and main button stay in view with the box at its
 *       end; the card's view is its column's height minus the bar's other blocks under the log, the same however tall
 *       the card is, and its room and the box's height are the panel's sums for it, within half a pixel (a screen pixel
 *       in a zoomed-out window, where the box scrolls and the blocks are laid by whole screen pixels, lib/screen-px.js)
 *   R2  with answers cut at the box's foot, the row under it says how many ("N more options" and a down arrow), hidden
 *       from a screen reader; the hairline at the box's foot is in the quiet ink; a click on the row's button scrolls
 *       the box on to the first answer cut, 16px under its top, the focus staying where it was
 *   R3  in Light Modern the same, the box at its end: its top hairline in the quiet ink
 *   R4  in a window 600px high the card is under the steps 600, 480 and 400 of its view and its sums follow them; in
 *       windows whose view is under 360, 330 and 300 it is 8px over and under what is in it, its height at most the
 *       panel's sum for each step, its hint 6px under the main button or, under 330 while the questions' box scrolls,
 *       left out for the box, which then takes the room minus 5.8 of its lines. Under 330 a card at least 868px wide
 *       has its answers' words beside their names, in one column, and takes its room: under 300 it leaves the panel's
 *       64px less what the chat's lines leave unused around it and reaches 6px less the room under the message box
 *       (16px, 8px on a page at most 350px high) nearer the box; narrowed under 868px it keeps its words under the
 *       names and its place
 *   R5  answered, the card goes back to the log with no row, no view and no marks
 * While it holds the card the page's body is marked (cc-ask-held) and the page itself does not scroll, so that the
 * window shrinking to 600px shows no scroll bar of the page's own for a frame and the page logs no error; answered, the
 * mark goes. After each scroll, click or resize the test waits until the page shows its effect; the theme, the window's
 * size and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { ASK } = require('../helper/stand-in-turns/claude-ask-long');

const [ALPHA] = ASK.questions;
const CARD = '.question.cc-ask.docked:not(.settled)';

/* In the page: the open card, its box and the row under it, what the panel's sums give for them, and their inks. */
function readRoom() {
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const form = card.querySelector('.q-form');
  const field = [...form.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const cs = getComputedStyle(card);
  const fs = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const view = parseFloat(card.style.getPropertyValue('--view'));
  const under = (card.getAttribute('data-view-under') || '').split(' ').filter(Boolean).map(Number);
  const around = under.includes(360) ? 74 : under.includes(400) ? 82 : under.includes(600) ? 90 : 118;
  const room = Math.max(view * 0.7, Math.min(36 * fs, view - around));
  const row = card.querySelector('.q-more-options');
  const countRow = row && !under.includes(360) ? Math.round(1.7 * fs - 8) : 0;
  const em = fs * 1.1;
  const listCap = Math.max(view * 0.5, view - 25 * em, 17 * em);
  const text = card.hasAttribute('data-question-text');
  /* The row of the card's second answer, "Yes, and don't ask again", while the card has one: the room the box gives up
     for it, as tall as the answer and the gap over it. */
  const always = card.querySelector('.perm-actions button.q-always');
  const alwaysRow = always && !always.hidden && always.getClientRects().length ? always.getBoundingClientRect().height + (parseFloat(getComputedStyle(always.parentElement).rowGap) || 0) : 0;
  const boxCap = (text ? Math.max(4 * em, room - 8.5 * em) : Math.min(Math.max(4 * em, room - 8.5 * em), Math.max(4 * em, listCap))) - countRow - alwaysRow;
  const top = form.getBoundingClientRect().top + form.clientTop;
  const labels = [...field.querySelectorAll('.q-option > span:not(.q-num):not(.q-hint)')].map((s) => s.getBoundingClientRect());
  const answers = [...field.querySelectorAll('.q-option')].map((s) => s.getBoundingClientRect());
  const below = labels.filter((r) => r.bottom > top + form.clientHeight + 1).length;
  const above = labels.filter((r) => r.top < top - 1).length;
  const cut = answers.find((r) => r.bottom > top + form.clientHeight + 1);
  const by = (cut ? cut.top : top) - top - 16;
  const step = row && row.querySelector('.q-more-step');
  const rgb = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; return x.fillStyle; };
  const ink = (v) => { const s = document.createElement('span'); s.style.color = `var(${v})`; card.append(s); const c = getComputedStyle(s).color; s.remove(); return rgb(c); };
  const inView = (e) => { const b = e.getBoundingClientRect(); const v = card.getBoundingClientRect(); return b.top >= v.top - 0.5 && b.bottom <= v.bottom + 0.5 && b.bottom <= innerHeight + 0.5; };
  const fcs = getComputedStyle(form);
  const a = document.activeElement;
  return {
    question: field ? (field.querySelector('legend') || {}).textContent : '',
    view, viewFor: window.ClaudeAskRoom ? window.ClaudeAskRoom.viewFor(card, document) : null, under, text, laid: card.hasAttribute('data-view-under'),
    cardMax: parseFloat(cs.maxHeight), roomWant: room + 22, cardScrolls: card.scrollHeight > card.clientHeight + 1,
    boxMax: parseFloat(fcs.maxHeight), boxWant: boxCap, boxScrolls: form.scrollHeight > form.clientHeight + 1,
    boxTop: form.scrollTop, boxEnd: form.scrollHeight - form.clientHeight, stepWant: Math.min(form.scrollHeight - form.clientHeight, form.scrollTop + (below > 0 ? (by > 16 ? by : form.clientHeight - 32) : -form.scrollTop)),
    above, below, headSeen: inView(card.querySelector('.q-card-head')), buttonSeen: inView(card.querySelector('button.q-submit')),
    marks: [form.classList.contains('q-more-above'), form.classList.contains('q-more-below')],
    topLine: rgb(fcs.borderTopColor), footLine: rgb(fcs.borderBottomColor), quiet: ink('--at-ink-quiet'), mask: fcs.maskImage,
    row: row && { hidden: row.getAttribute('aria-hidden'), height: row.getBoundingClientRect().height, countRow, words: step ? step.textContent : '',
      arrow: step && step.querySelector('.q-more-arrow') ? step.querySelector('.q-more-arrow').className : '', after: row.previousElementSibling === form },
    focus: a ? `${a.tagName}.${a.className}${a.value ? `:${a.value}` : ''}` : '',
    low: lowOf(),
  };
  /* How the panel narrows the card on a low view (under 360, 330 and 300): its padding, its hint, whether the hint was
     left out to give the box room, the card's and the box's greatest heights, and how far its foot is over the message
     box's top edge, with what the panel's sums give for them. */
  function lowOf() {
    const hint = card.querySelector('.prompt-hint');
    const hs = hint ? getComputedStyle(hint) : null;
    const box = document.getElementById('composer');
    const unused = Math.min(9, Math.max(0, 3 * fs - 30));
    /* A card under 330 at least 868px wide shows its answers' descriptions beside their names and takes its room. */
    const wide = under.includes(330) && card.offsetWidth >= 868;
    const takes = wide && under.includes(300);
    const around300 = takes ? 64 - unused : around;
    const roomLow = Math.max(view * 0.7, Math.min(36 * fs, view - around300));
    const pad = under.includes(360) ? 8 : 10;
    const noHint = card.hasAttribute('data-no-hint');
    const answers = [...field.querySelectorAll('.q-option')].filter((o) => o.querySelector('.q-hint')).slice(0, 2).map((o) => {
      const n = o.querySelector('span:not(.q-num):not(.q-hint)').getBoundingClientRect(), h = o.querySelector('.q-hint').getBoundingClientRect();
      return { name: [n.left, n.top, n.right], words: [h.left, h.top] };
    });
    return {
      pad: [parseFloat(cs.paddingTop), parseFloat(cs.paddingBottom)], padWant: pad, hint: hs && { display: hs.display, top: hs.marginTop }, noHint,
      maxWant: (takes ? Math.max(view * 0.7, roomLow - unused) : roomLow) + 2 * (pad + 1),
      boxWant: under.includes(330) ? Math.max(4 * em, roomLow - (noHint ? 5.8 : 7.5) * em) - alwaysRow : null,
      gap: box ? box.getBoundingClientRect().top - card.getBoundingClientRect().bottom : null,
      wide, takes, width: card.offsetWidth, beside: card.hasAttribute('data-notes-beside'), takesMark: card.hasAttribute('data-takes-room'), answers,
      belowBox: innerHeight <= 350 ? 8 : 16,
    };
  }
}

let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const wordsFor = (n) => `${n} more option${n === 1 ? '' : 's'}`;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const dots = (v) => (PX > 1 ? Math.round(v / PX) : v);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-room');
  if (!c) return;
  const EDITOR = common.EDITOR;
  let sized = null;
  try {
    const inTheme = async (id, kind) => {
      await theme(id);
      check(!!(await until(() => c.f.evaluate((k) => document.body.classList.contains(k), kind), 15000, 200)), `the page follows ${id}`);
    };
    const now = () => c.f.evaluate(readRoom);
    const when = (test, ms = 15000) => until(async () => { const r = await now(); return r && test(r) ? r : null; }, ms, 50);
    const boxTo = async (to) => {
      await c.f.evaluate(([sel, v]) => { const f = document.querySelector(sel).querySelector('.q-form'); f.scrollTop = v === null ? f.scrollHeight : v; }, [CARD, to]);
      return when((r) => (to === null ? near(r.boxTop, r.boxEnd) : near(r.boxTop, Math.min(to, r.boxEnd))) && r.marks[0] === r.boxTop > 0);
    };
    /* The sums of the card and its box as the panel works them out. */
    const sums = (r, where) => {
      check(near(r.view, r.viewFor, 1.5) && r.view > 300, `${where}: the card's view is the column it stands in less the other blocks of the bar under the log (${r.view}px)`, { view: r.view, viewFor: r.viewFor });
      check(near(r.cardMax, r.roomWant) && near(r.boxMax, r.boxWant), `${where}: the card is at most its room and the questions' box at most the room less 8.5 of its lines and the row under it, as the panel's are`,
        { cardMax: r.cardMax, want: r.roomWant, boxMax: r.boxMax, boxWant: r.boxWant, under: r.under, text: r.text });
    };

    await inTheme('Default Dark Modern', 'vscode-dark');
    await c.send('[turn:claude-ask-long] Ask two long questions.');
    /* Once the card is laid out for its view (data-view-under is on it). */
    const first = await when((x) => x.question === ALPHA.question && x.boxScrolls && x.view > 0 && Array.isArray(x.under) && x.laid);
    if (!check(!!first, 'the turn asks two long questions, the card on the first with its questions\' box able to scroll', first || await now())) return;

    // R1. Only the questions' box scrolls.
    sums(first, 'Dark Modern');
    check(!first.cardScrolls && first.text, 'the card itself does not scroll, and the long question is one with words besides its title', first);
    const end = await boxTo(null);
    check(!!end && end.headSeen && end.buttonSeen && end.marks[0], 'the questions scrolled to their end, the headers and the main button stay in view', end || await now());

    // R2. The row under the box.
    const top = await boxTo(0);
    const r2 = top && await when((x) => !!x.row && x.row.words === wordsFor(x.below));
    if (check(!!r2 && r2.below > 0 && r2.row.after && r2.row.hidden === 'true' && /arrow-down/.test(r2.row.arrow) && near(r2.row.height, r2.row.countRow),
      'with answers cut at the box\'s foot, the row right under it says how many ("N more options" and a down arrow), hidden from a screen reader, 1.7 lines less 8px high', r2 || await now())) {
      check(r2.marks[1] && !r2.marks[0] && r2.footLine === r2.quiet && /gradient/.test(r2.mask), 'the box is marked as having more below: its foot hairline in the quiet ink, its words fading there', r2);
      await shot('claude-ask-room-01-dark', { features: ['claude-ask-room'], part: EDITOR,
        expect: `A Claude Code tab in Dark Modern with the question card over the message box: the headers "Alpha" and "Beta" in its first row, the long question's first lines under them in a box with its own thin scroll bar at the right, a grey hairline at the box's foot, then a small row "${r2.row.words}" with a down arrow, and the main button under it. Not: a scroll bar for the whole card, the headers or the main button out of sight, the question's words running under the main button.` });
      const focusWas = r2.focus;
      const b = await c.f.locator(`${CARD} .q-more-step`).first().boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      const stepped = await when((x) => x.boxTop > 0 && near(x.boxTop, r2.stepWant, 1));
      check(!!stepped && stepped.focus === focusWas, `a click on "${r2.row.words}" scrolls the box on to the first answer cut, 16px under its top (to ${r2.stepWant}px), the focus staying where it was`, stepped || await now());
    }

    // R3. Light Modern, the box at its end.
    await inTheme('Default Light Modern', 'vscode-light');
    const lightEnd = await boxTo(null);
    check(!!lightEnd && lightEnd.marks[0] && lightEnd.topLine === lightEnd.quiet && (!lightEnd.row || lightEnd.row.words === (lightEnd.below ? wordsFor(lightEnd.below) : lightEnd.above ? wordsFor(lightEnd.above) : '')),
      'Light Modern, the box at its end: its top hairline in the quiet ink, the row saying what is left above or nothing', lightEnd || await now());
    await shot('claude-ask-room-02-light', { features: ['claude-ask-room'], part: EDITOR,
      expect: 'The same card in Light Modern on a white page, its questions\' box scrolled to its end: the headers still in the card\'s first row, a grey hairline at the box\'s top with the words above fading under it, the answers "Alpha one" to "Alpha four" and Other at the box\'s foot, the main button under the box. Not: the headers scrolled away, a scroll bar for the whole card.' });

    // R4. A window 600px high.
    await inTheme('Default Dark Modern', 'vscode-dark');
    const at = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
    sized = at;
    await page.setViewportSize({ width: dots(at[0]), height: dots(600) });
    await until(async () => SP.near(await page.evaluate(() => window.innerHeight), 600, PX, 1) || null, 5000, 100);
    const low = await when((x) => x.under.includes(600) && near(x.view, x.viewFor));
    if (check(!!low, 'in a window 600px high the card is under the steps of its view below 600', low || await now())) sums(low, 'a window 600px high');
    const still = await c.f.evaluate(() => ({ held: document.body.classList.contains('cc-ask-held'), overflow: getComputedStyle(document.body).overflow,
      scrolled: document.scrollingElement ? document.scrollingElement.scrollTop : 0, bar: document.scrollingElement ? document.scrollingElement.clientWidth === innerWidth : true }));
    check(still.held && still.overflow === 'hidden' && still.scrolled === 0 && still.bar,
      'while it holds the card the page itself does not scroll: no scroll bar of its own as the window shrinks', still);
    // R4b. Windows whose view is under 360, 330 and 300.
    const over = (await now()).low.gap;
    const offset = at[1] - first.view;
    let shotLow = false;
    /* The last case: the window narrowed until the card is about 760px wide, under the 868px of a wide card. */
    let cardWidth = 0;
    for (const [aim, step, narrow] of [[345, 360], [315, 330], [285, 300], [285, 300, true]]) {
      const width = narrow ? at[0] - Math.max(0, cardWidth - 760) : at[0];
      await page.setViewportSize({ width: dots(width), height: dots(aim + offset) });
      const y = await when((x) => x.under.includes(step) && near(x.view, x.viewFor, 1.5) && x.under.length === 1 + [600, 480, 400, 360, 330, 300].indexOf(step) && (!narrow || x.low.width < 868));
      if (!check(!!y, `in a window whose view is about ${aim}px${narrow ? ', narrowed,' : ''} the card is under the step ${step} of its view`, y || await now())) continue;
      const L = y.low;
      cardWidth = L.width;
      check(near(L.pad[0], 8) && near(L.pad[1], 8) && near(y.cardMax, L.maxWant) && !!L.hint && (L.noHint ? L.hint.display === 'none' : L.hint.top === '6px'),
        `at the view ${y.view}px the card has 8px of padding over and under its contents, at most ${Math.round(L.maxWant * 10) / 10}px high, its hint ${L.noHint ? 'left out' : '6px under the main button'}`,
        { pad: L.pad, max: y.cardMax, want: L.maxWant, hint: L.hint, noHint: L.noHint, under: y.under });
      if (step <= 330) {
        check(L.noHint || !y.boxScrolls, `at the view ${y.view}px the hint is left out for the questions' box while it scrolls`, { noHint: L.noHint, scrolls: y.boxScrolls });
        check(near(y.boxMax, L.boxWant), `at the view ${y.view}px the questions' box is at most the room less ${L.noHint ? 5.8 : 7.5} of its lines`, { boxMax: y.boxMax, want: L.boxWant });
      }
      if (step <= 330) {
        const [a1, a2] = L.answers;
        check(L.beside === L.wide && L.takesMark === L.wide && (!L.wide || (!!a1 && !!a2 && a1.words[0] > a1.name[2] - 0.5 && Math.abs(a1.words[1] - a1.name[1]) < 3 && near(a1.words[0], a2.words[0]))),
          `at the view ${y.view}px on a card ${L.width}px wide the answers' words are ${L.wide ? 'on their lines, beside their names, in one column' : 'under their names'}`, { wide: L.wide, beside: L.beside, takes: L.takesMark, answers: L.answers });
      }
      if (step === 300) {
        check(near(L.gap, L.takes ? over + 6 - L.belowBox : over), `at the view ${y.view}px the card ${L.takes ? `reaches ${L.belowBox - 6}px nearer the message box` : 'keeps its place over the message box'}`, { gap: L.gap, over, takes: L.takes, belowBox: L.belowBox });
        if (!shotLow) {
          shotLow = true;
          await shot('claude-ask-room-03-low', { features: ['claude-ask-room-low'], part: EDITOR,
            expect: `A Claude Code tab in Dark Modern, very low, with the question card over the message box: its headers "Alpha" and "Beta", a short box of the first question's words that scrolls (its answers, further down the box, each on one line with its words at the right of its name), and the main button right under the box near the card's foot; no "Esc to cancel" line under the button. The card's lower edge meets the message box's top edge, a few pixels over or under it. Not: the main button cut off, a line of hints under it.` });
        }
      }
    }
    await page.setViewportSize({ width: dots(sized[0]), height: dots(sized[1]) });
    await until(async () => SP.near(await page.evaluate(() => window.innerHeight), sized[1], PX, 1) || null, 5000, 100);
    sized = null;

    // R5. Answered.
    for (const q of ASK.questions) {
      await c.f.locator(`${CARD} .q-tab`, { hasText: q.header }).first().click();
      await c.f.locator(`${CARD} .q-field:not([hidden]) label.q-option`, { hasText: q.options[0].label }).first().click();
    }
    await c.f.locator(`${CARD} button.q-submit`, { hasText: 'Submit answers' }).first().click();
    const ended = await c.ended(ASK.done);
    const left = await c.f.evaluate(() => { const card = document.querySelector('.question.cc-ask.settled'); return card && { row: !!card.querySelector('.q-more-options'), view: card.style.getPropertyValue('--view'), under: card.getAttribute('data-view-under'), marks: card.querySelector('.q-form').className }; });
    check(!!ended && !!left && !left.row && !left.view && left.under === null && !/q-more-/.test(left.marks), 'answered, the card goes back to the log with no row, view or marks of the room', left);
    const free = await c.f.evaluate(() => ({ held: document.body.classList.contains('cc-ask-held'), overflow: getComputedStyle(document.body).overflow }));
    check(!free.held && free.overflow !== 'hidden', 'and the page no longer holds a card', free);
    common.drewCleanly(check, ended, 'the question card\'s room');
  } finally {
    if (sized) await page.setViewportSize({ width: dots(sized[0]), height: dots(sized[1]) }).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRoom };
