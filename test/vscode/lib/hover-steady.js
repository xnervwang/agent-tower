// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a page stays still under the pointer, for the window tests: the pointer moved across a series of its elements,
 * each hover read for what it changed in the page. A MutationObserver over the part of the page under test (`root`, a
 * selector) records every change; for each hover the nodes put in or taken out of the page are counted, leaving out
 * those inside the element under the pointer and inside the page's tip (claude-page-tip.js .cc-page-tip), and the boxes
 * of the buttons, cards and rows in it are read before and after, each to keep its place to within 1 px.
 *
 *   install(frame, root)          watches `root` in `frame`'s page
 *   pass({ page, sleep }, frame, targets, wait)
 *                                 moves the pointer onto each of `targets` ({ what, el }, `el` an ElementHandle) in turn,
 *                                 from where it was, in steps, and reads the hover once the page's tip shows, or `wait`
 *                                 ms later where none does (a tip shows 500 ms after the pointer stops, later in a window
 *                                 that moves it meanwhile); returns [{ what, words, added, removed, where, moved, gone,
 *                                 tip }]: the nodes put in and taken out, where, the boxes that moved, whether the element
 *                                 under the pointer went from the page, and the words of the page's tip on screen
 *   faults(readings)              what is wrong in them, as sentences
 */

/* In the page: the observer and what reads a hover. */
function probe(root) {
  const scope = document.querySelector(root) || document.documentElement;
  if (window.__steady && window.__steady.scope === scope) return true;
  let recs = [];
  const watch = new MutationObserver((list) => { for (const m of list) recs.push(m); });
  watch.observe(scope, { subtree: true, childList: true, attributes: true, characterData: true });
  /* The tip is the body's, outside `root`: its coming and going is watched too, as are its words. */
  if (scope !== document.documentElement) watch.observe(document.body, { childList: true });
  const R = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const frameOf = (n) => (n.matches('[data-key]') && n.querySelector('.gc-frame')) || n;
  const name = (n) => {
    if (!n || n.nodeType !== 1) return n && n.nodeType === 3 ? '#text' : '?';
    const cls = typeof n.className === 'string' ? n.className : (n.className && n.className.baseVal) || '';
    return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${cls ? `.${cls.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  };
  const boxes = () => new Map([...scope.querySelectorAll('button, [data-key]')].filter((n) => n.getClientRects().length).map((n) => [n, R(frameOf(n))]));
  let target = null, base = new Map();
  window.__steady = {
    scope,
    /* Where the pointer goes on `el`, in the page's pixels: a line's middle, else a point inside it near its start. */
    point(el) {
      if (typeof SVGGeometryElement !== 'undefined' && el instanceof SVGGeometryElement && el.tagName.toLowerCase() === 'path') {
        const q = el.getPointAtLength(el.getTotalLength() / 2);
        const s = new DOMPoint(q.x, q.y).matrixTransform(el.getScreenCTM());
        return { x: s.x, y: s.y };
      }
      const r = el.getBoundingClientRect();
      return { x: r.left + Math.min(r.width / 2, 30), y: r.top + r.height / 2 };
    },
    arm(el) { target = el; recs = []; base = boxes(); return true; },
    take() {
      const tip = document.querySelector('.cc-page-tip');
      const inside = (n) => !!n && ((target && target.contains(n)) || (tip && (n === tip || tip.contains(n))));
      let added = 0, removed = 0;
      const where = [];
      for (const m of recs) {
        if (m.type !== 'childList' || inside(m.target)) continue;
        for (const n of m.addedNodes) if (n !== tip) { added++; where.push(`${name(m.target)} +${name(n)}`); }
        for (const n of m.removedNodes) if (n !== tip) { removed++; where.push(`${name(m.target)} -${name(n)}`); }
      }
      const moved = [];
      for (const [n, b] of base) {
        if (!n.isConnected) { moved.push(`${name(n)} went from the page`); continue; }
        const a = R(frameOf(n));
        if (b.some((v, i) => Math.abs(v - a[i]) > 1)) moved.push(`${name(n)} ${b.map(Math.round).join(',')} -> ${a.map(Math.round).join(',')}`);
      }
      return { added, removed, where: [...new Set(where)].slice(0, 6), moved: moved.slice(0, 6), gone: !!target && !target.isConnected,
        tip: tip && !tip.hidden && tip.getClientRects().length ? tip.textContent : '' };
    },
  };
  return true;
}

const install = (frame, root) => frame.evaluate(probe, root);

async function pass({ page, sleep }, frame, targets, wait = 2000) {
  /* The frame's page in the window's pixels: where its top left corner is. */
  const at = await frame.locator('html').boundingBox().catch(() => null);
  const origin = await frame.evaluate(() => { const r = document.documentElement.getBoundingClientRect(); return { x: r.left, y: r.top }; }).catch(() => ({ x: 0, y: 0 }));
  const dx = at ? at.x - origin.x : 0, dy = at ? at.y - origin.y : 0;
  const out = [];
  for (const { what, el } of targets) {
    await el.scrollIntoViewIfNeeded().catch(() => {});
    const p = await frame.evaluate((e) => (e.isConnected ? window.__steady.point(e) : null), el).catch(() => null);
    if (!p) { out.push({ what, words: '', missing: true }); continue; }
    const words = await frame.evaluate((e) => (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48), el).catch(() => '');
    await frame.evaluate((e) => window.__steady.arm(e), el);
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 10 });
    /* Read once the tip shows, or `wait` ms after the pointer stopped where none does: a window that sends the page
       moves of its own while the pointer rests (Windows) shows a tip later than 500 ms. */
    await sleep(Math.min(wait, 600));
    let r = await frame.evaluate(() => window.__steady.take());
    for (let t = 600; !r.tip && t < wait; t += 150) { await sleep(150); r = await frame.evaluate(() => window.__steady.take()); }
    out.push({ what, words, ...r });
  }
  return out;
}

function faults(readings) {
  const out = [];
  for (const r of readings) {
    const on = `the pointer on ${r.what} "${r.words}"`;
    if (r.missing) { out.push(`${on}: the element was not in the page`); continue; }
    if (r.added || r.removed) out.push(`${on}: ${r.added} nodes put in and ${r.removed} taken out of the page outside it and the tip (${r.where.join('; ')})`);
    if (r.gone) out.push(`${on}: the element under the pointer went from the page`);
    if (r.moved.length) out.push(`${on}: ${r.moved.join('; ')}`);
  }
  return out;
}

module.exports = { install, pass, faults, probe };
