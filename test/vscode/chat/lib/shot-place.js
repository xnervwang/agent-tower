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
 * cutPart(pg, el, image, { full }): writes a picture of one part of the window to `image`. When drawnScale() finds the
 * scale at which the window's picture `full` (a PNG file) holds its drawing, the part is cut out of that picture at
 * that scale. Otherwise it takes the element's own screenshot; if that throws (on a macOS window drawn at a scale, the
 * element's box can fall outside the image the screenshot is cut from), it clips the window at the element's box, kept
 * inside the window, first at device scale and then at CSS scale; if those throw too, nothing is written. It returns
 * { image, note }: `image` is null when nothing was written, and `note` says why the element's own screenshot was not
 * used.
 */
const fs = require('fs');
const pixels = require('../../lib/pixels');

/*
 * drawnAt(img, size): whether a decoded window picture (../../lib/pixels.js) is larger than `size` ({ width, height }),
 * with its drawing filling only that size at its top left and the rest one plain colour. The check looks at every
 * second pixel.
 *
 * drawnAtOne(img, view): drawnAt() for the window's CSS size `view`. A macOS window drawn at a scale can give a picture
 * at the screen's pixels whose content is laid out at CSS pixels; a screenshot of the part alone is then cut at the
 * screen's pixels and lands beside the part.
 *
 * drawnScale(img, view, ratio): the number of picture pixels per CSS pixel in the window's picture when its drawing
 * fills only its top left, and 0 otherwise. It is 1 when drawnAtOne() holds, and `ratio`, the window's
 * devicePixelRatio, when that is under 1 and the drawing fills the window's CSS size at that ratio. A window zoomed
 * out, as on a macOS virtual machine (ratio 0.694 at level -2), can give a picture of its CSS size with its drawing at
 * the screen's pixels in its top left. A screenshot of a part taken there is cut at CSS pixels and comes out shifted
 * right of and below the part.
 */
function drawnAt(img, size) {
  if (!img || !size || !(img.width > size.width + 1 || img.height > size.height + 1)) return false;
  const w = Math.min(size.width, img.width), h = Math.min(size.height, img.height);
  const at = (x, y) => img.data.readUInt32BE((y * img.width + x) * 4);
  const plain = at(img.width - 1, img.height - 1);
  for (let y = 0; y < img.height; y += 2) for (let x = w; x < img.width; x += 2) if (at(x, y) !== plain) return false;
  for (let y = h; y < img.height; y += 2) for (let x = 0; x < w; x += 2) if (at(x, y) !== plain) return false;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (at(x, y) !== plain) return true;
  return false;
}
const drawnAtOne = (img, view) => drawnAt(img, view);
/* `size` ({ width, height }) scaled to `scale` picture pixels per CSS pixel, rounded up to whole picture pixels. */
const scaled = (size, scale) => ({ width: Math.ceil(size.width * scale), height: Math.ceil(size.height * scale) });
function drawnScale(img, view, ratio) {
  if (drawnAtOne(img, view)) return 1;
  return view && ratio > 0 && ratio < 1 && drawnAt(img, scaled(view, ratio)) ? ratio : 0;
}

/* Cuts the part at `box` (CSS pixels), clipped to the window's CSS size `view`, out of the decoded picture `img` at one
   pixel per CSS pixel; returns null when no part of the box is inside the window. */
function cutFrom(img, box, view) {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(view.width, img.width, Math.ceil(box.x + box.width)), y1 = Math.min(view.height, img.height, Math.ceil(box.y + box.height));
  if (x1 <= x0 || y1 <= y0) return null;
  const width = x1 - x0, height = y1 - y0, data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) img.data.copy(data, y * width * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x1) * 4);
  return { width, height, data };
}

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

async function cutPart(pg, el, image, { full = null } = {}) {
  let why;
  if (full) {
    try {
      const img = pixels.decode(fs.readFileSync(full));
      const view = await pg.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio }));
      const scale = drawnScale(img, view, view.ratio);
      const box = scale ? await el.boundingBox() : null;
      const part = box ? cutFrom(img, { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale }, scaled(view, scale)) : null;
      if (part) {
        fs.writeFileSync(image, pixels.encode(part));
        const drawn = scaled(view, scale);
        return { image, note: `the window's picture is ${img.width} by ${img.height} with its content drawn ${drawn.width} by ${drawn.height} at its top left, so the part is cut from it at `
          + (scale === 1 ? 'one pixel per CSS pixel' : `${Math.round(scale * 1000) / 1000} pixels per CSS pixel, the window's device pixel ratio`) };
      }
    } catch (_) { /* the element's own screenshot below */ }
  }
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

module.exports = { overlayScroll, cutPart, drawnAtOne, drawnScale, cutFrom };
