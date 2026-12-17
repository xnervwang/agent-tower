// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The knob of a switch that is off on a Claude Code page, as the Claude Code panel's new look draws its switches,
 * measured in the window (getComputedStyle and the knob's box against its track's) for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/claude-stand-in.js) with the profile that offers Ultracode, off
 * (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern and Default High Contrast. The colour is
 * compared with the panel's quiet ink worked out in the page from the theme's colours apart from the page's CSS, a
 * channel off by one at most; every length within half a pixel.
 *
 *   off, dark and light   Ultracode's knob in the model menu 11.2px round, 3.4px in from its track's top and left (the
 *                         14px knob at four fifths of its size round its middle), in the quiet ink
 *   off, high contrast    14px round, 2px in, in the quiet ink (the theme's description colour)
 *   the command menu      the knob of /ultracode's switch the same as the model menu's
 *   on                    a press turns Ultracode on and its knob is whole, 14px at 16px; a second press turns it off
 *                         and the knob is the smaller quiet one again
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
/* Each theme: its name for the step, its id, the class VS Code puts on the page's body and its editor background. */
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', '#1f1f1f'], ['light', 'Default Light Modern', 'vscode-light', '#ffffff'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', '#000000']]);
/* The panel's quiet ink, as formulas of the theme's colours for inks() (claude-styleset.js). */
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet },
  light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet },
  hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)' },
});

/* In the page: Ultracode's switch in the open model menu (`where` 'model') or in the open command menu ('slash'), its
   track's box and its knob's box against the track's, the knob's colour and scale. */
function readKnob(where) {
  const menu = document.getElementById(where === 'model' ? 'modelMenu' : 'menu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const row = where === 'model' ? menu.querySelector('button.model-switch[data-option="ultracode"]')
    : [...menu.querySelectorAll('.menu-item.menu-switch')].find((r) => [...r.querySelectorAll('.menu-name')].some((n) => n.textContent.trim() === 'Ultracode'));
  const track = row && row.querySelector(':scope > .switch-track');
  const knob = track && track.querySelector(':scope > .switch-thumb');
  if (!knob || !knob.getClientRects().length) return { open: true, row: !!row };
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const t = track.getBoundingClientRect(), k = knob.getBoundingClientRect(), c = getComputedStyle(knob);
  return { open: true, row: true, checked: row.getAttribute('aria-checked'), on: track.classList.contains('on'),
    track: { w: t.width, h: t.height }, knob: { x: k.left - t.left, y: k.top - t.top, w: k.width, h: k.height },
    bg: rgba(c.backgroundColor), scale: c.scale, transform: c.transform, radius: c.borderRadius };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A knob on a 32px by 18px track: drawn whole with its left edge `left` px in (`whole`), or at four fifths of its size
   round its middle at the track's left end. */
const placed = (x, whole, left = 2) => !!x && !!x.knob && near(x.track.w, 32) && near(x.track.h, 18)
  && (whole ? near(x.knob.x, left) && near(x.knob.y, 2) && near(x.knob.w, 14) && near(x.knob.h, 14) : near(x.knob.x, 3.4) && near(x.knob.y, 3.4) && near(x.knob.w, 11.2) && near(x.knob.h, 11.2));

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-switch-off-knob.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in switch knob', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The page in theme `kind`: its body's class and the theme's editor background on the page. */
    const themed = (kind, ground) => until(async () => (await f.evaluate(([x, g]) => document.body.classList.contains(x)
      && getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-background').trim().toLowerCase() === g, [kind, ground])) || null, 15000, 200);
    const shut = async (where) => {
      if (!(await f.evaluate(readKnob, where)).open) return true;
      await page.keyboard.press('Escape');
      return !!await until(async () => !(await f.evaluate(readKnob, where)).open || null, 10000, 200);
    };
    /* The model menu open with Ultracode's switch drawn in it, its track at its whole size (the menu has settled). */
    const opened = async (want) => {
      if (!(await f.evaluate(readKnob, 'model')).open) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const x = await f.evaluate(readKnob, 'model'); return x.knob && x.checked === want && near(x.track.w, 32) && near(x.track.h, 18) ? x : null; }, 15000, 200);
    };

    // SK1. Ultracode off in the model menu, in each theme: the knob in the quiet ink, at four fifths of its size outside
    // high contrast.
    for (const [name, idOf, kind, ground] of THEMES) {
      await theme(idOf);
      if (!check(!!await themed(kind, ground), `(${name}) the page takes ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const x = await opened('false');
      if (!check(!!x, `(${name}) the model button opens the popup with Ultracode's switch, off`, x || await f.evaluate(readKnob, 'model'))) continue;
      const want = await f.evaluate(inks, FORMULAS[name]);
      const hc = name === 'hc';
      check(placed(x, hc) && x.radius === '50%' && (hc ? x.scale === 'none' : x.scale === '0.8') && x.transform === 'none',
        `(${name}) the knob of the switch that is off is ${hc ? '14px round, 2px in from its track\'s top and left, at its whole size' : '11.2px round, 3.4px in from its track\'s top and left: the 14px knob at four fifths of its size round its middle'}`,
        { knob: x.knob, track: x.track, scale: x.scale, transform: x.transform });
      check(same(x.bg, want.quiet), `(${name}) in the panel's quiet ink${hc ? ', the theme\'s description colour' : ''}`, { bg: x.bg, want: want.quiet });
      if (name === 'dark') {
        await shot('claude-switch-off-knob-01-dark', { features: ['claude-switch-off-knob'], part: EDITOR,
          expect: 'The model popup open over the message box in Default Dark Modern. Its last row reads "Ultracode" with a switch at the right end: a rounded dark track with a thin grey edge and, near its left end, a small grey round knob that leaves a clear gap to the track\'s edge all round. The knob is grey, not white, and noticeably smaller than the track is high.' });
      } else if (name === 'light') {
        await shot('claude-switch-off-knob-02-light', { features: ['claude-switch-off-knob'], part: EDITOR,
          expect: 'The same model popup in Default Light Modern: "Ultracode" with its switch off at the right, a pale track with a thin grey edge and a small mid-grey round knob near its left end with a clear gap to the edge all round. The knob is not white and not black.' });
      } else {
        await shot('claude-switch-off-knob-03-hc', { features: ['claude-switch-off-knob'], part: EDITOR,
          expect: 'The same model popup in Default High Contrast: "Ultracode" with its switch off at the right, a black track framed in the theme\'s contrast colour and a round knob near its left end in the theme\'s light description colour, as wide as the track is high less a thin gap. No white knob.' });
      }
      check(await shut('model'), `(${name}) Escape closes the popup`);
    }

    // SK2. The command menu's /ultracode, in Dark Modern: its switch's knob the same as the model menu's.
    await theme('Default Dark Modern');
    check(!!await themed('vscode-dark', '#1f1f1f'), 'the page takes Default Dark Modern again');
    const slash = await until(async () => {
      await f.fill('#input', '');
      await f.fill('#input', '/ultracode');
      const x = await f.evaluate(readKnob, 'slash');
      return x.knob && x.checked === 'false' ? x : null;
    }, 15000, 500);
    if (check(!!slash, 'typing /ultracode shows Ultracode in the command menu with its switch, off', slash || await f.evaluate(readKnob, 'slash'))) {
      const want = await f.evaluate(inks, FORMULAS.dark);
      check(placed(slash, false) && slash.scale === '0.8' && same(slash.bg, want.quiet),
        "the command menu's knob of a switch that is off is 11.2px round, 3.4px in, in the panel's quiet ink, as the model menu's",
        { knob: slash.knob, scale: slash.scale, bg: slash.bg, want: want.quiet });
      await shot('claude-switch-off-knob-04-command-menu', { features: ['claude-switch-off-knob'], part: EDITOR,
        expect: 'The command menu open over the message box, which holds "/ultracode", in Default Dark Modern: under the heading Model one row reading "Ultracode" with its switch at the right, a dark track and a small grey round knob near its left end with a clear gap all round, the same as in the model popup. The knob is not white.' });
    }
    await f.fill('#input', '');
    check(await shut('slash'), 'the command menu closes once the box is empty or Escape is pressed');

    // SK3. A press turns Ultracode on: the knob whole at the right; a second press turns it off, the knob smaller and
    // quiet again.
    const off = await opened('false');
    if (check(!!off, 'the model popup opens again with Ultracode off', off || await f.evaluate(readKnob, 'model'))) {
      await f.click('#modelMenu button.model-switch[data-option="ultracode"]');
      const on = await opened('true');
      check(!!on && on.on && placed(on, true, 16) && on.scale === 'none',
        'a press turns Ultracode on: its knob 14px round at 16px from the track\'s left, at its whole size', on || await f.evaluate(readKnob, 'model'));
      await shot('claude-switch-off-knob-05-on', { features: ['claude-switch-off-knob'], part: EDITOR,
        expect: 'The model popup in Default Dark Modern with Ultracode turned on: its track filled in a purple colour and a round knob at the track\'s right end, as tall as the track less a thin gap, larger than the grey knob of the earlier pictures. The model button under the message box ends in "· Ultracode".' });
      await f.click('#modelMenu button.model-switch[data-option="ultracode"]');
      const back = await opened('false');
      const want = await f.evaluate(inks, FORMULAS.dark);
      check(!!back && !back.on && placed(back, false) && back.scale === '0.8' && same(back.bg, want.quiet),
        'a second press turns it off: the knob 11.2px round at 3.4px, in the quiet ink, again', back || await f.evaluate(readKnob, 'model'));
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readKnob, FORMULAS };
