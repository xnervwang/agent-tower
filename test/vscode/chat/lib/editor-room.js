// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page laid out to a width for the window steps of test/vscode/chat/run.js, whatever the steps before it left
 * beside the editor area.
 *
 *   sideKept      Whether the secondary side bar is shown as a step starts, and the function that leaves it so as the
 *                 step ends: a step that opens a conversation in the side bar and closes only the conversation leaves
 *                 the side bar shown, a column of its own beside the editor area, about 300px of a window 1440px wide,
 *                 and every step after it that lays a page out to a width has that much less room.
 *   sideLeftAsFound  A step's run() with the side bar left as sideKept() found it, and a check that it is.
 *   sideBarAway   For a step about the editor area's room, the side bar a step before it left shown, all the same:
 *                 it closes the side bar while it is shown, once it is gone from the layout, and returns the function
 *                 that shows it again as it was.
 *   sideBarAwayFor  A step's run() that lays a page in a tab out to a width, run with the side bar closed: a side bar
 *                 a step before it left shown, up to 560px of a window 1440px wide, leaves an editor area in which a
 *                 group beside an empty one at its least width cannot be the width asked. Closed once it is gone from
 *                 the layout, before the step lays anything out, and left as the step found it however the step ends.
 *   widthTo       The chat's group the share of the editor area that leaves page `f` `px` wide, an empty group beside
 *                 it. First, with the layout as the step found it, it takes how much narrower the page's webview frame
 *                 is than the editor group under it, the same in a window whatever the group's width. After each
 *                 layout it waits for the layout to be done: the frame that much narrower than the group, which VS
 *                 Code lays out as the command runs, and the page as wide as the frame; the share is worked out again
 *                 from those widths only, never from a frame that has not followed its group yet or a width the page
 *                 passes through. Returns the page's width at the end, the share that left it so and the widths it was
 *                 laid out to.
 *   laidOut       Page `f`'s width once a change of the layout a step makes itself is done, read the same way; with
 *                 `high`, once its height is done too, the frame as much shorter than its group as it was before.
 * Both then wait for the page to draw two frames at that width, for what it lays out from the width itself.
 *
 * `f` is the page's frame, or a function that finds it again, for a step whose page can be built again meanwhile.
 */
const SP = require('./screen-px');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
/* How far the page may be from the width asked or from its webview's frame, and that frame from the width its group
   leaves it. */
const PAGE_SLACK = 1;
const FRAME_SLACK = 0.5;
/* Whether a page whose width (or height) is `page` fills its frame of size `frame`. In a window zoomed out (`px`, one
   screen pixel in page pixels, over 1) the page's viewport is laid out to whole screen pixels and read as whole page
   pixels, so the page can fall short of its frame by up to one more screen pixel. In a window drawn at another scale
   (`scaled`, see drawnScaled()) the page's viewport is its frame with both sides moved to the nearest screen pixel,
   which can also leave it wider than the frame by up to a screen pixel. */
const pageFits = (page, frame, px = 1, scaled = false) => page - frame < PAGE_SLACK + (scaled && px > 1 ? px : 0) && frame - page < PAGE_SLACK + (px > 1 ? px : 0);

/* Whether the window, where a screen pixel (`px`) is more than a page pixel, is drawn at another scale (a screen's
   scale factor, --force-device-scale-factor) rather than zoomed out (window.zoomLevel below 0). Read back from the
   window: its page pixels per pixel of the window itself, about 1.44 in a window zoomed out to level -2 and 1 in one
   drawn at another scale. */
async function drawnScaled(page, px) {
  if (!(px > 1)) return false;
  const per = await page.evaluate(() => (window.outerWidth > 0 ? window.innerWidth / window.outerWidth : 0)).catch(() => 0);
  return typeof per === 'number' && Math.abs(per - 1) < 0.05;
}

/* Whether the secondary side bar takes room in the window. */
const sideShown = (page) => page.evaluate((s) => { const a = document.querySelector(s); return !!a && !!a.offsetParent && a.getBoundingClientRect().width > 0; }, SIDE)
  .catch(() => false);

/* The command that leaves the secondary side bar shown (`on`) or closed, from either. */
const sideCommand = (on) => `await vscode.commands.executeCommand("${on ? 'workbench.action.toggleAuxiliaryBar' : 'workbench.action.closeAuxiliaryBar'}"); return true;`;

/* t: { page, call, until }. The function resolves to whether the side bar is as the step found it; `was` is how. */
async function sideKept({ page, call, until }) {
  const was = await sideShown(page);
  const put = async () => {
    if ((await sideShown(page)) !== was) {
      await call(sideCommand(was)).catch(() => {});
      await until(async () => ((await sideShown(page)) === was) || null, 10000, 100);
    }
    return (await sideShown(page)) === was;
  };
  put.was = was;
  return put;
}

/* Step `run` (t: { page, call, check, until }) that leaves the secondary side bar as it found it, however it ends. */
function sideLeftAsFound(run) {
  return async (t) => {
    const put = await sideKept(t);
    try {
      return await run(t);
    } finally {
      const kept = await put();
      const now = (await sideShown(t.page)) ? 'shown' : 'closed';
      t.check(kept, `the secondary side bar is left as the step found it, ${put.was ? 'shown' : 'closed'}`, { found: put.was ? 'shown' : 'closed', now });
    }
  };
}

/* t: { page, call, until } */
async function sideBarAway({ page, call, until }) {
  if (!(await sideShown(page))) return async () => {};
  await call(sideCommand(false));
  await until(async () => !(await sideShown(page)) || null, 10000, 100);
  return async () => {
    if (await sideShown(page)) return;
    await call(sideCommand(true)).catch(() => {});
    await until(async () => (await sideShown(page)) || null, 10000, 100);
  };
}

/* Step `run` (t: { page, call, check, until }) with the secondary side bar closed while it runs, left as found. */
function sideBarAwayFor(run) {
  return sideLeftAsFound(async (t) => {
    if (await sideShown(t.page)) {
      await t.call(sideCommand(false)).catch(() => {});
      const gone = await t.until(async () => !(await sideShown(t.page)) || null, 10000, 100);
      t.check(!!gone, 'the secondary side bar a step before left shown is closed for the step, which lays a page beside the editor area out to a width');
    }
    return run(t);
  });
}

/* The page's frame now: `f` itself, or what the function `f` finds. */
const frameNow = async (f) => (typeof f === 'function' ? f() : f);

/* The window's element of the webview frame page `f` is in: the frame under the window's own. */
async function frameElementOf(f) {
  let top = f;
  while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
  return top.parentFrame() ? top.frameElement() : null;
}

/* In the window: the width of the editor group whose box holds the middle of `box` ({ x, y, width, height }), or 0. */
function groupWidthAt(box) {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const g = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')].find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  return g ? g.getBoundingClientRect().width : 0;
}

/* In the window: the width and height of the editor group whose box holds the middle of `box`, or null. */
function groupBoxAt(box) {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const g = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')].find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  return g ? { width: g.getBoundingClientRect().width, height: g.getBoundingClientRect().height } : null;
}

/* Page `f`'s webview frame, the editor group under it and the page, in both directions, read once. */
async function sizesOf({ page }, f) {
  const fr = await frameNow(f).catch(() => null);
  if (!fr) return null;
  const el = await frameElementOf(fr).catch(() => null);
  const box = el ? await el.boundingBox().catch(() => null) : null;
  if (!box || box.width <= 0 || box.height <= 0) return null;
  const group = await page.evaluate(groupBoxAt, box).catch(() => null);
  const own = await fr.evaluate(() => [innerWidth, innerHeight]).catch(() => null);
  return group && own ? { frame: [box.width, box.height], group: [group.width, group.height], page: own } : null;
}
/* The page as large as its frame both ways, and the frame `inset` ([width, height]) smaller than its group. */
const sizesDone = (r, inset, px = 1, scaled = false) => !!r && [0, 1].every((i) => pageFits(r.page[i], r.frame[i], px, scaled) && (!inset || Math.abs(r.group[i] - inset[i] - r.frame[i]) <= FRAME_SLACK));

/* Page `f`'s webview frame, the editor group under it and the page's own width, read once. */
async function widthsOf({ page }, f) {
  const fr = await frameNow(f).catch(() => null);
  if (!fr) return null;
  const el = await frameElementOf(fr).catch(() => null);
  const box = el ? await el.boundingBox().catch(() => null) : null;
  if (!box || box.width <= 0) return null;
  const group = await page.evaluate(groupWidthAt, box).catch(() => 0);
  const w = await fr.evaluate(() => innerWidth).catch(() => 0);
  return group > 0 && w > 0 ? { frame: box.width, group, page: w } : null;
}

/* How much narrower page `f`'s webview frame is than its group, once the page is as wide as the frame; or null. */
async function frameInset(t, f, ms = 10000, px = 1, scaled = false) {
  const x = await t.until(async () => { const r = await widthsOf(t, f); return r && pageFits(r.page, r.frame, px, scaled) ? r : null; }, ms, 100);
  return x ? x.group - x.frame : null;
}

/* Page `f`'s width once the layout under it is done, its frame `inset` narrower than its group; or 0 when it is not
   within `ms`. */
async function settledWidth(t, f, inset, ms = 10000, px = 1, scaled = false) {
  const x = await t.until(async () => {
    const r = await widthsOf(t, f);
    return r && Math.abs(r.group - inset - r.frame) <= FRAME_SLACK && pageFits(r.page, r.frame, px, scaled) ? r : null;
  }, ms, 100);
  return x ? x.page : 0;
}

/* Two of page `f`'s frames drawn at the width it has now, so that what the page lays out from that width (a
   ResizeObserver's callback, a requestAnimationFrame) is done before the step reads it; at most a second where the
   page draws no frame, as one hidden behind another does not. */
async function painted(f) {
  const fr = await frameNow(f).catch(() => null);
  if (!fr) return;
  await fr.evaluate(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
    setTimeout(() => done(false), 1000);
  })).catch(() => {});
}

/* The chat's group `left` of the editor area, an empty group beside it. */
const splitAt = (call) => (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);

/* t: { page, call, until }; `most` and `least` the largest and smallest share the chat's group may take, `start` the
   share to try first, `layout` a function that gives the chat's group a share, for steps that do not lay it out with
   splitAt(), `hit` whether a page `w` wide is the width `px` asked for, where a step takes a width a pixel off as that
   width. Besides the widths it gives back whether the window is drawn at another scale (`scaled`) and one screen pixel
   in page pixels (`screen`): there the page's width moves a screen pixel at a time and can step over the width asked.
   */
async function widthTo(t, f, px, { most = 0.9, least = 0.15, tries = 5, start = 0, layout = null, hit = null } = {}) {
  const { page, call } = t;
  const lay = layout || splitAt(call);
  const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
  const bound = (s) => Math.min(most, Math.max(least, s));
  let share = start > 0 ? bound(start) : area > 0 ? bound(px / area) : 0.6;
  let w = 0;
  let used = share;
  const tried = [];
  const sp = await SP.screenPx(page);
  const scaled = await drawnScaled(page, sp);
  const inset = await frameInset(t, f, 10000, sp, scaled);
  if (inset === null) return { width: 0, area, share: used, tried, scaled, screen: sp };
  for (let i = 0; i < tries; i++) {
    used = share;
    await lay(share);
    w = await settledWidth(t, f, inset, 10000, sp, scaled);
    tried.push({ share: Math.round(share * 10000) / 10000, page: w });
    if (!w || (hit ? hit(w, px) : Math.abs(w - px) < PAGE_SLACK)) break;
    share = bound(share + (px - w) / (area || 1));
  }
  if (w) await painted(f);
  return { width: w, area, inset, share: used, tried, scaled, screen: sp };
}

/* t: { page, call, until }; `act` the step's change of the layout. Page `f`'s width once it is done, or 0. */
async function laidOut(t, f, act, ms = 10000, { high = false } = {}) {
  const sp = await SP.screenPx(t.page);
  const scaled = await drawnScaled(t.page, sp);
  if (high) {
    const was = await t.until(async () => { const r = await sizesOf(t, f); return sizesDone(r, null, sp, scaled) ? r : null; }, ms, 100);
    if (!was) return 0;
    const inset = [was.group[0] - was.frame[0], was.group[1] - was.frame[1]];
    await act();
    const x = await t.until(async () => { const r = await sizesOf(t, f); return sizesDone(r, inset, sp, scaled) ? r : null; }, ms, 100);
    if (x) await painted(f);
    return x ? x.page[0] : 0;
  }
  const inset = await frameInset(t, f, 10000, sp, scaled);
  await act();
  const w = inset === null ? 0 : await settledWidth(t, f, inset, ms, sp, scaled);
  if (w) await painted(f);
  return w;
}

module.exports = { sideKept, sideLeftAsFound, sideBarAway, sideBarAwayFor, sideShown, widthTo, laidOut, settledWidth };
