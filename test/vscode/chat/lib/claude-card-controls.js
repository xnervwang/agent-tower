// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The states of the controls of a Claude Code request card, as the Claude Code panel's new look draws them
 * (media/claude-card-states.css), for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-answer-arrow-places.js), in Dark Modern, Default High Contrast and Default High Contrast
 * Light:
 *   the fold button with the keys' focus   ringed 2px inside its edge by the focus outline (1px, 2px in a high
 *       contrast theme) in the focus colour, in the primary ink, on the faint fill over the raised surface (the raised
 *       surface alone in a high contrast theme)
 *   the fold button under the pointer      in a high contrast theme framed 1px inside its edge by a dashed line of the
 *       focus colour on the raised surface, no fill of its own; no line in Dark Modern
 *   the answer with the keys' focus        in a high contrast theme filled as the main button is there, the text colour
 *       in the dark one and the button colour in the light one, in the main button's own ink, framed inside its edge by
 *       the contrast border
 *   the pointer over where the second answer is kept   the answer itself unlit and the arrow's strip at its end lit, at
 *       12% of the answer's ink; over the answer's number instead the answer is lit (in Dark Modern) and the strip not
 * Colours are compared as the page resolves the theme's variables, within one step of a byte and of alpha; lengths
 * within half a device pixel of what the page draws for them at its zoom. The theme, the channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { ARROW } = require('../helper/stand-in-turns/claude-answer-arrow-places');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-answer-arrow-places] List both folders.';
const CARD = '#log .permission:not(.settled)';
const ANSWERS = `${CARD} .perm-actions > button[data-decision]`;
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark', false],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast', true],
  ['high contrast light', 'Default High Contrast Light', 'vscode-high-contrast-light', true],
]);

/* In the page: the open request card's fold button and first two answers as drawn, the theme's colours they are drawn
   from as the card resolves them, and which of them has the focus or the pointer; colours as sRGB bytes and alpha. */
function readControls() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const fold = card.querySelector('button.perm-fold');
  const [first, second] = card.querySelectorAll('.perm-actions > button[data-decision]');
  if (!vis(fold) || !vis(second)) return null;
  const ctx = document.createElement('canvas').getContext('2d');
  const rgba = (c) => {
    if (!c || c === 'transparent') return [0, 0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], Math.round((d[3] / 255) * 100) / 100];
  };
  const probe = (v) => { const d = document.createElement('div'); d.style.color = v; card.append(d); const c = getComputedStyle(d).color; d.remove(); return rgba(c); };
  const look = (e) => {
    const c = getComputedStyle(e);
    return { outlineStyle: c.outlineStyle, outlineWidth: parseFloat(c.outlineWidth), outlineOffset: parseFloat(c.outlineOffset), outlineColor: rgba(c.outlineColor),
      bg: rgba(c.backgroundColor), image: c.backgroundImage, color: rgba(c.color), shadow: c.boxShadow };
  };
  const body = document.body.classList;
  const hcDark = body.contains('vscode-high-contrast') && !body.contains('vscode-high-contrast-light');
  const strip = second.querySelector(':scope > .perm-more');
  return {
    dpr: devicePixelRatio,
    text: second.textContent,
    fold: { ...look(fold), focusVisible: fold.matches(':focus-visible'), hover: fold.matches(':hover') },
    first: { ...look(first), focus: first.matches(':focus') },
    second: { ...look(second), focus: second.matches(':focus'), primary: second.classList.contains('primary'), hover: second.matches(':hover') },
    strip: strip ? look(strip) : null,
    place: !!second.querySelector('.perm-place'),
    shadowRgb: rgba((getComputedStyle(first).boxShadow.match(/(rgba?\([^)]*\)|oklab\([^)]*\)|color\([^)]*\))/) || [])[0]),
    v: { accent: probe('var(--at-accent)'), raised: probe('var(--at-raised)'), primary: probe('var(--cc-primary)'), contrast: probe('var(--vscode-contrastBorder)'),
      mainFill: probe(hcDark ? 'var(--cc-main-fill)' : 'var(--at-main-button-fill)'), mainText: probe(hcDark ? 'var(--cc-main-text)' : 'var(--at-main-button-text)') },
  };
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* Whether line length `a` the page reports is `css` pixels as drawn at `dpr` device pixels to one: the page draws an
   outline's width and offset in whole device pixels, at least one, so at a zoom under 1 both a 1px and a 2px ring
   are one device pixel. */
const drawn = (a, css, dpr) => typeof a === 'number' && near(a * dpr, Math.sign(css) * Math.max(1, Math.round(Math.abs(css) * dpr)));
/* Two colours as sRGB bytes and alpha, the same within one step of a byte and of alpha's hundredths. */
const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.02;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-card-controls.jsonl');
  let id = '', f = null;
  const frames = () => f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  /* The theme `idOf` in, its colours drawn: the page's body has class `kind`, then two frames. */
  const inTheme = async (idOf, kind) => {
    await theme(idOf);
    await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
    await frames();
  };
  /* The pointer off the card, on the page's left margin once the page has it there, and the page drawn after it. */
  const away = async () => { await pointerAway(page, f, until); await frames(); };
  /* The keys' focus put on `sel` as a key would put it: a key pressed first, so that the page shows the focus ring. */
  const keyFocus = async (sel) => {
    await page.keyboard.press('Shift');
    await f.locator(sel).first().focus();
    await frames();
  };
  const read = () => f.evaluate(readControls);
  /* Yes on the open card, and the card gone. */
  const allow = async () => {
    await f.locator(ANSWERS).first().click();
    await until(async () => !(await f.evaluate(() => !!document.querySelector('#log .permission:not(.settled)'))) || null, 15000, 200);
  };
  try {
    await k.standIn('Stand-in card controls', '', log);
    const trust = await k.trust(t.folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-answer-arrow-places]'))), 'the message goes to the stand-in program', sentIn(log));
    const open = await until(async () => { const x = await read(); return x && x.text.includes(ARROW.choice.rule) && x.place ? x : null; }, 30000, 200);
    if (!check(!!open, `the turn asks to run ${ARROW.choice.command}, its second answer naming where the rule is kept`, open || await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    for (const [name, idOf, kind, hc] of THEMES) {
      await inTheme(idOf, kind);

      // CC1. The fold button with the keys' focus.
      await away();
      await keyFocus(`${CARD} button.perm-fold`);
      let x = await read();
      if (check(!!x && x.fold.focusVisible, `${name}: the keys' focus is on the card's fold button, showing its ring`, x && x.fold)) {
        check(x.fold.outlineStyle === 'solid' && drawn(x.fold.outlineWidth, hc ? 2 : 1, x.dpr) && drawn(x.fold.outlineOffset, -2, x.dpr) && same(x.fold.outlineColor, x.v.accent),
          `${name}: the focused fold button is ringed ${hc ? 2 : 1}px of the focus colour 2px inside its edge, not outside it`, { fold: x.fold, accent: x.v.accent, dpr: x.dpr });
        check(same(x.fold.color, x.v.primary), `${name}: the focused fold button is in the primary ink`, { color: x.fold.color, primary: x.v.primary });
        check(hc ? x.fold.image === 'none' && same(x.fold.bg, x.v.raised) : /gradient/.test(x.fold.image) && same(x.fold.bg, x.v.raised),
          `${name}: the focused fold button is on ${hc ? 'the raised surface alone' : 'the faint fill over the raised surface'}`, { image: x.fold.image, bg: x.fold.bg, raised: x.v.raised });
        if (name === 'dark') {
          await shot('claude-card-controls-01-fold-focus-dark', { features: ['claude-card-controls'], part: EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern with a request card "Allow this bash command?" for "ls arrow-a1". The down-pointing caret button at the card\'s top right is on a faint grey square with a thin blue ring drawn just inside the square\'s edge. There is no ring standing off outside the square.' });
        }
      }

      // CC2. The fold button under the pointer, the keys' focus on the first answer.
      await keyFocus(ANSWERS);
      await f.locator(`${CARD} button.perm-fold`).hover();
      await frames();
      x = await read();
      if (check(!!x && x.fold.hover && !x.fold.focusVisible, `${name}: the pointer is over the fold button, the keys' focus elsewhere`, x && x.fold)) {
        if (hc) {
          check(x.fold.outlineStyle === 'dashed' && drawn(x.fold.outlineWidth, 1, x.dpr) && drawn(x.fold.outlineOffset, -1, x.dpr) && same(x.fold.outlineColor, x.v.accent),
            `${name}: the fold button under the pointer is framed by a 1px dashed line of the focus colour 1px inside its edge`, { fold: x.fold, accent: x.v.accent });
          check(x.fold.image === 'none' && same(x.fold.bg, x.v.raised), `${name}: under the pointer the fold button has no fill of its own, only the raised surface`, { image: x.fold.image, bg: x.fold.bg, raised: x.v.raised });
        } else {
          check(x.fold.outlineStyle === 'none' || x.fold.outlineWidth === 0, `${name}: the fold button under the pointer has no line round it`, x.fold);
        }
        if (name === 'high contrast') {
          await shot('claude-card-controls-02-fold-hover-hc', { features: ['claude-card-controls'], part: EDITOR,
            expect: 'The same request card in Default High Contrast, black with a light blue edge. The caret button at the card\'s top right is framed by a thin dashed orange square with nothing filled inside it. Answer 1 "Yes", which has the keys\' focus, is a white bar with black words inside a solid orange ring.' });
        }
      }

      // CC3. The answer with the keys' focus.
      await away();
      await keyFocus(ANSWERS);
      x = await read();
      if (check(!!x && x.first.focus, `${name}: the keys' focus is on the first answer`, x && x.first) && hc) {
        check(same(x.first.bg, x.v.mainFill) && same(x.first.color, x.v.mainText),
          `${name}: the focused answer is filled as the main button is in this theme, in its ink`, { bg: x.first.bg, color: x.first.color, fill: x.v.mainFill, text: x.v.mainText });
        check(same(x.shadowRgb, x.v.contrast), `${name}: the focused answer is framed inside its edge by the contrast border`, { shadow: x.first.shadow, contrast: x.v.contrast });
        if (name === 'high contrast light') {
          await shot('claude-card-controls-03-answer-focus-hcl', { features: ['claude-card-controls'], part: EDITOR,
            expect: 'The same request card in Default High Contrast Light. Answer 1 "Yes" is a solid dark blue bar with white words and a blue ring round it; the other answers are white with a dark blue edge and dark words.' });
        }
      }

      // CC4. The pointer over where the second answer is kept, then over its number.
      await f.locator(`${ANSWERS} >> nth=1`).locator('.perm-place').hover();
      await frames();
      x = await read();
      if (check(!!x && x.second.hover && !x.second.focus && !x.second.primary && !!x.strip, `${name}: the pointer is over the place in the second answer, which has neither the focus nor the light`, x && x.second)) {
        check(x.second.bg[3] === 0, `${name}: under the pointer on its place the second answer itself is not lit`, x.second.bg);
        check(near(x.strip.bg[3], 0.12, 0.02) && same([...x.strip.bg.slice(0, 3), 0], [...x.second.color.slice(0, 3), 0]),
          `${name}: the arrow's strip at the answer's end is lit at 12% of the answer's ink`, { strip: x.strip.bg, ink: x.second.color });
        if (name === 'dark') {
          await shot('claude-card-controls-04-place-hover-dark', { features: ['claude-card-controls'], part: EDITOR,
            expect: 'The request card in Dark Modern, the pointer over "this project (just you)" in answer 2. Only the narrow strip with the caret at answer 2\'s right end is on a faint grey; the rest of answer 2 has no fill, the card\'s own colour showing through.' });
        }
      }
      await f.locator(`${ANSWERS} >> nth=1`).hover({ position: { x: 12, y: 10 } });
      await frames();
      x = await read();
      if (check(!!x && x.second.hover, `${name}: the pointer is over the second answer's number`, x && x.second) && !hc) {
        check(x.second.bg[3] > 0 && !!x.strip && x.strip.bg[3] === 0, `${name}: under the pointer on its number the second answer is lit and its arrow's strip not`, { answer: x.second.bg, strip: x.strip && x.strip.bg });
      }
      await away();
    }
    await theme('Default Dark Modern');
    await allow();
    await allow();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both calls are allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readControls };
