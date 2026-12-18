// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shot() of the chat window test (test/vscode/chat/run.js) and its helpers in test/vscode/chat/lib/shot-place.js: a
 * webview frame left scrolled is put back at 0 and said before the picture, and a part whose own screenshot throws is
 * clipped out of the window instead, or, failing that, left as the whole window with the reason, so the run goes on.
 * A window picture taken at the screen's pixels, with the page laid out in CSS pixels in its top left, has the part
 * cut from it at one pixel per CSS pixel. A zoomed-out window can give a picture at its CSS size instead, the page
 * drawn in its top left at the device pixel ratio; the part is then cut from it at that ratio. Made-up pages, elements
 * and pictures stand in for Playwright's.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const is = (cond, what) => (cond ? ok(what) : bad(what));
  const { overlayScroll, cutPart, drawnAtOne, drawnScale } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'shot-place.js'));
  const pixels = require(path.join(root, 'test', 'vscode', 'lib', 'pixels.js'));

  /* A page whose evaluate() runs the function against `divs` and a window of `size`. */
  const page = (divs, size = { innerWidth: 1474, innerHeight: 976 }, screenshot = async () => {}) => ({
    shots: [],
    async evaluate(fn) {
      const saved = { document: global.document, window: global.window };
      global.document = { querySelectorAll: (sel) => (sel === 'div.webview-overlay-content' ? divs : []) };
      global.window = size;
      try { return fn(); } finally { global.document = saved.document; global.window = saved.window; }
    },
    async screenshot(o) { this.shots.push(o); return screenshot(o); },
  });

  const divs = [{ scrollTop: 0, scrollLeft: 0 }, { scrollTop: 5, scrollLeft: 0 }];
  eq(await overlayScroll(page(divs)), [{ top: 5, left: 0 }], 'a webview frame scrolled 5px is found');
  eq(divs.map((d) => d.scrollTop), [0, 0], 'and put back at 0');
  eq(await overlayScroll(page(divs)), [], 'a frame at 0 is nothing to say');
  eq(await overlayScroll({ evaluate: async () => { throw new Error('closed'); } }), [], 'a page that cannot be read is nothing to say');

  const el = (fails, box = { x: 100.4, y: 50.6, width: 300, height: 2000 }) => ({
    taken: [],
    async screenshot(o) { if (fails) throw new Error('page.screenshot: Clipped area is either empty or outside the resulting image\nCall log:'); this.taken.push(o.path); },
    async boundingBox() { return box; },
  });

  const good = el(false);
  eq(await cutPart(page([]), good, 'p.png'), { image: 'p.png', note: null }, 'a part whose own screenshot works is that screenshot');

  const clipped = page([]);
  const cut = await cutPart(clipped, el(true), 'p.png');
  eq(cut.image, 'p.png', 'a part whose own screenshot throws is still written');
  eq(clipped.shots[0] && clipped.shots[0].clip, { x: 100, y: 50, width: 301, height: 926 }, 'clipped from the window at its box, held inside the window');
  is(/Clipped area/.test(cut.note) && /device scale/.test(cut.note) && !/Call log/.test(cut.note), 'the note says why, in its first line only, and at what scale');

  const css = page([], undefined, async (o) => { if (o.scale === 'device') throw new Error('outside'); });
  const cssCut = await cutPart(css, el(true), 'p.png');
  eq([cssCut.image, css.shots.map((s) => s.scale)], ['p.png', ['device', 'css']], 'a device-scale clip that throws is tried at CSS scale');

  const none = await cutPart(page([], undefined, async () => { throw new Error('outside'); }), el(true), 'p.png');
  eq(none.image, null, 'a part nothing can cut out leaves no file of its own');
  is(/whole window/.test(none.note), 'and says the picture is the whole window');

  const away = await cutPart(page([]), el(true, { x: 2000, y: 10, width: 50, height: 50 }), 'p.png');
  eq(away.image, null, 'a part outside the window is not clipped');

  /* A picture 30 by 20 of a window 20 by 12: drawn at the top left, the rest plain; and one drawn all over. In the
     drawn part, pixel (x, y) is (x, y, 7, 255). */
  const picture = (fill) => {
    const width = 30, height = 20, data = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const drawn = fill || (x < 20 && y < 12), i = (y * width + x) * 4;
      data.set(drawn ? [x, y, 7, 255] : [0, 0, 0, 255], i);
    }
    return { width, height, data };
  };
  const view = { width: 20, height: 12 };
  eq([drawnAtOne(picture(false), view), drawnAtOne(picture(true), view), drawnAtOne(picture(false), { width: 30, height: 20 })], [true, false, false],
    'a picture larger than the window, drawn only in its top left, is told apart from a picture drawn all over and from one exactly the window\'s size');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shot-place-'));
  try {
    const full = path.join(dir, 'full.png'), out = path.join(dir, 'part.png');
    fs.writeFileSync(full, pixels.encode(picture(false)));
    const owner = el(false, { x: 4.5, y: 3, width: 6, height: 20 });
    const atOne = await cutPart(page([], { innerWidth: 20, innerHeight: 12 }), owner, out, { full });
    const got = pixels.decode(fs.readFileSync(out));
    eq([atOne.image, got.width, got.height, [...got.data.subarray(0, 4)], owner.taken.length], [out, 7, 9, [4, 3, 7, 255], 0],
      'from such a picture the part is cut at one pixel per CSS pixel, kept inside the window, instead of being taken as its own screenshot');
    is(/30 by 20/.test(atOne.note) && /20 by 12/.test(atOne.note), 'and the note gives the sizes');
    /* The same picture, now as one of a window 40 by 24 CSS pixels at a device pixel ratio of 0.5. Such a window is
       drawn 20 by 12, the part of the picture that is filled. */
    const zoomed = { width: 40, height: 24 };
    eq([drawnScale(picture(false), zoomed, 0.5), drawnScale(picture(false), zoomed, 1), drawnScale(picture(true), zoomed, 0.5), drawnScale(picture(false), view, 0.5)],
      [0.5, 0, 0, 1], 'drawnScale gives the device pixel ratio for a picture drawn in its top left at that ratio, 0 for one at a ratio of 1 or drawn all over, and 1 for one at one pixel per CSS pixel');
    const small = el(false, { x: 9, y: 6, width: 12, height: 40 });
    const atRatio = await cutPart(page([], { innerWidth: 40, innerHeight: 24, devicePixelRatio: 0.5 }), small, out, { full });
    const gotSmall = pixels.decode(fs.readFileSync(out));
    eq([atRatio.image, gotSmall.width, gotSmall.height, [...gotSmall.data.subarray(0, 4)], small.taken.length], [out, 7, 9, [4, 3, 7, 255], 0],
      'from a picture drawn at the device pixel ratio the part is cut at that ratio and kept inside the drawing, with no screenshot of the element taken');
    is(/30 by 20/.test(atRatio.note) && /20 by 12/.test(atRatio.note) && /0\.5 pixels per CSS pixel/.test(atRatio.note), 'its note gives both sizes and the ratio');
    fs.writeFileSync(full, pixels.encode(picture(true)));
    const whole = el(false);
    eq((await cutPart(page([], { innerWidth: 20, innerHeight: 12 }), whole, out, { full })).note, null, 'with a picture drawn all over, the part is taken as its own screenshot');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  /* shot() itself: the frame is put back before the window's picture, and the part goes through cutPart(). */
  const run = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'run.js'), 'utf8');
  const body = (/const shot = async \(name[\s\S]*?\n {2}\};/.exec(run) || [''])[0];
  if (!body) bad('shot() is found in test/vscode/chat/run.js');
  else {
    const reset = body.indexOf('shotPlace.overlayScroll(pg)');
    const picture = body.indexOf('await pg.screenshot({ path: full })');
    is(reset > 0 && picture > reset, 'shot() puts the webview frame back before it takes the window\'s picture');
    is(/shotPlace\.cutPart\(pg, el, [^\n]*\{ full \}\)/.test(body) && !/el\.screenshot\(/.test(body), 'shot() cuts the part with cutPart(), passing it the window\'s picture');
    is(/notes\.join\('; '\)/.test(body), 'what shot() had to put right is in the step\'s note');
  }
};
