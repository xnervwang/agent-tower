// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the log of a Claude Code page once the claude program quits while a turn runs, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-exit-help.js): as the Claude
 * Code panel's new look draws it, "Claude Code stopped unexpectedly.", "Send a message to continue this session.",
 * Details · and what ended the program, and under them Show logs and Troubleshooting 10px apart; Troubleshooting is a
 * link to Claude Code's troubleshooting page that a click asks VS Code to open (its prompt for an outside website,
 * which is then cancelled). The program wrote nothing to its error output, so Details is folded at first, and a click
 * opens it to the panel's sentence for the exit alone (EXIT_SENTENCE). The box is laid out as the panel's error banner:
 * the error mark 16px across, level with the words' first line; × 6px in from the right edge and 4.4px under the top;
 * the links at the panel's secondary size and in its quiet ink on a notice, 3px under Details; the box BOX_H high. The
 * tab is put back. The box names what ended it as the panel does: by the signal the program got, or else by its exit
 * code ("exit code 1"): the stand-in kills itself with SIGKILL, which Windows has no signals for, so there it ends with
 * exit code 1 and no signal (SIGNAL_OF).
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

const near = SP.near;
/* The theme the window opens in (run.js), and the panel's quiet ink on a notice in it: its quiet ink 65% over its
   reading ink, each channel of the grey that gives, of 255. */
const THEME = 'Default Dark Modern';
const QUIET_ON_FILL = 184.5;
/* The box's height while Details is folded, as the panel's: its 1px edges, its 8px padding over and under, two lines of
   13px words 1.4 high, the 24px Details row, a 3px gap, and a line of 12px links 1.4 high. */
const BOX_H = 1 + 8 + 2 * 18.2 + 24 + 3 + 16.8 + 8 + 1;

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
    gap: help ? Math.round(help.getBoundingClientRect().left - b.querySelector('.exit-logs').getBoundingClientRect().right) : null,
    row: help ? Math.abs(help.getBoundingClientRect().top - b.querySelector('.exit-logs').getBoundingClientRect().top) < 2 : false,
    sizes: { title: parseFloat(getComputedStyle(b.querySelector('.exit-title')).fontSize), logs: parseFloat(getComputedStyle(b.querySelector('.exit-logs')).fontSize),
      help: help ? parseFloat(getComputedStyle(help).fontSize) : 0 },
    status: document.body.dataset.status || '' };
}

/* Where the box's parts are, in pixels from the box's own edges (its border included), and its links' inks, or null
   while it is hidden: the error mark's size and corner; where the first line of words starts; the size and top right
   corner of the × button; how far the line of links is under Details and over the box's bottom; the box's height; the
   links' colour and their underline's, each [r, g, b, a] with r, g and b from 0 to 255, and how far under the words the
   underline is. */
function readLook() {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const r = (n) => n.getBoundingClientRect();
  const box = r(b), mark = r(b.querySelector(':scope > .codicon-error')), close = r(b.querySelector('.exit-close'));
  const range = document.createRange();
  range.selectNodeContents(b.querySelector('.exit-title'));
  const words = range.getClientRects()[0];
  const fold = b.querySelector('.exit-fold'), acts = b.querySelector('.exit-acts');
  const parse = (c) => {
    const n = (c.match(/[\d.]+/g) || []).map(Number);
    if (/^color\(srgb/.test(c)) return [n[0] * 255, n[1] * 255, n[2] * 255, n.length > 3 ? n[3] : 1];
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  };
  const s = getComputedStyle(b.querySelector('.exit-logs'));
  return { mark: { w: mark.width, h: mark.height, left: mark.left - box.left, top: mark.top - box.top },
    words: { left: words.left - box.left, top: r(b.querySelector('.exit-title')).top - box.top },
    close: { w: close.width, h: close.height, right: box.right - close.right, top: close.top - box.top },
    acts: { underFold: fold && !fold.hidden ? r(acts).top - r(fold).bottom : null, overEdge: box.bottom - r(acts).bottom }, h: box.height,
    ink: { color: parse(s.color), line: parse(s.textDecorationColor), offset: s.textUnderlineOffset } };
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
  const { page, check, shot, until } = t;
  const c = await common.open(t, 'exit-help');
  if (!c) return;
  try {
    await c.send('[turn:claude-exit-help] Write a little, then quit.');
    const box = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.status === 'idle' ? b : null; }, 30000, 200);
    check(!!box && box.title === 'Claude Code stopped unexpectedly.' && box.next === 'Send a message to continue this session.' && box.fold === `Details · ${SIGNAL_OF}`,
      `the claude program killed in its turn: a box over the log says Claude Code stopped unexpectedly, naming what ended it (${SIGNAL_OF})`, box);
    check(!!box && box.logs === 'Show logs' && !!box.help && box.help.words === 'Troubleshooting' && box.help.href === HELP && box.acts === 'Show logsTroubleshooting'
      && box.row && box.gap >= 9 && box.gap <= 11,
      'under it Show logs and, 10px after it on its line, Troubleshooting, a link to Claude Code\'s troubleshooting page, as the Claude Code panel\'s new look has them', box);
    check(!!box && box.sizes.help === box.sizes.logs && near(box.sizes.logs, box.sizes.title * 12 / 13, 1, 0.05),
      'the two links in one size, the panel\'s secondary size, 12/13 of the words\' (12px beside 13px)', box && box.sizes);
    const px = await SP.screenPx(c.f);
    const look = box ? await c.f.evaluate(readLook).catch(() => null) : null;
    const g = look || {};
    check(!!look && near(g.mark.w, 16, px) && near(g.mark.h, 16, px) && near(g.mark.left, 12, px) && near(g.mark.top, 9, px) && near(g.words.left, 36, px) && near(g.words.top, 9, px),
      'the error mark 16px across, 11px in from the box\'s edge and level with the words\' first line, the words 8px after it, as the panel\'s', look && { mark: g.mark, words: g.words });
    check(!!look && near(g.close.w, 24, px) && near(g.close.h, 24, px) && near(g.close.right, 7, px) && near(g.close.top, 5.4, px),
      '× in a 24px button 6px in from the box\'s right edge and 4.4px under its top, as the panel\'s', look && g.close);
    check(!!look && near(g.acts.underFold, 3, px) && near(g.acts.overEdge, 9, px) && near(g.h, BOX_H, px),
      `the line of links 3px under Details and 8px over the box's padding edge, the box ${BOX_H}px high, as the panel's`, look && { acts: g.acts, h: g.h });
    /* In a theme an earlier step left on, the ink is checked against the panel's formula worked out in the page. */
    const theme = await t.call('return vscode.workspace.getConfiguration().get("workbench.colorTheme");').catch(() => null);
    const want = theme === THEME ? [QUIET_ON_FILL, QUIET_ON_FILL, QUIET_ON_FILL] : await c.f.evaluate(quietOnFill).catch(() => [NaN, NaN, NaN]);
    check(!!look && g.ink.color.slice(0, 3).every((v, i) => near(v, want[i], 1, 1.5)) && g.ink.color[3] === 1
      && g.ink.line.slice(0, 3).every((v, i) => near(v, g.ink.color[i], 1, 0.5)) && near(g.ink.line[3], 0.75, 1, 0.02) && g.ink.offset === '2px',
      `the links in the panel's quiet ink on a notice (${QUIET_ON_FILL} of 255 in ${THEME}), underlined 2px under the words at 75% of that colour`, look && g.ink);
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
