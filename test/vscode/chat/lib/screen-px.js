// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lengths read from a page as the screen draws them, for the window steps of test/vscode/chat/run.js. A window that is
 * zoomed out (window.zoomLevel below 0, as the macOS runners' window is, to give a 1440 by 900 page on a smaller
 * screen) has fewer screen pixels than page pixels: the page lays an edge on whole screen pixels, so a 1px edge reads
 * as one screen pixel (1.44px at level -2) and a box's sides and height can be off by up to one screen pixel. At level
 * 0 a screen pixel is a page pixel or less, and these give what the plain comparisons do, but for an edge of a fraction
 * of a pixel, which is drawn on whole page pixels where a screen pixel is one (a 1.5px edge reads as 1px).
 *
 *   screenPx(f)          one screen pixel in page f's pixels (1 / devicePixelRatio), read from the page
 *   near(a, b, px, d)    whether a and b differ by no more than d (0.5 by default), or by one screen pixel where that
 *                        is more than a page pixel
 *   edge(w, px)          the width an edge of w page pixels is drawn with: a whole number of screen pixels, one at least,
 *                        where a screen pixel is a page pixel or more; w where it is less
 *   isEdge(v, w, px)     whether a computed width v (a number, or a length such as '1.44px') is an edge of w pixels
 *   sizer(page, check)   sizes the window of page (the workbench's), keeping its scale: { to(w, h), back(), close() };
 *                        with a step's check, each to() also checks that the size is reached and the scale unchanged
 *
 * page.setViewportSize does not keep a window's scale: it sets the window's metrics with Playwright's device scale
 * factor, which is 1 for a page Playwright did not open, so a window drawn at another scale (AGENT_TOWER_UI_SCALE,
 * --force-device-scale-factor) is drawn at 1 from the first time a step sizes it, a third larger and with a page pixel
 * to each screen pixel. sizer sets the same metrics with the scale left as it is (deviceScaleFactor 0). They are in the
 * window's own pixels: a page pixel each at no zoom, whatever the screen's scale, and more than one in a window zoomed
 * out (window.zoomLevel below 0); so a size is asked for at the ratio the page last drew with, and asked again at the
 * ratio it then drew with if that one differed.
 *   to(w, h)   the page w by h pixels (w null for the width it has); gives [innerWidth, innerHeight] as it then draws
 *   back()     the window's own size and scale, as before a step sized it; gives the page's size as to() does
 *   close()    back() and the session ended
 */

async function screenPx(f) {
  const px = await f.evaluate(() => 1 / window.devicePixelRatio).catch(() => 1);
  return typeof px === 'number' && px > 0 ? px : 1;
}

function near(a, b, px = 1, d = 0.5) {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= (px > 1 ? Math.max(d, px) : d) + 1e-6;
}

function edge(w, px = 1) {
  const dots = Math.max(1, Math.floor(w / px + 1e-6));
  return px >= 1 ? dots * px : w;
}

function isEdge(v, w, px = 1) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) && Math.abs(n - edge(w, px)) <= 0.02;
}

async function sizer(page, check) {
  const cdp = await page.context().newCDPSession(page);
  const scale = () => page.evaluate(() => window.devicePixelRatio);
  const drawn = () => page.evaluate(() => [window.innerWidth, window.innerHeight]);
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  /* The sizes of the window's frames, webviews included: the window's new size reaches a webview's page later than the
     window's own, and a page that closes its menus as it is resized (a chat page's mode menu) would close one opened
     before its own size had changed. */
  const frames = () => Promise.all(page.frames().map((f) => f.evaluate(() => `${window.innerWidth}x${window.innerHeight}`).catch(() => '')));
  /* Waits until the page's size is within 2 pixels of [w, h], has not changed for 300 ms, or `ms` have passed, then
     until its frames' sizes hold for 300 ms (2 s at most); gives the page's size. */
  const settle = async (w, h, ms) => {
    const end = Date.now() + ms;
    let r = await drawn(), same = 0;
    for (;;) {
      if (w !== null && Math.abs(r[0] - w) <= 2 && Math.abs(r[1] - h) <= 2) break;
      if (Date.now() >= end || same >= 3) break;
      await wait(100);
      const n = await drawn();
      same = n[0] === r[0] && n[1] === r[1] ? same + 1 : 0;
      r = n;
    }
    const held = Date.now() + 2000;
    let was = (await frames()).join(), steady = 0;
    while (steady < 3 && Date.now() < held) {
      await wait(100);
      const now = (await frames()).join();
      steady = now === was ? steady + 1 : 0;
      was = now;
    }
    return drawn();
  };
  /* The window's pixels per page pixel, across and down, as last read back. */
  let per = [1, 1];
  async function to(w, h) {
    const want = [w === null || w === undefined ? (await drawn())[0] : w, h];
    const was = check ? await scale() : 0;
    let r = null;
    for (let i = 0; i < 3; i++) {
      const vp = { width: Math.round(want[0] * per[0]), height: Math.round(want[1] * per[1]) };
      await cdp.send('Emulation.setDeviceMetricsOverride', { ...vp, deviceScaleFactor: 0, mobile: false });
      r = await settle(want[0], want[1], 5000);
      if (Math.abs(r[0] - want[0]) <= 2 && Math.abs(r[1] - want[1]) <= 2) break;
      if (r[0] > 0 && r[1] > 0) per = [vp.width / r[0], vp.height / r[1]];
    }
    if (check) {
      const now = await scale();
      check(!!r && Math.abs(r[0] - want[0]) <= 2 && Math.abs(r[1] - want[1]) <= 2 && now === was,
        `the window is brought to ${Math.round(want[0] * 10) / 10} by ${Math.round(want[1] * 10) / 10} pixels, drawn at its scale`, { got: r, scale: [was, now] });
    }
    return r;
  }
  async function back() {
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    return settle(null, null, 1500);
  }
  async function close() {
    const r = await back().catch(() => null);
    await cdp.detach().catch(() => {});
    return r;
  }
  return { to, back, close };
}

module.exports = { screenPx, near, edge, isEdge, sizer };
