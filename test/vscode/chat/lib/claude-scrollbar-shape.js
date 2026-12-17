// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shape of a Claude Code conversation's log bar and of its model popup's list's bar, as the Claude Code panel's new
 * look shapes the bar beside its conversation and the one of its list of models (media/claude-scrollbar-colors.css),
 * for test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * claude-look-sizes, whose models are more than the model popup shows at once, in Dark Modern and Light Modern.
 *
 * Each thumb is found as the pixels that change when it is hidden. The log, made to run past its height: at its top the
 * thumb 6px wide, its right edge 4px left of the lane's right, its top 6px under the log's top; at its end its bottom
 * 6px over the log's bottom; its middle drawn in the slider colour at rest over its ground; the lane, the room the rail
 * and an open request allow for (--sb), 10px. The model popup's list's thumb 4px wide, 2px from its lane's right; the
 * Status dialog's 4px wide, 2px from its lane's right. Lengths within 0.5px, the colour within 2 of each 0-255 channel.
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit } = require('./t1-menu');
const C = require('./claude-scrollbar-colors');
const { pointerAway } = require('./pointer-away');

const ZOOM = '#scrollbar-shape-zoom';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const LOG = '#log';
const MODELS = '#modelMenu > .model-list';
const DIALOG = '.cl-cover > .cl-status-box > .cl-dialog-content';
/* What the panel draws, read off its new look in a window of the same size. */
const PANEL = Object.freeze({ log: { lane: 10, width: 6, right: 4, top: 6, bottom: 6 }, models: { width: 4, right: 2 }, dialog: { width: 4, right: 2 } });
const SP = require('./screen-px');
let PX = 1;
const near = (a, b) => SP.near(a, b, PX, 0.5);
/* The part `box` (page pixels) of the window's picture `all`, which has the window's screen pixels from its top left: the
   screen pixels the box touches, `px` page pixels each (PX by default). */
function cutOut(all, box, px = PX) {
  const x0 = Math.max(0, Math.floor(box.x / px)), y0 = Math.max(0, Math.floor(box.y / px));
  const w = Math.max(1, Math.min(all.width - x0, Math.ceil((box.x + box.width) / px) - x0)), h = Math.max(1, Math.min(all.height - y0, Math.ceil((box.y + box.height) / px) - y0));
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) { const from = ((y0 + y) * all.width + x0) * 4; all.data.copy(data, y * w * 4, from, from + w * 4); }
  return { width: w, height: h, data };
}

/* In the page: the log scrolled to its top or its end, once two frames are drawn and it stays there. Its heights come
   back in whole page pixels and a zoomed-out window scrolls by whole screen pixels, so there its end is up to a screen
   pixel further off. The page takes a scroll for leaving the log's end only once it has seen the log at the end it
   grew to (chat.js, the log's scroll listener): a log that was too short to scroll and has just been made long is
   still followed to its end after a scroll to its top in the same frame, so it is scrolled to its end first, two
   frames before, as a reader who scrolls up from there. */
function logTo(end) {
  const log = document.getElementById('log');
  const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const first = end ? Promise.resolve() : (log.scrollTop = log.scrollHeight, frames());
  return first.then(() => {
    log.scrollTop = end ? log.scrollHeight : 0;
    return frames();
  }).then(() => {
    const want = end ? log.scrollHeight - log.clientHeight : 0;
    const px = 1 / window.devicePixelRatio;
    return Math.abs(log.scrollTop - want) <= 1 + (px > 1 ? px : 0);
  });
}
/* In the page: how far the log is scrolled and how far it can be. */
function logAt() {
  const log = document.getElementById('log');
  return { top: log.scrollTop, end: log.scrollHeight - log.clientHeight, ratio: window.devicePixelRatio };
}
/* In the page: the log's lane as its width less what its content gets, and the --sb the page put on the body. */
function lane() {
  const log = document.getElementById('log');
  return { lane: log.offsetWidth - log.clientWidth, sb: getComputedStyle(document.body).getPropertyValue('--sb').trim() };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value]);
  const log = path.join(root, 'claude-scrollbar-shape.jsonl');
  let id = '';
  let f = null;
  try {
    await k.standIn('Stand-in shapes', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The thumb of part `sel` as drawn: the box of the pixels that change by more than 12 of a 0-255 channel when it
       is hidden (the edge of a popup's rounded corner beside it changes by a few), in px from the right and the top and
       the bottom of the part inside its border, the pixel at its middle and the one there without it. */
    const thumbOf = async (sel) => {
      const b = await f.evaluate(C.boxOf, sel);
      if (!b || !b.scrolls) return null;
      const outer = await f.locator(sel).first().boundingBox();
      if (!outer) return null;
      const right = outer.x + b.x - b.left + b.w, top = outer.y + b.y - b.top;
      const clip = { x: Math.round(right) - 16, y: Math.round(top), width: 16, height: Math.floor(b.h) };
      /* A picture of `clip` alone is taken from its place in page pixels read as screen pixels in a zoomed-out window,
         which is somewhere else; there it is cut out of the picture of the whole window. */
      const picture = async () => (PX > 1 ? cutOut(pixels.decode(await page.screenshot()), clip) : pixels.decode(await page.screenshot({ clip })));
      await f.evaluate(C.hideThumb, [sel, true]);
      const bare = await picture();
      await f.evaluate(C.hideThumb, [sel, false]);
      const drawn = await picture();
      const px = (img, x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
      for (let y = 0; y < drawn.height; y++) for (let x = 0; x < drawn.width; x++) {
        if (!C.close(px(drawn, x, y), px(bare, x, y), 12)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      if (x1 < 0) return { found: false, box: b, clip };
      const s = PX > 1 ? 1 / PX : drawn.width / clip.width;
      const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
      return { found: true, clip, width: (x1 - x0 + 1) / s, right: (drawn.width - 1 - x1) / s, top: y0 / s, bottom: (drawn.height - 1 - y1) / s,
        pixel: px(drawn, cx, cy), ground: px(bare, cx, cy) };
    };
    /* A close-up of the log's top right corner, from a see-through box over it in the window. */
    const zoom = async (on) => {
      const outer = on ? await f.locator(LOG).first().boundingBox() : null;
      await page.evaluate(([sel, box]) => {
        let z = document.querySelector(sel);
        if (!box) { if (z) z.remove(); return true; }
        if (!z) { z = document.createElement('div'); z.id = sel.slice(1); document.body.append(z); }
        z.style.cssText = `position: fixed; pointer-events: none; z-index: 100000; background: transparent; left: ${box.x + box.width - 120}px; top: ${box.y}px; width: 120px; height: 160px;`;
        return true;
      }, [ZOOM, outer && { x: outer.x, y: outer.y, width: outer.width }]);
    };

    const pictures = { dark: (o) => shot('scrollbar-shape-01-dark', o), light: (o) => shot('scrollbar-shape-02-light', o) };

    for (const [name, idOf, kind] of THEMES) {
      await setting('workbench.colorTheme', idOf);
      const shown = await until(async () => (await f.evaluate((k1) => document.body.classList.contains(k1), kind)) || null, 15000, 200);
      if (!check(!!shown, `(${name}) the page is drawn in ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const col = await f.evaluate(C.readColors);

      // The log's bar.
      const long = await f.evaluate(C.longLog, true);
      const atTop = long && !!(await until(async () => (await f.evaluate(logTo, false)) || null, 15000, 100));
      await pointerAway(page, f, until);
      const l = await f.evaluate(lane);
      /* A zoomed-out window draws the lane in whole screen pixels and gives the box's widths back in whole page pixels:
         there the lane may come out up to two screen pixels off, the room for it the same as the lane. */
      check((PX > 1 ? Math.abs(l.lane - PANEL.log.lane) <= 2 * PX : l.lane === PANEL.log.lane) && l.sb === `${l.lane}px`, `(${name}) the log's lane is ${PANEL.log.lane}px, as the panel's, and the room the rail and an open request allow for (--sb) is the same`, l);
      /* Read with the log at its top all through: the page follows what grew in the log to its foot, and the room just
         put in it can take it back there after the two frames logTo waits for. */
      const top = atTop ? (await until(async () => {
        const th = await thumbOf(LOG);
        if (await f.evaluate(() => document.getElementById('log').scrollTop === 0)) return th;
        await f.evaluate(logTo, false);
        return null;
      }, 15000, 100)) || await thumbOf(LOG) : null;
      check(!!top && top.found && near(top.width, PANEL.log.width) && near(top.right, PANEL.log.right),
        `(${name}) the log's thumb is drawn ${PANEL.log.width}px wide, its right edge ${PANEL.log.right}px left of the lane's right, as the panel's`, top);
      check(!!top && top.found && near(top.top, PANEL.log.top), `(${name}) at the log's top its thumb starts ${PANEL.log.top}px under the log's top, as the panel's`, top);
      const want = top && top.found ? C.over(col.rest, top.ground) : null;
      check(!!want && C.close(top.pixel, want, 2), `(${name}) the middle of the log's thumb is drawn in the slider colour at rest over its ground`, { top, want, rest: col.rest });
      await zoom(true);
      await pictures[name]({ features: ['claude-scrollbar-shape'], part: ZOOM,
        expect: `A close-up of the top right corner of a Claude Code conversation in ${idOf}. At the right edge, a few pixels under the top, a narrow thumb with rounded ends in a ${name === 'dark' ? 'mid grey on the dark page' : 'mid grey on the white page'}, with a clear gap of about 4 pixels between it and the right edge and about 6 pixels above it. Not a square block running to the right edge and the top.` });
      await zoom(false);
      const atEnd = long && !!(await until(async () => (await f.evaluate(logTo, true)) || null, 15000, 100));
      const end = atEnd ? await thumbOf(LOG) : null;
      check(!!end && end.found && near(end.bottom, PANEL.log.bottom) && near(end.width, PANEL.log.width),
        `(${name}) at the log's end its thumb stops ${PANEL.log.bottom}px over the log's bottom, as the panel's`, end || { atEnd, scrolled: await f.evaluate(logAt) });
      await f.evaluate(C.longLog, false);

      // The model popup's list's bar.
      await f.click('#model');
      const listed = await until(async () => { const b = await f.evaluate(C.boxOf, MODELS); return b && b.scrolls ? b : null; }, 15000, 200);
      if (listed) await f.evaluate(C.settled, MODELS);
      const m = listed ? await thumbOf(MODELS) : null;
      check(!!m && m.found && near(m.width, PANEL.models.width) && near(m.right, PANEL.models.right),
        `(${name}) the model popup's list's thumb is drawn ${PANEL.models.width}px wide, ${PANEL.models.right}px from its lane's right, as the panel's list of models`, m);
      await f.press('#modelMenu', 'Escape').catch(() => {});
      await until(async () => !(await f.evaluate(C.boxOf, '#modelMenu')) || null, 5000, 200);
    }

    // The Status dialog's bar, in Light Modern.
    let sentAt = 0;
    const dlg = await until(async () => {
      if (await f.evaluate(C.longDialog, [DIALOG, true])) return true;
      if (Date.now() - sentAt > 3000 && !(await f.evaluate(C.boxOf, DIALOG))) {
        sentAt = Date.now();
        await f.fill('#input', '/status');
        await f.press('#input', 'Enter');
      }
      return null;
    }, 20000, 300);
    if (dlg) await f.evaluate(C.settled, DIALOG);
    const d = dlg ? await thumbOf(DIALOG) : null;
    check(!!d && d.found && near(d.width, PANEL.dialog.width) && near(d.right, PANEL.dialog.right),
      `the Status dialog's thumb is drawn ${PANEL.dialog.width}px wide, ${PANEL.dialog.right}px from its lane's right, as the panel's dialog's`, d);
    await f.evaluate(C.longDialog, [DIALOG, false]);
    await page.keyboard.press('Escape').catch(() => {});
    if (!(await until(async () => !(await f.evaluate(C.boxOf, DIALOG)) || null, 5000, 200))) {
      await f.click('.cl-cover > .cl-status-box > .cl-dialog-head > .cl-icon-btn:last-child').catch(() => {});
      await until(async () => !(await f.evaluate(C.boxOf, DIALOG)) || null, 5000, 200);
    }
  } finally {
    await page.evaluate((sel) => { const z = document.querySelector(sel); if (z) z.remove(); return true; }, ZOOM).catch(() => {});
    if (f) await f.evaluate(C.longLog, false).catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, PANEL, cutOut };
