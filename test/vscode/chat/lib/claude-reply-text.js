// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code reply's link mark, inline code, code block text, wide table, first paragraph, images that cannot be
 * shown and how its Copy looks under the pointer, as in the Claude Code panel's new look (media/claude-reply-body.css,
 * media/claude-reply-tail.css, src/host/reply-images.js), for test/vscode/chat/run.js on the stand-in claude program
 * (the turn of helper/stand-in-turns/claude-reply-text.js), in Dark Modern, Light Modern, Default High Contrast and
 * Default High Contrast Light:
 *   a web link ends in the panel's arrow out of a box drawn as a mask about the size of the link's words, a little
 *       after them, not a codicon;
 *   code in a line keeps its spaces; in a high contrast theme it has the theme's preformatted colours, a 15% grey
 *       where the theme gives no background;
 *   a code block's plain words are in the panel's text colour;
 *   a table wider than the reply fades at its right;
 *   the first paragraph is no wider than the reply and narrower by no more than three of its letters' heights;
 *   Copy's icon is the code block's two squares; under the pointer it has the hover fill, and in a high contrast theme
 *       a dashed frame just inside its edge, in the theme's focus colour;
 *   Copy and Bookmark alike, side by side with no gap, Bookmark at the reply's right end, Copy's icon inside it; on a
 *   page 346px wide, under the panel's 380px breakpoint, the same and no wider than on the wide page. In place of a
 *   .png that is not an image, a 9 MB .png and a .txt named as an image, the page says why.
 * Colours are compared with the theme's variables as the page resolves them; lengths that should match within half a
 * pixel, or a screen pixel where the window is zoomed out (lib/screen-px.js). The theme, the editor layout and
 * the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const shotPlace = require('./shot-place');
const { widthTo } = require('./editor-room');
const SP = require('./screen-px');

/* The size of a screen pixel in page pixels. When the window is zoomed out, the frame under the pointer is drawn on
   whole screen pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
/* The narrow page, under the panel's (max-width: 380px) breakpoint. */
const NARROW = 346;
const { LAST_LINE, NOISE, BIG, TEXT } = require('../helper/stand-in-turns/claude-reply-text');

const WORDS = Object.freeze({
  [NOISE]: 'The file is not a PNG, JPEG, GIF, WebP or SVG image.',
  [BIG]: 'The file is 9.0 MB; images up to 8 MB are shown.',
  [TEXT]: 'This is not a PNG, JPEG, GIF, WebP or SVG image file.',
});

/* In the page: the parts of the last reply, their computed styles, and the values the theme's variables resolve to. */
function readBody() {
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const md = reply ? reply.querySelector(':scope > .md') : null;
  if (!md) return null;
  const color = (v) => { const p = document.createElement('span'); p.style.color = v; md.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const fill = (v) => { const p = document.createElement('span'); p.style.background = v; md.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const first = md.querySelector(':scope > p:first-child');
  const link = md.querySelector('a[href^="https://"]');
  const after = link ? getComputedStyle(link, '::after') : null;
  const code = [...md.querySelectorAll('p > code')].find((e) => e.textContent === 'inline code');
  const pre = md.querySelector(':scope > .code pre');
  const scroll = md.querySelector('.md-table > .table-scroll');
  const copy = reply.querySelector(':scope > .reply-acts > .reply-copy');
  const face = copy && copy.querySelector('.codicon-copy') ? getComputedStyle(copy.querySelector('.codicon-copy'), '::before') : null;
  const notes = {};
  for (const b of reply.querySelectorAll('.image-missing:not(.image-loading)')) {
    const t = b.querySelector('.image-note-text');
    notes[b.title.split(/[\\/]/).pop()] = t ? t.textContent : '';
  }
  const hc = document.body.classList.contains('vscode-high-contrast');
  return {
    hc, light: document.body.classList.contains('vscode-light'),
    mdWidth: md.getBoundingClientRect().width - parseFloat(getComputedStyle(md).paddingLeft) - parseFloat(getComputedStyle(md).paddingRight), firstWidth: first ? first.getBoundingClientRect().width : null, firstWords: first ? first.textContent.slice(0, 10) : '',
    link: after ? { font: after.fontFamily, mask: after.maskImage || after.webkitMaskImage, pad: after.paddingLeft, ml: after.marginLeft, mr: after.marginRight, content: after.content,
      size: parseFloat(getComputedStyle(link).fontSize) } : null,
    code: code ? { space: getComputedStyle(code).whiteSpace, color: getComputedStyle(code).color, fill: getComputedStyle(code).backgroundColor } : null,
    codeWant: { color: color('var(--vscode-textPreformat-foreground, var(--cc-primary, currentColor))'), fill: fill('var(--vscode-textPreformat-background, #7f7f7f26)') },
    pre: pre ? getComputedStyle(pre).color : null, primary: color('var(--cc-primary)'),
    table: scroll ? { more: scroll.classList.contains('more-right'), mask: getComputedStyle(scroll).maskImage || getComputedStyle(scroll).webkitMaskImage } : null,
    copy: copy ? { squares: face ? (face.maskImage || face.webkitMaskImage) : '', pointed: copy.matches(':hover'), fill: getComputedStyle(copy).backgroundColor,
      outline: `${getComputedStyle(copy).outlineStyle} ${getComputedStyle(copy).outlineColor} ${getComputedStyle(copy).outlineOffset}`,
      inside: -parseFloat(getComputedStyle(copy).outlineOffset) } : null,
    hoverWant: fill('var(--at-fill-hover)'), accent: color('var(--at-accent)'),
    notes,
  };
}

/* In the page: the page's width, and where Copy and Bookmark under the last reply stand against the left of its
   words. */
function readActs() {
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const md = reply ? reply.querySelector(':scope > .md') : null;
  if (!md) return null;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, width: b.width, height: b.height }; };
  return { inner: innerWidth, words: md.getBoundingClientRect().left + parseFloat(getComputedStyle(md).paddingLeft), size: parseFloat(getComputedStyle(md).fontSize),
    end: reply.getBoundingClientRect().right - parseFloat(getComputedStyle(reply).paddingRight),
    copy: box(reply.querySelector(':scope > .reply-acts > .reply-copy')), mark: box(reply.querySelector(':scope > .reply-acts > .reply-mark')),
    icon: box(reply.querySelector(':scope > .reply-acts > .reply-copy .codicon')) };
}

/* In the page: scrolls the last reply's Copy to the middle of the log, or as close as the log can scroll, and after
   two frames returns the centre of Copy and whether the element at that point is part of Copy. */
function copyInView() {
  const b = [...document.querySelectorAll('#log .msg.reply > .reply-acts > .reply-copy')].pop();
  const log = document.getElementById('log');
  if (!b || !log) return null;
  const r = b.getBoundingClientRect(), l = log.getBoundingClientRect();
  log.scrollTop += r.top + r.height / 2 - (l.top + l.height / 2);
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, hit = document.elementFromPoint(x, y);
    done({ x, y, onCopy: !!hit && b.contains(hit) });
  })));
}

/* What would make Copy and Bookmark `a` (readActs) rough: unlike each other, too small for their icons' letters or
   over two and a half of them wide, apart or over each other, Bookmark off the reply's right end, or Copy's icon
   outside its button. Lengths that should match within half a pixel, or a screen pixel in a zoomed-out window. */
const actsRough = (a) => {
  if (!a || !a.copy || !a.mark || !a.icon) return [{ what: 'no buttons', a }];
  const rough = [];
  const same = (x, y) => SP.near(x, y, PX);
  if (!same(a.copy.width, a.mark.width)) rough.push({ what: 'unlike', copy: a.copy.width, mark: a.mark.width });
  if (a.copy.width < a.size - tol(0.5) || a.copy.width > a.size * 2.5) rough.push({ what: 'width', width: a.copy.width, size: a.size });
  if (!same(a.copy.left + a.copy.width, a.mark.left)) rough.push({ what: 'not side by side', by: a.mark.left - a.copy.left - a.copy.width });
  if (!same(a.mark.left + a.mark.width, a.end)) rough.push({ what: "Bookmark off the reply's right end", by: a.mark.left + a.mark.width - a.end });
  if (a.icon.left < a.copy.left - tol(0.5) || a.icon.left + a.icon.width > a.copy.left + a.copy.width + tol(0.5)) rough.push({ what: "Copy's icon outside its button", icon: a.icon, copy: a.copy });
  return rough;
};

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot } = t;
  PX = await SP.screenPx(t.page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (tid) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', tid);
  const c = await common.open(t, 'body');
  if (!c) return;
  /* Copy and Bookmark on the wide page, which the narrow page's are compared with. */
  let wideActs = null;
  /* The screenshot, its name spelled out for each theme. */
  const take = (key, opts) => (key === 'dark' ? shot('claude-reply-text-dark', opts)
    : key === 'light' ? shot('claude-reply-text-light', opts) : key === 'hc' ? shot('claude-reply-text-hc', opts) : shot('claude-reply-text-hcl', opts));
  try {
    await theme('Default Dark Modern');
    await c.send('[turn:claude-reply-text]');
    const ended = await c.ended(LAST_LINE.slice(0, 14));
    if (!check(!!ended, "the message plays the stand-in's turn, and its reply is drawn once the turn ends", await c.state().catch(() => null))) return;
    const looks = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'hc'], ['Default High Contrast Light', 'hcl']];
    for (const [name, key] of looks) {
      await theme(name);
      const want = key === 'hcl' ? 'vscode-high-contrast-light' : key === 'hc' ? 'vscode-high-contrast' : key === 'light' ? 'vscode-light' : 'vscode-dark';
      await t.until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), want)) || null, 15000, 200);
      await pointerAway(t.page, c.f, t.until);
      const r = await t.until(async () => { const x = await c.f.evaluate(readBody).catch(() => null); return x && Object.keys(x.notes).length === 3 ? x : null; }, 20000, 200)
        || await c.f.evaluate(readBody).catch(() => null);
      if (!check(!!r, `${name}: the reply is on the page`, r)) continue;
      for (const file of [NOISE, BIG, TEXT]) {
        check(r.notes[file] === WORDS[file], `${name}: in place of ${file} the page says "${WORDS[file]}"`, r.notes);
      }
      const L = r.link;
      check(!!L && !/codicon/.test(L.font) && /svg/.test(L.mask) && parseFloat(L.pad) >= L.size * 0.6 && parseFloat(L.pad) <= L.size * 1.2
        && parseFloat(L.ml) >= 0 && parseFloat(L.ml) <= L.size / 2 && parseFloat(L.mr) >= 0 && parseFloat(L.mr) <= L.size / 2,
        `${name}: a web link ends in the panel's arrow out of a box, a mask about the size of its words a little after them, not a codicon`, L);
      check(!!r.code && r.code.space === 'pre-wrap', `${name}: inline code keeps its spaces`, r.code);
      if (r.hc) check(!!r.code && r.code.color === r.codeWant.color && r.code.fill === r.codeWant.fill, `${name}: inline code has the theme's preformatted colours (${r.code && r.code.color} on ${r.code && r.code.fill})`, { code: r.code, want: r.codeWant });
      check(r.pre === r.primary, `${name}: a code block's plain words are in the panel's text colour (${r.pre})`, { pre: r.pre, primary: r.primary });
      check(!!r.table && r.table.more && /gradient/.test(r.table.mask), `${name}: a table wider than the reply fades at its right`, r.table);
      check(r.firstWords === 'BODY-FIRST' && r.firstWidth <= r.mdWidth + tol(0.5) && r.firstWidth >= r.mdWidth - 3 * (r.link ? r.link.size : 13),
        `${name}: the first paragraph is no wider than the reply and not squeezed (${r.firstWidth && r.firstWidth.toFixed(1)} of ${r.mdWidth.toFixed(1)})`, { first: r.firstWidth, md: r.mdWidth });
      check(!!r.copy && /rect x='2\.625' y='2\.625'/.test(decodeURIComponent(r.copy.squares)), `${name}: Copy's icon under the reply is the code block's two squares`, r.copy);
      if (key === 'dark') {
        const a = await c.f.evaluate(readActs);
        wideActs = a;
        const rough = actsRough(a);
        check(!!a && a.inner > 380 && rough.length === 0, `${name}: on a page ${a && a.inner}px wide Copy and Bookmark are alike side by side at the reply's right end, Copy's icon inside it`, { rough, a });
      }
      /* Moves the window's pointer onto Copy after scrolling the page. A hover that scrolls Copy into view by itself
         can also scroll the div that holds the webview's frame (lib/shot-place.js), which moves the page under the
         pointer as it lands. So the page scrolls Copy into view, that div is scrolled back to 0, and only then does the
         pointer move. */
      const at = await c.f.evaluate(copyInView);
      await shotPlace.overlayScroll(t.page);
      const frameBox = at && await (await c.f.frameElement()).boundingBox();
      if (frameBox) await t.page.mouse.move(frameBox.x + at.x, frameBox.y + at.y);
      const lit = await t.until(async () => { const x = await c.f.evaluate(readBody); return x && x.copy && x.copy.pointed ? x : null; }, 5000, 200);
      check(!!lit && lit.copy.fill === lit.hoverWant, `${name}: under the pointer Copy has the hover fill (${lit && lit.copy.fill})`, lit ? { fill: lit.copy.fill, want: lit.hoverWant } : { at, frameBox });
      if (r.hc) check(!!lit && lit.copy.outline.startsWith(`dashed ${lit.accent} `) && lit.copy.inside >= Math.min(1, PX) - 0.02 && lit.copy.inside <= 2, `${name}: under the pointer Copy also has a dashed frame in the theme's focus colour, just inside its edge (${lit && lit.copy.outline})`, lit && { outline: lit.copy.outline, accent: lit.accent });
      await take(key, { features: ['claude-reply-text'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name} with one reply, the pointer on its Copy button: a first paragraph starting "BODY-FIRST" over two or more lines; "See the docs and run inline code in it." with "the docs" in the link colour followed by a small arrow out of a rounded box, and "inline code" in a small rounded fill${key === 'hcl' ? ' of dark blue with white letters' : ''}; a wide table in a rounded box, its right side fading out; a code block with "plain words in a block"; three dashed boxes saying "The file is not a PNG, JPEG, GIF, WebP or SVG image.", "The file is 9.0 MB; images up to 8 MB are shown." and "This is not a PNG, JPEG, GIF, WebP or SVG image file.", each with its path under the words; then "${LAST_LINE}" and under it Copy (two rounded squares, the front one at the top left) with a faint fill${key === 'hc' || key === 'hcl' ? ' and a dashed frame' : ''}, and Bookmark. Not: the words "over the 8 MB limit" or "does not end in", a square codicon arrow, a red error card.` });
      await pointerAway(t.page, c.f, t.until);
    }
    /* The page narrowed beside an empty group, read once the layout under it settles (lib/editor-room.js). */
    await theme('Default Dark Modern');
    await t.until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const w = (await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), NARROW, { most: 0.8 })).width;
    await c.again(5000);
    check(Math.abs(w - NARROW) <= 1, `the chat's page is ${NARROW} pixels wide`, w);
    await c.f.evaluate(() => { const x = [...document.querySelectorAll('#log .msg.reply')].pop(); if (x) x.scrollIntoView({ block: 'end' }); });
    const a = await c.f.evaluate(readActs);
    const rough = actsRough(a);
    check(rough.length === 0 && !!wideActs && a.copy.width <= wideActs.copy.width + tol(0.5),
      `${NARROW} pixels wide: Copy and Bookmark under the reply are alike side by side at the reply's right end, Copy's icon inside it, no wider than on the wide page`, { rough, a, wide: wideActs });
    await shot('claude-reply-text-narrow', { features: ['claude-reply-text'], part: common.EDITOR,
      expect: `The Claude Code chat narrowed in Default Dark Modern beside an empty group, the end of the reply in sight: "${LAST_LINE}" and under it the grey time line from the words' left edge, with Copy (two rounded squares) and Bookmark close together at the right end of that line's row. Not: the two buttons as far apart as on the wide page, the time line running under them, a scrollbar under the log.` });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBody, WORDS };
