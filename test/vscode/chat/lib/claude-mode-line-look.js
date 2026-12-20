// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The auto mode line at the top of a Claude Code page's message box, as Claude Code's panel draws it in its new look,
 * measured in the window (getComputedStyle and the parts' boxes), for test/vscode/chat/run.js on the stand-in claude
 * program with the profile whose model runs auto mode (lib/t2-cards.js, stand-in-profiles/t2-cards-auto.js), the focus
 * in the message box. Each colour is compared with what the panel's formula gives for the theme's colours, worked out
 * in the page (lib/claude-styleset.js inks()), within one per channel. Lengths are checked for a clean layout rather
 * than for the panel's pixels: nothing cut or over something else, parts that line up lined up, like room alike, sizes
 * in a wide range of the words' size; within half a pixel.
 *
 * In a page as wide as the tab, Learn more sits on the words' one line after them, before ×. Then, the page 393px wide,
 * in Dark Modern, Light Modern and Default High Contrast:
 *   the line       its words after the sign, under the line's top, no larger than the chat's words, on evenly spaced
 *                  lines, the title in the strong ink at a medium weight; the message box's words right under it
 *   the sign       square, inside the line before the words and level with their first line, in the panel's blue:
 *                  its banner tint #4a63af, at a lightness of .72 in a dark theme
 *   Learn more     a button at the right end of the words' last line when that line has room for it after the words,
 *                  else of a line of its own under them, inside the box's right edge, its top margin under that line's
 *                  top, the line ending as far under the words, or under Learn more on its own line, as the words are
 *                  under its top: a hairline edge,
 *                  a medium weight in the strong ink, the control fill (the raised surface in a light theme, none in a
 *                  high contrast one). Which of the two depends on how wide the computer's font sets the words: the
 *                  panel floats Learn more the same way, so that the same words put it on their last line on one
 *                  computer and on a line of its own on another
 *   the ×          inside the box's right edge, level with the words' first line, in the quiet ink
 *   the edges      a box of its own docked on top of the message box, outside it, as the panel docks its notice: its
 *                  top and sides the box's edge (the colour the box's edge takes while the focus is in the box, the
 *                  contrast border in a high contrast theme), no edge at its bottom, its top corners round alike; under it
 *                  the box's top edge the hairline (the contrast border) and its top corners square
 *   the ring       in a high contrast theme, with the focus in the box, the box's own ring of the focus colour inside
 *                  its outer edge, as the panel rings its box and not its notice line, so that the edge between them is
 *                  the focus colour. No ring in a dark or a light theme
 * Positions are from the outer edge of the line and the box together: the line's top, the box's sides and foot.
 * Learn more then puts the description in the line, the Permission modes link on a line of its own under it, at the
 * words' left edge, underlined in the quiet ink, and Show less after it on that line, inside the box's edge.
 *
 * The line's closed state that an earlier step leaves on this computer is cleared first, both the pages' storage of it
 * and the extension's file (lib/claude-mode-line-closed.js), and put back after the step, as are the theme, the layout
 * and the channel setting. If an earlier step left a mode other than Auto as the last used, a first page changes it to
 * Auto, and that mode is picked again at the end.
 */
const C = require('./t2-cards');
const LC = require('./claude-mode-line-closed');
const { inks, EXPECT } = require('./claude-styleset');
const { learnPlace, learnTop } = require('./claude-mode-line-place');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
const { clearKept, clearPage } = require('./claude-mode-line-cleared');
const { pointerAway } = require('./pointer-away');
const { widthTo } = require('./editor-room');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
/* The panel's info sign: its banner tint, at a lightness of .72 in a dark theme (a high contrast one too). */
const MARK = Object.freeze({ dark: [132, 161, 242, 1], light: [74, 99, 175, 1], hc: [132, 161, 242, 1] });
/* The panel's formulas for the colours the line uses, from the theme's colours (with lib/claude-styleset.js EXPECT). */
const FORMULAS = Object.freeze({
  /* The box's edge while the focus is in it on a Claude Code page: the icon's orange, its deeper orange in a light
     theme. */
  dark: { ...EXPECT.dark, fillControl: 'color-mix(in srgb, $P 10%, transparent)', focus: palette.page('Claude Code', 'dark').mark },
  light: { ...EXPECT.light, fillControl: EXPECT.light.raised, focus: palette.page('Claude Code', 'light').mark },
  hc: { P: 'var(--vscode-foreground)', strong: '$P', read: '$P', quiet: 'var(--vscode-descriptionForeground)', hairline: 'var(--vscode-contrastBorder)',
    focus: 'var(--vscode-focusBorder)', fillControl: 'transparent' },
});

/* In the page: the message box and the parts of the auto mode line, or null while there is no line. `settled` says no
   transition runs in the box, such as its edge's colour after a change of theme or of the focus. */
function readLine() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.getElementById('composer');
  const line = document.querySelector('.cl-mode-line');
  if (!box || !line || !line.getClientRects().length) return null;
  const part = (e) => {
    if (!e || !e.getClientRects().length) return null;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, size: parseFloat(c.fontSize), weight: c.fontWeight, line: parseFloat(c.lineHeight) || 0,
      color: rgba(c.color), bg: rgba(c.backgroundColor), float: c.float, deco: c.textDecorationLine,
      margins: [c.marginTop, c.marginRight, c.marginBottom, c.marginLeft].map(parseFloat),
      edges: { top: rgba(c.borderTopColor), right: rgba(c.borderRightColor), bottom: rgba(c.borderBottomColor), left: rgba(c.borderLeftColor) },
      widths: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth].map(parseFloat) };
  };
  const q = (s) => line.querySelector(s);
  const clause = q('.cl-mode-line-clause');
  const rects = clause ? [...clause.getClientRects()].filter((r) => r.width > 0.5) : [];
  /* How many lines the words take: the distinct tops of the title's and the rest's boxes. */
  const tops = new Set([q('.cl-mode-line-head'), clause].filter(Boolean).flatMap((e) => [...e.getClientRects()]).filter((r) => r.width > 0.5).map((r) => Math.round(r.top)));
  /* The space the words end with (their ::after), which comes before Learn more on their last line: one space in the
     words' font, widened by the word spacing it is given, measured on a span of the same kind put beside them for the
     moment, where it takes the same font. */
  const words = q('.cl-mode-line-words');
  let space = 0;
  if (words) {
    const after = getComputedStyle(words, '::after');
    const s = document.createElement('span');
    s.style.cssText = `white-space: ${after.whiteSpace}; word-spacing: ${after.wordSpacing};`;
    s.textContent = ' ';
    words.after(s);
    space = s.getBoundingClientRect().width;
    s.remove();
  }
  /* The line and the box together: the line's top, the box's sides, foot and edges. */
  const both = { ...part(box), y: part(line).y };
  const bs = getComputedStyle(box);
  return { width: innerWidth, chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-light'),
    focused: box.matches(':focus-within'), settled: box.getAnimations({ subtree: true }).every((a) => a.playState !== 'running'), box: both, line: part(line),
    docked: line.parentElement === box.parentElement && line.nextElementSibling === box, boxTop: part(box).y, boxTopWidth: parseFloat(bs.borderTopWidth),
    boxCorners: [bs.borderTopLeftRadius, bs.borderTopRightRadius], lineCorners: [getComputedStyle(line).borderTopLeftRadius, getComputedStyle(line).borderTopRightRadius], text: part(q('.cl-mode-line-text')), lines: tops.size, sign: part(q('.codicon-info')), head: part(q('.cl-mode-line-head')),
    title: (q('.cl-mode-line-head') || {}).textContent || '',
    clause: part(clause), clauseBottom: rects.length ? rects[rects.length - 1].bottom : 0, clauseRight: rects.length ? rects[rects.length - 1].right : 0, space,
    learn: part(q('.cl-mode-line-more')), learnText: (q('.cl-mode-line-more') || {}).textContent || '',
    close: part(q('.cl-mode-line-close')), link: part(q('.cl-mode-line-link')), input: part(box.querySelector('.input-wrap')),
    boxOutline: getComputedStyle(box).outlineStyle, boxTopEdge: rgba(bs.borderTopColor),
    ring: (() => {
      const a = getComputedStyle(box, '::after');
      if (a.content === 'none' || a.position !== 'absolute') return null;
      return { top: parseFloat(a.top), left: parseFloat(a.left), right: parseFloat(a.right), bottom: parseFloat(a.bottom), style: a.outlineStyle, width: a.outlineWidth,
        offset: a.outlineOffset, color: rgba(a.outlineColor), edge: parseFloat(getComputedStyle(box).borderTopWidth) };
    })() };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Two opaque colours mixed in sRGB, `p` of the first. */
const mix = (a, b, p) => [0, 1, 2].map((i) => Math.round(a[i] * p + b[i] * (1 - p))).concat(1);
const round = (n) => Math.round(n * 10) / 10;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  /* A closed line stays closed on this computer, and an earlier step closes it (lib/t2-cards-mode.js): the extension
     names it closed with every auto mode message from its file, whatever the pages' storage holds, so the file is
     emptied before the first page opens and put back once the step is done. */
  const putFile = await LC.keepFile(t.call, { clear: true });
  try {
    await look(t);
  } finally {
    await putFile().catch(() => {});
  }
}

async function look(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  /* A closed line stays closed on this computer: so a line an earlier step closed is cleared in the extension's record
     and on a first page, the line is looked at on a second page, and the record is put back afterwards. */
  const putBack = await clearKept(call);
  const first = await C.open(t, { channel: 'Stand-in mode look', profile: 't2-cards-auto' });
  if (!first) { await putBack(); return; }
  await clearPage(first.f);
  /* The pages' own storage of a closed line too, put back at the end (lib/claude-mode-line-closed.js). */
  const putPage = await LC.keepPage(first.f, { clear: true });
  /* A new conversation starts in the mode used last in this window (chat/src/host/claude-settings.js), which an earlier
     step may leave other than Auto (narrow-sidebar picks Manual), and the line shows in auto mode alone: the first page
     then picks Auto, as the user would, once the program has said its mode (till then the page's value is ''), and the
     mode it started in is picked again at the end, so that the mode used last is as it was. The first page showing its
     own line tells the test that the extension has taken the pick, before the second page asks for its mode. */
  const modeOf = (g) => g.evaluate(() => { const s = document.getElementById('mode'); return s ? s.value : ''; });
  const modeWas = await until(async () => (await modeOf(first.f)) || null, 30000, 200) || '';
  if (modeWas && modeWas !== 'auto') {
    await first.f.selectOption('#mode', 'auto');
    const picked = await until(async () => (await first.f.evaluate(LC.autoShown)) || null, 15000, 200);
    if (!check(!!picked, `Auto picked on a first page, the mode used last being ${modeWas}, its line shows, for the conversation looked at to start in it`, await modeOf(first.f))) {
      await first.close();
      await putBack();
      return;
    }
  }
  await first.close();
  const conv = await C.open(t, { channel: 'Stand-in mode look', profile: 't2-cards-auto' });
  if (!conv) { await putBack(); return; }
  let f = conv.f;
  let changedTheme = false;
  const lineNow = () => f.evaluate(readLine);
  const focus = async () => { await f.focus('#input'); await pointerAway(page, f, until); };
  try {
    const shown = await until(async () => { const x = await lineNow(); return x && x.learn && x.box ? x : null; }, 30000, 300);
    if (!check(!!shown, 'a new conversation in auto mode as the default shows the auto mode line at the top of its message box', await lineNow())) return;
    /* The panel picks the line's title by whether the program fell back to auto mode by itself. When Auto was picked
       on the first page it is the mode used last, the second page's program is started in it by name, and the title
       is "Auto mode is on". When the mode used last was already Auto, or there was none, either title can show. The
       screenshots expect the title that was drawn. */
    const title = shown.title;
    const picked = !!modeWas && modeWas !== 'auto';
    check(picked ? title === 'Auto mode is on' : ['Auto mode is now the default', 'Auto mode is on'].includes(title),
      picked ? 'Auto was picked on the first page and is therefore the mode used last; the line\'s title is "Auto mode is on"' : 'the line\'s title is one of the panel\'s two titles',
      { title, modeWas });

    // ML1. A page as wide as the tab: Learn more at the right end of the words' one line.
    await focus();
    const wide = await until(async () => { const x = await lineNow(); return x && x.focused && x.settled ? x : null; }, 5000, 200) || await lineNow();
    /* On the words' one line: its top between the line's top and middle, after the words and before × with no overlap. */
    const onLine = (x, top) => x.learn.y >= top - tol(0.5) && x.learn.y <= top + x.head.line / 2;
    check(!!wide && wide.lines === 1 && wide.learn.float === 'inline-end' && onLine(wide, wide.text.y) && wide.learn.x - wide.learn.margins[3] >= wide.clauseRight - tol(0.5)
      && !!wide.close && wide.learn.right <= wide.close.x + tol(0.5) && wide.learn.h >= wide.head.size * 1.4 && wide.learn.h <= wide.head.size * 2.4,
      'in a page as wide as the tab, Learn more is on the words\' one line after them, before × and clear of it',
      wide && { width: wide.width, lines: wide.lines, learn: { x: round(wide.learn.x - wide.box.x), y: round(wide.learn.y - wide.box.y), h: wide.learn.h }, wordsRight: round(wide.clauseRight - wide.box.x), close: wide.close && round(wide.close.x - wide.box.x), float: wide.learn.float });
    await shot('mode-line-look-01-wide-dark', { features: ['claude-mode-line-look'], part: C.EDITOR,
      expect: `An empty Claude Code chat tab in a dark theme. Docked right on top of its message box, one line in a box of its own that reads as part of the message box: a small blue info sign, "${title}" a little brighter than the rest, a small grey dot, "Runs what it judges lower-risk, blocks the rest, rarely asks", then at the right end of the line a small bordered button "Learn more" on a faint fill and a grey close cross after it. A hairline separates the line from "Ask Claude" under it. Not: the button straight after the words, or a grey info sign.` });

    // ML2. The page WIDTH wide, in each theme.
    /* Laid out once the layout under the page is done (lib/editor-room.js), the page found again where VS Code built
       it again meanwhile. */
    const live = async () => (f && !f.isDetached() ? f : (f = (await frameWith(page, '#input', 15000, conv.id)) || f));
    await widthTo(t, live, WIDTH, { most: 0.8 });
    await live();
    const pictures = {
      dark: () => shot('mode-line-look-02-narrow-dark', { features: ['claude-mode-line-look'], part: C.EDITOR,
        expect: `The chat about 393px wide beside an empty editor group, in a dark theme. The message box's top line: a blue info sign, "${title} · Runs what it" on the first line with a grey close cross at its right end, "judges lower-risk, blocks the rest, rarely asks" on the second, and a small bordered button "Learn more" at the right end of that second line when the words leave room for it, else on a third line of its own. The edge is Claude's orange around the line and the box together, a hairline between them. Not: Learn more at the left of its line, straight after "asks", or on a third line while the second has room for it.` }),
      light: () => shot('mode-line-look-03-narrow-light', { features: ['claude-mode-line-look'], part: C.EDITOR,
        expect: 'The same in a light theme: the info sign a darker blue, the words dark grey with the title darker, "Learn more" a white button with a thin grey edge at the right, where it is in the dark picture. Not: a grey info sign, or the button at the left.' }),
      hc: () => shot('mode-line-look-04-narrow-hc', { features: ['claude-mode-line-look'], part: C.EDITOR,
        expect: 'The same in the dark high contrast theme, on black: the line is a box of its own, its top and sides a thin light blue contrast border with round top corners; under it the message box ringed in a thicker orange (the focus is in it), the orange line under the auto mode line, as thick as the ring, being the message box\'s top edge, and the orange ring stopping there, square, where the blue sides of the line begin. "Learn more" has a light blue edge on black. Not: the orange ring going on up round the auto mode line, or one orange edge around the line and the box together.' }),
    };
    for (const [name, id] of THEMES) {
      changedTheme = true;
      await theme(id);
      const kind = name === 'hc' ? (x) => x.hc : name === 'light' ? (x) => x.light && !x.hc : (x) => !x.light && !x.hc;
      await focus();
      const v = await until(async () => { const x = await lineNow(); return x && x.focused && x.settled && kind(x) && Math.abs(x.width - WIDTH) <= 2 ? x : null; }, 20000, 300) || await lineNow();
      if (!check(!!v && kind(v) && v.settled, `${name}: the theme is in the page with the auto mode line, the focus in the message box`, v && { width: v.width, hc: v.hc, light: v.light, focused: v.focused, settled: v.settled })) continue;
      check(near(v.width, WIDTH, 2), `${name}: the chat's page is about ${WIDTH} pixels wide`, v.width);
      const want = await f.evaluate(inks, FORMULAS[name]);
      const o = v.box;
      const at = (p) => p && { x: round(p.x - o.x), y: round(p.y - o.y), fromRight: round(o.right - p.right), w: round(p.w), h: round(p.h) };
      /* The words no larger than the chat's and not much smaller, on lines 1.2 to 1.8 times their size, under the line's
         top and after the sign. */
      const lh = v.head.line;
      check(v.head.size <= v.chat && v.head.size >= v.chat * 0.75 && lh >= v.head.size * 1.2 && lh <= v.head.size * 1.8 && v.text.y > o.y + 0.5 && v.head.x >= v.sign.right - tol(0.5)
        && v.head.weight === '500' && same(v.head.color, want.strong) && same(v.clause.color, want.read),
        `${name}: the words after the sign and under the line's top, no larger than the chat's, on evenly spaced lines, the title at a medium weight in the strong ink and the rest in the read ink`,
        { head: at(v.head), text: at(v.text), size: v.head.size, chat: v.chat, line: lh, weight: v.head.weight, title: v.head.color, rest: v.clause.color, want: [want.strong, want.read] });
      /* Square, the words' size to 1.6 times it, inside the line, its middle within 2px of the first line's. */
      const firstMid = v.text.y + lh / 2;
      check(near(v.sign.w, v.sign.h) && v.sign.w >= v.head.size && v.sign.w <= v.head.size * 1.6 && v.sign.x > o.x && Math.abs(v.sign.y + v.sign.h / 2 - firstMid) <= tol(2) && same(v.sign.color, MARK[name]),
        `${name}: the info sign square, inside the line before the words and level with their first line, in the panel's blue ${MARK[name].slice(0, 3)}`, { sign: at(v.sign), firstMid: round(firstMid - o.y), color: v.sign.color });
      /* Learn more at the right end of the words' last line when that line has room for it, else of a line of its own
         under them: a font that sets the words narrower leaves the room (learnPlace()). */
      const fit = learnPlace(v);
      const tops = fit.place === 'either' ? [learnTop(v, 'last', lh), learnTop(v, 'own', lh)] : [learnTop(v, fit.place, lh)];
      const clear = fit.place === 'own' ? v.learn.y >= v.clauseBottom - 0.5 : fit.place === 'last' ? v.learn.x - v.learn.margins[3] >= v.clauseRight - 0.5 : true;
      /* Inside the box's right edge, within twice the words' size of it; 1.4 to 2.4 times their size high. */
      const inRight = o.right - v.learn.right;
      check(v.learn.float === 'inline-end' && v.learn.h >= v.head.size * 1.4 && v.learn.h <= v.head.size * 2.4 && inRight >= 0 && inRight <= 2 * v.head.size && v.lines >= 2 && tops.some((y) => near(v.learn.y - o.y, y)) && clear,
        `${name}: Learn more at the right end of the words' last line when that line has room for it, else of a line of its own under them: inside the box's right edge, its top margin under that line's top`,
        { learn: at(v.learn), float: v.learn.float, lines: v.lines, ...fit, wordsEnd: round(v.clauseBottom - o.y), wordsRight: round(o.right - v.clauseRight), tops: tops.map(round) });
      check(v.learn.weight === '500' && same(v.learn.color, want.strong) && same(v.learn.edges.top, want.hairline) && same(v.learn.bg, want.fillControl),
        `${name}: Learn more at a medium weight in the strong ink, its edge the hairline and its fill the control's`,
        { weight: v.learn.weight, color: v.learn.color, edge: v.learn.edges.top, bg: v.learn.bg, want: [want.strong, want.hairline, want.fillControl] });
      /* × inside the box's right edge, over no part of Learn more, 1.2 to 2.4 times the words' size, its middle within
         2px of the first line's. */
      const overLearn = Math.min(v.close.right, v.learn.right) - Math.max(v.close.x, v.learn.x) > 0.5 && Math.min(v.close.bottom, v.learn.bottom) - Math.max(v.close.y, v.learn.y) > 0.5;
      check(v.close.right <= o.right + tol(0.5) && !overLearn && v.close.w >= v.head.size * 1.2 && v.close.w <= v.head.size * 2.4
        && v.close.h >= v.head.size * 1.2 && v.close.h <= v.head.size * 2.4 && Math.abs(v.close.y + v.close.h / 2 - firstMid) <= tol(2) && same(v.close.color, want.quiet),
        `${name}: the × inside the box's right edge, level with the words' first line, in the quiet ink`, { close: at(v.close), firstMid: round(firstMid - o.y), color: v.close.color, want: want.quiet });
      /* The words' lines, or Learn more's own line as far as its margin box reaches (its bottom margin pulls it up into
         the line it is on); under them as much room before the line's edge as over them under its top edge, within a
         pixel. */
      const wordsHeight = Math.max(lh * v.lines, v.learn.bottom + v.learn.margins[2] - v.text.y);
      const over = v.text.y - v.line.y - v.line.widths[0], under = v.line.bottom - v.line.widths[2] - v.text.bottom;
      check(near(v.text.h, wordsHeight) && Math.abs(under - over) <= tol(1) && near(v.input.y, v.line.bottom + v.boxTopWidth),
        `${name}: the line ends as far under its words, or under Learn more on a line of its own, as they are under its top, and the message box's words start right under it`,
        { text: at(v.text), lines: v.lines, place: fit.place, wordsHeight: round(wordsHeight), over: round(over), under: round(under), input: at(v.input), lineBottom: round(v.line.bottom - o.y) });
      /* The line docked right on the box's top, outside it: its top and sides the box's edge, round top corners, no edge
         at its bottom; the box's top edge under it the hairline, its top corners square. */
      const lineEdge = name === 'hc' ? want.hairline : want.focus;
      check(v.docked && near(v.line.x, o.x) && near(v.line.y, o.y) && near(v.line.right, o.right) && near(v.line.bottom, v.boxTop)
        && [0, 1, 3].every((i) => SP.isEdge(v.line.widths[i], 1, PX)) && v.line.widths[2] === 0 && ['top', 'left', 'right'].every((k) => same(v.line.edges[k], lineEdge))
        && parseFloat(v.lineCorners[0]) > 0 && v.lineCorners[0] === v.lineCorners[1] && v.boxCorners.every((r) => r === '0px') && same(v.boxTopEdge, want.hairline),
        `${name}: the line is a box of its own right on the message box's top, outside it: its top and sides ${name === 'hc' ? 'the contrast border' : "the box's edge in the focus colour"}, round top corners, no edge at its bottom; the box's top edge under it the hairline, its top corners square`,
        { line: at(v.line), docked: v.docked, widths: v.line.widths, edges: v.line.edges, boxTop: round(v.boxTop - o.y), boxTopEdge: v.boxTopEdge, corners: [v.lineCorners, v.boxCorners], want: [lineEdge, want.hairline] });
      if (name === 'hc') {
        check(v.boxOutline === 'solid' && !v.ring && same(o.edges.bottom, want.focus),
          "high contrast: with the focus in the box, the box itself is ringed in the focus colour and the line has no ring", { boxOutline: v.boxOutline, ring: v.ring, boxEdge: o.edges.bottom, want: want.focus });
      } else {
        check(v.boxOutline === 'none' && !v.ring, `${name}: no ring round the box or under the line`, { boxOutline: v.boxOutline, ring: v.ring });
      }
      await pictures[name]();
    }

    // ML3. Learn more: the description, the link on a line of its own under it and Show less at that line's right end.
    await theme('Default Dark Modern');
    await until(async () => { const x = await lineNow(); return x && !x.light && !x.hc ? x : null; }, 20000, 300);
    await C.tap(f, '.cl-mode-line .cl-mode-line-more');
    await focus();
    const more = await until(async () => { const x = await lineNow(); return x && x.link && x.learnText === 'Show less' && x.focused && x.settled ? x : null; }, 5000, 200) || await lineNow();
    const dark = await f.evaluate(inks, FORMULAS.dark);
    const o = more && more.box;
    check(!!more && !!more.link && near(more.link.x, more.head.x) && more.link.y >= more.clauseBottom - tol(0.5) && more.link.deco === 'underline' && same(more.link.color, mix(dark.quiet, dark.read, 0.65)),
      'Learn more puts the Permission modes link on a line of its own under the description, at the words\' left edge, underlined in the quiet ink',
      more && more.link && { x: round(more.link.x - o.x), words: round(more.head.x - o.x), y: round(more.link.y - o.y), wordsEnd: round(more.clauseBottom - o.y), deco: more.link.deco, color: more.link.color, want: mix(dark.quiet, dark.read, 0.65) });
    /* After the link and clear of it, inside the box's right edge, its top within the link's line. */
    check(!!more && !!more.link && more.learn.x >= more.link.right - tol(0.5) && more.learn.right <= o.right + tol(0.5) && more.learn.y >= more.link.y - more.head.line / 2 && more.learn.y <= more.link.y + more.head.line / 2,
      'and Show less after it on that line, inside the box\'s right edge', more && more.link && { fromRight: round(o.right - more.learn.right), dy: round(more.learn.y - more.link.y), linkRight: round(more.link.right - o.x), x: round(more.learn.x - o.x) });
    await shot('mode-line-look-05-more-dark', { features: ['claude-mode-line-look'], part: C.EDITOR,
      expect: `The line now reads "${title} · Auto mode lets Claude handle permission prompts automatically. Claude checks each tool call …" over several lines; under the last one, at the left, an underlined grey "Permission modes" link, and at the right end of the same line a bordered button "Show less". Not: the link blue, or the link straight after Show less.` });
    await C.tap(f, '.cl-mode-line .cl-mode-line-more');
  } finally {
    if (changedTheme) await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await putPage(f).catch(() => {});
    if (modeWas && modeWas !== 'auto') {
      await f.selectOption('#mode', modeWas).catch(() => {});
      await until(async () => ((await modeOf(f).catch(() => '')) === modeWas) || null, 10000, 200);
    }
    await conv.close();
    await putBack();
  }
}

module.exports = { run, readLine };
