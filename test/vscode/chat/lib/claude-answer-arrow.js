// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow at the end of the second answer of Claude Code's request card, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-mcp-wrap.js, the card for an MCP tool whose grant may be kept in more
 * than one place), the card 262 pixels wide, in Dark Modern, Light Modern and Dark High Contrast. As the Claude Code
 * panel's new look draws it (media/claude-look.css):
 *   the box       a mark drawn in lines, not a glyph of the icon font: the panel's small icon, 12px square at the
 *                 chat's 13px, in the middle of the 25px strip at the answer's right end
 *   the colour    the answer's own colour, both resolved
 *   the drawing   in a picture of the strip, a caret about 8px wide and 4px high in the middle of the strip, whose line
 *                 reaches the answer's colour (at least .9 of the way from the strip's ground to it, .85 on at least 4
 *                 pixels), and whose ink in all is that of a line 1.25px wide over the caret's length, between 11 and 15
 *                 pixels' worth (the Claude Code panel's own arrow, measured the same way: .96 at most, 4 to 12 pixels
 *                 at .85, 12.8 to 13.2 in all)
 * Every length within half a pixel, the picture's within a pixel; in a zoomed-out window a length within a screen pixel,
 * the picture read at one screen pixel to its pixel and its middle within a pixel and a screen pixel (lib/screen-px.js).
 * The theme, the layout, the place the grant is kept in,
 * the channel setting and the tab are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, sentIn } = require('./t1-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-mcp-wrap] Read the problems.';
const WIDTH = 262;
const ANSWERS = '#log .permission:not(.settled) .perm-actions > button[data-decision]';
/* How far in from the strip's edges its picture is read: a high contrast theme frames the answer inside its box. */
const INSET = 3;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high-contrast', 'Default High Contrast', 'vscode-high-contrast']]);
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';

/* In the page: the open request card's width, the second answer's colour and the arrow's strip, and the arrow as the
   style gives it, its colours also as sRGB bytes (a canvas resolves any CSS colour). */
function readArrow() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const answer = card.querySelectorAll('.perm-actions > button[data-decision]')[1];
  const strip = answer && answer.querySelector(':scope > .perm-more');
  if (!strip || !vis(strip)) return null;
  const rgb = (c) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const a = getComputedStyle(strip, '::before');
  const s = strip.getBoundingClientRect(), b = answer.getBoundingClientRect();
  const colour = getComputedStyle(answer).color;
  return {
    card: card.getBoundingClientRect().width, innerWidth,
    answer: { right: b.right, top: b.top, height: b.height, colour, rgb: rgb(colour), opensPlaces: strip.classList.contains('opens-places') },
    strip: { left: s.left, right: s.right, top: s.top, width: s.width, height: s.height, colour: getComputedStyle(strip).color },
    arrow: { content: a.content, width: parseFloat(a.width), height: parseFloat(a.height), display: a.display, fill: a.backgroundColor, rgb: rgb(a.backgroundColor),
      mask: a.maskImage || a.webkitMaskImage || '' },
  };
}

const SP = require('./screen-px');
const { laidOut } = require('./editor-room');
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The part `box` (page pixels) of the window's picture `all`, which has the window's screen pixels from its top left: the
   screen pixels the box touches, `px` page pixels to a screen pixel (this step's own by default). `dx` and `dy` say how
   far, in page pixels, the box's top left is in from the part's. */
function cutOut(all, box, px = PX) {
  const x0 = Math.max(0, Math.floor(box.x / px)), y0 = Math.max(0, Math.floor(box.y / px));
  const w = Math.max(1, Math.min(all.width - x0, Math.ceil((box.x + box.width) / px) - x0)), h = Math.max(1, Math.min(all.height - y0, Math.ceil((box.y + box.height) / px) - y0));
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) { const from = ((y0 + y) * all.width + x0) * 4; all.data.copy(data, y * w * 4, from, from + w * 4); }
  return { width: w, height: h, data, dx: box.x - x0 * px, dy: box.y - y0 * px };
}
/* Screenshots the whole window `page` and cuts the locator `strip` out of it, using the strip's bounding box read just
   before and just after the screenshot. A cut is kept only if the two boxes match; otherwise it tries again, up to
   `tries` times. Returns { img, boxes }: img is null if the boxes never matched, and boxes holds the pair read on each
   try. A screenshot of the strip alone (its locator's screenshot()) is taken where the strip was a moment earlier: on
   Windows that was 2 pixels off, and in a zoomed-out window page pixels are read as screen pixels, which is somewhere
   else. */
async function stripPicture(page, strip, tries = 5) {
  await strip.scrollIntoViewIfNeeded().catch(() => {});
  const boxes = [];
  for (let i = 0; i < tries; i++) {
    const before = await strip.boundingBox().catch(() => null);
    const all = pixels.decode(await page.screenshot());
    const after = await strip.boundingBox().catch(() => null);
    boxes.push({ before, after });
    if (before && after && ['x', 'y', 'width', 'height'].every((k) => Math.abs(before[k] - after[k]) < 0.01)) return { img: cutOut(all, before), boxes };
    await new Promise((done) => setTimeout(done, 200));
  }
  return { img: null, boxes };
}
const r2 = (v) => Math.round(v * 100) / 100;
const luma = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];

/* The ink of picture `img` (the strip, `scale` device pixels to a CSS pixel), `inset` CSS pixels in from its edges: its
   ground is the commonest colour there, and a pixel's share is how far its luma is from the ground's towards `ink`'s.
   { bbox (CSS pixels from the strip's top left, of the pixels past .15), peak (the largest share), solid (pixels at .85
   or more), sum (all shares, in CSS pixels) }. */
function inkOf(img, scale, ink, inset = 0) {
  const X0 = Math.round(inset * scale), Y0 = Math.round(inset * scale), X1 = img.width - X0, Y1 = img.height - Y0;
  const count = new Map();
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const k = img.data.readUInt32BE((y * img.width + x) * 4); count.set(k, (count.get(k) || 0) + 1); }
  const top = [...count].sort((x, y) => y[1] - x[1])[0][0];
  const ground = [(top >>> 24) & 255, (top >>> 16) & 255, (top >>> 8) & 255];
  const span = luma(ink) - luma(ground) || 1;
  let peak = 0, solid = 0, sum = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = Y0; y < Y1; y++) {
    for (let x = X0; x < X1; x++) {
      const i = (y * img.width + x) * 4;
      const share = Math.max(0, (luma([img.data[i], img.data[i + 1], img.data[i + 2]]) - luma(ground)) / span);
      sum += share;
      peak = Math.max(peak, share);
      if (share >= 0.85) solid++;
      if (share > 0.15) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
  }
  const bbox = x1 < 0 ? null : { left: x0 / scale, top: y0 / scale, right: (x1 + 1) / scale, bottom: (y1 + 1) / scale };
  return { ground, bbox, peak: r2(peak), solid: Math.round(solid / (scale * scale)), sum: r2(sum / (scale * scale)) };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-answer-arrow.jsonl');
  let id = '', f = null, placeWas;
  try {
    await k.standIn('Stand-in answer arrow', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The grant kept in the project's local settings, the place the request suggests, whatever an earlier step chose. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-mcp-wrap]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(() => f.evaluate(readArrow), 30000, 300);
    if (!check(!!first, 'the turn asks to call getDiagnostics, its card\'s second answer ending in an arrow', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(first.answer.opensPlaces, 'the arrow opens the places the grant may be kept in', first.answer);

    /* The chat's group the share of the editor area that makes its card WIDTH wide, an empty group beside it. */
    const margin = first.innerWidth - first.card;
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, (WIDTH + margin) / area)) : 0.3;
    /* Each time read once the layout under the page is done (lib/editor-room.js). */
    for (let i = 0; i < 6; i++) {
      await laidOut(t, f, () => layout(share));
      const got = await f.evaluate(readArrow);
      if (got && near(got.card, WIDTH)) break;
      share = Math.min(0.85, Math.max(0.1, share + (WIDTH - (got ? got.card : 0)) / area));
    }

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      /* Two frames after the theme's colours are in. */
      await f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const x = await f.evaluate(readArrow);
      const at = `${name}, the card ${WIDTH}px wide`;
      if (!check(!!x && near(x.card, WIDTH, 1), `${at}: the card is ${WIDTH} pixels wide with the arrow at its second answer's end`, x && { card: x.card, innerWidth: x.innerWidth })) continue;
      check(/^(none|"")$/.test(x.arrow.content) || x.arrow.content === "''",
        `${at}: the arrow is a drawn mark with no text, not the icon font's chevron`, x.arrow.content);
      check(/stroke-width='1\.67'/.test(x.arrow.mask) && /stroke-linecap='round'/.test(x.arrow.mask) && /viewBox='0 0 16 16'/.test(x.arrow.mask),
        `${at}: the mark is a line 1.67 units wide with round ends in a 16-unit square`, x.arrow.mask.slice(0, 300));
      check(near(x.arrow.width, 12) && near(x.arrow.height, 12), `${at}: the arrow is 12 pixels square, the panel's small icon at the chat's 13px`, { width: x.arrow.width, height: x.arrow.height });
      check(near(x.strip.width, 25) && near(x.strip.right, x.answer.right) && near(x.strip.height, x.answer.height),
        `${at}: its strip is 25 pixels wide at the answer's right end, as high as the answer`, { strip: x.strip, answer: x.answer });
      check(x.arrow.fill === x.answer.colour && x.arrow.rgb.every((v, i) => Math.abs(v - x.answer.rgb[i]) <= 1),
        `${at}: the arrow is in the answer's own colour (${x.answer.colour})`, { arrow: x.arrow.fill, answer: x.answer.colour, rgb: [x.arrow.rgb, x.answer.rgb] });

      const strip = f.locator(ANSWERS).nth(1).locator(':scope > .perm-more');
      const pic = await stripPicture(page, strip);
      if (!check(!!pic.img, `${at}: the strip's box did not move while the window was screenshotted`, pic.boxes)) continue;
      const img = pic.img;
      /* A cut-out holds the screen pixels the strip touches, a part of one at either end: its scale is the window's. */
      const scale = 1 / PX;
      const ink = inkOf(img, scale, x.arrow.rgb, INSET);
      const bb = ink.bbox;
      const dx = img.dx || 0, dy = img.dy || 0;
      /* A zoomed-out window draws the 1.25px line thinner than a screen pixel: no screen pixel is wholly in it, the
         darkest one about half the answer's colour (on the black of high contrast too), its ink some three quarters of
         what the page draws, and the caret's box up to a screen pixel larger each way. */
      const slack = PX > 1 ? PX : 0, peakAt = PX > 1 ? 0.45 : 0.9, solidAt = PX > 1 ? 0 : 4, sumAt = PX > 1 ? 8 : 11;
      const mid = bb && { x: (bb.left + bb.right) / 2 - dx, y: (bb.top + bb.bottom) / 2 - dy, width: bb.right - bb.left, height: bb.bottom - bb.top };
      const midNear = (a, b) => Math.abs(a - b) <= 1 + slack;
      check(!!mid && midNear(mid.x, x.strip.width / 2) && midNear(mid.y, x.strip.height / 2) && mid.width >= 7 - slack && mid.width <= 9 + slack && mid.height >= 3 - slack && mid.height <= 6 + slack,
        `${at}: in a picture of the strip, a caret about 8 pixels wide and 4 high in its middle`, { mid, strip: [r2(x.strip.width), r2(x.strip.height)], ground: ink.ground });
      check(ink.peak >= peakAt && ink.solid >= solidAt,
        `${at}: the caret's line reaches the answer's colour, .9 of the way from the ground, and .85 on at least 4 pixels`, ink);
      check(ink.sum >= sumAt && ink.sum <= 15, `${at}: the caret's ink is that of a line 1.25 pixels wide, between 11 and 15 pixels' worth`, ink);

      if (name === 'dark') {
        await shot('claude-answer-arrow-01-dark', { features: ['claude-answer-arrow'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern, its request card about 262 pixels wide over the message box, asking "Allow MCP tool getDiagnostics from claude-vscode?". At the right end of answer 2 ("Yes, allow mcp__claude-vscode__getDiagnostics for this project (just you)"), in a narrow strip level with the middle of that answer, a small down-pointing caret about 8 pixels wide and 4 high, drawn in a firm light line as bright as the answer\'s words, with round ends. It is not a thin faint chevron and no other glyph or box is drawn there; no word of the answer runs under it.' });
      }
      if (name === 'light') {
        await shot('claude-answer-arrow-02-light', { features: ['claude-answer-arrow'], part: EDITOR,
          expect: 'The same card in Light Modern: at the right end of answer 2 a small down-pointing caret about 8 pixels wide and 4 high in a firm dark line as dark as the answer\'s words, with round ends, in the middle of the answer\'s height. Not a thin grey chevron; nothing else in that strip.' });
      }
      if (name === 'high-contrast') {
        await shot('claude-answer-arrow-03-high-contrast', { features: ['claude-answer-arrow'], part: EDITOR,
          expect: 'The same card in Dark High Contrast, its answers framed by the contrast border: at the right end of answer 2, inside its frame, a small down-pointing caret in a firm white line, the colour of the answer\'s words, in the middle of the answer\'s height. Nothing else is drawn in that strip.' });
      }
    }
    await theme('Default Dark Modern');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the call is allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    if (f && placeWas !== undefined) await f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readArrow, inkOf, cutOut, stripPicture };
