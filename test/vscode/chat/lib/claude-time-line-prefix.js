// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time line of a Claude Code reply at the start of the reply's first line, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-time-line-prefix.js;
 * chat/media/claude-time-line.css), as Claude Code Plus writes its stamp before the first words of a reply, in Dark 2026
 * and Light 2026:
 *   a reply that starts with a heading
 *                        the heading's first word on the time line's line, 0.7 of the time line's type after its last
 *                        figure; the time line in the heading's ink; with the row so narrow that only the heading's
 *                        first word fits after the time line, the heading's second line starts at the column's edge,
 *                        under the time line, not beside it
 *   a reply that starts with a paragraph
 *                        its first word on the same line as the time line, 0.7 of the time line's type size after it
 * Lengths are allowed half a pixel. The theme and the row's width are put back as they were.
 */
const common = require('./t3-replies-common');
const { PREFIX } = require('../helper/stand-in-turns/claude-time-line-prefix');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme and, for the last reply: its first block's tag, the time line's words and type size, where its text
   on its first line ends and its box's top and foot, the first block's first letter, the lines of the first block (each
   one's top, left and right), the left edge of the reply's words, and the colours of the time and of the first block. */
function readPrefix() {
  const cls = document.body.classList;
  const theme = cls.contains('vscode-light') ? 'light' : 'dark';
  const row = [...document.querySelectorAll('#log .msg.reply.tl')].filter((r) => r.getClientRects().length).pop();
  const stamp = row && row.querySelector(':scope > .meta > .stamp');
  const md = row && row.querySelector(':scope > .md');
  const first = md && md.firstElementChild;
  if (!stamp || !first) return { theme, row: row ? row.className : null };
  const rectsOf = (node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0); };
  const sr = rectsOf(stamp);
  const sb = stamp.getBoundingClientRect();
  const stampEnd = sr.length ? Math.max(...sr.filter((x) => x.top < sr[0].bottom - 1).map((x) => x.right)) : null;
  const walk = document.createTreeWalker(first, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/\S/.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  const text = walk.nextNode();
  let glyph = null;
  let word = null;
  if (text) {
    const i = text.data.search(/\S/);
    const r = document.createRange();
    r.setStart(text, i);
    r.setEnd(text, i + 1);
    const g = r.getBoundingClientRect();
    glyph = { left: g.left, top: g.top, bottom: g.bottom };
    const w = /\S+/.exec(text.data.slice(i));
    r.setEnd(text, i + w[0].length);
    word = r.getBoundingClientRect().width;
  }
  const lines = [];
  for (const x of rectsOf(first)) {
    const l = lines.find((y) => Math.abs(y.top - x.top) < 2);
    if (l) { l.left = Math.min(l.left, x.left); l.right = Math.max(l.right, x.right); } else lines.push({ top: x.top, left: x.left, right: x.right });
  }
  lines.sort((a, b) => a.top - b.top);
  const time = stamp.querySelector('.time');
  return { theme, tag: first.tagName.toLowerCase(), words: stamp.innerText.trim(), size: parseFloat(getComputedStyle(stamp).fontSize),
    stampEnd, stampTop: sb.top, stampBottom: sb.bottom, glyph, word, lines, mdLeft: md.getBoundingClientRect().left,
    timeColor: time ? getComputedStyle(time).color : '', blockColor: getComputedStyle(first).color, width: row.style.width };
}

/* Sets the last reply's width: `px` pixels, or as it was for ''. */
function widthOfLast(px) {
  const row = [...document.querySelectorAll('#log .msg.reply.tl')].filter((r) => r.getClientRects().length).pop();
  if (row) row.style.width = px ? `${px}px` : '';
  return !!row;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const get = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await get('workbench.colorTheme');
  const c = await common.open(t, 'time-line-prefix');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  /* What readPrefix reads once the page is in theme `tag`, its last reply's first block is a `tag` and `ready` holds. */
  const settled = async (theme, tag, ready = () => true) => {
    await c.again();
    const ok = (v) => v.theme === theme && v.tag === tag && v.lines && v.lines.length > 0 && v.glyph && ready(v);
    return await until(async () => { const v = await c.f.evaluate(readPrefix); return ok(v) ? v : null; }, 20000, 200) || await c.f.evaluate(readPrefix);
  };
  /* The first block's first word sits on the time line's line, 0.7 of the time line's type size after its words. */
  const prefixed = (what, got) => {
    const gap = got.glyph && got.stampEnd !== null ? got.glyph.left - got.stampEnd : null;
    check(!!got.glyph && got.glyph.top < got.stampBottom && got.glyph.bottom > got.stampTop,
      `${what}: the first word is on the same line as the time line`, { glyph: got.glyph, stampTop: got.stampTop, stampBottom: got.stampBottom, words: got.words });
    check(near(gap, got.size * 0.7), `${what}: the first word is 0.7 of the time line's type after its last figure, as Claude Code Plus leaves after its stamp`,
      { gap, size: got.size, stampEnd: got.stampEnd, glyph: got.glyph });
  };
  try {
    await c.send('[turn:claude-time-line-prefix] heading');
    const ended = await c.ended(PREFIX.headingLast);
    check(!!ended, `the turn ends with "${PREFIX.headingLast}"`, ended || await c.state().catch(() => null));

    // TP1. A reply that starts with a heading: the heading goes on after the time line, in the heading's ink.
    for (const [name, tag] of THEMES) {
      await setting('workbench.colorTheme', name);
      const got = await settled(tag, 'h1');
      check(got.theme === tag && got.tag === 'h1', `${name}: the last reply starts with its heading`, got);
      prefixed(`${name}, a reply that starts with a heading`, got);
      check(!!got.timeColor && got.timeColor === got.blockColor, `${name}: the time line before the heading is in the heading's ink, as Claude Code Plus's stamp takes the colour of the block it starts`,
        { time: got.timeColor, heading: got.blockColor });
      await c.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
      const opts = { features: ['claude-time-line-prefix'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. The last reply starts with the heading "Spending report for the quarter" on the same line as the reply's small faded time and figures, which come first on that line; the heading's first letter a short space after the last figure, about as wide as one of the figures' letters; the time and figures in the heading's brighter ink, faded. Under them "${PREFIX.headingLast}". Not: the heading on a line below the time, a wide gap between the figures and the heading, or the time and figures in the dimmer ink of the paragraph under it.` };
      if (tag === 'dark') await shot('claude-time-line-prefix-01-heading-dark', opts);
      else await shot('claude-time-line-prefix-02-heading-light', opts);
    }

    // TP2. Narrow enough that only the heading's first word fits after the time line: its second line from the edge.
    await setting('workbench.colorTheme', THEMES[0][0]);
    const wide = await settled('dark', 'h1');
    const px = wide.stampEnd !== null && wide.word ? Math.ceil(wide.stampEnd - wide.mdLeft + wide.size * 0.7 + wide.word + 4) : 0;
    check(px > 0 && await c.f.evaluate(widthOfLast, px), 'the last reply is made narrow enough for the heading\'s first word only after the time line', { px, wide });
    const narrow = await settled('dark', 'h1', (v) => v.width === `${px}px` && v.lines.length >= 2);
    check(narrow.lines.length >= 2 && narrow.lines[0].left > narrow.stampEnd && narrow.glyph.top < narrow.stampBottom,
      `${THEMES[0][0]}, a narrow reply: the heading's first line is beside the time line`, narrow);
    check(narrow.lines.length >= 2 && near(narrow.lines[1].left, narrow.mdLeft),
      `${THEMES[0][0]}, a narrow reply: the heading's second line starts at the column's edge, under the time line, as Claude Code Plus wraps a heading that starts with its stamp`,
      { lines: narrow.lines, mdLeft: narrow.mdLeft, stampEnd: narrow.stampEnd });
    await shot('claude-time-line-prefix-03-narrow-heading-dark', { features: ['claude-time-line-prefix'], part: common.EDITOR,
      expect: `A Claude Code conversation in ${THEMES[0][0]} whose last reply is narrow: its small faded time and figures first, the heading's first word "Spending" after them on that line, and the rest of the heading on the lines under it, starting at the reply's left edge, under the time. Not: the heading's later lines indented to start where the time line ends, a word broken in its middle, or a heading line over the time line.` });
    await c.f.evaluate(widthOfLast, 0);

    // TP3. A reply that starts with a paragraph.
    await c.send('[turn:claude-time-line-prefix] para');
    const para = await c.ended(PREFIX.para);
    check(!!para, `the second turn ends with "${PREFIX.para}"`, para || await c.state().catch(() => null));
    const p = await settled('dark', 'p');
    check(p.tag === 'p', `${THEMES[0][0]}: the last reply starts with its paragraph`, p);
    prefixed(`${THEMES[0][0]}, a reply that starts with a paragraph`, p);
    common.drewCleanly(check, await c.state().catch(() => null), 'the replies and their time lines');
  } finally {
    await c.f.evaluate(widthOfLast, 0).catch(() => {});
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readPrefix };
