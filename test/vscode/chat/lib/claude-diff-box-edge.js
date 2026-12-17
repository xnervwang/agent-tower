// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The edge round an edit's or a write's change on its call row, drawn by the change's box itself as the Claude Code
 * panel's new look draws it on its diff box, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-long-lines.js and claude-edit-failure.js; chat/media/claude-diff-box-edge.css):
 *   DE1 Dark Modern, Light Modern, Default High Contrast, a page 393px wide   the rows of the Edit and of the new file:
 *       the row's body draws no edge and the box draws a 1px solid one on each side, in the colour the body's edge
 *       (--cc-well-border, the shell box's edge, claude-call-box.css) resolves to: unseen on Dark Modern, whose page is
 *       lighter than .2, the hairline at 11% in Light Modern, the contrast border in high contrast; its corners the body's; the box as wide and as high as the body, the room for its
 *       lines what is inside that edge.
 *   DE2 the same themes   Tab from the element before the Edit's box focuses it with its ring 2px inside the box, so
 *       right inside the edge: in the window's picture, on the box's left side, the pixel inside the edge is in the
 *       theme's accent and the one after it is not; in high contrast the 2px ring covers the edge as well.
 *   DE3 Dark Modern   the Edit's 126-character lines are cut as the panel cuts them for the room inside the edge: with
 *       the box one pixel narrower than the panel's limit they are cut, one pixel wider they are whole (each width set
 *       in one step from the 393px page, as the box's width is followed only past 32px).
 *   DE4 failed Edits, Dark Modern and Default High Contrast   one whose words are folded has the edge on its box, in
 *       high contrast in the error text's colour; one whose words show above its lines keeps the edge on its body,
 *       round both, its box drawing none at its sides.
 *   DE5 an OpenCode page with a made-up edit, Dark Modern   the same edge on the box, none on the body.
 * Colours are compared as the page resolves its variables, lengths within half a pixel. The theme, the layout and the
 * tabs are put back. In a zoomed-out window (screen-px.js) the edge and the ring are whole screen pixels, so the ring
 * 2px inside the box falls on the edge's pixel, lengths may be off by one screen pixel, and the page takes widths in
 * screen pixels: DE3 sets the box two screen pixels short of the panel's limit and two past it (cutRooms), and asks
 * that each land on its side of the limit and be cut as the panel reckons it.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const pixels = require('../../lib/pixels');
const { LONG, BEFORE, DONE } = require('../helper/stand-in-turns/claude-long-lines');
const FAIL = require('../helper/stand-in-turns/claude-edit-failure');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

const WIDE = 393;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
const NEAR = 0.5;
let PX = 1;
const near = (a, b, d = NEAR) => SP.near(a, b, PX, d);
/* The panel's reckoning of the characters a line holds (claude-diff-fold.js perLine): the pixels of a box that are not
   its text, a character's width in ems, the size of a change's text as a part of the page's, the lines' 5 rows. */
const BOX_ROOM = 98;
const CHAR_EM = 0.6;
const META = 0.85;
const ROWS_UNCUT = 5;
/* The longest of the Edit's two lines. */
const LONGEST = Math.max(LONG.old.length, LONG.new.length);

/* In the page: the call row box whose change has `has` in it, marked `mark`: its edge and its body's, their boxes, the
   room for its lines, its focus ring, whether a line is cut, and the colours the page resolves. Null while there is
   no such box shown. */
function readEdge({ has, mark }) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testEdge = mark;
  const body = box.parentElement;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const alpha = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return cx.getImageData(0, 0, 1, 1).data[3] / 255; };
  /* What `expr` resolves to as an edge's colour in the body. */
  const edgeInk = (expr) => { const p = document.createElement('span'); p.style.borderLeft = `1px solid ${expr}`; body.appendChild(p); const v = getComputedStyle(p).borderLeftColor; p.remove(); return v; };
  const edgeOf = (e) => {
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    return { widths: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map(parseFloat), style: s.borderLeftStyle, color: s.borderLeftColor,
      top: s.borderTopColor, radius: s.borderTopLeftRadius, rect: { left: r2(b.left), top: r2(b.top), right: r2(b.right), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) } };
  };
  const s = getComputedStyle(box);
  const rows = box.querySelector(':scope > .diff-rows');
  const accent = edgeInk('var(--at-accent)');
  const editor = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-editor-font-size')) || 0;
  return {
    agent: document.body.dataset.agent || '', page: innerWidth,
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
    body: edgeOf(body), box: edgeOf(box), room: box.clientWidth, rows: rows ? rows.offsetWidth : null,
    shown: [...body.children].filter((k) => !k.hidden && k.getClientRects().length > 0).map((k) => k.className),
    cut: !!box.querySelector('.diff-cut-end'), font: { editor, page: parseFloat(getComputedStyle(document.body).fontSize) || 13, mac: /Macintosh/.test(navigator.userAgent) },
    focused: document.activeElement === box,
    ring: box.matches(':focus-visible') ? { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset), color: s.outlineColor } : null,
    ink: { edge: edgeInk('var(--cc-well-border)'), edgeAlpha: alpha(edgeInk('var(--cc-well-border)')), contrast: edgeInk('var(--vscode-contrastBorder)'), accent, error: edgeInk('var(--cc-error-text)') }, accentRgb: rgb(accent),
  };
}

/* The focus on the last element before the box marked `mark` that takes it from Tab. What that element is. */
function focusBefore(mark) {
  const box = document.querySelector(`[data-test-edge="${mark}"]`);
  const all = [...document.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]')]
    .filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length > 0 && e !== box && !box.contains(e) && (e.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING));
  const prev = all.pop();
  if (!prev) return null;
  prev.focus();
  return document.activeElement === prev ? `${prev.tagName.toLowerCase()}.${prev.className}` : null;
}

/* Three animation frames of the page, by which a width its boxes took is followed and drawn (claude-diff-fold.js). */
const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))));

/* The characters a line of a box with `room` pixels inside its edge holds, as the panel reckons them. */
function perLine(room, font) {
  const size = font.editor > 0 && !(font.editor === 12 || (font.editor === 14 && !font.mac)) ? font.editor : font.page * META;
  return Math.max(24, (room - BOX_ROOM) / (size * CHAR_EM));
}

/* The view of an OpenCode conversation whose one turn edits a file. */
function openCodeView(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Raise the limit.', at: at(1) },
    { type: 'turnStart', turnId: 'de1', at: at(1) },
    { type: 'toolCall', id: 'de-call-1', name: 'edit', input: { filePath: '/work/app/limits.js', oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' }, at: at(2) },
    { type: 'toolResult', id: 'de-call-1', content: 'Done.', at: at(3) },
    { type: 'text', delta: 'The limit is 12.', at: at(4) },
    { type: 'turnEnd', turnId: 'de1', reason: 'endTurn', at: at(5) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* Whether the `k`th pixel across a box's left side, the edge's first, is under its focus ring `r` ({ width, offset },
   as the page computes them) where a screen pixel is `px` page pixels: the ring runs from its offset in to its width
   short of it, on whole screen pixels. On page pixels a 1px ring 2px inside a 1px edge is the pixel after the edge's
   and a 2px one covers the edge as well; in a window zoomed out to level -2, where 2px is drawn one screen pixel, the
   ring falls on the edge's pixel. */
function underRing(r, k, px = 1) {
  const d = Math.max(1, px);
  return !!r && k >= Math.round((-r.offset - r.width) / d) && k < Math.round(-r.offset / d);
}

/* Where in the window's picture, which has a pixel a screen pixel, the pixel of a box's left edge at `left`, `y` (page
   pixels in the window) and the two inside it are read, [x, y] each, where a screen pixel is `px` page pixels. In a
   zoomed-out window (px above 1) a screen pixel is more than a page pixel and the box's side is on the edge of one: the
   three screen pixels from it. Otherwise the three page pixels from it, each read at its middle, which on a screen of
   two pixels a page pixel (px .5) is the second of its two. */
function acrossAt(left, y, px = 1) {
  if (px > 1) { const ix = Math.round(left / px); return [0, 1, 2].map((k) => [ix + k, Math.floor(y / px)]); }
  const k = px < 1 ? 1 / px : 1;
  return [0.5, 1.5, 2.5].map((dx) => [Math.floor((left + dx) * k), Math.floor(y * k)]);
}

/* The rooms inside the Edit's box edge DE3 sets, each with whether its lines are to be cut, for the panel's `limit`
   (the least whole pixels in which they are whole) where a screen pixel is `px` page pixels. On page pixels a pixel
   short of the limit and the limit itself. A zoomed-out window's page takes its widths in screen pixels and lays its
   box out within one of the width asked for, the page's own width read in whole page pixels besides: two screen pixels
   short of the pixel short of the limit and two past the limit, so that the first is short of the limit and the second
   at it or past it wherever they land. */
function cutRooms(limit, px = 1) {
  return px > 1 ? [[limit - 1 - 2 * px, true], [limit + 2 * px, false]] : [[limit - 1, true], [limit, false]];
}

/* Whether a box `x` (readEdge) draws the edge and its body none: 1px on each side, solid, in `ink`, the body's corners,
   the body's place, the room for its lines inside the edge. */
function edgeOnBox(x, ink) {
  return !!x && x.body.widths.every((w) => w === 0) && x.box.widths.every((w) => SP.isEdge(w, 1, PX)) && x.box.style === 'solid' && x.box.color === ink
    && x.box.radius === x.body.radius && ['left', 'top', 'right', 'bottom'].every((k) => near(x.box.rect[k], x.body.rect[k]))
    && near(x.room, x.box.rect.width - 2 * SP.edge(1, PX)) && near(x.rows, x.room);
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { call } = t;
  PX = await SP.screenPx(t.page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  try {
    await claudeCode(t, theme);
    await theme(THEMES[0][0]);
    await openCode(t);
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

async function claudeCode(t, theme) {
  const { page, call, check, shot, until, folder } = t;
  const put = (rel, text) => { const f = path.join(folder, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put(LONG.edit, BEFORE);
  fs.rmSync(path.join(folder, LONG.write), { force: true });
  put(FAIL.LIMIT.file, FAIL.LIMIT.before);
  put(FAIL.SAME.file, FAIL.SAME.before);
  fs.rmSync(path.join(folder, FAIL.MISSING.file), { force: true });
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'diff-box-edge');
  if (!c) return;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
  const pageWidth = () => (c.f ? c.f.evaluate(() => innerWidth).catch(() => 0) : 0);
  const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
  /* The share of the editor area that left the page each width, once found. */
  const shares = new Map();
  /* Whether a page `w` wide is the width `px` asked for: that very width, or within a screen pixel of it in a
     zoomed-out window, whose page takes its widths in screen pixels. */
  const hit = (w, px) => (PX > 1 ? Math.abs(w - px) <= PX + 1e-6 : w === px);
  /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it, found by
     setting a share and reading the page's width once its frame and the page inside it have taken it. */
  const sizeTo = async (px) => {
    let share = shares.get(px) || (area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.3);
    let w = 0;
    for (let i = 0; i < 6; i++) {
      const was = await frameWidth();
      await layout(share);
      await c.again(5000);
      w = await until(async () => { const v = await pageWidth(); const fw = await frameWidth(); return v && fw === v && (fw !== was || fw === px) ? v : null; }, 15000, 100) || await pageWidth();
      if (!w || hit(w, px)) break;
      share = Math.min(0.8, Math.max(0.15, share + (px - w) / area));
    }
    if (hit(w, px)) shares.set(px, share);
    return w;
  };
  const edgeOf = (has, mark) => c.f.evaluate(readEdge, { has, mark });
  const edgeIn = async (has, mark, want, ms = 20000) => (await until(async () => { const v = await edgeOf(has, mark); return v && want(v) ? v : null; }, ms, 100)) || edgeOf(has, mark);
  /* The pixels of the window across the left side of the box marked `mark`, at its middle: the edge's, then the two
     inside it (acrossAt). */
  const across = async (mark) => {
    const fe = await c.f.frameElement();
    const fb = await fe.boundingBox();
    const b = await c.f.evaluate((m) => { const e = document.querySelector(`[data-test-edge="${m}"]`); const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, height: r.height }; }, mark);
    const img = pixels.decode(await page.screenshot());
    const pixel = (ix, iy) => { const i = (iy * img.width + ix) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
    return acrossAt(fb.x + b.left, fb.y + b.top + b.height / 2, PX).map(([ix, iy]) => pixel(ix, iy));
  };
  const isInk = (p, ink) => !!p && !!ink && p.every((v, i) => Math.abs(v - ink[i]) <= 24);
  const tabTo = async (mark) => {
    await c.f.locator('#input').click().catch(() => {});
    const was = await c.f.evaluate(focusBefore, mark);
    if (!was) return false;
    await page.keyboard.press('Tab');
    return c.f.evaluate((m) => document.activeElement === document.querySelector(`[data-test-edge="${m}"]`), mark);
  };
  try {
    const got = await sizeTo(WIDE);
    check(Math.abs(got - WIDE) <= 2, `the chat's page is about ${WIDE} pixels wide`, got);
    await c.send('[turn:claude-long-lines]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of the Edit and the new file ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows whose boxes draw their edge');

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      // DE1. The edge on the box, none on the body.
      for (const [has, mark, what] of [['SUMMARY', 'edit', 'the Edit'], ['def report', 'write', 'the new file']]) {
        const x = await edgeIn(has, mark, (v) => v.theme === tag && v.box.widths.every((w) => w > 0));
        check(!!x && x.theme === tag, `${tag}: the page is in the theme, ${what}'s row drawn`, x && { theme: x.theme });
        check(edgeOnBox(x, x && x.ink.edge),
          `${tag}: ${what}'s row body draws no edge; its box a 1px solid one on each side in the body's colour, its corners the body's, in the body's place, the room for its lines 2px less than the box`,
          x && { body: x.body, box: x.box, room: x.room, rows: x.rows, ink: x.ink.edge, shown: x.shown });
        /* The panel's well border: none to see on Dark Modern, 11% in Light Modern, the contrast border in high contrast. */
        const seen = tag === 'dark' ? !!x && x.ink.edgeAlpha === 0 : tag === 'light' ? !!x && Math.abs(x.ink.edgeAlpha - 0.11) <= 0.01 : !!x && x.ink.edge === x.ink.contrast;
        check(seen, `${tag}: ${what}'s box edge is the panel's well border (${tag === 'dark' ? 'transparent' : tag === 'light' ? 'the hairline at 11%' : 'the contrast border'})`, x && { ink: x.ink.edge, alpha: x.ink.edgeAlpha });
      }
      // DE2. The ring right inside the edge.
      const focused = await tabTo('edit');
      const e = await edgeIn('SUMMARY', 'edit', (v) => v.theme === tag && !!v.ring, 5000);
      const ringWidth = tag === 'high-contrast' ? 2 : 1;
      check(focused && !!e && !!e.ring && e.ring.style === 'solid' && SP.isEdge(e.ring.width, ringWidth, PX) && near(e.ring.offset, -SP.edge(2, PX)) && e.ring.color === e.ink.accent,
        `${tag}: Tab from the element before it focuses the Edit's box, its ring ${ringWidth}px wide 2px inside the box, in the accent`, e && { focused, ring: e.ring, accent: e.ink.accent });
      const px = await across('edit');
      const ringRight = !!e && !!e.ring && px.every((p, k) => isInk(p, e.accentRgb) === underRing(e.ring, k, PX));
      check(ringRight, PX > 1 ? `${tag}: in the picture the ring is on the screen pixel of the box's edge, the two inside it not in the accent`
        : tag === 'high-contrast' ? `${tag}: in the picture the 2px ring covers the box's edge` : `${tag}: in the picture the ring is the pixel right inside the box's edge, the edge not in the accent`,
        { pixels: px, accent: e && e.accentRgb, ring: e && e.ring, px: PX });
      await pointerAway(page, c.f, until);
      const look = { features: ['claude-diff-box-edge'], part: common.EDITOR };
      if (tag === 'dark') await shot('claude-diff-box-edge-01-focus-dark', { ...look, expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. The row "Edit long_line.py" open, its lines in red and green bands in a box whose edge, like the edge of a command\'s box, does not show against Dark Modern\'s page; a thin blue ring right inside the box\'s edge, following its rounded corners. Not: a grey line round the box, a dark line between the box\'s edge and the blue ring, or the ring with square corners inside rounded ones.' });
      if (tag === 'light') await shot('claude-diff-box-edge-02-focus-light', { ...look, expect: 'The same conversation in a light theme. The Edit\'s box has a light grey edge and a thin blue ring right inside it, round at the corners. Not: a white line between the edge and the ring, or the ring with square corners.' });
      if (tag === 'high-contrast') await shot('claude-diff-box-edge-03-focus-hc', { ...look, expect: 'The same conversation in the high contrast theme, black with white text. The Edit\'s box drawn with an orange ring 2 pixels wide where its edge is, round at the corners. Not: a blue edge left outside the orange ring.' });
      await c.f.evaluate(() => document.activeElement && document.activeElement.blur());
    }

    // DE3. The lines cut by the room inside the edge, as the panel cuts them.
    await theme(THEMES[0][0]);
    await c.again();
    await sizeTo(WIDE);
    const w0 = await edgeIn('SUMMARY', 'edit', (v) => v.theme === 'dark' && v.page === WIDE);
    const offset = w0 ? w0.page - w0.box.rect.width : 0;
    /* The room in which a line of LONGEST characters is just whole: per(room) * 5 >= LONGEST. */
    let limit = 0;
    if (w0) for (let r = 200; r < 400 && !limit; r++) if (perLine(r, w0.font) * ROWS_UNCUT >= LONGEST) limit = r;
    check(!!w0 && limit > 0, `dark: the Edit's box at ${WIDE}px, and the room in which its ${LONGEST}-character lines are just whole`, w0 && { page: w0.page, box: w0.box.rect.width, font: w0.font, limit });
    const wide = shares.get(WIDE) || 0.8;
    const e1 = SP.edge(1, PX);
    const r2 = (n) => Math.round(n * 100) / 100;
    for (const [room, cut] of limit > 0 ? cutRooms(limit, PX) : []) {
      const outer = room + 2 * e1;
      const at = outer + offset;
      const set = await sizeTo(at);
      const landed = hit(set, at);
      check(landed, `dark: the page can be set ${r2(at)}px wide, for the box to be ${r2(outer)}px`, await pageWidth());
      if (!landed) continue;
      await layout(wide);
      await until(async () => ((await pageWidth()) >= at + 40 ? true : null), 15000, 100);
      await c.f.evaluate(frames);
      await layout(shares.get(at));
      /* The box as wide as the page less what is beside it: in a zoomed-out window the page lands within a screen pixel
         of the width asked for, and the box with it. */
      const fits = (v) => (PX > 1 ? near(v.box.rect.width, v.page - offset) : near(v.box.rect.width, outer));
      const x = await until(async () => { const v = await edgeOf('SUMMARY', 'edit'); return v && hit(v.page, set) && fits(v) ? v : null; }, 15000, 100);
      await c.f.evaluate(frames);
      const y = x ? await edgeIn('SUMMARY', 'edit', (v) => v.cut === cut, 3000) : null;
      /* The width inside the box's edge, from its width read to a hundredth of a pixel: where it landed, a pixel short
         of the limit or less for the cut, the limit or more for the whole lines, where the panel's reckoning is not in
         doubt (the width at which the lines turn whole is past limit - 1 and at most the limit). */
      const inside = y ? y.box.rect.width - 2 * e1 : 0;
      const reckoned = PX > 1 ? !!y && (cut ? inside <= limit - 1 + 0.02 : inside >= limit - 0.02) : true;
      check(!!y && fits(y) && (PX > 1 || near(y.room, room)) && y.cut === cut && reckoned,
        `dark: with the box ${r2(outer)}px wide, ${r2(room)}px inside its edge, the Edit's ${LONGEST}-character lines are ${cut ? 'cut' : 'whole'}, as the panel reckons ${Math.round(perLine(PX > 1 && y ? inside : room, w0.font) * 100) / 100} characters a row`,
        y && { page: y.page, box: y.box.rect.width, room: y.room, inside: r2(inside), cut: y.cut, limit, offset });
    }

    // DE4. Failed Edits: the edge on the box while it is all the body shows, on the body round the words and the lines.
    await sizeTo(WIDE);
    await c.send('[turn:claude-edit-failure] Raise the limit and tidy the files.');
    const failed = await c.ended(FAIL.DONE);
    check(!!failed, 'the turn of the refused calls ends with its reply', failed && failed.log.slice(-300));
    for (const [name, tag] of [THEMES[0], THEMES[2]]) {
      await theme(name);
      await c.again();
      const folded = await edgeIn(FAIL.LIMIT.new, 'folded', (v) => v.theme === tag);
      const ink = folded && (tag === 'high-contrast' ? folded.ink.error : folded.ink.edge);
      check(edgeOnBox(folded, ink), `${tag}: the failed Edit whose words are folded: the edge on its box${tag === 'high-contrast' ? ' in the error text\'s colour' : ''}, none on its body`,
        folded && { body: folded.body, box: folded.box, ink, shown: folded.shown });
      const shown = await edgeIn(FAIL.LIMIT.otherNew, 'shown', (v) => v.theme === tag);
      const sides = shown && [shown.box.widths[1], shown.box.widths[3]];
      check(!!shown && shown.shown.some((k) => /\btool-out\b/.test(k)) && shown.body.widths.every((w) => SP.isEdge(w, 1, PX)) && shown.body.color === (tag === 'high-contrast' ? shown.ink.error : shown.ink.edge) && sides.every((w) => w === 0),
        `${tag}: the failed Edit whose words show above its lines keeps the edge on its body, round both; its box draws none at its sides`, shown && { body: shown.body, box: shown.box, shown: shown.shown });
    }
  } finally {
    await c.close();
  }
}

async function openCode(t) {
  const { page, call, check, shot, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
  const f = await frameWith(page, '#input', 30000, id);
  if (!check(!!f, 'its page loads')) return;
  try {
    // DE5. The same edge on an OpenCode page's box.
    await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now()));
    const x = await until(async () => { const v = await f.evaluate(readEdge, { has: 'const LIMIT = 12;', mark: 'opencode' }); return v && v.theme === 'dark' && v.box.widths.every((w) => w > 0) ? v : null; }, 15000, 200)
      || await f.evaluate(readEdge, { has: 'const LIMIT = 12;', mark: 'opencode' });
    check(!!x && x.agent === 'OpenCode', 'the OpenCode page draws the edit\'s row', x && { agent: x.agent });
    check(edgeOnBox(x, x && x.ink.edge), 'OpenCode, dark: the edit\'s row body draws no edge; its box a 1px solid one on each side in the body\'s colour, its corners the body\'s',
      x && { body: x.body, box: x.box, room: x.room, rows: x.rows, ink: x.ink.edge, shown: x.shown });
    await pointerAway(page, f, until);
    await shot('claude-diff-box-edge-04-opencode-dark', { features: ['claude-diff-box-edge'], part: common.EDITOR,
      expect: 'An OpenCode conversation in a dark theme. The row of the edit of limits.js open, its two lines in red and green bands in a box with a faint grey edge and rounded corners, then the reply "The limit is 12.". Not: a box without an edge, or two edges one inside the other.' });
  } finally {
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, readEdge, perLine, edgeOnBox, underRing, acrossAt, cutRooms, LONGEST };
