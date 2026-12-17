// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code reply's link mark, code in a line, code block words, wide table, first paragraph, images that cannot
 * be shown and the hover of its Copy, as the Claude Code panel's new look draws them (media/claude-reply-body.css,
 * media/claude-reply-tail.css, src/host/reply-images.js), for test/vscode/chat/run.js on the stand-in claude program
 * (the turn of helper/stand-in-turns/claude-reply-text.js), in Dark Modern, Light Modern, Default High Contrast and
 * Default High Contrast Light:
 *   a web link ends in the panel's arrow out of a box drawn as a mask the size of its small icon, not a codicon;
 *   code in a line keeps its spaces; in a high contrast theme it has the theme's preformatted colours, a 15% grey
 *       where the theme gives no background;
 *   a code block's plain words are in the panel's text colour;
 *   a table wider than the reply fades over 36px at its right;
 *   the first paragraph is 20px narrower than the reply;
 *   Copy's icon is the code block's two squares; under the pointer it has the hover fill, and in a high contrast theme
 *       a dashed frame 1px in in the theme's focus colour;
 *   Copy and Bookmark are 24px wide, the row 5px out from the words; on a page 346px wide, under the panel's 380px
 *       size step, they are 20px wide and the row 3px out;
 *   in place of a .png that is no picture, a 9 MB .png and a .txt named as an image, the page says why in Claude Code
 *       Plus's words.
 * Colours are compared as the page resolves the theme's variables; every length within half a pixel. The theme, the
 * editor layout and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { widthTo } = require('./editor-room');

/* The narrow page, under the panel's (max-width: 380px) size step. */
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
    link: after ? { font: after.fontFamily, mask: after.maskImage || after.webkitMaskImage, pad: after.paddingLeft, ml: after.marginLeft, mr: after.marginRight, content: after.content } : null,
    code: code ? { space: getComputedStyle(code).whiteSpace, color: getComputedStyle(code).color, fill: getComputedStyle(code).backgroundColor } : null,
    codeWant: { color: color('var(--vscode-textPreformat-foreground, var(--cc-primary, currentColor))'), fill: fill('var(--vscode-textPreformat-background, #7f7f7f26)') },
    pre: pre ? getComputedStyle(pre).color : null, primary: color('var(--cc-primary)'),
    table: scroll ? { more: scroll.classList.contains('more-right'), mask: getComputedStyle(scroll).maskImage || getComputedStyle(scroll).webkitMaskImage } : null,
    copy: copy ? { squares: face ? (face.maskImage || face.webkitMaskImage) : '', pointed: copy.matches(':hover'), fill: getComputedStyle(copy).backgroundColor,
      outline: `${getComputedStyle(copy).outlineStyle} ${getComputedStyle(copy).outlineColor} ${getComputedStyle(copy).outlineOffset}` } : null,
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
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, width: b.width }; };
  return { inner: innerWidth, words: md.getBoundingClientRect().left + parseFloat(getComputedStyle(md).paddingLeft),
    copy: box(reply.querySelector(':scope > .reply-acts > .reply-copy')), mark: box(reply.querySelector(':scope > .reply-acts > .reply-mark')) };
}

/* Copy and Bookmark `a` (readActs) `size` pixels wide, side by side, the row `out` pixels left of the words. */
const actsAre = (a, size, out) => !!a && !!a.copy && !!a.mark && [a.copy.width - size, a.mark.width - size,
  a.words - out - a.copy.left, a.copy.left + size - a.mark.left].every((d) => Math.abs(d) <= 0.5);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (tid) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', tid);
  const c = await common.open(t, 'body');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  /* The look's picture, its name written out for each theme. */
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
        check(r.notes[file] === WORDS[file], `${name}: in place of ${file} the page says "${WORDS[file]}", as Claude Code Plus does`, r.notes);
      }
      check(!!r.link && !/codicon/.test(r.link.font) && /svg/.test(r.link.mask) && r.link.pad === '12px' && r.link.ml === '2px' && r.link.mr === '1px',
        `${name}: a web link ends in the panel's arrow out of a box, a 12px mask 2px after the word, not a codicon`, r.link);
      check(!!r.code && r.code.space === 'pre-wrap', `${name}: code in a line keeps its spaces`, r.code);
      if (r.hc) check(!!r.code && r.code.color === r.codeWant.color && r.code.fill === r.codeWant.fill, `${name}: code in a line has the theme's preformatted colours (${r.code && r.code.color} on ${r.code && r.code.fill})`, { code: r.code, want: r.codeWant });
      check(r.pre === r.primary, `${name}: a code block's plain words are in the panel's text colour (${r.pre})`, { pre: r.pre, primary: r.primary });
      check(!!r.table && r.table.more && /36px/.test(r.table.mask), `${name}: a table wider than the reply fades over 36px at its right`, r.table);
      check(r.firstWords === 'BODY-FIRST' && near(r.firstWidth, r.mdWidth - 20), `${name}: the first paragraph is 20px narrower than the reply (${r.firstWidth && r.firstWidth.toFixed(1)} of ${r.mdWidth.toFixed(1)})`, { first: r.firstWidth, md: r.mdWidth });
      check(!!r.copy && /rect x='2\.625' y='2\.625'/.test(decodeURIComponent(r.copy.squares)), `${name}: Copy's icon under the reply is the code block's two squares`, r.copy);
      if (key === 'dark') {
        const a = await c.f.evaluate(readActs);
        check(!!a && a.inner > 380 && actsAre(a, 24, 5), `${name}: on a page ${a && a.inner}px wide Copy and Bookmark are 24px wide, the row 5px left of the words`, a);
      }
      await c.f.evaluate(() => { const x = [...document.querySelectorAll('#log .msg.reply')].pop(); if (x) x.scrollIntoView({ block: 'start' }); });
      await c.f.locator('#log .msg.reply > .reply-acts > .reply-copy').last().hover();
      const lit = await t.until(async () => { const x = await c.f.evaluate(readBody); return x && x.copy && x.copy.pointed ? x : null; }, 5000, 200);
      check(!!lit && lit.copy.fill === lit.hoverWant, `${name}: under the pointer Copy has the hover fill (${lit && lit.copy.fill})`, lit && { fill: lit.copy.fill, want: lit.hoverWant });
      if (r.hc) check(!!lit && lit.copy.outline === `dashed ${lit.accent} -1px`, `${name}: under the pointer Copy has a dashed frame 1px in in the theme's focus colour (${lit && lit.copy.outline})`, lit && { outline: lit.copy.outline, accent: lit.accent });
      await take(key, { features: ['claude-reply-text'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name} with one reply, the pointer on its Copy button: a first paragraph starting "BODY-FIRST" over two or more lines; "See the docs and run inline code in it." with "the docs" in the link colour followed by a small arrow out of a rounded box, and "inline code" in a small rounded fill${key === 'hcl' ? ' of dark blue with white letters' : ''}; a wide table in a rounded box, its right side fading out; a code block with "plain words in a block"; three dashed boxes saying "The file is not a PNG, JPEG, GIF, WebP or SVG image.", "The file is 9.0 MB; images up to 8 MB are shown." and "This is not a PNG, JPEG, GIF, WebP or SVG image file.", each with its path under the words; then "${LAST_LINE}" and under it Copy (two rounded squares, the front one at the top left) with a faint fill${key === 'hc' || key === 'hcl' ? ' and a dashed frame' : ''}, and Bookmark. Not: the words "over the 8 MB limit" or "does not end in", a square codicon arrow, a red error card.` });
      await pointerAway(t.page, c.f, t.until);
    }
    /* The page narrowed beside an empty group, laid out once the layout under it is done (lib/editor-room.js). */
    await theme('Default Dark Modern');
    await t.until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const w = (await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), NARROW, { most: 0.8 })).width;
    await c.again(5000);
    check(Math.abs(w - NARROW) <= 1, `the chat's page is ${NARROW} pixels wide`, w);
    await c.f.evaluate(() => { const x = [...document.querySelectorAll('#log .msg.reply')].pop(); if (x) x.scrollIntoView({ block: 'end' }); });
    const a = await c.f.evaluate(readActs);
    check(actsAre(a, 20, 3), `${NARROW} pixels wide: Copy and Bookmark under the reply are 20px wide, the row 3px left of the words, as under the panel's 380px size step`, a);
    await shot('claude-reply-text-narrow', { features: ['claude-reply-text'], part: common.EDITOR,
      expect: `The Claude Code chat about ${NARROW} pixels wide in Default Dark Modern beside an empty group, the end of the reply in sight: "${LAST_LINE}" and under it Copy (two rounded squares) and Bookmark close together, Copy's left edge a little left of the words. Not: the two buttons as far apart as on the wide page, a scrollbar under the log.` });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBody, WORDS };
