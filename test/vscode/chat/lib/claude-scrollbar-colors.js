// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The thumbs of a Claude Code conversation's scroll bars in the colours the Claude Code panel's new look gives its own
 * (media/claude-scrollbar-colors.css, media/claude-thumb-colors.js), for test/vscode/chat/run.js, on the stand-in claude
 * program (helper/claude-stand-in.js) with the profile claude-look-sizes, whose models are more than the model popup
 * shows at once, in Dark Modern, Light Modern, Default High Contrast and Default High Contrast Light.
 *
 * The slider colours as the page works them out (a probe's background) are compared with what the theme's colours on
 * the page give them: in a dark or a light theme the quiet ink (--cc-quiet) at 72%, 80% in a light one, at rest, the
 * quiet ink under the pointer and the text colour (--cc-primary) held; in a light high contrast theme the contrast
 * border at rest and the text colour under the pointer and held; in a dark high contrast theme VS Code's own. The body's
 * standard scrollbar-color is the colour at rest over no track. Each thumb as drawn, the log's, the command menu's, the
 * model popup's list's and the Status dialog's, is a pixel at its middle in a screenshot, compared with the colour at rest
 * over the pixel there without the thumb: the log's found as the run of pixels at the top of its bar unlike its track,
 * the others by hiding the thumb and comparing, once their opening has ended. A thumb under the pointer or held is
 * checked by its worked-out colour only: in this window a pointer over a thumb does not reliably draw it again. Then
 * the user's own colour for a thumb at rest (workbench.colorCustomizations) is drawn in its place,
 * and the new look's again once it is taken away. A worked-out colour within 1 of each 0-255 channel, a drawn pixel
 * within 2.
 *
 * The theme, the colour settings and the channel setting are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
const LOG = '#log';
const MENU = '#menu';
const MODELS = '#modelMenu > .model-list';
const DIALOG = '.cl-cover > .cl-status-box > .cl-dialog-content';
const OWN = '#c03030a0';

/* In the page: each slider colour, what the theme's colours give for it, and the body's scrollbar-color, as [r, g, b, a]
   0-255 (a canvas's reading of them). */
function readColors() {
  const p = document.createElement('div');
  document.body.append(p);
  const cv = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const of = (expr) => { p.style.backgroundColor = ''; p.style.backgroundColor = expr; return rgba(getComputedStyle(p).backgroundColor); };
  const root = getComputedStyle(document.documentElement);
  /* The two colours of a scrollbar-color value. */
  const two = (v) => { let d = 0; for (let i = 0; i < v.length; i++) { if (v[i] === '(') d++; else if (v[i] === ')') d--; else if (v[i] === ' ' && d === 0) return [v.slice(0, i), v.slice(i + 1)]; } return [v, '']; };
  const [thumb, track] = two(getComputedStyle(p).scrollbarColor);
  const out = {
    cls: document.body.className,
    rest: of('var(--vscode-scrollbarSlider-background)'), hover: of('var(--vscode-scrollbarSlider-hoverBackground)'), held: of('var(--vscode-scrollbarSlider-activeBackground)'),
    quiet: of('var(--cc-quiet)'), primary: of('var(--cc-primary)'), border: of('var(--vscode-contrastBorder)'), fg: of('var(--vscode-foreground)'),
    vs: { rest: rgba(root.getPropertyValue('--vscode-scrollbarSlider-background').trim()), hover: rgba(root.getPropertyValue('--vscode-scrollbarSlider-hoverBackground').trim()),
      held: rgba(root.getPropertyValue('--vscode-scrollbarSlider-activeBackground').trim()) },
    bar: { thumb: rgba(thumb), track: track ? rgba(track) : null },
  };
  p.remove();
  return out;
}

/* In the page: the log made to run past its height (or put back), scrolled to its top. */
function longLog(on) {
  const log = document.getElementById('log');
  let s = document.getElementById('scrollbar-colors-room');
  if (!on) { if (s) s.remove(); return true; }
  if (!s) { s = document.createElement('div'); s.id = 'scrollbar-colors-room'; s.style.cssText = 'flex: none; height: 4000px;'; log.append(s); }
  log.scrollTop = 0;
  return log.scrollHeight > log.clientHeight;
}
/* In the page: whether the log, scrolled to its top, is still there two frames on (the page follows what grows in the
   log to its foot). */
function logAtTop() {
  const log = document.getElementById('log');
  log.scrollTop = 0;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(log.scrollTop === 0))));
}
/* In the page: the Status dialog's facts made to run past its height (or put back). */
function longDialog([sel, on]) {
  const box = document.querySelector(sel);
  if (!box) return false;
  let s = document.getElementById('scrollbar-colors-facts');
  if (!on) { if (s) s.remove(); return true; }
  if (!s) { s = document.createElement('div'); s.id = 'scrollbar-colors-facts'; s.style.cssText = 'height: 3000px;'; box.append(s); }
  box.scrollTop = 0;
  return box.scrollHeight > box.clientHeight;
}
/* In the page: once the animations of the part `sel` and of what holds it that run in time and come to an end (its
   opening) have ended, and two frames are drawn. One that the scrolling drives (a fade at a list's end) is not waited
   for: it ends only when the part is scrolled. */
function settled(sel) {
  const e = document.querySelector(sel);
  const mine = document.getAnimations().filter((a) => {
    const t = a.effect && a.effect.target;
    return t && e && (t === e || t.contains(e) || e.contains(t)) && a.timeline === document.timeline && a.playState === 'running'
      && a.effect.getComputedTiming().endTime !== Infinity;
  });
  return Promise.all(mine.map((a) => a.finished.catch(() => null)))
    .then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
}
/* In the page: hides the thumbs of the part `sel` (or shows them again), once it is drawn so. A change of a scroll bar's
   own style is drawn only once the bar is made again, so the part's bar is taken away and put back. */
function hideThumb([sel, on]) {
  let s = document.getElementById('scrollbar-colors-probe');
  if (!on) { if (s) s.remove(); } else {
    if (!s) { s = document.createElement('style'); s.id = 'scrollbar-colors-probe'; document.head.append(s); }
    s.textContent = `${sel}::-webkit-scrollbar-thumb { background: transparent !important; border-color: transparent !important; }`;
  }
  const e = document.querySelector(sel);
  if (e) {
    const was = e.style.overflowY;
    e.style.overflowY = 'hidden';
    void e.offsetWidth;
    e.style.overflowY = was;
    void e.offsetWidth;
  }
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}
/* In the page: the box of the part `sel` inside its border, or null when it is not shown. */
function boxOf(sel) {
  const e = document.querySelector(sel);
  if (!e || !e.getClientRects().length) return null;
  const r = e.getBoundingClientRect(), c = getComputedStyle(e);
  const bt = parseFloat(c.borderTopWidth), br = parseFloat(c.borderRightWidth), bb = parseFloat(c.borderBottomWidth), bl = parseFloat(c.borderLeftWidth);
  return { x: r.left + bl, y: r.top + bt, w: r.width - bl - br, h: r.height - bt - bb, left: r.left, top: r.top, scrolls: e.scrollHeight > e.clientHeight };
}

const close = (a, b, d) => Array.isArray(a) && Array.isArray(b) && a.length >= 3 && b.length >= 3 && a.every((v, i) => i >= b.length || Math.abs(v - b[i]) <= d);
/* Colour `c` ([r, g, b, a]) drawn over the pixel `ground` ([r, g, b]). */
const over = (c, ground) => [0, 1, 2].map((i) => Math.round((c[i] * c[3] + ground[i] * (255 - c[3])) / 255));
/* Whether thumb `th` (thumbOf) is drawn in colour `c` over its ground, and what to report of it. */
const drawnIn = (th, c) => ({ ok: !!th && th.found && close(th.pixel, over(c, th.ground), 2), detail: th && th.found ? { ...th, want: over(c, th.ground) } : th });
/* Colour `c` with its alpha `share` of 255. */
const at = (c, share) => [c[0], c[1], c[2], Math.round(share * 255)];

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  /* One screen pixel in the page's pixels (screen-px.js). */
  const PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const ownWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorCustomizations").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value]);
  const log = path.join(root, 'claude-scrollbar-colors.jsonl');
  let id = '';
  let f = null;
  try {
    await k.standIn('Stand-in colours', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The window's pixels in `clip` (page pixels), decoded, one picture pixel to a screen pixel; or, when the window has
       no such area, what was asked and the window's size, for the report, so that a thumb not found fails its check and
       the steps after it still run. In a zoomed-out window a clip is taken from its place in page pixels read as screen
       pixels, which is somewhere else: there the area is cut from a picture of the whole window, which has the window's
       screen pixels from its top left (as claude-mode-line-hc-focus.js reads it). */
    const grab = async (clip) => {
      try {
        if (PX <= 1) return pixels.decode(await page.screenshot({ clip }));
        const all = pixels.decode(await page.screenshot());
        const X = Math.floor(clip.x / PX), Y = Math.floor(clip.y / PX);
        const width = Math.max(1, Math.round(clip.width / PX)), height = Math.max(1, Math.round(clip.height / PX));
        if (X < 0 || Y < 0 || X + width > all.width || Y + height > all.height) throw new Error(`the window's picture, ${all.width} by ${all.height}, has no screen pixels for the clip`);
        const data = new Uint8Array(width * height * 4);
        for (let y = 0; y < height; y++) data.set(all.data.subarray(((Y + y) * all.width + X) * 4, ((Y + y) * all.width + X + width) * 4), y * width * 4);
        return { width, height, data };
      } catch (e) {
        const view = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })).catch(() => null);
        const inPage = f ? await f.evaluate(() => ({ w: innerWidth, h: innerHeight })).catch(() => null) : null;
        return { error: String((e && e.message) || e).split('\n')[0], clip, view, inPage };
      }
    };
    /* The thumb of part `sel` as drawn: its middle in page pixels, the pixel there and the one without the thumb; found
       false, with the part's box and the strip read, when hiding the thumb changes no pixel there. */
    const thumbOf = async (sel) => {
      const b = await f.evaluate(boxOf, sel);
      if (!b || !b.scrolls) return null;
      const outer = await f.locator(sel).first().boundingBox();
      if (!outer) return null;
      const right = outer.x + b.x - b.left + b.w, top = outer.y + b.y - b.top;
      const clip = { x: Math.round(right - 16), y: Math.round(top), width: 16, height: Math.floor(b.h) };
      await f.evaluate(hideThumb, [sel, true]);
      const bare = await grab(clip);
      await f.evaluate(hideThumb, [sel, false]);
      const drawn = await grab(clip);
      if (bare.error || drawn.error) return { found: false, box: b, outer, ...(bare.error ? bare : drawn) };
      const px = (img, x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
      for (let y = 0; y < drawn.height; y++) for (let x = 0; x < drawn.width; x++) {
        if (!close(px(drawn, x, y), px(bare, x, y), 3)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      if (x1 < 0) return { found: false, box: b, outer, clip };
      const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
      const scale = drawn.width / clip.width;
      return { found: true, at: { x: clip.x + cx / scale, y: clip.y + cy / scale }, clip, cx, cy, pixel: px(drawn, cx, cy), ground: px(bare, cx, cy), size: [(x1 - x0 + 1) / scale, (y1 - y0 + 1) / scale] };
    };
    /* The log's thumb as drawn, with the log scrolled to its top, found without making its bar again (once made again,
       a bar's thumb is not drawn under the pointer or held): in the strip at the log's right, the column with the
       longest run from the top of pixels unlike the one halfway down, the track there; found false without one. */
    const logThumb = async () => {
      const b = await f.evaluate(boxOf, LOG);
      const outer = await f.locator(LOG).first().boundingBox();
      if (!b || !b.scrolls || !outer) return null;
      const clip = { x: Math.round(outer.x + outer.width - 16), y: Math.round(outer.y), width: 16, height: Math.floor(outer.height) };
      const img = await grab(clip);
      if (img.error) return { found: false, box: b, outer, ...img };
      const px = (x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      const half = Math.floor(img.height / 2);
      /* The run starts under the few rows the track's margin and the thumb's clear border keep above it. */
      let best = { x: -1, n: 0, y: 1 };
      for (let x = 0; x < img.width; x++) {
        const ground = px(x, half);
        let y = 1;
        while (y < 16 && close(px(x, y), ground, 6)) y++;
        let n = 0;
        while (y + n < half && !close(px(x, y + n), ground, 6)) n++;
        if (n > best.n) best = { x, n, y };
      }
      if (best.n < 8) return { found: false, box: b, clip };
      const scale = img.width / clip.width;
      const cy = best.y + Math.floor((best.n - 1) / 2);
      return { found: true, at: { x: clip.x + best.x / scale, y: clip.y + cy / scale }, clip, cx: best.x, cy, pixel: px(best.x, cy), ground: px(best.x, half), size: [1, best.n / scale] };
    };
    /* The pixel at the middle of thumb `th` once it is drawn within 2 of `want` over its ground, or the last read. */
    const pixelOnce = async (th, want) => {
      let last = null;
      const ok = await until(async () => {
        const img = await grab(th.clip);
        if (img.error) { last = img; return null; }
        const i = (th.cy * img.width + th.cx) * 4;
        last = [img.data[i], img.data[i + 1], img.data[i + 2]];
        return close(last, over(want, th.ground), 2) || null;
      }, 5000, 100);
      return { ok: !!ok, pixel: last, want: over(want, th.ground) };
    };

    const pictures = { dark: (o) => shot('scrollbar-colors-01-dark', o), light: (o) => shot('scrollbar-colors-02-light', o),
      hc: (o) => shot('scrollbar-colors-03-hc', o), hcl: (o) => shot('scrollbar-colors-04-hcl', o) };

    for (const [name, idOf, kind] of THEMES) {
      await setting('workbench.colorTheme', idOf);
      const shown = await until(async () => (await f.evaluate(([k1, hc]) => document.body.classList.contains(k1) && (hc || !document.body.classList.contains('vscode-high-contrast-light')), [kind, name === 'hcl'])) || null, 15000, 200);
      if (!check(!!shown, `(${name}) the page is drawn in ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const col = await f.evaluate(readColors);
      const want = name === 'hc' ? col.vs
        : name === 'hcl' ? { rest: col.border, hover: col.fg, held: col.fg }
          : { rest: at(col.quiet, name === 'light' ? 0.8 : 0.72), hover: col.quiet, held: col.primary };
      const what = name === 'hc' ? 'VS Code\'s own slider colours'
        : name === 'hcl' ? 'the contrast border at rest, the text colour under the pointer and held'
          : `the quiet ink at ${name === 'light' ? 80 : 72}% at rest, the quiet ink under the pointer, the text colour held`;
      check(close(col.rest, want.rest, 1) && close(col.hover, want.hover, 1) && close(col.held, want.held, 1) && col.rest[3] === want.rest[3],
        `(${name}) the page's slider colours are ${what}, as the panel's new look gives them`, { col, want });
      check(close(col.bar.thumb, col.rest, 1) && col.bar.thumb[3] === col.rest[3] && !!col.bar.track && col.bar.track[3] === 0,
        `(${name}) the body's standard scrollbar-color is the colour at rest over no track`, col.bar);

      // The log's thumb at rest.
      const long = (await f.evaluate(longLog, true)) && !!(await until(async () => (await f.evaluate(logAtTop)) || null, 15000, 100));
      await pointerAway(page, f, until);
      /* Read with the log at its top all through: the page follows what grew in the log to its foot, and the room just
         put in it can take it back there after the two frames logAtTop waits for. */
      const lt = long ? (await until(async () => {
        const th = await logThumb();
        if (await f.evaluate(() => document.getElementById('log').scrollTop === 0)) return th;
        await f.evaluate(logAtTop);
        return null;
      }, 15000, 100)) || await logThumb() : null;
      const lr = drawnIn(lt, col.rest);
      check(lr.ok, `(${name}) the log's thumb is drawn in the colour at rest over its ground`, lr.detail);

      // The command menu's thumb at rest.
      await k.menuFor(f, '/', () => true);
      const opened = await until(async () => { const b = await f.evaluate(boxOf, MENU); return b && b.scrolls ? b : null; }, 15000, 200);
      if (opened) await f.evaluate(settled, MENU);
      const mt = opened ? await thumbOf(MENU) : null;
      const mr = drawnIn(mt, col.rest);
      check(mr.ok, `(${name}) the command menu's thumb is drawn in the colour at rest over its ground`, mr.detail);
      await pictures[name]({ features: ['claude-scrollbar-colors'], part: EDITOR,
        expect: `The Claude Code conversation in ${idOf} with the command menu open over the message box. At the conversation's right edge a thumb near the top of a bar with no track drawn, and at the menu's right edge a narrow rounded thumb, both ${{
          dark: 'a mid grey clearly lighter than the dark page, plainly visible, not a faint dark grey that nearly disappears into it',
          light: 'a mid grey clearly darker than the white page, plainly visible, not a pale grey that nearly disappears into it',
          hc: 'a see-through turquoise on black, as VS Code draws its own thumbs in this theme',
          hcl: 'a solid dark blue, the colour of the theme\'s borders, not a pale washed-out blue',
        }[name]}. No thumb in another colour, no bar with arrows.` });
      await f.fill('#input', '');
      await page.keyboard.press('Escape').catch(() => {});

      // The model popup's list's thumb at rest.
      await f.click('#model');
      const listed = await until(async () => { const b = await f.evaluate(boxOf, MODELS); return b && b.scrolls ? b : null; }, 15000, 200);
      if (listed) await f.evaluate(settled, MODELS);
      const pt = listed ? await thumbOf(MODELS) : null;
      const pr = drawnIn(pt, col.rest);
      check(pr.ok, `(${name}) the model popup's list's thumb is drawn in the colour at rest over its ground`, pr.detail);
      await f.press('#modelMenu', 'Escape').catch(() => {});
      await until(async () => !(await f.evaluate(boxOf, '#modelMenu')) || null, 5000, 200);

      // The Status dialog's thumb at rest.
      /* /status sent again while the dialog has not opened (Enter before the menu lists it sends nothing). */
      let sentAt = 0;
      const dlg = await until(async () => {
        if (await f.evaluate(longDialog, [DIALOG, true])) return true;
        if (Date.now() - sentAt > 3000 && !(await f.evaluate(boxOf, DIALOG))) {
          sentAt = Date.now();
          await f.fill('#input', '/status');
          await f.press('#input', 'Enter');
        }
        return null;
      }, 20000, 300);
      if (dlg) await f.evaluate(settled, DIALOG);
      const dt = dlg ? await thumbOf(DIALOG) : null;
      const dr = drawnIn(dt, col.rest);
      check(dr.ok, `(${name}) the Status dialog's thumb is drawn in the colour at rest over its ground`, dr.detail);
      await f.evaluate(longDialog, [DIALOG, false]);
      await page.keyboard.press('Escape').catch(() => {});
      if (!(await until(async () => !(await f.evaluate(boxOf, DIALOG)) || null, 5000, 200))) {
        await f.click('.cl-cover > .cl-status-box > .cl-dialog-head > .cl-icon-btn:last-child').catch(() => {});
        await until(async () => !(await f.evaluate(boxOf, DIALOG)) || null, 5000, 200);
      }
    }

    // The user's own colour for a thumb at rest, in Dark Modern, and the new look's again once it is taken away.
    await setting('workbench.colorTheme', 'Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const look = await f.evaluate(readColors);
    await f.evaluate(longLog, true);
    await until(async () => (await f.evaluate(logAtTop)) || null, 5000, 100);
    await pointerAway(page, f, until);
    const base = await logThumb();
    await setting('workbench.colorCustomizations', { ...(ownWas || {}), 'scrollbarSlider.background': OWN });
    const mine = await until(async () => { const x = await f.evaluate(readColors); return close(x.rest, [0xc0, 0x30, 0x30, 0xa0], 1) ? x : null; }, 15000, 200);
    check(!!mine, 'a colour the user\'s settings give the thumb at rest is the page\'s slider colour at rest', mine || await f.evaluate(readColors));
    /* Read where the thumb was, without making the bar again: the page draws the thumb again in the new colour. */
    const own = mine && base && base.found ? await pixelOnce(base, mine.rest) : { ok: false, base };
    check(own.ok, 'and the log\'s thumb is drawn in it, with nothing done but the setting', own);
    if (mine) {
      await shot('scrollbar-colors-05-own', { features: ['claude-scrollbar-colors'], part: EDITOR,
        expect: 'The Claude Code conversation in Default Dark Modern with the user\'s own colour for a thumb: at the conversation\'s right edge a thumb in a see-through red near the top. No grey thumb.' });
    }
    await setting('workbench.colorCustomizations', ownWas);
    const back = await until(async () => { const x = await f.evaluate(readColors); return close(x.rest, look.rest, 1) && x.rest[3] === look.rest[3] ? x : null; }, 15000, 200);
    check(!!back, 'with the user\'s colour taken away, the thumb at rest is in the new look\'s colour again', back || await f.evaluate(readColors));
    const again = back && base && base.found ? await pixelOnce(base, back.rest) : { ok: false, base };
    check(again.ok, 'and the log\'s thumb is drawn in it again', again);
  } finally {
    if (f) await f.evaluate(longLog, false).catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorCustomizations', ownWas).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readColors, longLog, longDialog, settled, hideThumb, boxOf, over, close };
