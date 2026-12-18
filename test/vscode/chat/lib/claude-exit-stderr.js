// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the log of a Claude Code page once the claude program quits with exit code 1 having written words of its
 * own to its error output, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-exit-stderr.js): as the Claude Code panel's new look tells of it, an ordinary error in
 * that box, "Error: Claude Code process exited with code 1." and 6px under it the output open in its well, a line to a
 * row, its log line left out, the well reaching 17px short of the box's right edge, under the column of ×; then Show
 * logs and Troubleshooting 10px apart on a line 7px under the well and 8px over the box's padding edge, and no
 * "stopped unexpectedly", no "Send a message to continue this session." and no Details; in a dark and a light theme,
 * the well's background as the theme's variables give it, the error mark in the panel's error-mark colour, × under the
 * pointer in the panel's primary ink on its hover fill, and Show logs under the pointer in its strong ink, its underline
 * in that ink too (INKS). The theme is put back.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');
const { EXIT } = require('../helper/stand-in-turns/claude-exit-stderr');

const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* The box as the page draws it, or null while it is hidden: its words, which parts show, the gaps between them, and
   the well's background beside the one the theme's variables give (`wellWant`: rgb(0 0 0 / 0.24) in a dark theme, as
   the panel has it for an error's output, else the page's well colour, claude-look.css --cc-well, which depends on
   where the page is). */
function readBox() {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const title = b.querySelector('.exit-title'), detail = b.querySelector('.exit-detail'), logs = b.querySelector('.exit-logs'), help = b.querySelector('.exit-help');
  const r = (n) => n.getBoundingClientRect();
  const probe = document.createElement('div');
  probe.style.background = document.body.classList.contains('vscode-dark') ? 'rgb(0 0 0 / 0.24)' : 'var(--cc-well)';
  document.body.appendChild(probe);
  const wellWant = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return {
    title: text(title), next: shown(b.querySelector('.exit-next')), fold: shown(b.querySelector('.exit-fold')), open: shown(detail),
    lines: detail ? [...detail.querySelectorAll(':scope > .exit-line')].map((l) => l.textContent) : [],
    acts: text(b.querySelector('.exit-acts')), logs: text(logs), help: help ? text(help) : null,
    underTitle: shown(detail) ? +(r(detail).top - r(title).bottom).toFixed(2) : null,
    shortOfEdge: shown(detail) ? +(r(b).right - r(detail).right).toFixed(2) : null,
    linkGap: help ? +(r(help).left - r(logs).right).toFixed(2) : null,
    underOutput: shown(detail) ? +(r(b.querySelector('.exit-acts')).top - r(detail).bottom).toFixed(2) : null,
    overEdge: +(r(b).bottom - r(b.querySelector('.exit-acts')).bottom).toFixed(2),
    oneRow: help ? Math.abs(r(help).top - r(logs).top) < 2 : false,
    sizes: { title: parseFloat(getComputedStyle(title).fontSize), detail: detail ? parseFloat(getComputedStyle(detail).fontSize) : 0 },
    mono: detail ? /mono/i.test(getComputedStyle(detail).fontFamily) : false,
    well: detail ? getComputedStyle(detail).backgroundColor : '', wellWant,
    light: document.body.classList.contains('vscode-light'), dark: document.body.classList.contains('vscode-dark'),
    status: document.body.dataset.status || '',
  };
}

/* The Claude Code panel's colours for the box in each theme, as [r, g, b, a] in sRGB with r, g and b from 0 to 255:
   its error mark (oklch(0.665 0.205 20) in Default Dark Modern, oklab(0.55 0.182 0.093) in Default Light Modern); its
   primary ink, which × takes under the pointer, and the hover fill behind ×; and its strong ink, which a link takes
   under the pointer, underline included. */
const INKS = {
  dark: { mark: [247.67, 78.48, 92.99, 1], primary: [204, 204, 204, 1], fill: [204, 204, 204, 0.14], strong: [238.26, 238.26, 238.26, 1] },
  light: { mark: [206.18, 35.18, 36.73, 1], primary: [59, 59, 59, 1], fill: [59, 59, 59, 0.11], strong: [38.89, 38.89, 38.89, 1] },
};
/* Whether colour `a` is `b`, within 1.5 of 255 in each channel and 0.02 in its alpha. */
const same = (a, b) => Array.isArray(a) && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1.5) && Math.abs(a[3] - b[3]) <= 0.02;

/* Run in the page: the colour of the box's error mark and, when `sel` is given, that part's colour, fill, underline
   colour and whether it is under the pointer, each colour as [r, g, b, a] in sRGB like INKS; or null while the box is
   hidden. */
function readInks(sel) {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const srgb = (c) => {
    const p = document.createElement('span');
    p.style.color = `color-mix(in srgb, ${c} 100%, transparent)`;
    document.body.appendChild(p);
    const v = getComputedStyle(p).color;
    p.remove();
    const n = (v.match(/[\d.]+/g) || []).map(Number);
    return /^color\(srgb/.test(v) ? [n[0] * 255, n[1] * 255, n[2] * 255, n.length > 3 ? n[3] : 1] : [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  };
  const e = sel ? document.querySelector(sel) : null;
  const s = e ? getComputedStyle(e) : null;
  return { mark: srgb(getComputedStyle(b.querySelector(':scope > .codicon-error')).color),
    part: e ? { color: srgb(s.color), fill: srgb(s.backgroundColor), line: srgb(s.textDecorationColor), hover: e.matches(':hover') } : null };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'exit-stderr');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await until(async () => ((await c.f.evaluate(() => document.body.classList.contains('vscode-dark')).catch(() => false)) ? true : null), 15000, 200);
    await c.send('[turn:claude-exit-stderr] Write a little, then fail.');
    const px = await SP.screenPx(c.f);
    for (const [name, dark] of [[DARK, true], [LIGHT, false]]) {
      if (!dark) {
        await theme(name);
        await until(async () => ((await c.f.evaluate(() => document.body.classList.contains('vscode-light')).catch(() => false)) ? true : null), 15000, 200);
      }
      const box = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.status === 'idle' && b.dark === dark ? b : null; }, 30000, 200);
      const where = `in ${name}`;
      check(!!box && box.title === 'Error: Claude Code process exited with code 1.' && !box.next && !box.fold,
        `${where}: the program that ended with exit code 1 having written words to its error output is an ordinary error in the box, in the panel's words for the exit, with no "stopped unexpectedly", no next line and no Details`, box);
      check(!!box && box.open && JSON.stringify(box.lines) === JSON.stringify(EXIT.shown),
        `${where}: under them its output open, a line to a row, the log line left out`, box && box.lines);
      check(!!box && near(box.underTitle, 6) && near(box.shortOfEdge, 17),
        `${where}: the output 6px under the words, reaching 17px short of the box's right edge, under the column of the close button, as the panel's does`, box && { underTitle: box.underTitle, shortOfEdge: box.shortOfEdge });
      check(!!box && box.mono && near(box.sizes.detail, box.sizes.title * 0.85),
        `${where}: the output in the editor's monospaced font at 0.85 of the words' size`, box && { sizes: box.sizes, mono: box.mono });
      check(!!box && !!box.well && box.well === box.wellWant,
        `${where}: the output's well is ${dark ? "black at 0.24, the panel's well for an error's output in a dark theme" : "black at 0.03, the page's well in a tab, as in the panel in an editor tab"}, computed from the theme's variables`, box && { well: box.well, want: box.wellWant });
      check(!!box && box.logs === 'Show logs' && box.help === 'Troubleshooting' && box.acts === 'Show logsTroubleshooting' && box.oneRow && near(box.linkGap, 10, 1),
        `${where}: under it Show logs and, 10px after it on its line, Troubleshooting`, box);
      check(!!box && SP.near(box.underOutput, 7, px) && SP.near(box.overEdge, 9, px),
        `${where}: the line of links 7px under the output and 8px over the box's padding edge, as the panel's`, box && { underOutput: box.underOutput, overEdge: box.overEdge });
      if (box) {
        const want = dark ? INKS.dark : INKS.light;
        const mark = await c.f.evaluate(readInks, null).catch(() => null);
        check(!!mark && same(mark.mark, want.mark),
          `${where}: the error mark in the panel's error-mark colour, ${want.mark.slice(0, 3).map((v) => v.toFixed(1)).join(', ')} of 255`, mark && mark.mark);
        const over = async (sel) => {
          await c.f.hover(sel).catch(() => {});
          return until(async () => { const r = await c.f.evaluate(readInks, sel).catch(() => null); return r && r.part && r.part.hover ? r.part : null; }, 5000, 100);
        };
        const close = await over('#exitBox .exit-close');
        check(!!close && same(close.color, want.primary) && same(close.fill, want.fill),
          `${where}: × under the pointer in the page's primary ink on the panel's hover fill, that ink at ${dark ? '14%' : '11%'}`, close);
        const logs = await over('#exitBox .exit-logs');
        check(!!logs && same(logs.color, want.strong) && same(logs.line, want.strong),
          `${where}: Show logs under the pointer in the panel's strong ink, its underline in that ink too`, logs);
      }
      if (box) {
        await pointerAway(page, c.f, until);
        const look = { features: ['claude-exit-stderr'], part: common.EDITOR, settle: 0,
          expect: `A Claude Code chat tab in ${name} with a box over the log, a thin red border on a ${dark ? 'dark red' : 'pale red'} ground: a red error mark and "Error: Claude Code process exited with code 1."; under it a ${dark ? 'darker' : 'faint grey'} rounded well in a monospaced font with two lines, "Error: The settings file could not be read." and "    at readSettings (settings.js:12:3)", reaching further right than the words, under the close button's column; then on one line an underlined "Show logs" and, a short gap after it, an underlined "Troubleshooting"; × at its top right. No "stopped unexpectedly", no "Send a message to continue this session.", no "Details", no line starting with a date and [DEBUG].` };
        if (dark) await shot('claude-exit-stderr-01-dark', look);
        else await shot('claude-exit-stderr-02-light', look);
      }
    }
    const s = await c.state().catch(() => null);
    common.drewCleanly(check, s, 'the box of a program that failed');
  } finally {
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run };
