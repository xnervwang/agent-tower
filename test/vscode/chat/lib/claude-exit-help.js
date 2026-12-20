// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the log of a Claude Code page once the claude program quits while a turn runs, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-exit-help.js): as the Claude
 * Code panel's new look draws it, "Claude Code stopped unexpectedly.", "Send a message to continue this session.",
 * Details · and what ended the program, and under them Show logs and Troubleshooting a short gap apart on one line;
 * Troubleshooting is a link to Claude Code's troubleshooting page that a click asks VS Code to open (its prompt for an
 * outside website, which is then cancelled). The program wrote nothing to its error output, so Details is folded at
 * first, and a click opens it to the panel's sentence for the exit alone (EXIT_SENTENCE). The box is checked for being
 * laid out cleanly rather than for the panel's pixels: the error mark inside the box, level with the words' first line
 * and clear of them; × inside the box and clear of the words; the links one size no larger than the words, in the
 * panel's quiet ink on a notice, just under Details and clear of the box's bottom by as much as the words are of its
 * top; nothing in the box cut short. The tab is put back. The box names what ended it as the panel does: by the signal the program got, or else by its exit
 * code ("exit code 1"): the stand-in kills itself with SIGKILL, which Windows has no signals for, so there it ends with
 * exit code 1 and no signal (SIGNAL_OF).
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const near = SP.near;
/* The theme the window opens in (run.js), and the panel's quiet ink on a notice in it: its quiet ink 65% over its
   reading ink, each channel of the grey that gives, of 255. */
const THEME = 'Default Dark Modern';
const QUIET_ON_FILL = 184.5;

const HELP = 'https://code.claude.com/docs/en/vs-code#troubleshooting';
/* What Details names once the stand-in has killed itself: the signal, or on Windows the exit code a killed process
   ends with there, as Node gives the extension host an exit code and no signal for it. */
const SIGNAL_OF = process.platform === 'win32' ? 'exit code 1' : 'SIGKILL';
/* What Details opens to then, the first sentence of the panel's error for that end. */
const EXIT_SENTENCE = process.platform === 'win32' ? 'Error: Claude Code process exited with code 1.' : 'Error: Claude Code process terminated by signal SIGKILL.';

/* The box as the page draws it, or null while it is hidden. */
function readBox() {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const help = b.querySelector('.exit-help');
  const detail = b.querySelector('.exit-detail');
  return { title: text(b.querySelector('.exit-title')), next: text(b.querySelector('.exit-next')), fold: text(b.querySelector('.exit-fold')),
    expanded: b.querySelector('.exit-fold').getAttribute('aria-expanded'), open: !!detail && !detail.hidden && detail.getClientRects().length > 0,
    lines: detail ? [...detail.querySelectorAll(':scope > .exit-line')].map((l) => l.textContent) : [],
    acts: text(b.querySelector('.exit-acts')), logs: text(b.querySelector('.exit-logs')), help: help ? { words: text(help), href: help.getAttribute('href') } : null,
    gap: help ? help.getBoundingClientRect().left - b.querySelector('.exit-logs').getBoundingClientRect().right : null,
    row: help ? Math.abs(help.getBoundingClientRect().top - b.querySelector('.exit-logs').getBoundingClientRect().top) < 2 : false,
    sizes: { title: parseFloat(getComputedStyle(b.querySelector('.exit-title')).fontSize), logs: parseFloat(getComputedStyle(b.querySelector('.exit-logs')).fontSize),
      help: help ? parseFloat(getComputedStyle(help).fontSize) : 0 },
    status: document.body.dataset.status || '' };
}

/* Where the box's parts are, in pixels from the box's own edges (its border included), and its links' inks, or null
   while it is hidden: the error mark's size and corner; where the first line of words starts and how high it is; the
   size and top right corner of the × button and whether it is over any line of the words; how far the line of links is
   under Details and over the box's bottom; the box's width and height, and whether anything in it is cut short (more
   to scroll than it shows); the words' and the links' font sizes; the links' colour and their underline's, each
   [r, g, b, a] with r, g and b from 0 to 255, and how far under the words the underline is. */
function readLook() {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const r = (n) => n.getBoundingClientRect();
  const box = r(b), mark = r(b.querySelector(':scope > .codicon-error')), close = r(b.querySelector('.exit-close'));
  const range = document.createRange();
  range.selectNodeContents(b.querySelector('.exit-title'));
  const words = range.getClientRects()[0];
  const fold = b.querySelector('.exit-fold'), acts = b.querySelector('.exit-acts');
  /* The boxes of the words on screen, one per line, of the title, the next sentence and Details. */
  const wordLines = [b.querySelector('.exit-title'), b.querySelector('.exit-next'), fold].filter(Boolean).flatMap((e) => {
    const rg = document.createRange();
    rg.selectNodeContents(e);
    return [...rg.getClientRects()].filter((x) => x.width > 0.5);
  });
  const hits = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0.5;
  const cut = [b, ...b.querySelectorAll('*')].some((e) => e instanceof HTMLElement && e.getClientRects().length && getComputedStyle(e).display !== 'inline'
    && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1));
  const parse = (c) => {
    const n = (c.match(/[\d.]+/g) || []).map(Number);
    if (/^color\(srgb/.test(c)) return [n[0] * 255, n[1] * 255, n[2] * 255, n.length > 3 ? n[3] : 1];
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  };
  const s = getComputedStyle(b.querySelector('.exit-logs'));
  return { mark: { w: mark.width, h: mark.height, left: mark.left - box.left, top: mark.top - box.top },
    words: { left: words.left - box.left, top: r(b.querySelector('.exit-title')).top - box.top, lineTop: words.top - box.top, lineH: words.height,
      size: parseFloat(getComputedStyle(b.querySelector('.exit-title')).fontSize) },
    close: { w: close.width, h: close.height, right: box.right - close.right, top: close.top - box.top, overWords: wordLines.some((l) => hits(close, l)) },
    acts: { underFold: fold && !fold.hidden ? r(acts).top - r(fold).bottom : null, overEdge: box.bottom - r(acts).bottom }, w: box.width, h: box.height, cut,
    ink: { color: parse(s.color), line: parse(s.textDecorationColor), offset: s.textUnderlineOffset, size: parseFloat(s.fontSize) } };
}

/* The panel's quiet ink on a notice in the page's theme (65% quiet ink over the reading ink), as [r, g, b] of 255. Run
   in the page. */
function quietOnFill() {
  const probe = document.createElement('span');
  probe.style.color = 'color-mix(in srgb, var(--cc-quiet) 65%, var(--cc-ink-read))';
  document.body.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  const n = (c.match(/[\d.]+/g) || []).map(Number);
  return /^color\(srgb/.test(c) ? n.slice(0, 3).map((v) => v * 255) : n.slice(0, 3);
}

/* The words of VS Code's dialog, when one is open. */
const dialogWords = () => {
  const d = document.querySelector('.monaco-dialog-box');
  return d ? d.textContent.replace(/\s+/g, ' ').trim() : null;
};

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, check, shot, until } = t;
  const c = await common.open(t, 'exit-help');
  if (!c) return;
  try {
    await c.send('[turn:claude-exit-help] Write a little, then quit.');
    const box = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.status === 'idle' ? b : null; }, 30000, 200);
    check(!!box && box.title === 'Claude Code stopped unexpectedly.' && box.next === 'Send a message to continue this session.' && box.fold === `Details · ${SIGNAL_OF}`,
      `the claude program killed in its turn: a box over the log says Claude Code stopped unexpectedly, naming what ended it (${SIGNAL_OF})`, box);
    /* A gap of a quarter of the links' size to twice it: clear of each other, and not set apart as if unrelated. */
    check(!!box && box.logs === 'Show logs' && !!box.help && box.help.words === 'Troubleshooting' && box.help.href === HELP && box.acts === 'Show logsTroubleshooting'
      && box.row && box.gap >= box.sizes.logs / 4 && box.gap <= box.sizes.logs * 2,
      'under it Show logs and, a short gap after it on its line, Troubleshooting, a link to Claude Code\'s troubleshooting page', box);
    check(!!box && box.sizes.help === box.sizes.logs && box.sizes.logs <= box.sizes.title && box.sizes.logs >= box.sizes.title * 0.75,
      'the two links in one size, no larger than the words over them and not much smaller', box && box.sizes);
    const px = await SP.screenPx(c.f);
    const look = box ? await c.f.evaluate(readLook).catch(() => null) : null;
    const g = look || {};
    /* The mark between 0.9 and 1.6 times the words' size, its middle within 2px of the first line's. */
    check(!!look && g.mark.w >= g.words.size * 0.9 && g.mark.w <= g.words.size * 1.6 && near(g.mark.w, g.mark.h, px, 1)
      && g.mark.left > 0 && g.mark.top > 0 && g.mark.left + g.mark.w <= g.words.left
      && Math.abs((g.mark.top + g.mark.h / 2) - (g.words.lineTop + g.words.lineH / 2)) <= tol(2),
      'the error mark inside the box, before the words and clear of them, level with their first line', look && { mark: g.mark, words: g.words });
    check(!!look && near(g.close.w, g.close.h, px, 1) && g.close.w >= g.words.size && g.close.w <= g.words.size * 2.5
      && g.close.right >= 0 && g.close.top >= 0 && !g.close.overWords,
      '× in a square button inside the box\'s top right, over none of the words', look && g.close);
    /* The links no further under Details than the words' size, and as far over the box's bottom as the first line is
       under its top, within 2px. */
    check(!!look && g.acts.underFold >= 0 && g.acts.underFold <= g.words.size && Math.abs(g.acts.overEdge - g.words.top) <= tol(2) && !g.cut,
      'the line of links just under Details, clear of the box\'s bottom by as much as the words are of its top, nothing in the box cut short', look && { acts: g.acts, words: g.words, h: g.h, cut: g.cut });
    /* In a theme an earlier step left on, the ink is checked against the panel's formula worked out in the page. */
    const theme = await t.call('return vscode.workspace.getConfiguration().get("workbench.colorTheme");').catch(() => null);
    const want = theme === THEME ? [QUIET_ON_FILL, QUIET_ON_FILL, QUIET_ON_FILL] : await c.f.evaluate(quietOnFill).catch(() => [NaN, NaN, NaN]);
    /* The underline clear of the words, by at least a pixel and at most a third of their size. */
    check(!!look && g.ink.color.slice(0, 3).every((v, i) => near(v, want[i], 1, 1.5)) && g.ink.color[3] === 1
      && g.ink.line.slice(0, 3).every((v, i) => near(v, g.ink.color[i], 1, 0.5)) && near(g.ink.line[3], 0.75, 1, 0.02)
      && parseFloat(g.ink.offset) >= 1 && parseFloat(g.ink.offset) <= g.ink.size / 3,
      `the links in the panel's quiet ink on a notice (${QUIET_ON_FILL} of 255 in ${THEME}), underlined a little under the words at 75% of that colour`, look && g.ink);
    if (box) {
      await pointerAway(page, c.f, until);
      await shot('claude-exit-help-01-box', { features: ['claude-exit-help'], part: common.EDITOR, settle: 0,
        expect: `A Claude Code chat tab with a box over the log, a thin red border on a dark red ground: a red error mark, "Claude Code stopped unexpectedly." and under it "Send a message to continue this session.", then "Details · ${SIGNAL_OF}" with its arrow pointing right and no well of output under it, then on one line an underlined "Show logs" and, a short gap after it with no dot between, an underlined "Troubleshooting"; × at its top right.` });
      check(!box.open && box.expanded === 'false',
        'the program wrote nothing to its error output, so Details is folded at first, as the panel\'s is', { open: box.open, expanded: box.expanded });
      await c.f.click('#exitBox .exit-fold');
      const opened = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.open && b.expanded === 'true' ? b : null; }, 5000, 100);
      check(!!opened && JSON.stringify(opened.lines) === JSON.stringify([EXIT_SENTENCE]),
        `a click on Details opens it to the panel's sentence for the exit alone, "${EXIT_SENTENCE}"`, opened || await c.f.evaluate(readBox).catch(() => null));
      await c.f.click('#exitBox .exit-help');
      const asked = await until(async () => { const w = await page.evaluate(dialogWords).catch(() => null); return w && w.includes('code.claude.com') ? w : null; }, 8000, 200);
      check(!!asked, 'a click on Troubleshooting asks VS Code to open Claude Code\'s troubleshooting page', asked || await page.evaluate(dialogWords).catch(() => null));
      if (asked) {
        await page.keyboard.press('Escape');
        await until(async () => ((await page.evaluate(dialogWords).catch(() => null)) ? null : true), 3000, 200);
      }
      const still = await c.f.evaluate(readBox).catch(() => null);
      check(!!still, 'and the box stays', still);
    }
    const s = await c.state().catch(() => null);
    common.drewCleanly(check, s, 'the box of a program that quit');
  } finally {
    await c.close();
  }
}

module.exports = { run };
