// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code shell call's box, its edge and the line between its command and what the command printed, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-shell-box.js; chat/media/claude-row-look.css, chat/media/claude-shell-box.js). The Claude
 * Code panel's new look draws a Bash row's box with a 1px edge:
 *
 *   dark theme       the page's background at a lightness of .32, shown only on a page darker than .2
 *   light theme      the page's hairline, the panel's text colour at 11%
 *   high contrast    the contrast border
 *
 * and parts the command from its output with a 1px line, the panel's text colour at 14% (the contrast border in a high
 * contrast theme). Outside a high contrast theme a command of one line and 40 characters at most has no line under it,
 * and its output starts 6px higher, so 7px closer to the command than under a longer one. The colours the page draws
 * are compared with those the panel's formulas give from the theme's colours, worked out in the page apart from its
 * CSS, a channel off by one at most and .01 of alpha; sizes within half a pixel. Read in Dark 2026, Light 2026, both
 * high contrast themes and Dark Modern, whose editor is lighter than .2, so that the edge is not seen there; the theme
 * and the tab are put back.
 */
const common = require('./t3-replies-common');
const { BOX } = require('../helper/stand-in-turns/claude-shell-box');

/* Each theme as the setting names it, its kind and the name VS Code shows for it. */
const THEMES = Object.freeze([['Dark 2026', 'dark', 'Dark 2026'], ['Light 2026', 'light', 'Light 2026'],
  ['Default High Contrast', 'high-contrast', 'Dark High Contrast'], ['Default High Contrast Light', 'high-contrast-light', 'Light High Contrast'],
  ['Default Dark Modern', 'dark', 'Dark Modern']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
/* How much closer a one-row command's output is to it than a longer command's: the line's 1px and 6px. */
const CLOSER = 7;

/* In the page: the theme's kind, the colours the panel's formulas give from the theme's (want), and for each open shell
   call's box its command, whether its input row is marked one row, its edge, the line over its output, that row's top
   margin and how far the output's first line is under the command's last; each colour [r, g, b, a] (0..255, a 0..1). */
function readBox() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  /* The box of the first or last character of what `row` shows, but its label and buttons. */
  const charBox = (row, last) => {
    const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('button, [hidden], .tool-row-label') || !n.textContent.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const ns = [];
    while (w.nextNode()) ns.push(w.currentNode);
    if (!ns.length) return null;
    const n = last ? ns[ns.length - 1] : ns[0];
    const i = last ? n.textContent.trimEnd().length - 1 : n.textContent.search(/\S/);
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + 1);
    return r.getBoundingClientRect();
  };
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast-light') ? 'high-contrast-light' : body.contains('vscode-high-contrast') ? 'high-contrast'
    : body.contains('vscode-light') ? 'light' : 'dark';
  const hc = kind.startsWith('high-contrast');
  const root = getComputedStyle(document.documentElement);
  const v = (n) => root.getPropertyValue(n).trim();
  const fg = v('--vscode-foreground');
  /* The panel's page background: the editor's in a tab, the side bar's in the side bar. */
  const bg = document.documentElement.dataset.place === 'tab' ? v('--vscode-editor-background') : v('--vscode-sideBar-background');
  const primary = kind === 'dark' ? `oklab(from ${fg} max(l, clamp(0, (l - .45) * 1000, .79)) a b)`
    : kind === 'light' ? `oklab(from ${fg} min(l, max(.5, (l - .73) * 1000)) a b)` : fg;
  const want = {
    edge: hc ? resolve(v('--vscode-contrastBorder')) : kind === 'light' ? resolve(`color-mix(in srgb, ${primary} 11%, transparent)`)
      : resolve(`oklab(from ${bg} .32 a b / clamp(0, (.2 - l) * 99, 1))`),
    line: hc ? resolve(v('--vscode-contrastBorder')) : resolve(`color-mix(in srgb, ${primary} 14%, transparent)`),
  };
  const boxes = [...document.querySelectorAll('#log .tool.cc-shell.open')].filter(shown).map((row) => {
    const box = row.querySelector(':scope > .tool-body');
    const inRow = row.querySelector('.tool-in');
    const outRow = row.querySelector('.tool-out');
    const b = getComputedStyle(box);
    const o = shown(outRow) ? getComputedStyle(outRow) : null;
    const last = shown(inRow) ? charBox(inRow, true) : null;
    const first = shown(outRow) ? charBox(outRow, false) : null;
    return {
      command: (row.querySelector('.tool-in pre') || {}).textContent || '', oneRow: !!inRow && inRow.classList.contains('one-row'),
      edge: ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({ width: parseFloat(b[`border${s}Width`]), style: b[`border${s}Style`], color: rgba(b[`border${s}Color`]) })),
      line: o && { width: o.borderTopStyle === 'none' ? 0 : parseFloat(o.borderTopWidth), style: o.borderTopStyle, color: rgba(o.borderTopColor) },
      margin: o ? parseFloat(o.marginTop) : null, printed: shown(outRow) ? outRow.textContent.trim() : '',
      gap: last && first ? r2(first.top - last.bottom) : null,
    };
  });
  probe.remove();
  return { kind, theme: document.body.dataset.vscodeThemeName || '', place: document.documentElement.dataset.place || '', bg, fg, want, boxes, dpr: window.devicePixelRatio };
}

/* Whether colours `a` and `b` are the same within one of a channel and .01 of alpha. */
function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}
const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  await theme('Dark 2026');
  const c = await common.open(t, 'shell-box');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await c.send('[turn:claude-shell-box] Run the four commands.');
    const ended = await c.ended(BOX.done);
    check(!!ended, 'the turn of four commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of four commands');
    if (!ended) return;

    for (const [themeName, tag, name] of THEMES) {
      await theme(themeName);
      await c.again();
      /* The page once VS Code has given it the theme, with each command's box open on its output. */
      const v = await until(async () => {
        const x = await c.f.evaluate(readBox).catch(() => null);
        return x && x.kind === tag && x.theme === name && x.boxes.length === BOX.calls.length && x.boxes.every((b) => b.printed) ? x : null;
      }, 20000, 200) || await c.f.evaluate(readBox).catch(() => null);
      if (!check(!!v && v.kind === tag && v.theme === name && v.boxes.length === BOX.calls.length, `${name}: the four commands' boxes are open on what they printed`, v)) continue;
      const hc = tag.startsWith('high-contrast');
      /* What a 1px edge reads as: Chromium draws it at least one device pixel wide, so in a window zoomed out (the
         runner's small macOS screen, level -2) it reads wider than 1px. */
      const hair = Math.max(1, Math.floor(v.dpr + 1e-6)) / v.dpr;
      const boxOf = (key) => v.boxes.find((b) => b.command === BOX.calls.find((x) => x.key === key).command) || null;

      // SB1. The box's edge: 1px all round, in the colour the panel's formula gives for the theme.
      for (const call1 of BOX.calls) {
        const b = boxOf(call1.key);
        check(!!b && b.edge.every((e) => near(e.width, hair) && e.style === 'solid' && same(e.color, v.want.edge)),
          `${name}: the box of "${call1.command.replace(/\n/g, '\\n')}" has a 1px edge in the panel's colour for it`, b && { edge: b.edge, want: v.want.edge, bg: v.bg, hair });
      }
      if (themeName === 'Dark 2026') check(v.want.edge[3] > 0.99, 'Dark 2026: the edge shows, its editor being darker than .2', { want: v.want.edge, bg: v.bg });
      else if (themeName === 'Light 2026') check(v.want.edge[3] > 0.05 && v.want.edge[3] < 0.2, 'Light 2026: the edge is the faint hairline', v.want.edge);
      else if (name === 'Dark Modern') check(v.want.edge[3] === 0, 'Dark Modern: no edge is seen, its editor being lighter than .2', { want: v.want.edge, bg: v.bg });

      // SB2. The line over the output: none under a command of one row outside a high contrast theme, there 6px higher.
      for (const call1 of BOX.calls) {
        const b = boxOf(call1.key);
        if (!b) continue;
        const words = call1.command.replace(/\n/g, '\\n');
        check(b.oneRow === call1.oneRow, `${name}: the command "${words}" is ${call1.oneRow ? '' : 'not '}marked as one row (${call1.command.length} characters${call1.command.includes('\n') ? ', two lines' : ''})`, b.oneRow);
        if (call1.oneRow && !hc) {
          check(b.line.width === 0 && near(b.margin, -6), `${name}: under "${words}" no line parts it from its output, which starts 6px higher`, { line: b.line, margin: b.margin });
        } else {
          check(near(b.line.width, hair) && b.line.style === 'solid' && same(b.line.color, v.want.line) && near(b.margin, 0),
            `${name}: under "${words}" a 1px line in the panel's colour for it parts it from its output`, { line: b.line, want: v.want.line, margin: b.margin, hair });
        }
      }
      const longer = boxOf('longer');
      const lines = boxOf('lines');
      check(!!longer && !!lines && near(longer.gap, lines.gap), `${name}: a long command's output is as far under it as a two-line command's`, { longer: longer && longer.gap, lines: lines && lines.gap });
      for (const key of ['short', 'forty']) {
        const b = boxOf(key);
        const gap = longer ? longer.gap - (hc ? 0 : CLOSER) : null;
        check(!!b && near(b.gap, gap), `${name}: the output of "${b ? b.command : key}" is ${hc ? 'as far under it as' : `${CLOSER}px closer to it than`} a long command's`, { gap: b && b.gap, want: gap });
      }

      const shots = { 'Dark 2026': 'claude-shell-box-01-dark', 'Light 2026': 'claude-shell-box-02-light', 'Default High Contrast': 'claude-shell-box-03-high-contrast',
        'Default High Contrast Light': 'claude-shell-box-04-high-contrast-light', 'Default Dark Modern': 'claude-shell-box-05-dark-modern' };
      const edge = themeName === 'Dark 2026' ? 'a thin grey edge round each box, a little lighter than the page'
        : themeName === 'Light 2026' ? 'a faint grey hairline round each box' : hc ? 'an edge in the theme\'s contrast colour round each box' : 'no edge to be seen round the boxes, only their faint fill';
      const parted = hc ? 'In each box a line in the contrast colour between the command and its output, under the short commands too.'
        : 'In the boxes of "ls src" and of the 40-character "ls -la src && echo "src has been listed"" the output follows the command with no line between them; in the boxes of the 41-character "ls -la src && echo "all of src is listed"" and of "echo one" / "echo two" a faint line parts the command from its output.';
      const not = hc ? 'a box with no line over its output' : 'a line under "ls src", nor a box with no line under "echo one" / "echo two"';
      const which = shots[themeName];
      const opts = { features: ['claude-shell-box'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with four Bash rows, each open on one box: ${edge}. ${parted} Not: ${not}.` };
      if (which === 'claude-shell-box-01-dark') await shot('claude-shell-box-01-dark', opts);
      else if (which === 'claude-shell-box-02-light') await shot('claude-shell-box-02-light', opts);
      else if (which === 'claude-shell-box-03-high-contrast') await shot('claude-shell-box-03-high-contrast', opts);
      else if (which === 'claude-shell-box-04-high-contrast-light') await shot('claude-shell-box-04-high-contrast-light', opts);
      else await shot('claude-shell-box-05-dark-modern', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBox };
