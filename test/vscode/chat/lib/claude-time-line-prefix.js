// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What comes first on a Claude Code reply's first line, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-time-line-prefix.js; chat/media/chat.css and
 * claude-time-line.css): the reply's words, its time line under them on the line of its Copy and Bookmark (chat.js
 * puts the line after the words), in Dark 2026 and Light 2026:
 *   a reply that starts with a heading
 *                        the heading's first letter at the column's edge, with nothing before it on its line; the time
 *                        line under the reply's words, not beside them, in the reading ink (--at-ink-read, which
 *                        claude-time-line.css gives the time) and not the heading's brighter ink; with the row so
 *                        narrow that the heading wraps, each of its lines starts at the column's edge, and the time
 *                        line stays under the words and inside the row
 *   a reply that starts with a paragraph
 *                        its first letter at the column's edge, the time line under its words
 * Lengths are allowed half a pixel. The theme and the row's width are put back as they were.
 */
const common = require('./t3-replies-common');
const { PREFIX } = require('../helper/stand-in-turns/claude-time-line-prefix');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme and, for the last reply: its first block's tag, the time line's words, its box's top and foot and
   the right edge of the line it is on, the reply's right edge, the first block's first letter and first word's width,
   the lines of the first block (each one's top, left and right), the box of the reply's words, and the colours of the
   time, of the first block and of the reading ink. */
function readPrefix() {
  const cls = document.body.classList;
  const theme = cls.contains('vscode-light') ? 'light' : 'dark';
  const row = [...document.querySelectorAll('#log .msg.reply.tl')].filter((r) => r.getClientRects().length).pop();
  const meta = row && row.querySelector(':scope > .meta');
  const stamp = meta && meta.querySelector(':scope > .stamp');
  const md = row && row.querySelector(':scope > .md');
  const first = md && md.firstElementChild;
  if (!stamp || !first) return { theme, row: row ? row.className : null };
  const rectsOf = (node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0); };
  const sb = stamp.getBoundingClientRect();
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
  const mb = md.getBoundingClientRect();
  const time = stamp.querySelector('.time');
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-read)';
  row.append(probe);
  const read = getComputedStyle(probe).color;
  probe.remove();
  return { theme, tag: first.tagName.toLowerCase(), words: stamp.innerText.trim(),
    stampTop: sb.top, stampBottom: sb.bottom, metaRight: meta.getBoundingClientRect().right, rowRight: row.getBoundingClientRect().right,
    glyph, word, lines, md: { left: mb.left, top: mb.top, bottom: mb.bottom },
    timeColor: time ? getComputedStyle(time).color : '', blockColor: getComputedStyle(first).color, read, width: row.style.width };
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
  /* The words start the reply at the column's edge, nothing before them on their first line; the time line is under
     them. */
  const wordsFirst = (what, got) => {
    check(!!got.glyph && !!got.md && near(got.glyph.left, got.md.left) && got.lines.length > 0 && near(got.lines[0].left, got.md.left),
      `${what}: the first word starts the reply's first line, at the column's edge`, { glyph: got.glyph, md: got.md, lines: got.lines, words: got.words });
    check(!!got.glyph && !!got.md && got.stampTop >= got.md.bottom - NEAR && got.stampTop >= got.glyph.bottom,
      `${what}: the time line is under the reply's words, not beside them`, { glyph: got.glyph, md: got.md, stampTop: got.stampTop, stampBottom: got.stampBottom, words: got.words });
  };
  try {
    await c.send('[turn:claude-time-line-prefix] heading');
    const ended = await c.ended(PREFIX.headingLast);
    check(!!ended, `the turn ends with "${PREFIX.headingLast}"`, ended || await c.state().catch(() => null));

    // TP1. A reply that starts with a heading: the heading first, at the edge; the time line under the words, in the
    // reading ink.
    for (const [name, tag] of THEMES) {
      await setting('workbench.colorTheme', name);
      const got = await settled(tag, 'h1');
      check(got.theme === tag && got.tag === 'h1', `${name}: the last reply starts with its heading`, got);
      wordsFirst(`${name}, a reply that starts with a heading`, got);
      check(!!got.timeColor && got.timeColor === got.read && got.timeColor !== got.blockColor,
        `${name}: the time line under a reply that starts with a heading is in the reading ink, not the heading's`,
        { time: got.timeColor, read: got.read, heading: got.blockColor });
      await c.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
      const opts = { features: ['claude-time-line-prefix'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. The last reply starts with the heading "Spending report for the quarter" at the reply's left edge, nothing before it on that line; under it "${PREFIX.headingLast}", and under that one small faded line with the copy and bookmark icons and the time and figures, in the dimmer ink of that paragraph rather than the heading's brighter ink. Not: the time or figures before the heading or beside it, the heading pushed to the right, or the time line over the words.` };
      if (tag === 'dark') await shot('claude-time-line-prefix-01-heading-dark', opts);
      else await shot('claude-time-line-prefix-02-heading-light', opts);
    }

    // TP2. Narrow enough that the heading wraps: each of its lines from the edge, the time line still under the words
    // and inside the row.
    await setting('workbench.colorTheme', THEMES[0][0]);
    const wide = await settled('dark', 'h1');
    const px = wide.word && wide.lines.length ? Math.max(Math.ceil(wide.word) + 4, Math.ceil((wide.lines[0].right - wide.md.left) * 0.6)) : 0;
    check(px > 0 && await c.f.evaluate(widthOfLast, px), 'the last reply is made narrow enough for its heading to wrap', { px, wide });
    const narrow = await settled('dark', 'h1', (v) => v.width === `${px}px` && v.lines.length >= 2);
    check(narrow.lines.length >= 2 && narrow.lines.every((l) => near(l.left, narrow.md.left)),
      `${THEMES[0][0]}, a narrow reply: each line of its heading starts at the column's edge`, { lines: narrow.lines, md: narrow.md });
    wordsFirst(`${THEMES[0][0]}, a narrow reply`, narrow);
    check(narrow.metaRight <= narrow.rowRight + NEAR, `${THEMES[0][0]}, a narrow reply: its time line stays inside the reply`,
      { metaRight: narrow.metaRight, rowRight: narrow.rowRight, words: narrow.words });
    await shot('claude-time-line-prefix-03-narrow-heading-dark', { features: ['claude-time-line-prefix'], part: common.EDITOR,
      expect: `A Claude Code conversation in ${THEMES[0][0]} whose last reply is narrow: its heading "Spending report for the quarter" wraps onto two lines or more, each starting at the reply's left edge, then "${PREFIX.headingLast}", and under the words one small faded line with the copy and bookmark icons and the time, cut short with "…" if it does not fit. Not: a heading line indented, a word broken in its middle, the time line beside or over the heading, or running past the reply's right edge.` });
    await c.f.evaluate(widthOfLast, 0);

    // TP3. A reply that starts with a paragraph.
    await c.send('[turn:claude-time-line-prefix] para');
    const para = await c.ended(PREFIX.para);
    check(!!para, `the second turn ends with "${PREFIX.para}"`, para || await c.state().catch(() => null));
    const p = await settled('dark', 'p');
    check(p.tag === 'p', `${THEMES[0][0]}: the last reply starts with its paragraph`, p);
    wordsFirst(`${THEMES[0][0]}, a reply that starts with a paragraph`, p);
    common.drewCleanly(check, await c.state().catch(() => null), 'the replies and their time lines');
  } finally {
    await c.f.evaluate(widthOfLast, 0).catch(() => {});
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readPrefix };
