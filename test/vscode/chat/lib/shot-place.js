// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What shot() in run.js does around a screenshot so that the picture shows the window where it is drawn.
 *
 * overlayScroll(pg): VS Code holds each webview's iframe in a div.webview-overlay-content that hides its overflow, and
 * the inline iframe leaves a gap under its baseline, so the div can be scrolled by about 5px. A click Playwright
 * retried while something covered the page can leave it scrolled, and from then on every picture of that window has
 * the page moved up by that much. It returns what it found scrolled ([] when nothing was) and puts each back at 0.
 *
 * cutPart(pg, el, image): the picture of one part of the window, written to `image`. It is the element's own
 * screenshot; when that throws (on a macOS window drawn at a scale, the element's box can fall outside the image the
 * screenshot is cut from), a clip of the window at the element's box held inside the window, at device and then at
 * CSS scale; when those throw too, nothing is written. It returns { image, note }: `image` is null when nothing was
 * written, and `note` says why the element's own screenshot was not used.
 */

async function overlayScroll(pg) {
  return pg.evaluate(() => {
    const found = [];
    for (const div of document.querySelectorAll('div.webview-overlay-content')) {
      if (div.scrollTop || div.scrollLeft) {
        found.push({ top: div.scrollTop, left: div.scrollLeft });
        div.scrollTop = 0;
        div.scrollLeft = 0;
      }
    }
    return found;
  }).catch(() => []);
}

const message = (e) => String((e && e.message) || e).split('\n')[0];

async function cutPart(pg, el, image) {
  let why;
  try {
    await el.screenshot({ path: image });
    return { image, note: null };
  } catch (e) { why = message(e); }
  const box = await el.boundingBox().catch(() => null);
  const view = await pg.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })).catch(() => null);
  if (box && view) {
    const x = Math.max(0, Math.floor(box.x));
    const y = Math.max(0, Math.floor(box.y));
    const width = Math.min(view.width, Math.ceil(box.x + box.width)) - x;
    const height = Math.min(view.height, Math.ceil(box.y + box.height)) - y;
    if (width > 0 && height > 0) {
      for (const scale of ['device', 'css']) {
        try {
          await pg.screenshot({ path: image, clip: { x, y, width, height }, scale });
          return { image, note: `the part's own screenshot failed (${why}); this is the window clipped at its box at ${scale} scale` };
        } catch (e) { why = `${why}; at ${scale} scale: ${message(e)}`; }
      }
    }
  }
  return { image: null, note: `the part could not be cut out of the window (${why}), so the picture is the whole window` };
}

module.exports = { overlayScroll, cutPart };
