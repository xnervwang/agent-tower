// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How many are answered on Claude Code's question card, "1 of 2 answered" at the right end of the main button, as the
 * Claude Code panel's new look writes it (media/claude-look.css, media/chat.js pageQuestions), for test/vscode/chat/
 * run.js on the stand-in claude program (helper/stand-in-turns/claude-ask-count.js), on a page 347 pixels wide in Dark
 * Modern, Light Modern and Default High Contrast:
 *   held     on the second question, Submit answers cannot be pressed yet: the count at 12/13 of the chat's size in a
 *            regular weight with figures of one width, kept on one line, in the panel's quiet ink (worked out in the
 *            page from the theme's colours, apart from the page's CSS; the theme's description colour in high contrast)
 *            and not faded
 *   lit      back on the first, Next question can be pressed: the count in the button's own colour, not faded
 *   both     on the baseline of the button's words, its words' right end 8px from the button's right edge, the button's
 *            words 30px in, the button its usual height
 * and on a page 250 pixels wide, where the button's words and the count do not fit on one line, no count at all and the
 * button still one line high. Colours within one of each channel, lengths within half a pixel. The theme, the layout
 * and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const WIDTH = 347;
const NARROW = 250;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
/* The colour the count's quiet ink comes to in each theme: the panel's formula from the theme's colours, and in a high
   contrast theme the theme's description colour. */
const QUIET = Object.freeze({ dark: EXPECT.dark, light: EXPECT.light, hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)' } });

/* In the page: the open question card's main button and its count. */
function readCount() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const button = card.querySelector('.perm-actions button.q-submit');
  if (!button) return null;
  const field = [...card.querySelectorAll('.q-field')].find((f) => !f.hidden);
  const legend = field ? field.querySelector('legend') : null;
  const range = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r; };
  /* The button's own words: its text outside the count. */
  const own = [...button.childNodes].find((n) => n.nodeType === 3 && n.data.trim());
  const ownBox = own ? range(own).getBoundingClientRect() : null;
  const ownLines = own ? new Set([...range(own).getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top))).size : 0;
  const b = button.getBoundingClientRect();
  const out = { width: innerWidth, theme: document.body.className, em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    question: legend ? legend.textContent : '', label: own ? own.data : '', disabled: button.disabled,
    button: { x: b.left, right: b.right, top: b.top, bottom: b.bottom, h: b.height, border: parseFloat(getComputedStyle(button).borderTopWidth) || 0, color: rgba(getComputedStyle(button).color) },
    own: ownBox ? { left: ownBox.left, lines: ownLines } : null, count: null };
  const layer = button.querySelector(':scope > .q-count');
  const words = layer ? layer.querySelector(':scope > .q-count-words') : null;
  if (!words) return out;
  const c = getComputedStyle(words);
  const text = [...words.childNodes].find((n) => n.nodeType === 3);
  const t = text ? range(text).getBoundingClientRect() : words.getBoundingClientRect();
  /* The count's baseline from a mark on it; the button words' from the same font's share of a line above it. */
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  words.append(mark);
  const base = mark.getBoundingClientRect().bottom;
  mark.remove();
  const ownBase = ownBox && t.height ? ownBox.top + (base - t.top) / t.height * ownBox.height : null;
  let opacity = 1;
  for (let x = words; x && x !== button.parentElement; x = x.parentElement) opacity *= Number(getComputedStyle(x).opacity);
  const l = layer.getBoundingClientRect();
  out.count = { text: words.textContent, size: parseFloat(c.fontSize), weight: c.fontWeight, figures: c.fontVariantNumeric, wrap: c.whiteSpace,
    color: rgba(c.color), opacity: Math.round(opacity * 1000) / 1000, left: t.left, right: t.right, top: t.top, bottom: t.bottom, base, ownBase,
    layer: { top: l.top, bottom: l.bottom, right: l.right } };
  return out;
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
  const c = await common.open(t, 'ask-count');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    /* The chat's group `px` wide, an empty group beside it, until the page is that wide. A zoomed-out window lays the
       groups out on whole screen pixels, and its page can come out a few pixels short of the group's size: each try asks
       for the size the last one missed by more. */
    const width = async (px) => {
      let ask = px;
      for (let i = 0; i < 4; i++) {
        const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
        await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg.a }, { size: arg.b }] }); return true;', { a: ask, b: Math.max(200, area - ask) });
        const w = await until(async () => { await c.again(); const x = c.f ? await c.f.evaluate(() => innerWidth) : 0; return Math.abs(x - px) <= 1 ? x : null; }, 5000, 200);
        if (w) return w;
        const got = c.f ? await c.f.evaluate(() => innerWidth) : 0;
        if (got > 0) ask += px - got;
      }
      return c.f ? c.f.evaluate(() => innerWidth) : 0;
    };
    const wide = await width(WIDTH);
    check(near(wide, WIDTH, 1), `the chat's page is ${WIDTH} pixels wide`, wide);
    await c.send(`[turn:claude-ask-count] Ask two questions.`);
    const card = (want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readCount); return r && want(r) ? r : null; }, ms, 150);
    const first = await card((r) => r.question === ASK.questions[0].question, 30000);
    if (!check(!!first && !first.count, 'the turn asks two questions; nothing answered yet, no count', first)) return;

    /* Tea answers the first question and the card goes on to the second by itself. */
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: 'Tea' }).first().click();
    const second = await card((r) => r.question === ASK.questions[1].question && !!r.count);
    check(!!second && second.label === 'Submit answers' && second.disabled && second.count.text === '1 of 2 answered',
      'picking Tea goes on to Which colour?, Submit answers held with "1 of 2 answered" in it', second);
    const tab = async (name, question) => {
      await c.f.locator('.question.cc-ask.docked:not(.settled) .q-tab', { hasText: name }).first().click();
      await pointerAway(page, c.f, until);
      return card((r) => r.question === question && !!r.count);
    };

    let quietWas = null;
    let tall = 0;
    for (const [name, id, kind] of THEMES) {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k), kind))) return null;
        const w = await c.f.evaluate(inks, QUIET[name]);
        return w.quiet && !same(w.quiet, quietWas) ? w : null;
      }, 15000, 200);
      if (!check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      quietWas = want.quiet;
      await pointerAway(page, c.f, until);

      const x = await card((r) => r.question === ASK.questions[1].question && !!r.count);
      const n = x && x.count;
      if (!check(!!n, `${name}: the count shows in Submit answers`, x)) continue;
      check(x.disabled && x.label === 'Submit answers' && n.text === '1 of 2 answered', `${name}: Submit answers is held and says "1 of 2 answered"`, x);
      check(near(n.size, x.em * 12 / 13, 0.05) && n.weight === '400' && n.figures === 'tabular-nums' && n.wrap === 'pre',
        `${name}: the count at 12/13 of the chat's size (${Math.round(x.em * 12 / 13 * 100) / 100}px), in a regular weight, its figures of one width, kept on one line`, n);
      check(same(n.color, want.quiet) && n.opacity === 1, `${name}: while the button is held, the count in the panel's quiet ink, not faded`, { color: n.color, opacity: n.opacity, want: want.quiet, button: x.button.color });
      check(near(n.base, n.ownBase) && n.bottom <= n.layer.bottom + 0.5, `${name}: the count on the baseline of the button's words, on their line`, { base: n.base, words: n.ownBase, bottom: n.bottom, layer: n.layer });
      check(near(x.button.right - n.right, 8) && !!x.own && near(x.own.left - x.button.x, 30) && x.own.lines === 1,
        `${name}: the count ends 8px from the button's right edge and the button's words start 30px in, on one line`, { right: x.button.right - n.right, left: x.own && x.own.left - x.button.x, lines: x.own && x.own.lines });
      check(near(x.button.h, x.em + 15), `${name}: the button is ${x.em + 15}px high, the count over it taking no room`, x.button.h);
      check(near(n.layer.top, x.button.top + x.button.border) && near(n.layer.bottom, x.button.bottom - x.button.border),
        `${name}: the count's layer covers the button inside its border, no taller`, { layer: n.layer, button: x.button });
      if (name === 'dark') tall = x.button.h;
      const held = { features: ['claude-ask-count'], part: EDITOR };
      if (name === 'dark') {
        await shot('claude-ask-count-01-dark', { ...held, expect: 'A Claude Code tab in Dark Modern, the question card over the message box on its second question "Which colour?", its headers "✓ Drink" and "○ Color". The main button is a faint grey bar: "Submit answers" from near its left end and, at its right end on the same line, "1 of 2 answered" in slightly smaller words, a little brighter than "Submit answers" and the same grey as "Esc to cancel" under the button. Not: the count on a line of its own, cut off, over the button\'s words, or dimmer than them.' });
      } else if (name === 'light') {
        await shot('claude-ask-count-02-light', { ...held, expect: 'The same card in Light Modern on a white page: the main button a faint grey bar with "Submit answers" at its left and "1 of 2 answered" at its right end on the same line, in slightly smaller mid-grey words, the same grey as "Esc to cancel". Not: the count faded paler than "Esc to cancel", or on a line of its own.' });
      } else {
        await shot('claude-ask-count-03-hc', { ...held, expect: 'The same card in Default High Contrast on a black page: the main button drawn with a dashed outline, "Submit answers" at its left and "1 of 2 answered" at its right end on the same line in slightly smaller light grey words, as light as the descriptions under the answers. Not: the count fainter than those descriptions, or on a line of its own.' });
      }

      /* Back on the first question, Next question can be pressed and holds the count in its own colour. */
      const lit = await tab('Drink', ASK.questions[0].question);
      check(!!lit && lit.label === 'Next question' && !lit.disabled && lit.count.text === '1 of 2 answered', `${name}: back on Which drink?, Next question can be pressed and says "1 of 2 answered"`, lit);
      if (lit) {
        check(same(lit.count.color, lit.button.color) && lit.count.opacity === 1, `${name}: once the button can be pressed, the count in the button's own colour, not faded`, { count: lit.count.color, opacity: lit.count.opacity, button: lit.button.color });
        check(near(lit.count.size, lit.em * 12 / 13, 0.05) && near(lit.count.base, lit.count.ownBase) && near(lit.button.right - lit.count.right, 8),
          `${name}: at the same size, on the words' baseline, 8px from the button's right edge`, lit.count);
        if (name === 'dark') {
          await shot('claude-ask-count-04-lit', { features: ['claude-ask-count'], part: EDITOR, expect: 'The card in Dark Modern back on its first question "Which drink?", Tea picked. The main button is filled in Claude\'s deeper orange and reads "Next question" from near its left end and "1 of 2 answered" at its right end on the same line, in slightly smaller words of the same white as "Next question". Not: the count greyed or faded against the orange.' });
        }
      }
      await tab('Color', ASK.questions[1].question);
    }

    /* Too narrow for the button's words and the count on one line: no count, and the button keeps its height. */
    await theme('Default Dark Modern');
    await until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const narrow = await width(NARROW);
    check(near(narrow, NARROW, 1), `the chat's page is ${NARROW} pixels wide`, narrow);
    const thin = await card((r) => r.width <= NARROW + 1 && r.question === ASK.questions[1].question && !!r.count);
    if (check(!!thin, 'the narrow page still shows the second question with its count in the button', thin)) {
      const n = thin.count;
      check(near(n.layer.top, thin.button.top + thin.button.border) && near(n.layer.bottom, thin.button.bottom - thin.button.border),
        'the count\'s layer still covers the button inside its border, no taller', { layer: n.layer, button: thin.button });
      check(n.top >= n.layer.bottom - 0.5, 'too narrow for both: the count goes under the button\'s words, where the layer over the button cuts it off, so none of it shows', { count: { top: n.top, bottom: n.bottom }, layer: n.layer });
      check(near(thin.button.h, tall || thin.em + 15) && !!thin.own && thin.own.lines === 1, 'and the button keeps its height, its words on one line', { h: thin.button.h, wide: tall, lines: thin.own && thin.own.lines });
      await shot('claude-ask-count-05-narrow', { features: ['claude-ask-count'], part: EDITOR, expect: `The card in Dark Modern on a page about ${NARROW} pixels wide, on its second question "Which colour?". The main button is one line high and reads "Submit answers" alone, with no "1 of 2 answered" beside it, under it or cut in half at its edges; "Esc to cancel" right under the button.` });
    }
    await width(WIDTH);

    /* Red answers the second; Submit answers sends both and the turn ends. */
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-option', { hasText: 'Red' }).first().click();
    const ready = await card((r) => r.label === 'Submit answers' && !r.disabled);
    check(!!ready && !ready.count, 'with both answered Submit answers can be pressed and the count is gone', ready);
    await c.f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first().click();
    const ended = await c.ended(ASK.done);
    check(!!ended, 'the turn ends once both are answered', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the answered count');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCount };
