// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the log of a Claude Code page once the claude program quits while a turn runs, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-exit-help.js): as the Claude Code
 * panel's new look draws it, "Claude Code stopped unexpectedly.", "Send a message to continue this session.",
 * Details · and what ended the program, and under them Show logs and Troubleshooting 10px apart, Troubleshooting a link
 * to Claude Code's troubleshooting page that a click asks VS Code to open (its prompt for an outside website, which is
 * then cancelled). The program wrote nothing to its error output, so Details is folded at first, and a click opens it
 * to the panel's sentence for the exit alone (EXIT_SENTENCE). The tab is put back. What ended it is named as the panel names it, by the signal the program got or
 * else by its exit code ("exit code 1"): the stand-in kills itself with SIGKILL, which Windows has no signals for, so
 * there it ends with exit code 1 and no signal (SIGNAL_OF).
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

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
    check(!!box && box.sizes.help === box.sizes.logs && Math.abs(box.sizes.logs - box.sizes.title * 0.85) < 0.6,
      'the two links in one size, the box\'s small size, not made smaller again', box && box.sizes);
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
