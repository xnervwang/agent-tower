// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's empty page scrolling once what it holds does not fit over the message box, as the Claude Code
 * panel's new look's column does (media/claude-start-scroll.css, media/claude-start-scroll.js), for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js), in Dark Modern and Light Modern.
 *
 * In the window as it opens the empty page fits: it keeps a lane of 8px at each side, the block of the wordmark starts
 * 16px in from the page's left and is the page's width less 32px, Recent sessions where shown as before (at most 26em,
 * the page's width less 32px, centred), and the pointer goes through it to the log. The window is then made about 320
 * pixels high and a block 260px high that does not give way is put in the empty page, as Learn Claude Code would be:
 * the empty page scrolls and takes the pointer, the block stays centred, its bar's thumb is drawn 4px wide 2px from the
 * page's right and 8px under the empty page's top, in the slider colour at rest over its ground; its bottom 24px fade
 * out, and once a turn of the wheel has scrolled it to its end its top 16px do and its thumb stops 8px over its bottom.
 * Lengths within 0.5px (a screen pixel in a zoomed-out window, which draws each 8px lane in whole screen pixels, so that
 * there the lanes and what is laid out inside them are reckoned from the lane as drawn), colours within 2 of each 0-255
 * channel. The window's size, the theme and the channel setting are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit } = require('./t1-menu');
const C = require('./claude-scrollbar-colors');
const SP = require('./screen-px');
const { cutOut } = require('./claude-scrollbar-shape');
const { pointerAway } = require('./pointer-away');

const BOX = '#welcome';
const ROOM = 'start-scroll-room';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* What the panel's column draws, read off its new look in a window of the same size. */
const PANEL = Object.freeze({ lane: 8, side: 16, thumb: { width: 4, right: 2, top: 8, bottom: 8 }, fade: { top: 16, bottom: 24 } });
const HIGH = 320;
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the empty page's box, lanes, attribute, pointer and the boxes of the parts in it. */
function startPage() {
  const w = document.getElementById('welcome');
  if (!w || !w.getClientRects().length) return null;
  const r = w.getBoundingClientRect(), c = getComputedStyle(w);
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: b.left, width: b.width, top: b.top, height: b.height }; };
  const hitX = r.left + 12, hitY = r.top + r.height / 2;
  const hit = document.elementFromPoint(hitX, hitY);
  const room = document.getElementById('start-scroll-room');
  return {
    page: window.innerWidth, scrolls: w.scrollHeight > w.clientHeight, top: w.scrollTop, end: w.scrollHeight - w.clientHeight,
    lanes: w.offsetWidth - w.clientWidth, overflows: w.hasAttribute('data-overflows'), pointer: c.pointerEvents,
    hit: hit ? hit.id || hit.tagName : '', mask: c.maskImage, words: box(w.querySelector('.welcome-words')), recent: box(document.getElementById('recent')),
    room: box(room), box: { left: r.left, top: r.top, width: r.width, height: r.height },
  };
}
/* In the page: a block 260px high that does not give way, before Learn Claude Code (or taken away again). */
function room(on) {
  const w = document.getElementById('welcome');
  let b = document.getElementById('start-scroll-room');
  if (!on) { if (b) b.remove(); return true; }
  if (!b) { b = document.createElement('div'); b.id = 'start-scroll-room'; b.style.cssText = 'flex: none; width: 300px; height: 260px; box-sizing: border-box; border: 1px solid #888;'; w.insertBefore(b, document.getElementById('learn')); }
  w.scrollTop = 0;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(w.scrollHeight > w.clientHeight && w.hasAttribute('data-overflows')))));
}
/* In the page: whether the innermost hovered element is the box `sel` or inside it. */
function pointerIn(sel) {
  const box = document.querySelector(sel);
  const under = [...document.querySelectorAll(':hover')].pop() || null;
  return !!box && !!under && box.contains(under);
}
/* In the page, for the report of a failure: the hovered elements, outermost first, the element 12px inside the box
   `sel` at half its height, and whether the page has the focus. */
function pointerNow(sel) {
  const name = (e) => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.split(/\s+/).join('.')}` : ''}` : null);
  const r = document.querySelector(sel).getBoundingClientRect();
  return { hover: [...document.querySelectorAll(':hover')].map(name), at: name(document.elementFromPoint(r.left + 12, r.top + r.height / 2)), focus: document.hasFocus() };
}
/* In the window, for the report of a failure: the element at [x, y] and up to five of its ancestors, innermost
   first. */
function windowAt([x, y]) {
  const out = [];
  for (let e = document.elementFromPoint(x, y); e && out.length < 6; e = e.parentElement) {
    out.push(`${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`);
  }
  return out;
}
/* In the page: whether the empty page is at its end, two frames on; to a screen pixel more in a zoomed-out window, which
   scrolls by whole screen pixels while its heights come back in whole page pixels. */
function atEnd() {
  const w = document.getElementById('welcome');
  const px = 1 / window.devicePixelRatio;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(w.scrollTop >= w.scrollHeight - w.clientHeight - 1 - (px > 1 ? px : 0)))));
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value]);
  const log = path.join(root, 'claude-start-scroll.jsonl');
  let id = '';
  let f = null;
  let sized = null;
  let size = null;
  try {
    PX = await SP.screenPx(page);
    /* The window is sized through screen-px.js's sizer, which keeps its device scale (page.setViewportSize would reset
       it to 1); the sizer first restores the window's own size and scale, which an earlier step may have changed. */
    size = await SP.sizer(page, check);
    await size.back();
    await k.standIn('Stand-in start scroll', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The empty page's thumb as drawn: the box of the pixels that change by more than 12 of a 0-255 channel when it is
       hidden, in px from the page's right and the empty page's top and bottom, the pixel at its middle and the one
       there without it. */
    const thumbOf = async () => {
      const b = await f.evaluate(C.boxOf, BOX);
      if (!b || !b.scrolls) return null;
      const outer = await f.locator(BOX).first().boundingBox();
      if (!outer) return null;
      const right = outer.x + b.x - b.left + b.w, top = outer.y + b.y - b.top;
      const clip = { x: Math.round(right) - 16, y: Math.round(top), width: 16, height: Math.floor(b.h) };
      /* A picture of `clip` alone is taken from its place in page pixels read as screen pixels in a zoomed-out window,
         which is somewhere else; there it is cut out of the picture of the whole window (claude-scrollbar-shape.js). */
      const picture = async () => (PX > 1 ? cutOut(pixels.decode(await page.screenshot()), clip, PX) : pixels.decode(await page.screenshot({ clip })));
      await f.evaluate(C.hideThumb, [BOX, true]);
      const bare = await picture();
      await f.evaluate(C.hideThumb, [BOX, false]);
      const drawn = await picture();
      const px = (img, x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
      for (let y = 0; y < drawn.height; y++) for (let x = 0; x < drawn.width; x++) {
        if (!C.close(px(drawn, x, y), px(bare, x, y), 12)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      if (x1 < 0) return { found: false, box: b, clip };
      const s = PX > 1 ? 1 / PX : drawn.width / clip.width;
      const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
      /* The thumb's edges in page pixels, from where the picture starts (in a zoomed-out window cutOut starts it at the
         screen pixel the clip's top left is in), and their distance from the empty page's own edges: the clip is laid
         on whole page pixels and the page's box need not be, which in a zoomed-out window is more than a screen pixel
         at its foot. */
      const ox = PX > 1 ? Math.floor(clip.x / PX) * PX : clip.x, oy = PX > 1 ? Math.floor(clip.y / PX) * PX : clip.y;
      return { found: true, clip, width: (x1 - x0 + 1) / s, right: right - (ox + (x1 + 1) / s), top: oy + y0 / s - top, bottom: top + b.h - (oy + (y1 + 1) / s),
        pixel: px(drawn, cx, cy), ground: px(bare, cx, cy) };
    };
    const pictures = { dark: (o) => shot('claude-start-scroll-01-dark', o), light: (o) => shot('claude-start-scroll-02-light-end', o) };

    for (const [name, idOf, kind] of THEMES) {
      await setting('workbench.colorTheme', idOf);
      const shown = await until(async () => (await f.evaluate((k1) => document.body.classList.contains(k1), kind)) || null, 15000, 200);
      if (!check(!!shown, `(${name}) the page is drawn in ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const col = await f.evaluate(C.readColors);

      /* The lanes as the window draws them, and the room from the page's side to what is inside them. */
      const lane = SP.edge(PANEL.lane, PX);
      const side = lane + PANEL.side - PANEL.lane;
      // The empty page as the window opens: it fits.
      const fits = await until(async () => { const s = await f.evaluate(startPage); return s && !s.scrolls ? s : null; }, 15000, 200);
      check(!!fits && near(fits.lanes, 2 * lane) && !fits.overflows && fits.pointer === 'none' && fits.hit !== 'welcome',
        `(${name}) the empty page that fits keeps a lane of ${PANEL.lane}px at each side, as the panel's column, and lets the pointer through to the log`, fits);
      check(!!fits && !!fits.words && near(fits.words.left, side) && near(fits.words.width, fits.page - 2 * side),
        `(${name}) the block of the wordmark starts ${PANEL.side}px in from the page's left and is the page's width less ${2 * PANEL.side}px, as the panel's`, fits && fits.words);
      if (fits && fits.recent) {
        const em = await f.evaluate(() => parseFloat(getComputedStyle(document.getElementById('recent')).fontSize));
        const want = Math.min(26 * em, fits.page - 2 * PANEL.side);
        check(near(fits.recent.width, want) && near(fits.recent.left, (fits.page - want) / 2),
          `(${name}) Recent sessions is as wide as before, at most 26em and the page's width less ${2 * PANEL.side}px, centred`, { recent: fits.recent, want, em });
      }

      // A window about 320 pixels high, with a block that does not give way.
      if (!sized) sized = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
      await size.to(sized[0], HIGH);
      await until(async () => near(await page.evaluate(() => window.innerHeight), HIGH, 1) || null, 5000, 100);
      const over = await until(async () => (await f.evaluate(room, true)) || null, 15000, 200);
      const s = over ? await f.evaluate(startPage) : null;
      check(!!s && s.scrolls && s.overflows && s.pointer === 'auto' && s.hit === 'welcome',
        `(${name}) once what it holds does not fit, the empty page scrolls and takes the pointer, as the panel's column`, s);
      check(!!s && !!s.room && near(s.room.left, (s.page - 300) / 2) && near(s.lanes, 2 * lane),
        `(${name}) the block stays in the middle of the page between the two lanes`, s && { room: s.room, page: s.page, lanes: s.lanes });
      check(!!s && /calc\(100% - 24px\)/.test(s.mask) && /rgb\(0, 0, 0\) 0px/.test(s.mask),
        `(${name}) at its top the empty page's bottom ${PANEL.fade.bottom}px fade out and its top does not`, s && s.mask);
      const away = await pointerAway(page, f, until);
      const top = s ? await thumbOf() : null;
      check(!!top && top.found && near(top.width, PANEL.thumb.width) && near(top.right, PANEL.thumb.right),
        `(${name}) the empty page's thumb is drawn ${PANEL.thumb.width}px wide, ${PANEL.thumb.right}px from the page's right, as the panel's column's`, top);
      check(!!top && top.found && near(top.top, PANEL.thumb.top), `(${name}) at its top the thumb starts ${PANEL.thumb.top}px under the empty page's top, as the panel's`, top);
      const want = top && top.found ? C.over(col.rest, top.ground) : null;
      check(!!want && C.close(top.pixel, want, 2), `(${name}) the middle of the thumb is drawn in the slider colour at rest over its ground`, { top, want, rest: col.rest });
      if (name === 'dark') {
        await pictures.dark({ features: ['claude-start-scroll'],
          expect: 'An empty Claude Code conversation in Dark Modern in a window about 320 pixels high. In the middle a square block with a thin grey outline, its lower part fading out above the message box; at the right edge of the page, a few pixels under the header, a narrow grey thumb about 4 pixels wide and 2 pixels from the edge. Not a block running on under the message box with no thumb beside it.' });
      }

      /* One turn of the wheel scrolls the empty page to its end, but only once the page reports the pointer over it.
         A move into the page can leave the page reporting the pointer where it was (seen on Windows in the second
         theme), so the pointer is moved a pixel to one side and back until the page reports it over the box. */
      const outer = await f.locator(BOX).first().boundingBox();
      let pointed = false;
      if (outer) {
        let side = 0;
        pointed = !!(await until(async () => {
          await page.mouse.move(outer.x + 12 + side, outer.y + outer.height / 2);
          side = 1 - side;
          return (await f.evaluate(pointerIn, BOX).catch(() => false)) || null;
        }, 5000, 100));
        if (pointed) await page.mouse.wheel(0, 600);
      }
      check(pointed, `(${name}) the page reports the pointer over the empty page before the wheel turns`,
        pointed || { outer, away, page: await f.evaluate(pointerNow, BOX).catch((x) => String(x)),
          window: outer && await page.evaluate(windowAt, [outer.x + 12, outer.y + outer.height / 2]).catch((x) => String(x)) });
      const ended = pointed && !!(await until(async () => (await f.evaluate(atEnd)) || null, 15000, 100));
      const e = ended ? await f.evaluate(startPage) : null;
      check(ended && !!e && e.top > 0, `(${name}) one turn of the wheel over the empty page scrolls it to its end`, e ? { top: e.top, end: e.end } : await f.evaluate(startPage));
      check(!!e && /rgb\(0, 0, 0\) 16px/.test(e.mask) && /rgb\(0, 0, 0\) 100%/.test(e.mask),
        `(${name}) at its end the empty page's top ${PANEL.fade.top}px fade out and its bottom does not`, e && e.mask);
      await pointerAway(page, f, until);
      const end = ended ? await thumbOf() : null;
      /* In a zoomed-out window the thumb's foot at the end may be up to two screen pixels off: the track's margins and
         the thumb's length and place are each laid on whole screen pixels. */
      check(!!end && end.found && SP.near(end.bottom, PANEL.thumb.bottom, 1, PX > 1 ? 2 * PX : 0.5) && near(end.width, PANEL.thumb.width),
        `(${name}) at its end the thumb stops ${PANEL.thumb.bottom}px over the empty page's bottom, as the panel's`, end);
      if (name === 'light') {
        await pictures.light({ features: ['claude-start-scroll'],
          expect: 'An empty Claude Code conversation in Light Modern in a window about 320 pixels high, scrolled to its end. The lower part of a square block with a thin grey outline, its top fading out under the header; at the right edge of the page a narrow grey thumb about 4 pixels wide, 2 pixels from the edge, ending a few pixels above the message box. Not a block cut off by the message box with no thumb beside it.' });
      }

      await f.evaluate(room, false);
      await size.back();
      await until(async () => near(await page.evaluate(() => window.innerHeight), sized[1], 1) || null, 5000, 100);
      const back = await until(async () => { const b = await f.evaluate(startPage); return b && !b.overflows ? b : null; }, 15000, 200);
      check(!!back && back.pointer === 'none', `(${name}) once it fits again the empty page lets the pointer through again`, back);
    }
  } finally {
    if (f) await f.evaluate(room, false).catch(() => {});
    if (size) await size.close();
    await page.mouse.move(2, 2).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, PANEL };
