// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figure on the message box of a Claude Code conversation with nothing in it yet, as the Claude Code panel's new
 * look draws it (chat/media/claude-perch.js paintBox, chat/media/claude-perch.css): on a new conversation's empty page
 * it stands on the box's top edge in the box's right half, drawn whole in the view and over none of the box's own
 * parts, hidden from screen readers, in Claude's orange #d97757 with eyes #20110a, its shade the orange 88% into black and the z of
 * its sleep in the quiet ink; 1.6s after it shows it greets, moving through its frames; it is drawn
 * in Default High Contrast too; once a message is sent and the log has its rows it is gone. In Default Dark Modern;
 * lengths within half a pixel, or a screen pixel where the window is zoomed out (lib/screen-px.js). The conversation is
 * put in Manual first, with no line over its box; the theme and the mode are put back as they were.
 */
const { openClaude, EDITOR } = require('./t4-context');
const SP = require('./screen-px');
const { BOX_FRAMES, GREET } = require('../../../../chat/media/claude-perch.js');

/* In the page: the figure, its picture's box and the message box's, its colours and its frame. */
function readBox() {
  const p = document.querySelector('#composer > .cc-perch-box');
  const box = document.getElementById('composer');
  if (!p || !box) return { shown: false };
  const svg = p.querySelector('svg');
  const r = (e) => { const q = e.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom, width: q.width, height: q.height }; };
  const paths = [...svg.querySelectorAll('path')];
  const fills = paths.map((q) => getComputedStyle(q).fill);
  const probe = document.createElement('span');
  probe.style.color = 'color-mix(in srgb, #d97757 88%, black)';
  document.body.append(probe);
  const shade = getComputedStyle(probe).color;
  probe.style.color = 'var(--at-ink-quiet)';
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  return { shown: getComputedStyle(p).visibility === 'visible' && svg.getClientRects().length > 0, hidden: p.getAttribute('aria-hidden'), first: box.firstElementChild === p,
    svg: r(svg), box: r(box), fills, shade, quiet, frame: paths.map((q) => q.getAttribute('d') || ''),
    view: { top: 0, right: innerWidth },
    overWords: (() => { const s = svg.getBoundingClientRect(); return [...box.children].filter((c) => c !== p && c.getClientRects().length).some((c) => { const q = c.getBoundingClientRect(); return q.top < s.bottom - 0.5 && q.bottom > s.top + 0.5 && q.left < s.right && q.right > s.left; }); })(),
    moves: (() => { const b = window.ClaudePerch && window.ClaudePerch.boxPerchOf(box); return b && b.play ? b.play.now().seq : ''; })() };
}

async function run(t) {
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-perch-box');
  if (!conv) { await theme(themeWas); return; }
  const { f } = conv;
  const PX = await SP.screenPx(f);
  const near = (a, b) => SP.near(a, b, PX, 0.5);
  /* A new conversation starts in the mode used last (chat/src/host/claude-settings.js), which an earlier step may have
     left at Auto: Auto's line over the box hides the figure, as the panel hides it under its notices. The step picks
     Manual first, and puts the mode back after. */
  const modeWas = await f.evaluate(() => document.getElementById('mode').value).catch(() => '');
  try {
    if (modeWas !== 'default') await f.selectOption('#mode', 'default');
    const manual = await until(() => f.evaluate(() => (document.getElementById('mode').value === 'default' && !document.querySelector('#dock > .cl-mode-line')) || null), 15000, 100);
    check(!!manual, 'claude-perch-box: the conversation in Manual, with no line over its message box', await f.evaluate(() => document.getElementById('mode').value).catch(() => null));
    const v = await until(async () => { const x = await f.evaluate(readBox).catch(() => null); return x && x.shown ? x : null; }, 15000);
    console.log(`  note  claude-perch-box: ${JSON.stringify(v && { svg: v.svg, box: v.box, fills: v.fills })}`);
    if (!check(!!v, 'claude-perch-box: a new conversation\'s empty page has the figure on its message box', await f.evaluate(readBox).catch(() => null))) return;
    check(v.first && v.hidden === 'true', 'claude-perch-box: it is the box\'s first part, hidden from screen readers', v);
    check(near(v.svg.bottom, v.box.top) && v.svg.left >= v.box.left + v.box.width / 2 && v.svg.right <= v.box.right,
      'claude-perch-box: it stands on the box\'s top edge in the box\'s right half, not past the box\'s right edge', { svg: v.svg, box: v.box });
    check(v.svg.width > 0 && v.svg.height > 0 && v.svg.top >= v.view.top && v.svg.right <= v.view.right && !v.overWords,
      'claude-perch-box: it is drawn whole in the page\'s view and covers none of the box\'s own parts', { svg: v.svg, view: v.view, overWords: v.overWords });
    check(v.fills[0] === 'rgb(217, 119, 87)' && v.fills[2] === 'rgb(32, 17, 10)' && v.fills[1] === v.shade && v.fills[3] === v.quiet,
      'claude-perch-box: Claude\'s orange #d97757, eyes #20110a, its shade the orange 88% into black, the z in the quiet ink', v);
    /* It greets 1.6s after it shows: a frame of its greeting other than its standing one, its moves saying it greets.
       How long the greeting takes is the page's timers', which a window out of sight slows; its end is the unit
       checks' (chat/test/ui/claude-perch-box.test.js). */
    const greets = new Set(GREET.map(([i]) => BOX_FRAMES[i].join()));
    const moved = await until(async () => {
      const x = await f.evaluate(readBox).catch(() => null);
      return x && x.frame.join() !== BOX_FRAMES[0].join() ? x : null;
    }, 8000);
    check(!!moved && greets.has(moved.frame.join()) && moved.moves === 'greet', 'claude-perch-box: soon after it shows it greets, moving through its frames', moved && { frame: moved.frame, moves: moved.moves });
    await shot('claude-perch-box-01-dark', { features: ['claude-perch-box'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern with no messages. On the top edge of the message box at the bottom, near its right end, a small orange pixel creature with two dark eyes stands with its feet on the box\'s edge, about as wide as two lines of text are high. Not: the creature inside the box, floating away from the edge, over the box\'s right corner, or cut off.' });
    await theme('Default High Contrast');
    const hc = await until(async () => { const x = await f.evaluate(readBox).catch(() => null); return x && x.shown ? x : null; }, 8000);
    check(!!hc && hc.shown, 'claude-perch-box: in Default High Contrast it is drawn too', hc);
    await theme('Default Dark Modern');
    const r = await conv.send('hello from claude-perch-box');
    check(!!r, 'claude-perch-box: a message sent from the page gets its reply', r);
    const gone = await until(async () => { const x = await f.evaluate(readBox).catch(() => null); return x && !x.shown ? x : null; }, 10000);
    check(!!gone, 'claude-perch-box: once the conversation has rows the figure is gone', gone || await f.evaluate(readBox).catch(() => null));
  } finally {
    if (modeWas && modeWas !== 'default') await f.selectOption('#mode', modeWas).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run, readBox };
