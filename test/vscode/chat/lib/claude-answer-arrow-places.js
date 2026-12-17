// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the second answer of Claude Code's request card ends in its arrow, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-answer-arrow-places.js), in Dark Modern and Light Modern. As on the
 * Claude Code panel's new look, the arrow is how the menu of places opens, so (media/chat.js putGrant):
 *   a choice      a grant the user may keep in any of several places ends in the arrow, in the 25px strip at the
 *                 answer's right end, the answer 26px in from that end for it; the arrow in the answer's own colour,
 *                 both resolved, and a click on it opens the menu of places
 *   no choice     a grant with no place to choose (a switch to plan mode for this session, which the answer does not
 *                 name: "Yes, and don't ask again", its words alone with no place in them) has no arrow, no room kept
 *                 for one (the answer 4px in from its right end, as the panel's), and its place is not a menu's anchor; in a
 *                 picture of the answer, its last 25px hold the arrow's ink on the first card and only the answer's
 *                 ground on the second
 * Every length within half a pixel, or a screen pixel in a zoomed-out window, where the answer is cut out of a picture of
 * the whole window and its arrow's thin line reaches about half the answer's colour (lib/screen-px.js,
 * lib/claude-answer-arrow.js). The theme, the place the grant is kept in, the channel setting and the tab are put
 * back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, sentIn } = require('./t1-menu');
const { inkOf, cutOut } = require('./claude-answer-arrow');
const SP = require('./screen-px');
const { ARROW } = require('../helper/stand-in-turns/claude-answer-arrow-places');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-answer-arrow-places] List both folders.';
const ANSWERS = '#log .permission:not(.settled) .perm-actions > button[data-decision]';
const STRIP = 25;
/* How far in from the strip's edges its picture is read: past the answer's corners, 6px round. */
const INSET = 6;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';

/* In the page: the open request card's first two answers, the second's arrow if it has one, and the right end of its
   words; colours also as sRGB bytes (a canvas resolves any CSS colour). */
function readCard() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const [first, second] = card.querySelectorAll('.perm-actions > button[data-decision]');
  if (!vis(second)) return null;
  const rgb = (c) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, width: b.width, height: b.height }; };
  const strip = second.querySelector(':scope > .perm-more');
  const words = second.querySelector(':scope > .perm-words');
  const range = document.createRange();
  range.selectNodeContents(words || second);
  const ends = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.right);
  const place = second.querySelector('.perm-place');
  const colour = getComputedStyle(second).color;
  const a = strip ? getComputedStyle(strip, '::before') : null;
  return {
    text: second.textContent, kids: [...second.children].map((c) => c.className),
    answer: { ...box(second), colour, rgb: rgb(colour), padRight: parseFloat(getComputedStyle(second).paddingRight) },
    firstPadRight: parseFloat(getComputedStyle(first).paddingRight),
    wordsRight: ends.length ? Math.max(...ends) : null,
    place: place ? { turns: place.classList.contains('turns'), anchored: !!place.closest('.perm-place-at') } : null,
    strip: strip ? { ...box(strip), opensPlaces: strip.classList.contains('opens-places') } : null,
    arrow: a ? { fill: a.backgroundColor, rgb: rgb(a.backgroundColor), width: parseFloat(a.width) } : null,
    menu: !!document.querySelector('.cc-place-menu'),
  };
}

let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The last `css` CSS pixels of picture `img`, `scale` device pixels to one: a picture of its own. */
function rightEnd(img, scale, css) {
  const w = Math.min(img.width, Math.round(css * scale));
  const x0 = img.width - w;
  const data = Buffer.alloc(w * img.height * 4);
  for (let y = 0; y < img.height; y++) img.data.copy(data, y * w * 4, (y * img.width + x0) * 4, (y * img.width + img.width) * 4);
  return { width: w, height: img.height, data };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, root } = t;
  PX = await SP.screenPx(t.page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-answer-arrow-places.jsonl');
  let id = '', f = null, placeWas;
  /* The theme `idOf` in, its colours drawn: the page's body has class `kind`, then two frames. */
  const inTheme = async (idOf, kind) => {
    await theme(idOf);
    await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
    await f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  /* The open card once its second answer names `words`. */
  const cardWith = (words) => until(async () => { const x = await f.evaluate(readCard); return x && x.text.includes(words) ? x : null; }, 30000, 200);
  /* The ink in the last STRIP pixels of a picture of the second answer, measured towards colour `ink`. */
  const endInk = async (x, ink) => {
    const answer = f.locator(ANSWERS).nth(1);
    /* In a zoomed-out window a picture of the answer alone is taken from somewhere else (lib/claude-answer-arrow.js):
       it is cut out of the picture of the whole window, one screen pixel to its pixel. */
    if (PX > 1) {
      await answer.scrollIntoViewIfNeeded();
      const img = cutOut(pixels.decode(await t.page.screenshot()), await answer.boundingBox(), PX);
      return inkOf(rightEnd(img, 1 / PX, STRIP), 1 / PX, ink, INSET);
    }
    const img = pixels.decode(await answer.screenshot());
    return inkOf(rightEnd(img, img.width / x.answer.width, STRIP), img.width / x.answer.width, ink, INSET);
  };
  /* The darkest pixel of the arrow's line: a zoomed-out window draws it thinner than a screen pixel, about half the
     answer's colour, as lib/claude-answer-arrow.js finds. */
  const peakAt = PX > 1 ? 0.45 : 0.9;
  /* Yes on the open card, and the card gone. */
  const allow = async () => {
    await f.locator(ANSWERS).first().click();
    await until(async () => !(await f.evaluate(() => !!document.querySelector('#log .permission:not(.settled)'))) || null, 15000, 200);
  };
  try {
    await k.standIn('Stand-in answer arrow places', '', log);
    const trust = await k.trust(t.folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The grant kept in the project's local settings, the place the request suggests, whatever an earlier step chose. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-answer-arrow-places]'))), 'the message goes to the stand-in program', sentIn(log));

    // AP1. A grant that may be kept in any of several places: the arrow, which opens the menu of places.
    const one = await cardWith(ARROW.choice.rule);
    if (!check(!!one, `the turn asks to run ${ARROW.choice.command}, its second answer naming the rule`, one || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, idOf, kind] of THEMES) {
      await inTheme(idOf, kind);
      const x = await f.evaluate(readCard);
      const at = `${name}, a grant with a choice of place`;
      if (!check(!!x && !!x.strip, `${at}: the second answer ends in the arrow`, x && x.kids)) continue;
      check(x.strip.opensPlaces && x.place && x.place.turns && x.place.anchored, `${at}: the arrow and the underlined place both open the menu of places`, { strip: x.strip, place: x.place });
      check(near(x.strip.width, STRIP) && near(x.strip.right, x.answer.right) && near(x.answer.padRight, 26),
        `${at}: the arrow's strip is ${STRIP} pixels wide at the answer's right end, the answer 26 pixels in from that end`, { strip: x.strip, answer: x.answer });
      check(!!x.arrow && x.arrow.fill === x.answer.colour && x.arrow.rgb.every((v, i) => Math.abs(v - x.answer.rgb[i]) <= 1),
        `${at}: the arrow is in the answer's own colour (${x.answer.colour})`, { arrow: x.arrow, answer: x.answer.colour });
      const ink = await endInk(x, x.answer.rgb);
      check(ink.peak >= peakAt && ink.sum >= 8, `${at}: a picture of the answer's last ${STRIP} pixels holds the arrow's ink`, ink);
      if (name === 'dark') {
        await shot('claude-answer-arrow-places-01-choice-dark', { features: ['claude-answer-arrow-places'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with a request card "Allow this bash command?" for "ls arrow-a1". Answer 2 reads "Yes, allow ls arrow-a1 for this project (just you)", the place underlined with dots, and at its right end, in a narrow strip level with the middle of that answer, a small down-pointing caret in the answer\'s light ink. Nothing else is drawn in that strip.' });
        await f.locator(ANSWERS).nth(1).locator(':scope > .perm-more').click();
        const open = await until(async () => (await f.evaluate(readCard)).menu || null, 5000, 100);
        check(!!open, `${at}: a click on the arrow opens the menu of places`);
        await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } }).catch(() => {});
        const shut = await until(async () => !(await f.evaluate(readCard)).menu || null, 5000, 100);
        check(!!shut && !!(await f.evaluate(readCard)), `${at}: a click beside the menu closes it, the card still waiting`);
      }
    }
    await allow();

    // AP2. A grant with no place to choose: no arrow, no room for one.
    const two = await cardWith("Yes, and don't ask again");
    if (!check(!!two, `the turn then asks to run ${ARROW.fixed.command}, its second answer not naming the switch to plan mode it grants`, two || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, idOf, kind] of THEMES) {
      await inTheme(idOf, kind);
      const x = await f.evaluate(readCard);
      const at = `${name}, a grant with no choice of place`;
      if (!check(!!x, `${at}: the card is open`)) continue;
      check(!x.strip && x.kids.length === 0 && /Yes, and don't ask again$/.test(x.text.trim()), `${at}: the second answer is its words alone, "Yes, and don't ask again", with no arrow`, { kids: x.kids, text: x.text });
      check(!x.place, `${at}: no place in it the user could change, nor a menu's anchor`, x.place);
      check(near(x.answer.padRight, 4) && near(x.firstPadRight, 8),
        `${at}: no room kept for an arrow: the answer 4 pixels in from its right end, as the panel's second answer is without one (the first answer 8)`, { second: x.answer.padRight, first: x.firstPadRight });
      check(typeof x.wordsRight === 'number' && x.wordsRight < x.answer.right - STRIP, `${at}: its words end before the answer's last ${STRIP} pixels`, { words: x.wordsRight, right: x.answer.right });
      const ink = await endInk(x, x.answer.rgb);
      check(ink.peak < 0.15 && ink.bbox === null, `${at}: a picture of the answer's last ${STRIP} pixels holds only its ground, no arrow drawn there`, ink);
      if (name === 'dark') {
        await shot('claude-answer-arrow-places-02-fixed-dark', { features: ['claude-answer-arrow-places'], part: EDITOR,
          expect: 'The next request card in Dark Modern, "Allow this bash command?" for "ls arrow-b2". Answer 2 reads "Yes, and don\'t ask again" and ends with its words: there is no caret, chevron or any other mark at its right end, which is empty to the answer\'s edge.' });
      } else {
        await shot('claude-answer-arrow-places-03-fixed-light', { features: ['claude-answer-arrow-places'], part: EDITOR,
          expect: 'The same card in Light Modern: answer 2 "Yes, and don\'t ask again" with nothing after its words, no caret or chevron at its right end.' });
      }
    }
    await theme('Default Dark Modern');
    await allow();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both calls are allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    if (f && placeWas !== undefined) await f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readCard };
