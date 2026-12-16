// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The focus ring of a high contrast theme round a Claude Code page's message box while it shows the auto mode line, as
 * Claude Code's panel rings its input under a notice, measured in the window for test/vscode/chat/run.js on the
 * stand-in claude program with the profile whose model runs auto mode (lib/t2-cards.js, stand-in-profiles/
 * t2-cards-auto.js), the page 393px wide, in Default High Contrast and Default High Contrast Light. With the focus in
 * the message box:
 *   the line      keeps its own edge: 1px of the contrast border at its top and sides, nothing of the focus colour
 *                 outside it
 *   under it      the box's part under the line is ringed 2px in the focus colour, one pixel over the box's edge and
 *                 one outside it, at its sides and bottom
 *   between       2px of the focus colour: the line's bottom edge and the row above it, reaching 1px out past the
 *                 line's sides
 * and the whole box has no ring of its own. With the focus on the line's Learn more the box has no ring and its edges
 * are the contrast border. The colours are compared with the theme's colours worked out in the page, a channel off by
 * one at most; the places in the screenshot's pixels, the ring's box in getComputedStyle within half a pixel.
 *
 * The line's closed state kept on this computer by an earlier step is cleared first; the theme, the layout and the
 * channel setting are put back as they were.
 */
const path = require('path');
const C = require('./t2-cards');
const { inks } = require('./claude-styleset');
const pixels = require('../../lib/pixels');
const PM = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-permission-mode.js'));
const SP = require('./screen-px');

const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default High Contrast'], ['light', 'Default High Contrast Light']]);
const FORMULAS = Object.freeze({ focus: 'var(--vscode-focusBorder)', hairline: 'var(--vscode-contrastBorder)' });

/* In the page: the message box, the auto mode line and the ring's box (the box's ::after), or null while there is no
   line. `settled` says no transition runs in the box. */
function readRing() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.getElementById('composer');
  const line = document.querySelector('#composer > .cl-mode-line');
  if (!box || !line || !line.getClientRects().length) return null;
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right, bottom: r.bottom }; };
  const edges = (c) => ({ top: rgba(c.borderTopColor), right: rgba(c.borderRightColor), bottom: rgba(c.borderBottomColor), left: rgba(c.borderLeftColor) });
  const b = getComputedStyle(box), a = getComputedStyle(box, '::after'), l = getComputedStyle(line);
  return { width: innerWidth, hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-high-contrast-light'),
    focused: box.matches(':focus-within'), inLine: line.matches(':focus-within'), settled: box.getAnimations({ subtree: true }).every((x) => x.playState !== 'running'),
    box: rect(box), line: rect(line), boxOutline: b.outlineStyle, boxEdges: edges(b), boxBorder: [b.borderTopWidth, b.borderLeftWidth].map(parseFloat),
    lineEdges: edges(l), lineWidths: [l.borderTopWidth, l.borderRightWidth, l.borderBottomWidth, l.borderLeftWidth].map(parseFloat),
    ring: { content: a.content, position: a.position, outline: [a.outlineStyle, parseFloat(a.outlineWidth), rgba(a.outlineColor), parseFloat(a.outlineOffset)],
      inset: [a.top, a.right, a.bottom, a.left].map(parseFloat), radius: [a.borderTopLeftRadius, a.borderTopRightRadius, a.borderBottomRightRadius, a.borderBottomLeftRadius] },
    boxRadius: b.borderBottomLeftRadius };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1);
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const round = (n) => Math.round(n * 10) / 10;

/* The pixels round the message box: px(x, y) at page coordinates of the chat's page, [r, g, b]. */
async function grab(page, f, v) {
  const bb = await f.locator('#composer').boundingBox();
  if (!bb) return null;
  const dx = bb.x - v.box.x, dy = bb.y - v.box.y;
  const clip = { x: Math.floor(bb.x) - 6, y: Math.floor(v.line.y + dy) - 6, width: Math.ceil(bb.width) + 12, height: Math.ceil(v.box.bottom - v.line.y) + 12 };
  const img = pixels.decode(await page.screenshot({ clip, animations: 'disabled' }));
  const scale = img.width / clip.width;
  return (x, y) => {
    const X = Math.floor((x + dx - clip.x) * scale), Y = Math.floor((y + dy - clip.y) * scale);
    const i = (Y * img.width + X) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const first = await C.open(t, { channel: 'Stand-in mode ring', profile: 't2-cards-auto' });
  if (!first) return;
  await first.f.evaluate((keys) => { for (const k of keys) localStorage.removeItem(k); }, Object.values(PM.KEYS));
  await first.close();
  const conv = await C.open(t, { channel: 'Stand-in mode ring', profile: 't2-cards-auto' });
  if (!conv) return;
  let f = conv.f;
  let changedTheme = false;
  const now = () => f.evaluate(readRing);
  const focus = async () => { await f.focus('#input'); await page.mouse.move(5, 5); };
  try {
    const shown = await until(async () => { const x = await now(); return x && x.box ? x : null; }, 30000, 300);
    if (!check(!!shown, 'a new conversation in auto mode as the default shows the auto mode line at the top of its message box', await now())) return;

    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const g = await frameWith(page, '#input', 15000, conv.id); const v = g ? await g.evaluate(() => innerWidth) : 0; return v && Math.abs(v - area * share) < 30 ? v : null; }, 15000, 300);
      f = await frameWith(page, '#input', 15000, conv.id) || f;
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }

    const pictures = {
      dark: () => shot('claude-mode-line-hc-focus-01-dark', { features: ['claude-mode-line-hc-focus'], part: C.EDITOR,
        expect: 'The chat about 393px wide in the dark high contrast theme, on black, the focus in the message box. At the top of the box the auto mode line is a box of its own: its top and sides a thin light blue line with round top corners. Under it the message box is ringed in orange, a little thicker than the blue line, at its sides and bottom with round bottom corners, and an orange line of the same thickness runs between the auto mode line and "Ask Claude", reaching just past the blue sides. Not: orange round the auto mode line\'s top or sides, or one orange ring round the line and the box together.' }),
      light: () => shot('claude-mode-line-hc-focus-02-light', { features: ['claude-mode-line-hc-focus'], part: C.EDITOR,
        expect: 'The same in the light high contrast theme, on white: the auto mode line\'s top and sides a thin dark blue line, the box under it ringed in a brighter blue a little thicker, the same brighter blue between the two. Not: the brighter blue round the auto mode line\'s top or sides.' }),
    };
    for (const [name, id] of THEMES) {
      changedTheme = true;
      await theme(id);
      const kind = name === 'light' ? (x) => x.hc && x.light : (x) => x.hc && !x.light;
      await focus();
      const v = await until(async () => { const x = await now(); return x && kind(x) && x.focused && !x.inLine && x.settled && Math.abs(x.width - WIDTH) <= 2 ? x : null; }, 20000, 300) || await now();
      if (!check(!!v && kind(v) && v.focused && v.settled, `high contrast ${name}: the theme is in the page with the auto mode line, the focus in the message box`, v && { width: v.width, hc: v.hc, light: v.light, focused: v.focused, settled: v.settled })) continue;
      check(near(v.width, WIDTH, 2), `high contrast ${name}: the chat's page is about ${WIDTH} pixels wide`, v.width);
      const want = await f.evaluate(inks, FORMULAS);
      const o = v.box;
      /* The ring's box, from the box's padding edge. */
      const ring = { x: o.x + v.boxBorder[1] + v.ring.inset[3], y: o.y + v.boxBorder[0] + v.ring.inset[0], right: o.right - v.boxBorder[1] - v.ring.inset[1], bottom: o.bottom - v.boxBorder[0] - v.ring.inset[2] };
      check(v.boxOutline === 'none' && v.ring.content !== 'none' && v.ring.position === 'absolute' && v.ring.outline[0] === 'solid' && near(v.ring.outline[1], 2) && near(v.ring.outline[3], -1) && same(v.ring.outline[2], want.focus),
        `high contrast ${name}: the whole box has no ring, and a box laid over it is ringed 2px in the focus colour ${want.focus.slice(0, 3)}, 1px inside its edge`,
        { boxOutline: v.boxOutline, ring: v.ring, want: want.focus });
      check(near(ring.y, v.line.bottom - 1) && near(ring.x, o.x) && near(ring.right, o.right) && near(ring.bottom, o.bottom) && v.ring.radius[0] === '0px' && v.ring.radius[1] === '0px' && v.ring.radius[2] === v.boxRadius && v.ring.radius[3] === v.boxRadius,
        `high contrast ${name}: the ring's box is the message box under the line, from the line's bottom edge to the box's outer edge, square at the top and with the box's ${v.boxRadius} corners at the bottom`,
        { ring: { y: round(ring.y - o.y), x: round(ring.x - o.x), fromRight: round(o.right - ring.right), fromBottom: round(o.bottom - ring.bottom) }, lineBottom: round(v.line.bottom - o.y), radius: v.ring.radius, boxRadius: v.boxRadius });
      check(v.lineWidths[0] === 1 && v.lineWidths[1] === 1 && v.lineWidths[3] === 1 && ['top', 'left', 'right'].every((k) => same(v.lineEdges[k], want.hairline)),
        `high contrast ${name}: the line keeps its own 1px edge of the contrast border at its top and sides`, { widths: v.lineWidths, edges: v.lineEdges, want: want.hairline });
      const px = await grab(page, f, v);
      if (check(!!px, `high contrast ${name}: the message box's pixels are read from a screenshot`)) {
        const L = Math.round(o.x), R = Math.round(o.right) - 1, T = Math.round(v.line.y), B = Math.round(o.bottom) - 1, S = Math.round(v.line.bottom) - 1;
        const midLine = Math.round((v.line.y + v.line.bottom) / 2), midBox = Math.round((v.line.bottom + o.bottom) / 2), midX = Math.round((o.x + o.right) / 2);
        const isFocus = (p) => same(p, want.focus);
        const read = (pts) => Object.fromEntries(Object.entries(pts).map(([k, [x, y]]) => [k, px(x, y)]));
        const lineSide = read({ out: [L - 1, midLine], edge: [L, midLine], in: [L + 1, midLine], rightEdge: [R, midLine], rightOut: [R + 1, midLine], top: [midX, T], above: [midX, T - 1] });
        check(same(lineSide.edge, want.hairline) && same(lineSide.rightEdge, want.hairline) && same(lineSide.top, want.hairline) && !isFocus(lineSide.out) && !isFocus(lineSide.rightOut) && !isFocus(lineSide.above) && !isFocus(lineSide.in),
          `high contrast ${name}: in the picture the line's sides and top are 1px of the contrast border, with no focus colour outside them`, { ...lineSide, want: [want.hairline, want.focus] });
        const boxSide = read({ out: [L - 1, midBox], edge: [L, midBox], in: [L + 1, midBox], rightEdge: [R, midBox], rightOut: [R + 1, midBox], rightIn: [R - 1, midBox], bottom: [midX, B], below: [midX, B + 1], above: [midX, B - 1], under: [midX, B + 2] });
        check(isFocus(boxSide.out) && isFocus(boxSide.edge) && !isFocus(boxSide.in) && isFocus(boxSide.rightEdge) && isFocus(boxSide.rightOut) && !isFocus(boxSide.rightIn)
          && isFocus(boxSide.bottom) && isFocus(boxSide.below) && !isFocus(boxSide.above) && !isFocus(boxSide.under),
          `high contrast ${name}: in the picture the box under the line is ringed 2px in the focus colour at its sides and bottom, over its edge and 1px outside`, { ...boxSide, want: want.focus });
        const seam = read({ edge: [midX, S], over: [midX, S - 1], above: [midX, S - 2], under: [midX, S + 1], outside: [L - 1, S - 1], rightOutside: [R + 1, S - 1], outsideAbove: [L - 1, S - 2] });
        check(isFocus(seam.edge) && isFocus(seam.over) && !isFocus(seam.above) && !isFocus(seam.under) && isFocus(seam.outside) && isFocus(seam.rightOutside) && !isFocus(seam.outsideAbove),
          `high contrast ${name}: in the picture the line and the box meet in 2px of the focus colour, the line's bottom edge and the row over it, reaching 1px past the line's sides`, { ...seam, row: round(S - o.y), want: want.focus });
      }
      await pictures[name]();
    }

    // With the focus on the line's Learn more, in the dark high contrast theme: no ring, the edges at rest.
    await theme('Default High Contrast');
    await f.focus('.cl-mode-line .cl-mode-line-more');
    await page.mouse.move(5, 5);
    const m = await until(async () => { const x = await now(); return x && x.hc && !x.light && x.inLine && x.settled ? x : null; }, 20000, 300) || await now();
    if (check(!!m && m.inLine, 'with the focus on the line\'s Learn more the focus is in the line', m && { inLine: m.inLine, focused: m.focused })) {
      const want = await f.evaluate(inks, FORMULAS);
      check(m.ring.content === 'none' && m.boxOutline === 'none' && ['left', 'right', 'bottom'].every((k) => same(m.boxEdges[k], want.hairline)) && same(m.lineEdges.bottom, want.hairline),
        'with the focus on Learn more the box has no ring and its edges, the one under the line too, are the contrast border at rest', { ring: m.ring.content, outline: m.boxOutline, edges: m.boxEdges, lineBottom: m.lineEdges.bottom, want: want.hairline });
      const px = await grab(page, f, m);
      if (px) {
        const L = Math.round(m.box.x), midBox = Math.round((m.line.bottom + m.box.bottom) / 2);
        const p = { out: px(L - 1, midBox), edge: px(L, midBox) };
        check(!same(p.out, want.focus) && same(p.edge, want.hairline), 'and in the picture the box\'s side is 1px of the contrast border, nothing outside it', { ...p, want: want.hairline });
      }
      await shot('claude-mode-line-hc-focus-03-learn-more', { features: ['claude-mode-line-hc-focus'], part: C.EDITOR,
        expect: 'The dark high contrast theme with the keyboard focus on the auto mode line\'s Learn more button, which has its own focus outline. The auto mode line and the message box under it are edged only in the thin light blue line, the line between them blue too. Not: any orange ring round the message box.' });
    }
  } finally {
    if (changedTheme) await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRing };
