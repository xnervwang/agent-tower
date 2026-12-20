// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box for an answer of one's own on Claude Code's question card, open once Other is picked, as the Claude Code
 * panel's new look draws it (media/claude-look.css), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-other-box.js), in Dark Modern, Light Modern and Default High Contrast:
 *   place    under Other's name as wide as it, just under it and inside the row's foot, as much room over its words as
 *            under them and at its left as at its right inside its hairline edge, on evenly spaced lines at the
 *            chat's size, its height its line's and that room's, the corners rounded
 *   empty    with the focus in it: the placeholder "Type your answer…" in the panel's quiet ink, not faded (the text
 *            colour at .7 in high contrast), level with where the words go within a pixel; the edge and a ring from it
 *            in the page's accent; on the card's dark
 *            well in a dark theme and on the input's own background in the others
 *   typed    the words written in it in the panel's strong ink (the text colour in high contrast)
 *   left     the focus elsewhere: the edge in the control's edge colour, no ring, on the card's dark well in a dark theme
 *            and on the raised surface in the others
 * then the words written in it are the answer the turn gets. Every colour is compared with the one the panel's formula
 * gives from the theme's colours, worked out in the page apart from the page's CSS, a channel off by one at most; every
 * length within half a pixel. The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { ASK } = require('../helper/stand-in-turns/claude-other-box');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const BOX = '.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) .q-other-row .q-other';
const WORDS = 'Mango';
/* The panel's formulas for the box in each theme: its words (ink), its placeholder (hint), its fill with the focus
   elsewhere (fill) and with the focus in it (lit), its edge and the accent of its ring. */
const EDGE = 'color-mix(in srgb, $QUIET 75%, transparent)';
const WANT = Object.freeze({
  dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet, ink: EXPECT.dark.strong, hint: EXPECT.dark.quiet, fill: EXPECT.dark.well, lit: EXPECT.dark.well, edge: EDGE, accent: EXPECT.dark.accent },
  light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet, ink: EXPECT.light.strong, hint: EXPECT.light.quiet, fill: EXPECT.light.raised, lit: 'var(--vscode-input-background)', edge: EDGE, accent: EXPECT.light.accent },
  hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)', ink: 'var(--vscode-foreground)', hint: 'var(--vscode-foreground)',
    fill: 'var(--vscode-editor-background)', lit: 'var(--vscode-input-background)', edge: 'var(--vscode-contrastBorder)', accent: 'var(--vscode-focusBorder)' },
});
/* The placeholder's opacity in each theme. */
const HINT_OPACITY = Object.freeze({ dark: 1, light: 1, hc: 0.7 });

/* In the page: the open question card's Other row, its name and its box. */
function readOther() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const field = [...card.querySelectorAll('.q-field')].find((f) => !f.hidden);
  const legend = field ? field.querySelector('legend') : null;
  const row = field ? field.querySelector('.q-other-row') : null;
  const name = row ? row.querySelector('.q-other-name') : null;
  const box = row ? row.querySelector('.q-other') : null;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
  const out = { theme: document.body.className, em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    question: legend ? legend.textContent : '', picked: !!(row && row.querySelector('input[type="radio"]:checked')), shown: !!box && box.getClientRects().length > 0 };
  if (!out.shown || !name) return out;
  const s = getComputedStyle(box), p = getComputedStyle(box, '::placeholder'), r = getComputedStyle(row);
  const shift = p.transform && p.transform !== 'none' ? new DOMMatrixReadOnly(p.transform).f : 0;
  return Object.assign(out, {
    focused: document.activeElement === box, value: box.value, placeholder: box.placeholder,
    row: { ...rect(row), padBottom: parseFloat(r.paddingBottom) }, name: rect(name), box: rect(box),
    pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat), edgeW: parseFloat(s.borderTopWidth), edgeStyle: s.borderTopStyle,
    edge: rgba(s.borderTopColor), radius: s.borderTopLeftRadius, fill: rgba(s.backgroundColor), ink: rgba(s.color), size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight),
    margin: [parseFloat(s.marginTop), parseFloat(s.marginBottom)],
    ring: { style: s.outlineStyle, w: parseFloat(s.outlineWidth), color: rgba(s.outlineColor), offset: parseFloat(s.outlineOffset) },
    hint: { ink: rgba(p.color), opacity: Number(p.opacity), shift },
  });
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'other-box');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    await theme(THEMES[0][1]);
    await c.send('[turn:claude-other-box] Ask one question.');
    const other = (want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readOther); return r && want(r) ? r : null; }, ms, 150);
    const asked = await other((r) => r.question === ASK.questions[0].question, 30000);
    if (!check(!!asked && !asked.picked && !asked.shown, 'the turn asks Which fruit?; Other is not picked and its box is not shown', asked)) return;

    /* Picking Other opens its box with the focus in it. */
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) label.q-other-row').first().click();
    const open = await other((r) => r.picked && r.shown && r.focused);
    if (!check(!!open && open.placeholder === 'Type your answer…' && open.value === '', 'picking Other opens its box, empty, with the focus in it and "Type your answer…" for a placeholder', open)) return;

    let quietWas = null;
    for (const [name, id, kind] of THEMES) {
      await theme(id);
      const want = await until(async () => {
        if (!(await c.f.evaluate((k) => document.body.classList.contains(k), kind))) return null;
        const w = await c.f.evaluate(inks, WANT[name]);
        return w.quiet && !same(w.quiet, quietWas) ? w : null;
      }, 15000, 200);
      if (!check(!!want, `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      quietWas = want.quiet;
      const off = await pointerAway(page, c.f, until);
      check(off === true && await c.f.evaluate(() => !document.querySelector('.question :hover, .question:hover')),
        `${name}: the pointer taken off the card onto the page's margin, nothing on the card is drawn as under it`, await c.f.evaluate(() => [...document.querySelectorAll(':hover')].map((e) => e.tagName + (e.className ? `.${String(e.className).split(' ')[0]}` : '')).slice(-3)));

      /* Empty, with the focus in it. */
      await c.f.fill(BOX, '');
      const e = await other((r) => r.shown && r.focused && r.value === '');
      if (!check(!!e, `${name}: the box is open, empty, with the focus in it`, e)) continue;
      /* Under the name by no more than half the chat's size; over the row's foot by its padding and no more than half
         that size besides. */
      const under = e.box.y - e.name.bottom, foot = e.row.bottom - e.box.bottom - e.row.padBottom;
      check(near(e.box.x, e.name.x) && near(e.box.right, e.name.right) && under >= -tol(0.5) && under <= e.em / 2 && foot >= -tol(0.5) && foot <= e.em / 2,
        `${name}: the box under Other's name and as wide as it, just under it and inside the row's foot`, { box: e.box, name: e.name, row: e.row, under, foot });
      /* As much room over the words as under them and at the left as at the right, each a quarter of the chat's size
         to one and a half; lines 1.2 to 1.8 times it; rounded less than half its height; its height its line's, its
         room's and its edges'. */
      const evenIn = near(e.pad[0], e.pad[2]) && near(e.pad[1], e.pad[3]) && e.pad.every((p) => p >= e.em / 4 && p <= e.em * 1.5);
      check(evenIn && SP.isEdge(e.edgeW, 1, PX) && e.edgeStyle === 'solid' && parseFloat(e.radius) > 0 && parseFloat(e.radius) < e.box.h / 2 && e.line >= e.em * 1.2 && e.line <= e.em * 1.8
        && near(e.size, e.em, 0.05) && near(e.box.h, e.line + e.pad[0] + e.pad[2] + 2 * e.edgeW), `${name}: the words evenly in from the box's sides inside a hairline edge, on evenly spaced lines at the chat's size, rounded corners`,
        { pad: e.pad, edge: [e.edgeW, e.edgeStyle], radius: e.radius, line: e.line, size: e.size, h: e.box.h });
      check(same(e.hint.ink, want.hint) && near(e.hint.opacity, HINT_OPACITY[name], 0.01),
        `${name}: the placeholder in ${name === 'hc' ? 'the text colour at .7' : "the panel's quiet ink, not faded"}`, { hint: e.hint, want: want.hint });
      check(Math.abs(e.hint.shift) <= tol(1), `${name}: the placeholder lies level with where the words go, within a pixel`, e.hint.shift);
      /* The ring at least a pixel wide, starting at the box's edge or inside it. */
      check(same(e.edge, want.accent) && e.ring.style === 'solid' && e.ring.w >= 1 - 0.01 && e.ring.offset <= 0.01 && same(e.ring.color, want.accent),
        `${name}: with the focus, the edge and a ring from it in the page's accent`, { edge: e.edge, ring: e.ring, want: want.accent });
      check(same(e.fill, want.lit), `${name}: with the focus, on ${name === 'dark' ? "the card's dark well" : "the input's own background"}`, { fill: e.fill, want: want.lit });
      if (name === 'dark') {
        await shot('claude-other-box-01-dark', { features: ['claude-other-box'], part: EDITOR, expect: 'A Claude Code tab in Dark Modern, the question card over the message box asking "Which fruit?" with "Apple", "Banana" and "Other", Other picked; with the focus in Other\'s box no answer shows its number. Under the word Other, as wide as it, a box with a blue edge and "Type your answer…" in mid grey, as grey as the descriptions "A crisp one" and "A soft one", on a fill a little darker than the card. Not: the placeholder darker grey than those descriptions, a grey edge, or a ring outside the box.' });
      }

      /* Typed in. */
      await c.f.fill(BOX, WORDS);
      const typed = await other((r) => r.shown && r.focused && r.value === WORDS);
      if (check(!!typed, `${name}: the words written go into the box`, typed)) {
        check(same(typed.ink, want.ink), `${name}: the words in the box in ${name === 'hc' ? 'the text colour' : "the panel's strong ink"}`, { ink: typed.ink, want: want.ink });
      }

      /* The focus elsewhere. */
      await c.f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
      const left = await other((r) => r.shown && !r.focused && r.value === WORDS);
      if (check(!!left, `${name}: the box keeps its words once the focus leaves it`, left)) {
        check(same(left.edge, want.edge) && (left.ring.style === 'none' || left.ring.w === 0),
          `${name}: with the focus elsewhere, the edge in the control's edge colour and no ring`, { edge: left.edge, ring: left.ring, want: want.edge });
        check(same(left.fill, want.fill), `${name}: with the focus elsewhere, on ${name === 'dark' ? "the card's dark well" : 'the raised surface'}`, { fill: left.fill, want: want.fill });
        check(same(left.ink, want.ink) && near(left.box.h, e.box.h) && near(left.box.y, e.box.y), `${name}: the words keep their ink and the box its place and height`, { ink: left.ink, box: left.box, was: e.box });
        if (name === 'light') {
          await shot('claude-other-box-02-light', { features: ['claude-other-box'], part: EDITOR, expect: 'The same card in Light Modern, Other picked and "Mango" written in its box in near-black words, darker than the answers\' descriptions. The box has a thin grey edge, no blue edge or ring, on a white fill. Not: grey words, or a blue ring round the box.' });
        } else if (name === 'hc') {
          await shot('claude-other-box-03-high-contrast', { features: ['claude-other-box'], part: EDITOR, expect: 'The same card in Default High Contrast on a black page, Other picked and "Mango" written in its box in white. The box has a thin edge in the theme\'s light blue contrast border, no orange ring. Not: the words in grey, the box filled with a colour, or a dashed line round Other\'s row as if the pointer were on it.' });
        }
      }
    }

    /* The words written in the box are the answer the turn gets. */
    await theme(THEMES[0][1]);
    await c.f.fill(BOX, WORDS);
    await other((r) => r.shown && r.value === WORDS);
    await c.f.locator('.question.cc-ask.docked:not(.settled) .perm-actions button.q-submit').first().click();
    const ended = await c.ended(`${ASK.done} ${WORDS}`);
    check(!!ended, `submitting sends "${WORDS}" as the answer and the turn ends`, ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the box for an answer of one\'s own');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readOther };
