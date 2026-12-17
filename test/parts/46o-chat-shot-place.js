// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shot() of the chat window test (test/vscode/chat/run.js) and its helpers in test/vscode/chat/lib/shot-place.js: a
 * webview frame left scrolled is put back at 0 and said before the picture, and a part whose own screenshot throws is
 * clipped out of the window instead, or left as the whole window with why, so the run goes on. Made-up pages and
 * elements stand in for Playwright's.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const is = (cond, what) => (cond ? ok(what) : bad(what));
  const { overlayScroll, cutPart } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'shot-place.js'));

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

  /* shot() itself: the frame is put back before the window's picture, and the part goes through cutPart(). */
  const run = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'run.js'), 'utf8');
  const body = (/const shot = async \(name[\s\S]*?\n {2}\};/.exec(run) || [''])[0];
  if (!body) bad('shot() is found in test/vscode/chat/run.js');
  else {
    const reset = body.indexOf('shotPlace.overlayScroll(pg)');
    const picture = body.indexOf('await pg.screenshot({ path: full })');
    is(reset > 0 && picture > reset, 'shot() puts the webview frame back before it takes the window\'s picture');
    is(/shotPlace\.cutPart\(pg, el,/.test(body) && !/el\.screenshot\(/.test(body), 'shot() cuts the part through cutPart(), not the element\'s own screenshot alone');
    is(/notes\.join\('; '\)/.test(body), 'what shot() had to put right is in the step\'s note');
  }
};
