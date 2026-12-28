// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow keys on Claude Code's question card, as the Claude Code panel's new look takes them (media/chat.js
 * ccAskCard), for test/vscode/chat/run.js on the stand-in claude program (the two questions of
 * helper/stand-in-turns/claude-ask-count.js), in Dark Modern, Light Modern and Default High Contrast:
 *   Down from the headers   the focus on the first answer of the question shown, ringed 1px inside its edge in the
 *                           page's accent (2px of the focus colour in high contrast), nothing picked
 *   Up and Down             from answer to answer, Other among them, round from the last to the first and back,
 *                           nothing picked, Other's box not opened, the card staying on its question
 *   Left on the first       nothing: the focus stays, nothing picked
 * and then in Dark Modern: Enter on an answer not picked picks it and the card goes on to the next question; there Right
 * on the last question does nothing; Space picks; Enter on the picked answer sends both answers. Colours are worked out
 * in the page from the theme's colours with the panel's formulas (claude-styleset.js EXPECT), a channel off by one at
 * most; lengths within half a pixel. The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const CARD = '.question.cc-ask.docked:not(.settled)';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
/* The ring's colour in each theme: the page's accent in a dark or light theme, the focus colour in high contrast. */
const RING = Object.freeze({ dark: { ring: EXPECT.dark.accent, quiet: EXPECT.dark.quiet, P: EXPECT.dark.P }, light: { ring: EXPECT.light.accent, quiet: EXPECT.light.quiet, P: EXPECT.light.P },
  hc: { ring: 'var(--vscode-focusBorder)' } });

/* In the page: the open question card's question shown, its answers, its headers and where the focus is. */
function readArrows() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  if (!box) return null;
  const rows = [...box.querySelectorAll('.q-option')];
  const a = document.activeElement;
  const other = box.querySelector('input.q-other');
  const submit = card.querySelector('.perm-actions button.q-submit');
  return {
    theme: document.body.className, question: (box.querySelector('legend') || {}).textContent || '',
    focused: a && a.closest ? rows.indexOf(a.closest('.q-option')) : -1, focusOn: a ? `${a.tagName}${a.type ? `:${a.type}` : ''}` : '',
    focusVisible: !!a && a.matches(':focus-visible'),
    rows: rows.map((r) => {
      const c = getComputedStyle(r);
      const i = r.querySelector('input:not(.q-other)');
      return { name: (r.querySelector('input:not(.q-other) + span') || r.querySelector('.q-other-name') || {}).textContent || '', checked: !!i && i.checked,
        ring: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) } };
    }),
    otherOpen: !!other && other.getClientRects().length > 0,
    tabs: [...card.querySelectorAll('.q-tab')].map((t) => ({ label: t.textContent.trim(), active: t.classList.contains('active'), answered: t.classList.contains('answered') })),
    submit: submit ? { label: [...submit.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), disabled: submit.disabled } : null,
  };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-arrows');
  if (!c) return;
  const EDITOR = common.EDITOR;
  const [Q0, Q1] = ASK.questions.map((q) => q.question);
  try {
    await c.send('[turn:claude-ask-count] Ask two questions.');
    /* The card once `want` holds for what it shows, or null after `ms`. */
    const card = (want, ms = 10000) => until(async () => { const r = await c.f.evaluate(readArrows); return r && want(r) ? r : null; }, ms, 100);
    const first = await card((r) => r.question === Q0, 30000);
    if (!check(!!first && first.rows.length === 3 && first.rows.every((r) => !r.checked), `the turn asks two questions, the card on ${Q0} with nothing picked`, first)) return;
    const press = (k) => page.keyboard.press(k);
    const none = (r) => r.rows.every((x) => !x.checked) && r.tabs.every((x) => !x.answered);
    /* The ring of the answer with the focus as the keys leave it, and no other answer ringed. */
    const ringed = (r, name, want) => {
      const row = r.rows[r.focused];
      const [w, off] = name === 'hc' ? [2, -2] : [1, -1];
      return !!row && r.focusVisible && row.ring.style === 'solid' && near(row.ring.width, w) && near(row.ring.offset, off) && same(row.ring.color, want.ring)
        && r.rows.every((x, i) => i === r.focused || x.ring.style === 'none');
    };

    let wasRing = null;
    for (const [name, id, kind] of THEMES) {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k), kind))) return null;
        const w = await c.f.evaluate(inks, RING[name]);
        return w.ring && !same(w.ring, wasRing) ? w : null;
      }, 15000, 200);
      if (!check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      wasRing = want.ring;

      /* From the Drink header Down goes to the first answer: ringed, nothing picked. */
      await c.f.locator(`${CARD} .q-tab`, { hasText: ASK.questions[0].header }).first().click();
      await pointerAway(page, c.f, until);
      await press('ArrowDown');
      const down = await card((r) => r.question === Q0 && r.focused === 0);
      check(!!down && down.focusOn === 'INPUT:radio' && none(down), `${name}: Down from the Drink header puts the focus on Tea, the first answer, and picks nothing`, down || await c.f.evaluate(readArrows));
      check(!!down && ringed(down, name, want), `${name}: Tea ringed ${name === 'hc' ? '2px in the focus colour' : '1px in the page\'s accent'} inside its edge, no other answer ringed`, { row: down && down.rows[down.focused], focusVisible: down && down.focusVisible, want: want.ring });

      /* Up and Down go from answer to answer, Other among them, round from the last to the first and back. */
      await press('ArrowDown');
      const coffee = await card((r) => r.focused === 1);
      check(!!coffee && coffee.question === Q0 && none(coffee) && ringed(coffee, name, want), `${name}: Down moves the focus and the ring to Coffee, nothing picked, still on ${Q0}`, coffee || await c.f.evaluate(readArrows));
      if (name === 'dark') {
        await shot('claude-ask-arrows-01-dark', { features: ['claude-ask-arrows'], part: EDITOR,
          expect: `A Claude Code tab in Dark Modern, the question card over the message box on "${Q0}" with the headers "○ Drink" and "○ Color". The second answer "2 Coffee" has a thin blue ring 1px inside its edge; all three round buttons, Tea's, Coffee's and Other's, are empty. Not: a picked round button, a ring on another answer or on a round button, the ring grey, or the card on its second question.` });
      } else if (name === 'light') {
        await shot('claude-ask-arrows-02-light', { features: ['claude-ask-arrows'], part: EDITOR,
          expect: `The same card in Light Modern on a white page: "2 Coffee" ringed 1px in a blue inside its edge, every round button empty, the card still on "${Q0}". Not: a picked round button, a grey ring, or the card on its second question.` });
      } else {
        await shot('claude-ask-arrows-03-hc', { features: ['claude-ask-arrows'], part: EDITOR,
          expect: `The same card in Default High Contrast on a black page: "2 Coffee" inside a 2px ring of the theme's focus colour (orange), every round button an empty black circle, the card still on "${Q0}". Not: a filled round button, a ring on another answer, or the card on its second question.` });
      }
      await press('ArrowDown');
      const other = await card((r) => r.focused === 2);
      check(!!other && none(other) && !other.otherOpen && ringed(other, name, want), `${name}: Down again to Other, which is not picked and does not open its box`, other || await c.f.evaluate(readArrows));
      await press('ArrowDown');
      const round = await card((r) => r.focused === 0);
      check(!!round && none(round) && round.question === Q0, `${name}: Down on Other, the last, goes round to Tea`, round || await c.f.evaluate(readArrows));
      await press('ArrowUp');
      const back = await card((r) => r.focused === 2);
      check(!!back && none(back) && !back.otherOpen, `${name}: Up on Tea, the first, goes round to Other`, back || await c.f.evaluate(readArrows));
      await press('ArrowUp');
      const up = await card((r) => r.focused === 1);
      check(!!up && none(up) && ringed(up, name, want), `${name}: Up moves back to Coffee, nothing picked`, up || await c.f.evaluate(readArrows));
      /* Left on the first question has no question to go to: the focus stays and nothing is picked. */
      await press('ArrowLeft');
      const left = await c.f.evaluate(readArrows);
      check(!!left && left.question === Q0 && left.focused === 1 && none(left), `${name}: Left on the first question does nothing, the focus staying on Coffee`, left);
    }

    /* Back in Dark Modern: Enter picks the answer with the focus and the card goes on to the second question. */
    await theme('Default Dark Modern');
    await until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    await press('Enter');
    const picked = await card((r) => r.question === Q1);
    const coffee = picked && picked.tabs[0];
    check(!!picked && !!coffee && coffee.answered && picked.focused === 0 && picked.rows.every((r) => !r.checked),
      `Enter on Coffee picks it and the card goes on to ${Q1}, the focus on its first answer`, picked || await c.f.evaluate(readArrows));
    check(!!picked && !!picked.submit && picked.submit.label === 'Submit answers' && picked.submit.disabled, 'Submit answers waits for the second answer', picked && picked.submit);
    await press('ArrowDown');
    const blue = await card((r) => r.question === Q1 && r.focused === 1);
    check(!!blue && blue.rows.every((r) => !r.checked) && !blue.tabs[1].answered, `Down on ${Q1} moves to Blue and picks nothing`, blue || await c.f.evaluate(readArrows));
    await press('ArrowRight');
    const right = await c.f.evaluate(readArrows);
    check(!!right && right.question === Q1 && right.focused === 1 && right.rows.every((r) => !r.checked), 'Right on the last question does nothing, the focus staying on Blue', right);
    await press(' ');
    const space = await card((r) => r.question === Q1 && r.rows[1].checked);
    check(!!space && space.focused === 1 && !!space.submit && !space.submit.disabled && space.tabs[1].answered, 'Space picks Blue, and Submit answers can be pressed', space || await c.f.evaluate(readArrows));
    await shot('claude-ask-arrows-04-picked', { features: ['claude-ask-arrows'], part: EDITOR,
      expect: `The card in Dark Modern on "${Q1}" with the headers "✓ Drink" and "✓ Color": "2 Blue" picked, its round button filled with a dot, and ringed 1px in blue; "1 Red" and "3 Other" empty; the main button is "Submit answers" filled in Claude's deeper orange. Not: Red picked, or the card back on "${Q0}".` });
    await press('Enter');
    const ended = await c.ended(ASK.done);
    check(!!ended, 'Enter on the picked answer sends the answers and the turn ends', ended && ended.log.slice(-300));
    const sent = await c.f.evaluate(() => { const q = [...document.querySelectorAll('.question.cc-ask.settled')].pop(); return q ? (q.querySelector('.perm-result') || {}).textContent || '' : ''; });
    check(sent.includes(`${Q0}: Coffee`) && sent.includes(`${Q1}: Blue`), 'the answers sent are Coffee and Blue, the ones Enter and Space picked', sent);
    common.drewCleanly(check, ended, 'the question card');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readArrows };
