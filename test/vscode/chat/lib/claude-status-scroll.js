// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Status dialog scrolling inside as the Claude Code panel's new look draws it, measured in the window
 * (getComputedStyle, the parts' boxes and the pixels of the part that scrolls) for test/vscode/chat/run.js, on the
 * stand-in claude program of a channel whose profile (helper/stand-in-profiles/claude-status-scroll.js) gives more facts
 * than the dialog shows at once, in Dark Modern, Light Modern and Default High Contrast. Colours are compared with the
 * colours the theme's own variables give, worked out in the page apart from the page's CSS, a channel off by one at
 * most; lengths that should match within half a pixel. Lengths are not the panel's own: what is checked is that
 * nothing is rough (scrollRough).
 *
 *   the box        the same room on each side, not scrolling; × inside its border, in its room at the right
 *   what scrolls   inside the box's border, its scroll bar's lane kept, its words starting where the title's do and
 *                  ending clear of that lane; some room under its last line; on the raised surface
 *   the fades      at its foot, taking no room, from half a line to two and a half lines high, clear at first and then
 *                  the raised surface, over the lines still under it; at its top from the raised surface to clear,
 *                  shown once it is scrolled and not before; in high contrast none at the foot and a thin hairline at
 *                  the top once it is scrolled
 *
 * Before that, while the program's answer to get_status is held (CLAUDE_STAND_IN_HOLD), the dialog says Loading
 * status… after the turning ring the panel's new look draws before a dialog's loading words: open at its top, turning,
 * in Claude's orange in a dark theme and the deeper clay in a light one. Opened loading, the dialog is not settled yet
 * (data-settled) and is seen 0.2s after it opens (cl-opening); once the facts are drawn it is settled at its height.
 *
 * The theme and the channel setting are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const PROFILE = require('../helper/stand-in-profiles/claude-status-scroll');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');

const EDITOR = '#workbench\\.parts\\.editor';
const BOX = '.cl-cover > .cl-dialog-box.cl-status-box';
const CONTENT = `${BOX} > .cl-dialog-content`;
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark', { P: EXPECT.dark.P, raised: EXPECT.dark.raised, hairline: 'color-mix(in srgb, $P 11%, transparent)' }],
  ['light', 'Default Light Modern', 'vscode-light', { P: EXPECT.light.P, raised: EXPECT.light.raised, hairline: 'color-mix(in srgb, $P 11%, transparent)' }],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast', { P: 'var(--vscode-foreground)', raised: 'var(--vscode-editor-background)', hairline: 'var(--vscode-contrastBorder)' }],
]);
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* In the page: the Status dialog's box, what scrolls in it, its pseudo-elements and its words, or null while it is not
   open with its facts. */
function readStatus(sel) {
  const box = document.querySelector(sel.box);
  const content = document.querySelector(sel.content);
  if (!box || !content || !box.getClientRects().length || content.querySelectorAll('dd').length < 2) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  /* The colours of a gradient, in order, and where the first stop after the first colour is. */
  const stops = (img) => (img.match(/(?:rgba?|oklab|oklch|lab|lch|color|hsla?)\([^()]*\)/g) || []).map(rgba);
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const b = getComputedStyle(box), c = getComputedStyle(content), a = getComputedStyle(content, '::after'), p = getComputedStyle(content, '::before');
  const four = (cs, k) => ['Top', 'Right', 'Bottom', 'Left'].map((s) => parseFloat(cs[`${k}${s}`]));
  const words = [...content.querySelectorAll('dd')].filter((e) => e.getClientRects().length);
  const close = box.querySelector('.cl-dialog-head > .cl-icon-btn:last-child');
  const head = box.querySelector('.cl-dialog-head');
  return {
    em: parseFloat(b.fontSize),
    box: { ...rect(box), pad: four(b, 'padding'), edge: parseFloat(b.borderRightWidth), overflow: b.overflowY, scrollTop: box.scrollTop, scrolls: box.scrollHeight > box.clientHeight + 1, bg: rgba(b.backgroundColor) },
    content: { ...rect(content), margin: four(c, 'margin'), pad: four(c, 'padding'), lane: content.offsetWidth - content.clientWidth, gutter: c.scrollbarGutter,
      scrollTop: content.scrollTop, max: content.scrollHeight - content.clientHeight, bg: rgba(c.backgroundColor), attach: c.backgroundAttachment },
    after: { content: a.content, position: a.position, height: a.height, bottom: a.bottom, marginBottom: a.marginBottom, image: a.backgroundImage, stops: stops(a.backgroundImage), clear: (/\) (\d+px)/.exec(a.backgroundImage) || [])[1] || '' },
    before: { content: p.content, position: p.position, top: p.top, height: p.height, marginBottom: p.marginBottom, opacity: p.opacity, image: p.backgroundImage, stops: stops(p.backgroundImage),
      edge: parseFloat(p.borderTopWidth), edgeStyle: p.borderTopStyle, edgeColor: rgba(p.borderTopColor) },
    words: { right: Math.max(...words.map((e) => e.getBoundingClientRect().right)), lastBottom: content.lastElementChild ? content.lastElementChild.getBoundingClientRect().bottom : 0 },
    close: close ? rect(close) : null, head: head ? rect(head) : null,
    sb: parseFloat(getComputedStyle(document.body).getPropertyValue('--sb')) || 0,
    theme: document.body.className,
  };
}
const SEL = { box: BOX, content: CONTENT };

/* In the page: the Status dialog's text and the ring before it while the dialog is loading; null otherwise. */
function readLoading(box) {
  const b = document.querySelector(box);
  const m = b ? b.querySelector('.cl-dialog-message') : null;
  if (!m || !m.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  const r = getComputedStyle(m, '::before');
  const words = document.createRange();
  words.selectNodeContents(m);
  const w = words.getBoundingClientRect();
  const bs = getComputedStyle(b);
  return { text: m.textContent, working: m.dataset.working === '', dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
    box: { settled: b.hasAttribute('data-settled'), opening: bs.animationName, delay: bs.animationDelay, opacity: bs.opacity },
    ring: { content: r.content, width: parseFloat(r.width), height: parseFloat(r.height), ink: rgba(r.borderRightColor).slice(0, 3).join(), top: rgba(r.borderTopColor)[3],
      animation: r.animationName, state: r.animationPlayState },
    words: { top: w.top, bottom: w.bottom } };
}

/* In the page: scrolls what is in the dialog so that the middle of a name is `at` px under its top (or over its foot,
   when `at` is negative), and waits two frames for the fades to follow. */
async function putName({ sel, at }) {
  const c = document.querySelector(sel.content);
  c.scrollTop = 0;
  const top = c.getBoundingClientRect().top, foot = c.getBoundingClientRect().bottom;
  const names = [...c.querySelectorAll('dt')];
  /* Over the foot, the first name still under it; under the top, the third, a little way down. */
  const name = at < 0 ? names.find((e) => e.getBoundingClientRect().top > foot) || names[names.length - 1] : names[2];
  const r = name.getBoundingClientRect();
  const middle = r.top + r.height / 2;
  c.scrollTop = at >= 0 ? middle - (top + at) : middle - (foot + at);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const q = name.getBoundingClientRect();
  return { scrollTop: c.scrollTop, middle: q.top + q.height / 2 - (at >= 0 ? top : foot) };
}
/* What would make a dialog that scrolls inside rough, as readStatus reads it in `x`, a screen pixel being `px` page
   pixels: [{ what, … }], empty when nothing is. Lengths are told against the dialog's text size (x.em). */
function scrollRough(x, px = 1) {
  const B = x.box, C = x.content, em = x.em, rough = [];
  const len = (v) => parseFloat(v);
  const slack = 0.5 + (px > 1 ? px : 0);
  if (!B.pad.every((v) => Math.abs(v - B.pad[0]) <= slack) || !(B.pad[0] > 0) || B.pad[0] > em * 2) rough.push({ what: "the box's room is uneven, none or wide", pad: B.pad });
  if (B.overflow !== 'hidden') rough.push({ what: 'the box scrolls itself', overflow: B.overflow });
  if (!(C.max > 0) || C.gutter !== 'stable' || !(C.lane > 0)) rough.push({ what: "nothing scrolls, or its scroll bar's lane is not kept", max: C.max, gutter: C.gutter, lane: C.lane });
  if (C.x < B.x + B.edge - slack || C.right > B.right - B.edge + slack || C.bottom > B.bottom - B.edge + slack) rough.push({ what: "what scrolls runs over the box's border", box: B, content: C });
  if (Math.abs(C.x + C.pad[3] - (B.x + B.edge + B.pad[3])) > 1 + (px > 1 ? px : 0)) rough.push({ what: "its words do not start where the title's do", words: C.x + C.pad[3], title: B.x + B.edge + B.pad[3] });
  if (C.pad.some((v) => v < -slack) || !(C.pad[2] > 0) || C.pad[2] > em * 2.5) rough.push({ what: 'no room or too much under its last line', pad: C.pad });
  if (x.words.right > C.right - C.lane + slack) rough.push({ what: "its words run into the scroll bar's lane", words: x.words.right, lane: C.right - C.lane });
  if (!x.close || x.close.right > B.right - B.edge + slack || B.right - B.edge - x.close.right > B.pad[1] + slack) rough.push({ what: '× not in the box\'s room at its right', close: x.close, box: B });
  for (const [part, p] of [['foot', x.after], ['top', x.before]]) {
    const h = len(p.height);
    if (p.content !== '""' || p.position !== 'sticky' || !(h >= em * 0.5) || h > em * 2.5 || Math.abs(len(p.marginBottom) + h) > slack
      || (part === 'foot' ? Math.abs(len(p.bottom) + h) > slack : p.top !== '0px')) rough.push({ what: `the part at the ${part} is not held there taking no room, or is too low or too high`, part: p });
  }
  return rough;
}
/* What would make the end of what scrolls rough, as readStatus reads it in `z` scrolled to its end: its last line not
   whole in it, or less than a third of a line or more than two and a half lines under it. */
function endRough(z) {
  const under = z.content.bottom - z.words.lastBottom;
  return under >= z.em / 3 && under <= z.em * 2.5 ? [] : [{ what: 'the room under its last line', under, em: z.em }];
}

/* In the page: hides (or shows again) one of the scrolling part's pseudo-elements, to compare the pixels with and
   without it. */
function hide(which) {
  let s = document.getElementById('status-scroll-probe');
  if (!which) { if (s) s.remove(); return true; }
  if (!s) { s = document.createElement('style'); s.id = 'status-scroll-probe'; document.head.append(s); }
  s.textContent = `.cl-cover > .cl-status-box > .cl-dialog-content::${which} { visibility: hidden !important; }`;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-status-scroll.jsonl');
  /* The program holds its get_status answers until this file exists, so the dialog can be read while it is loading. */
  const letGo = path.join(root, 'claude-status-scroll-get-status');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in status', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 'claude-status-scroll', CLAUDE_STAND_IN_HOLD: `get_status=${letGo}` } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await f.fill('#input', '/status');
    await f.press('#input', 'Enter');

    const wait = await until(() => f.evaluate(readLoading, BOX), 15000, 200);
    const ink = wait && (wait.dark ? palette.rgb(palette.colour('claude-code', 'orange')).join() : wait.light ? palette.rgb(palette.colour('claude-code', 'clay')).join() : '');
    check(!!wait && wait.text === 'Loading status\u2026' && wait.working && wait.ring.content === '""' && wait.ring.width >= 8 && wait.ring.width === wait.ring.height
      && wait.ring.top === 0 && wait.ring.animation === 'cl-working-turn' && wait.ring.state === 'running' && (!ink || wait.ring.ink === ink),
    'until the program answers, the Status dialog says Loading status… after the panel\'s turning ring, open at its top, in Claude\'s orange (the deeper clay in a light theme)', wait);
    check(!!wait && !wait.box.settled && wait.box.opening === 'cl-opening' && wait.box.delay === '0.2s',
      'opened loading, the dialog is not settled yet and is held back for its first 0.2s, as the panel\'s new look holds a dialog that opens loading', wait && wait.box);
    const seen = await until(async () => { const x = await f.evaluate(readLoading, BOX); return x && x.box.opacity === '1' ? x : null; }, 5000, 100);
    check(!!seen, 'and it is visible once those 0.2s are over, still loading', seen || await f.evaluate(readLoading, BOX));
    await shot('claude-status-scroll-00-loading', { features: ['claude-status-scroll'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Status" near the top of the tab, with a close button at the right of the title, and under the title one line: a small orange ring open at its top, then "Loading status…" in grey, the ring level with the words. No facts, no section titles yet.' });
    fs.writeFileSync(letGo, '');
    const first = await until(() => f.evaluate(readStatus, SEL), 15000, 300);
    const rows = PROFILE.STATUS.sections.reduce((n, s) => n + s.rows.length, 0);
    if (!check(!!first && (await f.evaluate((s) => document.querySelectorAll(`${s} dd`).length, CONTENT)) === rows, `/status opens the Status dialog with the program's ${rows} facts`, first)) return;
    const settled = await until(() => f.evaluate((s) => { const b = document.querySelector(s); const h = b && b.getBoundingClientRect().height;
      const kept = b ? parseFloat(getComputedStyle(b).getPropertyValue('--cl-settled-height')) || 0 : 0;
      return b && b.hasAttribute('data-settled') ? { kept, height: h } : null; }, BOX), 5000, 100);
    check(!!settled && near(settled.kept, settled.height, 1), 'once its facts are drawn the dialog settles and keeps its height', settled);

    /* The ink in rows [from, to) of what scrolls, at its left half (the names): how far its pixels are from the raised
       surface, summed. Read from a picture of the whole window, in which a page pixel is 1 / PX of the picture's: a
       picture of the part alone is cut from the wrong place in a zoomed-out window, its clip taken as screen pixels. */
    const inkOf = async (from, to, raised) => {
      const r = await f.locator(CONTENT).boundingBox();
      if (!r) return 0;
      const img = pixels.decode(await page.screenshot());
      const scale = 1 / PX;
      const y0 = Math.max(0, Math.round((r.y + (from < 0 ? r.height + from : from)) * scale)), y1 = Math.min(img.height, Math.round((r.y + (to <= 0 ? r.height + to : to)) * scale));
      const x0 = Math.max(0, Math.round((r.x + 12) * scale)), x1 = Math.min(img.width, Math.round((r.x + r.width / 2) * scale));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * img.width + x) * 4;
        sum += Math.abs(img.data[i] - raised[0]) + Math.abs(img.data[i + 1] - raised[1]) + Math.abs(img.data[i + 2] - raised[2]);
      }
      return Math.round(sum);
    };

    for (const [name, idOf, kind, formulas] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const want = await f.evaluate(inks, formulas);
      const hc = kind === 'vscode-high-contrast';
      await f.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, CONTENT);
      const x = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop === 0 && v.before.opacity === '0' && same(v.box.bg, want.raised) ? v : null; }, 10000, 200)
        || await f.evaluate(readStatus, SEL);
      if (!check(!!x, `${name}: the Status dialog is open`, x)) continue;
      const B = x.box, C = x.content;
      const rough = scrollRough(x, PX);
      check(rough.length === 0, `${name}: nothing of the dialog rough: even room in the box, which does not scroll itself; what scrolls inside its border with its scroll bar's lane kept, its words starting where the title's do and clear of that lane, some room under its last line; × in the box's room at its right; the parts at its top and foot held there taking no room`,
        { rough, box: B, content: C, words: x.words, close: x.close });
      check(same(C.bg, want.raised) && C.attach === 'local' && same(B.bg, want.raised), `${name}: what scrolls on the raised surface`, { content: C.bg, box: B.bg, want: want.raised });
      const A = x.after;
      if (!hc) check(A.stops.length === 2 && A.stops[0][3] === 0 && parseFloat(A.clear) >= 0 && parseFloat(A.clear) < parseFloat(A.height) && same(A.stops[1], want.raised),
        `${name}: the part at the foot a fade, clear at first and then the raised surface`, { after: A, want: want.raised });
      else check(A.image === 'none', `${name}: no fade at the foot`, A);
      const P = x.before;
      check(P.opacity === '0', `${name}: the part at the top hidden before it is scrolled`, P);
      if (!hc) check(P.stops.length === 2 && same(P.stops[0], want.raised) && P.stops[1][3] === 0 && P.edge === 0,
        `${name}: that fade from the raised surface to clear`, { before: P, want: want.raised });
      else check(P.image === 'none' && P.edge >= Math.min(1, PX) - 0.02 && P.edge <= 2 && P.edgeStyle === 'solid' && same(P.edgeColor, want.hairline), `${name}: in its place a thin hairline`, { before: P, want: want.hairline });

      if (name === 'dark') {
        await shot('claude-status-scroll-01-foot', { features: ['claude-status-scroll'], part: EDITOR,
          expect: 'The page dimmed under a dialog titled "Status" near the top of the tab, with a close button at the right of the title, not scrolled: the section "Session" and its first facts in full under the title, with no fade at the top, then "Account" and "Environment", each a column of grey names ("Account fact 1"…) beside their values ("value 2.1"…), the facts evenly spaced. The dialog is cut off part way down: under "Environment fact 4" the last visible line is faint, faded into the dialog\'s background at the foot, with no hard edge and nothing drawn under the dialog\'s border. A thin scroll bar runs at the right inside the dialog, a few pixels from its edge, its thumb at the top of its lane with a little room above it; the values do not reach under it. No wide grey scroll bar, no second scroll bar outside the dialog.' });
      }

      /* A name 8px over the foot: the fade dims it (no fade in high contrast). */
      const foot = await f.evaluate(putName, { sel: SEL, at: -8 });
      const shown = await inkOf(-16, 0, want.raised);
      await f.evaluate(hide, 'after');
      const bare = await inkOf(-16, 0, want.raised);
      await f.evaluate(hide, '');
      if (!hc) check(near(foot.middle, -8, 1) && bare > 0 && shown < bare * 0.85, `${name}: the fade at the foot dims the line under it`, { withFade: shown, without: bare, foot });
      else check(near(foot.middle, -8, 1) && bare > 0 && shown === bare, `${name}: nothing dims the line at the foot`, { withFade: shown, without: bare, foot });

      /* A name 8px under the top, once scrolled: the fade there dims it, or a hairline is drawn over it. */
      const under = await f.evaluate(putName, { sel: SEL, at: 8 });
      const y = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop > 1 && v.before.opacity === '1' ? v : null; }, 5000, 100)
        || await f.evaluate(readStatus, SEL);
      check(!!y && y.before.opacity === '1' && y.box.scrollTop === 0, `${name}: scrolled, the part at the top shows, and the box itself still has not scrolled`, y && { before: y.before, box: y.box.scrollTop, content: y.content.scrollTop });
      const top = await inkOf(0, 16, want.raised);
      await f.evaluate(hide, 'before');
      const topBare = await inkOf(0, 16, want.raised);
      await f.evaluate(hide, '');
      if (!hc) check(near(under.middle, 8, 1) && topBare > 0 && top < topBare * 0.85, `${name}: the fade at the top dims the line scrolled under it`, { withFade: top, without: topBare, under });
      else check(near(under.middle, 8, 1) && top > topBare, `${name}: the hairline is drawn over the line scrolled under it`, { withLine: top, without: topBare, under });
      if (name === 'dark') {
        await shot('claude-status-scroll-02-top', { features: ['claude-status-scroll'], part: EDITOR,
          expect: 'The same Status dialog scrolled a little: the title "Status" and the close button stay where they were, and the line just under them fades in from the dialog\'s background, so the facts seem to slide in under the title with no hard edge; the thin scroll bar\'s thumb has moved down a little. Nothing of the facts is drawn over the title.' });
      }
      if (hc) {
        await shot('claude-status-scroll-04-high-contrast', { features: ['claude-status-scroll'], part: EDITOR,
          expect: 'The Status dialog in the high contrast theme, black with a light blue border, scrolled a little: a thin light blue line runs across the top of the facts under the title, the facts under it in white, with no grey fade at the top or the foot; the last visible line at the foot is cut off sharply by the border.' });
      }

      /* Scrolled to its end: some room under its last line. Its end is within a pixel of its scroll height less its
         height, and a screen pixel more where the window is zoomed out, as it scrolls by whole screen pixels there. */
      const END = PX > 1 ? 1 + PX : 1;
      await f.evaluate((s) => { const e = document.querySelector(s); e.scrollTop = e.scrollHeight; }, CONTENT);
      const z = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop >= v.content.max - END ? v : null; }, 5000, 100);
      const zWas = z || await f.evaluate(readStatus, SEL);
      check(!!z && endRough(z).length === 0, `${name}: at its end, some room from its last line to the box's foot, no more than two and a half lines`,
        zWas && { bottom: zWas.content.bottom, last: zWas.words.lastBottom, scrollTop: zWas.content.scrollTop, max: zWas.content.max });
      if (name === 'light') {
        await shot('claude-status-scroll-03-light', { features: ['claude-status-scroll'], part: EDITOR,
          expect: 'The Status dialog in the light theme, white on a dimmed page, scrolled to its end: the last section "Setup" with "Setup fact 10" and "value 4.10" as its last line, some room under it before the dialog\'s rounded foot; at the top, under the title, the line scrolled past fades out into the white. The thin scroll bar\'s thumb is at the foot of its lane.' });
      }
    }
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate((s) => !!document.querySelector(s), BOX)) || null, 5000);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readStatus, scrollRough, endRough };
