// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line of the caret after a call row's pill and after its count, on a Claude Code page, for test/vscode/chat/run.js,
 * on the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-ended-fold.js), as the Claude
 * Code panel's new look draws that caret (chat/media/claude-ended-fold.js caret(), claude-ended-fold.css), in Dark 2026,
 * Light 2026 and Default High Contrast, on the declined Edit's pill and on the count of the Edit that went through:
 *   the line     as the browser measures it: one open line from (6,4) through (10,8) to (6,12) of the caret's 16-unit
 *                box, 2 x 4 x sqrt(2) units long, its box 4 by 8 units from (6,4)
 *   the caret    the panel's small icon, square and about the size of the words, in the row's quiet ink (both resolved), a line
 *                1.67 units wide with round ends and joins, no fill, pointing down while its change shows
 *   the drawing  its picture is the same, pixel for pixel, as that of a polyline through those three points drawn in its
 *                place with the same style; and its ink, its largest share and its sum, at least half of what the
 *                Claude Code panel's own caret measures the same way in the same theme (PANEL_INK) and no more
 * The declined Edit's caret is read again once a click folds the change and it points right. Before its pictures are
 * taken a row is brought into the middle of the log, and its caret is checked to show clearly there: inside the log, and
 * under your message pinned over the log's top and the band under it, which would draw over a row scrolled up to them.
 * Positions within half a pixel. The theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const pixels = require('../../lib/pixels');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { DECLINED, DONE, LEFT, END } = require('../helper/stand-in-turns/claude-ended-fold');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* The caret's line in its box, and its length: two strokes of 4 by 4 units. */
const POINTS = [[6, 4], [10, 8], [6, 12]];
const LENGTH = 8 * Math.SQRT2;
/* The ink of the Claude Code panel's caret after a Declined pill and after a count (inkOf, its 12px square picture, at
   the chat's 13px): pointing down in each theme, and pointing right once folded in the dark one. A high contrast
   theme's quiet ink is 70% white, so its line reaches .67 of the way at most. */
const PANEL_INK = Object.freeze({ dark: { peak: 0.95, sum: 12.67 }, light: { peak: 0.96, sum: 12.89 }, 'high-contrast': { peak: 0.67, sum: 9 },
  'dark folded': { peak: 0.86, sum: 12.18 } });

/* In the page: the theme, the chat's text size, the row's quiet ink, and for the caret of each call row whose summary is
   in `names`: its line as the browser measures it, its box and its style, its colours also as sRGB bytes. */
function readCarets(names) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rgb = (c) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const out = {};
  for (const head of document.querySelectorAll('#log .tool.tl > .tool-head')) {
    const name = (head.querySelector('.tool-summary') || {}).textContent || '';
    if (!names.includes(name)) continue;
    const state = head.querySelector(':scope > .tool-state');
    const svg = state && state.querySelector(':scope > .ended-caret');
    const line = svg && svg.firstElementChild;
    if (!svg || !line || typeof line.getTotalLength !== 'function') { out[name] = { words: state ? state.textContent : null, svg: !!svg }; continue; }
    const length = line.getTotalLength();
    const at = (l) => { const p = line.getPointAtLength(l); return [r2(p.x), r2(p.y)]; };
    const bb = line.getBBox();
    const b = svg.getBoundingClientRect();
    const cs = getComputedStyle(svg);
    out[name] = {
      words: state.textContent, label: state.getAttribute('aria-label'), open: head.parentElement.classList.contains('open'),
      viewBox: svg.getAttribute('viewBox'), children: svg.children.length, tag: line.tagName, d: line.getAttribute('d'),
      length: r2(length), points: [at(0), at(length / 2), at(length)], bbox: [r2(bb.x), r2(bb.y), r2(bb.width), r2(bb.height)],
      closed: /z/i.test(line.getAttribute('d') || ''),
      box: { left: r2(b.left), top: r2(b.top), width: r2(b.width), height: r2(b.height) },
      stroke: cs.stroke, rgb: rgb(cs.stroke), strokeWidth: cs.strokeWidth, cap: cs.strokeLinecap, join: cs.strokeLinejoin, fill: cs.fill, turn: cs.rotate,
    };
  }
  const cls = document.body.classList;
  const quiet = colour('var(--cc-quiet)');
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, quiet, quietRgb: rgb(quiet), carets: out };
}

/* In the page: the caret of the row whose summary is `name` draws polyline `points` in place of its line, or, with no
   points, its own line again; the line it now draws. */
function swapLine([name, points]) {
  const head = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  const svg = head && head.querySelector(':scope > .tool-state > .ended-caret');
  if (!svg) return null;
  const NS = 'http://www.w3.org/2000/svg';
  if (points) {
    svg.__ownLine = svg.__ownLine || svg.firstElementChild;
    const poly = document.createElementNS(NS, 'polyline');
    poly.setAttribute('points', points.map((p) => p.join(',')).join(' '));
    svg.replaceChildren(poly);
  } else if (svg.__ownLine) {
    svg.replaceChildren(svg.__ownLine);
    delete svg.__ownLine;
  }
  return svg.firstElementChild.outerHTML;
}

/* In the page: puts the head of the call row whose summary is `name` in the middle of the log, or as near it as the log
   scrolls, so that neither your message pinned over the log's top nor the band under it is drawn over the row. */
function bringIn(name) {
  const head = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  if (head) head.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  return !!head;
}

/* In the page: where the caret of the row whose summary is `name` is against the part of the log that shows rows
   clearly: inside the log above its bottom padding, and under your pinned message and the band of the page's
   background under it (chat.css #pinned::after) while the message is pinned. */
function clearOf(name) {
  const head = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  const svg = head && head.querySelector(':scope > .tool-state > .ended-caret');
  const log = document.getElementById('log');
  if (!svg || !log) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  const b = svg.getBoundingClientRect();
  const l = log.getBoundingClientRect();
  const pin = document.getElementById('pinned');
  const shown = pin && !pin.hidden && pin.getClientRects().length > 0;
  const band = shown ? parseFloat(getComputedStyle(pin, '::after').height) || 0 : 0;
  return { caret: { top: r2(b.top), bottom: r2(b.bottom) }, log: { top: r2(l.top), bottom: r2(l.bottom - parseFloat(getComputedStyle(log).paddingBottom)) },
    pinned: shown ? { bottom: r2(pin.getBoundingClientRect().bottom), band } : null };
}

/* Resolves once the page has drawn two frames. */
const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

const luma = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
/* The ink of picture `img` (`scale` device pixels to a CSS pixel): its ground is the commonest colour, and a pixel's
   share is how far its luma is from the ground's towards `ink`'s. { peak (the largest share), solid (pixels at .85 or
   more, in CSS pixels), sum (all shares, in CSS pixels) }. */
function inkOf(img, scale, ink) {
  const count = new Map();
  for (let i = 0; i < img.width * img.height; i++) { const k = img.data.readUInt32BE(i * 4); count.set(k, (count.get(k) || 0) + 1); }
  const top = [...count].sort((x, y) => y[1] - x[1])[0][0];
  const ground = [(top >>> 24) & 255, (top >>> 16) & 255, (top >>> 8) & 255];
  const span = luma(ink) - luma(ground) || 1;
  let peak = 0, solid = 0, sum = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    const share = Math.max(0, (luma([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]) - luma(ground)) / span);
    sum += share;
    peak = Math.max(peak, share);
    if (share >= 0.85) solid++;
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return { ground, peak: r2(peak), solid: Math.round(solid / (scale * scale)), sum: r2(sum / (scale * scale)) };
}
/* The part of window picture `img` under page box `b` (x, y, width, height), one screen pixel being `px` page pixels:
   from the screen pixel the box's left and top fall in to the one its right and bottom do. A zoomed-out window's
   picture has its screen pixels from its top left, as the element's own picture there does not line up with it. */
function cropScreen(img, b, px) {
  const x0 = Math.max(0, Math.floor(b.x / px)), y0 = Math.max(0, Math.floor(b.y / px));
  const x1 = Math.min(img.width, Math.ceil((b.x + b.width) / px)), y1 = Math.min(img.height, Math.ceil((b.y + b.height) / px));
  const width = Math.max(0, x1 - x0), height = Math.max(0, y1 - y0);
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) img.data.copy(data, y * width * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x1) * 4);
  return { width, height, data };
}
/* How many pixels of pictures `a` and `b`, of one size, differ by more than `by` in any channel; -1 for two sizes. */
function differing(a, b, by = 2) {
  if (a.width !== b.width || a.height !== b.height) return -1;
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    for (let k = 0; k < 3; k++) if (Math.abs(a.data[i * 4 + k] - b.data[i * 4 + k]) > by) { n++; break; }
  }
  return n;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  for (const e of [DECLINED, DONE, LEFT]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  const name = (e) => path.basename(e.file);
  const ROWS = [[DECLINED, 'the declined Edit\'s pill'], [DONE, 'the count of the Edit that went through']];
  const names = ROWS.map(([e]) => name(e));
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  /* One screen pixel in page pixels (screen-px.js): more than one where the window is zoomed out. */
  PX = await SP.screenPx(t.page);
  const c = await common.open(t, 'ended-caret-path');
  if (!c) return;
  const near = (a, b, d = NEAR) => SP.near(a, b, PX, d);
  const samePoint = (p, q) => Array.isArray(p) && near(p[0], q[0], 0.01) && near(p[1], q[1], 0.01);
  const caretOf = (n) => c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: n }) }).first().locator(':scope > .tool-state > .ended-caret');
  const away = async () => {
    await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
    await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 100);
  };
  /* The picture of the caret of row `n`: its own, or where the window is zoomed out the window's cut to the screen
     pixels under the caret's box. */
  const picture = async (n) => {
    if (!(PX > 1)) return pixels.decode(await caretOf(n).screenshot({ animations: 'disabled' }));
    const b = await caretOf(n).boundingBox();
    return cropScreen(pixels.decode(await t.page.screenshot({ animations: 'disabled' })), b, PX);
  };
  /* Whether a caret placed as `k` (clearOf) shows clearly: inside the log and under the pinned message's band. */
  const isClear = (k) => !!k && k.caret.top >= k.log.top - NEAR && k.caret.bottom <= k.log.bottom + NEAR
    && (!k.pinned || k.caret.top >= k.pinned.bottom + k.pinned.band - NEAR);
  /* The caret of row `n`, its row brought into the middle of the log, against a polyline through POINTS drawn in its
     place: where it is in the log, both pictures and the line put back. */
  const against = async (n) => {
    await c.f.evaluate(bringIn, n);
    const clear = await until(async () => { const k = await c.f.evaluate(clearOf, n); return isClear(k) ? k : null; }, 5000, 100) || await c.f.evaluate(clearOf, n);
    await away();
    await c.f.evaluate(frames);
    const own = await picture(n);
    const swapped = await c.f.evaluate(swapLine, [n, POINTS]);
    await c.f.evaluate(frames);
    const ref = await picture(n);
    const back = await c.f.evaluate(swapLine, [n, null]);
    await c.f.evaluate(frames);
    return { own, ref, swapped, back, clear };
  };
  /* The checks of the caret of each row in ROWS in state `got`, `down` whether it points down, `at` the theme's name. */
  const lines = (got, at, down) => {
    for (const [e, what] of ROWS) {
      const r = got.carets[name(e)];
      const of = `${at}: the caret after ${what}`;
      if (!check(!!r && !!r.d, `${of} is drawn`, r)) continue;
      check(r.viewBox === '0 0 16 16' && r.children === 1 && !r.closed, `${of} is one open line in a 16-unit box`, r);
      check(near(r.length, LENGTH, 0.01) && samePoint(r.points[0], POINTS[0]) && samePoint(r.points[1], POINTS[1]) && samePoint(r.points[2], POINTS[2]),
        `${of}: its line runs from (6,4) through (10,8) to (6,12), ${Math.round(LENGTH * 100) / 100} units long`, { length: r.length, points: r.points, d: r.d });
      check(near(r.bbox[0], 6, 0.01) && near(r.bbox[1], 4, 0.01) && near(r.bbox[2], 4, 0.01) && near(r.bbox[3], 8, 0.01), `${of}: the line's box is 4 by 8 units from (6,4)`, r.bbox);
      check(near(r.box.width, r.box.height) && r.box.width >= got.chat * 0.6 && r.box.width <= got.chat * 1.2, `${of} is a small square icon about the size of the words`, { box: r.box, chat: got.chat });
      check(r.stroke === got.quiet && r.rgb.every((v, i) => Math.abs(v - got.quietRgb[i]) <= 1),
        `${of} is in the row's quiet ink (${got.quiet})`, { stroke: r.stroke, quiet: got.quiet, rgb: [r.rgb, got.quietRgb] });
      check(r.strokeWidth === '1.67px' && r.cap === 'round' && r.join === 'round' && r.fill === 'none',
        `${of}: a line 1.67 units wide with round ends and joins, no fill`, { width: r.strokeWidth, cap: r.cap, join: r.join, fill: r.fill });
      check(r.turn === (down ? '90deg' : 'none'), `${of} points ${down ? 'down' : 'right'}`, r.turn);
    }
  };
  /* The pictures of the caret of row `e` in this theme against the polyline, and its ink against the panel's, `panel`. */
  const drawing = async (e, what, at, rgb, panel) => {
    const p = await against(name(e));
    check(isClear(p.clear), `${at}: brought into the log, the caret after ${what} shows clearly, inside the log and under your pinned message and the band under it`, p.clear);
    const diff = differing(p.own, p.ref);
    check(/^<polyline points="6,4 10,8 6,12"/.test(p.swapped || '') && /^<path d=/.test(p.back || ''), `${at}: the polyline is drawn in place of the caret after ${what}, then its line again`, { swapped: p.swapped, back: p.back });
    check(diff === 0, `${at}: the caret after ${what} draws the same pixels as a polyline through (6,4), (10,8) and (6,12) in its place`,
      { differing: diff, size: [p.own.width, p.own.height] });
    const ink = inkOf(p.own, PX > 1 ? 1 / PX : p.own.width / 12, rgb);
    ink.at = await caretOf(name(e)).boundingBox().then((b) => (b ? [Math.round(b.x * 100) / 100, Math.round(b.y * 100) / 100] : null)).catch(() => null);
    /* How much of each pixel the line covers depends on where the line falls on the pixel grid: where the window is
       zoomed out it lies on screen pixels 1.44 page pixels wide, and the panel's own caret there reads about .82 at most
       and 8.2 to 8.5 pixels' worth in a dark or light theme, .58 and 5.9 in a high contrast one, against .95 and 12.7
       at level 0; at level 0 on Windows the folded caret (the same line in the same place) has read .66 and 9.4 in one
       run and .86 and 12.2 in another. So the check asks for the caret's ink to be clear, at least half the panel's at
       level 0, and no heavier than the panel's, rather than equal to it pixel for pixel. */
    const like = ink.peak >= panel.peak / 2 && ink.sum >= panel.sum / 2 && ink.sum <= panel.sum + 0.6;
    check(like,
      `${at}: the caret after ${what} is drawn clearly and no heavier than the panel's own caret (at least half of its largest share ${panel.peak} and of its ${panel.sum} pixels' worth, and at most that sum)`, { ink, panel });
    return ink;
  };
  const inks = {};
  try {
    await c.send('[turn:claude-ended-fold]');
    const ended = await c.ended(END);
    check(!!ended, 'the turn of a declined edit, an interrupted write, an edit that went through, a declined command and an edit left running ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their words');

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      await away();
      const got = await until(async () => { const v = await c.f.evaluate(readCarets, names); return v.theme === tag && names.every((n) => v.carets[n] && v.carets[n].d) ? v : null; }, 20000, 300)
        || await c.f.evaluate(readCarets, names);
      if (!check(got.theme === tag, `${themeName}: the page is in the theme`, got.theme)) continue;
      lines(got, themeName, true);
      for (const [e, what] of ROWS) {
        const r = got.carets[name(e)];
        if (r && r.rgb) inks[`${tag} ${name(e)}`] = await drawing(e, what, themeName, r.rgb, PANEL_INK[tag]);
      }
      await away();
      const opts = { features: ['claude-ended-caret-path'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${themeName}. After the "Declined" pill of "Edit ${name(DECLINED)}" and after the green and red counts of "Edit ${name(DONE)}" there is the same small caret pointing down, a thin ${tag.startsWith('high-contrast') ? 'dim' : 'grey'} line bent once at a right angle with round ends, smaller than the words, on the middle of the words before it, each row's lines under it. Not: a caret drawn thicker, longer or with a sharp corner on one row than on the other, a filled triangle, an icon-font chevron, two arrows on one row.` };
      if (tag === 'dark') await shot('claude-ended-caret-path-01-dark', opts);
      else if (tag === 'light') await shot('claude-ended-caret-path-02-light', opts);
      else await shot('claude-ended-caret-path-03-high-contrast', opts);

      if (tag === 'dark') {
        /* Folded with a click: the declined Edit's caret points right, the same line. */
        const button = c.f.getByRole('button', { name: 'Declined, diff', exact: true });
        await button.click();
        const shut = await until(async () => { const v = await c.f.evaluate(readCarets, names); const r = v.carets[name(DECLINED)]; return r && !r.open && r.turn === 'none' ? v : null; }, 5000, 100);
        check(!!shut, `${themeName}: a click on the declined Edit's pill folds its change`, shut);
        if (shut) {
          const r = shut.carets[name(DECLINED)];
          check(samePoint(r.points[0], POINTS[0]) && samePoint(r.points[1], POINTS[1]) && samePoint(r.points[2], POINTS[2]) && r.turn === 'none',
            `${themeName}: folded, the declined Edit's caret is the same line pointing right`, r);
          await c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
          await away();
          inks[`${tag} folded ${name(DECLINED)}`] = await drawing(DECLINED, 'the folded declined Edit\'s pill', `${themeName}, folded`, r.rgb, PANEL_INK['dark folded']);
          await shot('claude-ended-caret-path-04-folded-dark', { features: ['claude-ended-caret-path'], part: common.EDITOR,
            expect: `A Claude Code conversation in Dark 2026. "Edit ${name(DECLINED)}" ends in its "Declined" pill with a thin grey caret after it pointing right, a line bent once at a right angle with round ends, and no lines under the row. "Edit ${name(DONE)}" has its counts with the same caret pointing down and its lines under it. Not: a filled triangle, an icon-font chevron, a caret with a sharp tip.` });
          await button.click();
          await until(async () => { const v = await c.f.evaluate(readCarets, names); const x = v.carets[name(DECLINED)]; return x && x.open ? v : null; }, 5000, 100);
          await away();
        }
      }
    }
    for (const [k, v] of Object.entries(inks)) console.log(`  note  caret ink, ${k}: peak ${v.peak}, ${v.solid} solid, ${v.sum} in all, on rgb(${v.ground.join(', ')}), its box at ${v.at ? v.at.join(', ') : '?'}`);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCarets, swapLine, bringIn, clearOf, inkOf, differing, cropScreen, POINTS, LENGTH, PANEL_INK };
