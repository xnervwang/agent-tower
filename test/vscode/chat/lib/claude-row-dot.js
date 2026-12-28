// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dots of a Claude Code page's call rows, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-row-dot.js), as the Claude Code panel's new look draws the dot
 * of a row whose secondary line says how the call ended (chat/media/claude-row-look.css), in Dark 2026, Light 2026 and
 * the two high contrast themes:
 *   Declined, Stopped, Interrupted (refused, with no word on whether the call ran), and Stopped on a call the turn
 *   left running
 *                        a ring 1.5px wide in the panel's quiet ink with nothing inside it, the dot's own 7px circle,
 *                        where every row's dot is
 *   a command that went through, one that failed, and one whose only result is the program's stop line
 *                        the panel's green dot (--cc-success-mark) and its red one (--cc-error-mark; in a light high contrast
 *                        theme the error text's colour), filled, with no ring
 * Each colour is compared with what the theme's variables give on the page, and each dot is read with the log at its
 * top, where your message is not pinned over the rows, and checked to be drawn where nothing covers it. The theme and
 * the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { ROWS } = require('../helper/stand-in-turns/claude-row-dot');
const LP = require('./log-place');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, what the variables a row's dot is drawn with give on it, and for each call row its words, its
   classes and how its dot is drawn. */
function readDots() {
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = css; p.textContent = 'x'; document.body.append(p); const s = getComputedStyle(p); const out = { color: s.color, bg: s.backgroundColor, border: parseFloat(s.borderTopWidth) }; p.remove(); return out; };
  /* ring: what a 1.5px border comes to on this page, as the browser snaps a border's width to the device's pixels. */
  const ink = { quiet: probe('color: var(--cc-quiet)').color, ok: probe('background: var(--cc-success-mark)').bg, fail: probe(document.body.classList.contains('vscode-high-contrast-light') ? 'background: var(--cc-error-text)' : 'background: var(--cc-error-mark)').bg,
    ring: probe('display: inline-block; border: 1.5px solid').border };
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head && head.querySelector(':scope > .tool-state');
    const d = getComputedStyle(row, '::before');
    /* What the page shows at the middle of the dot: the row itself when nothing lies over its dot. */
    const box = row.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + parseFloat(d.left) + parseFloat(d.width) / 2, box.top + parseFloat(d.top) + parseFloat(d.height) / 2);
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((x) => ({ style: d[`border${x}Style`], width: parseFloat(d[`border${x}Width`]) || 0, color: d[`border${x}Color`] }));
    return { summary: (head && head.querySelector('.tool-summary') || {}).textContent || '', words: state ? state.textContent : '', classes: [...row.classList],
      dot: { width: parseFloat(d.width), height: parseFloat(d.height), sizing: d.boxSizing, sides, bg: d.backgroundColor, radius: d.borderRadius,
        left: parseFloat(d.left), top: parseFloat(d.top), shadow: d.boxShadow, shown: !!hit && hit.closest('.tool.tl') === row } };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    ink, rows };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'row-dot');
  if (!c) return;
  try {
    await c.send('[turn:claude-row-dot]');
    const ended = await c.ended(ROWS.done);
    check(!!ended, 'the turn ends after its seven commands (silent, failed, declined, stopped, refused, interrupted and left running)', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their dots');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
    const NONE = 'rgba(0, 0, 0, 0)';

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      /* The log at its top, until your message is no longer pinned over it. */
      await c.f.evaluate(() => { document.getElementById('log').scrollTop = 0; });
      await until(() => c.f.evaluate(() => document.getElementById('log').scrollTop === 0 && (document.getElementById('pinned') || {}).hidden !== false), 5000, 100);
      const got = await until(async () => { const v = await c.f.evaluate(readDots); return v.theme === tag && v.rows.length >= 7 ? v : null; }, 20000, 300)
        || await c.f.evaluate(readDots);
      check(got.theme === tag, `${name}: the page is in the theme`, got.theme);
      const row = (summary) => got.rows.find((r) => r.summary === summary) || null;
      const silent = row(ROWS.silent.description);
      const at = silent && silent.dot;
      check(!!at && near(at.width, 7) && near(at.height, 7) && at.radius === '50%', `${name}: a row's dot is a 7px circle`, at);
      check(got.rows.length >= 7 && got.rows.every((r) => r.dot.shown), `${name}: every row's dot is drawn with nothing over it`, got.rows.map((r) => [r.summary, r.dot.shown]));

      for (const [r, words, what] of [[row(ROWS.declined.description), 'Declined', 'the declined command'], [row(ROWS.stopped.description), 'Stopped', 'the command stopped while it ran'],
        [row(ROWS.cut.description), 'Interrupted', 'the command refused with nothing said of whether it ran'], [row(ROWS.left.description), 'Stopped', 'the command the turn left running']]) {
        const d = r && r.dot;
        check(!!r && r.words === words, `${name}: ${what} says "${words}"`, r && { words: r.words, classes: r.classes });
        check(!!d && d.sizing === 'border-box' && d.sides.every((s) => s.style === 'solid' && near(s.width, got.ink.ring) && s.color === got.ink.quiet),
          `${name}: ${what}'s dot is a ring 1.5px wide in the panel's quiet ink`, { dot: d, quiet: got.ink.quiet, ring: got.ink.ring });
        check(!!d && d.bg === NONE && d.shadow === 'none', `${name}: ${what}'s ring has nothing inside it and no halo`, d && { bg: d.bg, shadow: d.shadow });
        check(!!d && !!at && near(d.width, 7) && near(d.height, 7) && d.radius === '50%' && near(d.left, at.left) && near(d.top, at.top),
          `${name}: ${what}'s ring is the dot's own 7px circle, where the other rows' dots are`, { dot: d, at });
      }
      for (const [r, fill, what] of [[silent, got.ink.ok, 'the command that went through'], [row(ROWS.failed.description), got.ink.fail, 'the command that failed'],
        [row(ROWS.interrupted.description), got.ink.fail, 'the command whose only result is the stop line']]) {
        const d = r && r.dot;
        check(!!d && d.bg === fill && d.sides.every((s) => s.width === 0), `${name}: ${what} keeps its filled dot, ${fill === got.ink.ok ? 'green' : 'red'}, with no ring`,
          { dot: d, fill });
      }
      const stopLine = row(ROWS.interrupted.description);
      check(!!stopLine && stopLine.words === '', `${name}: a command whose only result is the stop line has no word at the row's end`, stopLine && { words: stopLine.words, classes: stopLine.classes });

      const hc = tag.startsWith('high-contrast');
      const opts = { features: ['claude-row-dot'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}, its log at its top: your message, then seven call rows, each with a small dot at its left on the line down the rows: "Bash ${ROWS.silent.description}" with "No output" at its right end and a filled green dot; "Bash ${ROWS.failed.description}" with a filled red dot; "Bash ${ROWS.declined.description}" with "Declined" in a small pill at its right end, "Bash ${ROWS.stopped.description}" with "Stopped" in the same pill, "Bash ${ROWS.cut.description}" with "Interrupted" in it, each of these three with a hollow ring for its dot, a thin ${hc ? 'dim' : 'grey'} circle the size of the other dots with the page showing through it; "Bash ${ROWS.interrupted.description}" with nothing at its right end and a filled red dot; "Bash ${ROWS.left.description}" with "Stopped" in the pill and a ring. The reply after them, "${ROWS.done}", can be below the view, the round jump-to-end button then over the message box. Not: a filled red or grey dot on the declined, stopped, refused or left rows, a ring on the green or red rows, a word at the end of the "${ROWS.interrupted.description}" row, nor a ring bigger or smaller than the other dots or off their line.` };
      /* The seven rows from the log's top, wherever the step's reading moved it. */
      await LP.logAt(c.f, 'top');
      if (tag === 'dark') await shot('claude-row-dot-01-dark', opts);
      else if (tag === 'light') await shot('claude-row-dot-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-row-dot-03-high-contrast', opts);
      else await shot('claude-row-dot-04-high-contrast-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readDots };
