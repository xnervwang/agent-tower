// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ink of a Claude Code shell call's command on its row, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/claude-stand-in.js, its turn without a tag: a Bash call of `ls src` with no request card;
 * chat/media/claude-row-look.css). The Claude Code panel draws a Bash row's command in its reading ink, worked out from
 * the theme's text colour:
 *
 *   dark theme       the text colour at a lightness of at least .79 (when it is over .45), then .07 lighter up to .9
 *   light theme      the text colour at a lightness of at most .5 (when it is under .73), then .04 darker down to .24
 *   high contrast    the text colour itself
 *
 * The command's drawn colour is compared with the one that formula gives from the page's text colour, worked out in
 * the page apart from the page's CSS: a channel off by one at most. The "$ " before it keeps a colour of its own and
 * what the command printed the colour its box passes down. Dark 2026's text is lighter than .79, so the lift to .79 is read with
 * its text colour set to GREY, which is darker; the checks ask that the dark ones be lighter than the text colour, so
 * that they do not pass on a command drawn in the text colour. Read in Dark 2026 with and without GREY, in Light 2026
 * and in both high contrast themes; the theme, the colour customizations and the tab are put back.
 */
const common = require('./t3-replies-common');
const { TURN } = require('../helper/claude-stand-in');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* Dark 2026's text colour while the lift to .79 is read: a grey at a lightness of about .63. */
const GREY = '#8a8a8a';
const ASK = 'Show me the three calls.';

/* In the page: the theme's kind and text colour, and for the open shell call's row its command's colour, the colour
   the panel's formula gives from the text colour (want), its "$ " and that sign's colour, and what the command printed
   with its colour next to the colour its box passes down; each colour [r, g, b, a] (0..255, a 0..1). Null while no
   shell row shows its command. */
function readInk() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].find(shown);
  const box = row && row.querySelector(':scope > .tool-body');
  const pre = row && row.querySelector('.tool-in pre');
  const out = row && row.querySelector('.tool-out pre');
  if (!shown(pre)) { probe.remove(); return null; }
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast-light') ? 'high-contrast-light' : body.contains('vscode-high-contrast') ? 'high-contrast'
    : body.contains('vscode-light') ? 'light' : 'dark';
  const fgText = getComputedStyle(document.body).getPropertyValue('--vscode-foreground').trim();
  const formula = kind === 'dark' ? `oklab(from oklab(from ${fgText} max(l, clamp(0, (l - .45) * 1000, .79)) a b) max(l, min(l + .07, .9)) a b / 1)`
    : kind === 'light' ? `oklab(from oklab(from ${fgText} min(l, max(.5, (l - .73) * 1000)) a b) min(l, max(l - .04, .24)) a b / 1)` : fgText;
  const sign = getComputedStyle(pre, '::before');
  const got = {
    kind, theme: document.body.dataset.vscodeThemeId || '', fg: rgba(fgText || 'transparent'), command: pre.textContent.trim(),
    color: rgba(getComputedStyle(pre).color), want: resolve(formula),
    sign: sign.content, signColor: rgba(sign.color),
    printed: shown(out) ? out.textContent.trim().slice(0, 60) : '', printedColor: shown(out) ? rgba(getComputedStyle(out).color) : null,
    boxColor: box ? rgba(getComputedStyle(box).color) : null,
  };
  probe.remove();
  return got;
}

/* Whether colours `a` and `b` are the same within one of a channel and .01 of alpha. */
function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}
/* A colour written as #rrggbb, as [r, g, b, 1]. */
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
/* Whether colour `a` is lighter than `b` in each of its channels. */
const lighter = (a, b) => !!a && !!b && a.slice(0, 3).every((x, i) => x > b[i]);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const customWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorCustomizations").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  const custom = (value) => call('await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', value);
  let grey = false;
  /* Dark 2026's text colour GREY, or the theme's own. */
  const tint = async (on) => {
    const was = customWas && typeof customWas === 'object' ? customWas : {};
    await custom(on ? { ...was, '[Dark 2026]': { ...(was['[Dark 2026]'] || {}), foreground: GREY } } : customWas === undefined ? null : customWas);
    grey = on;
  };
  await tint(false);
  await theme('Dark 2026');
  const c = await common.open(t, 'shell-ink');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  /* What readInk() reads once the page is drawn in theme kind `tag`, with GREY as its text colour when `wantGrey`. */
  const readIn = async (tag, wantGrey) => {
    const read = () => c.f.evaluate(readInk);
    return (await until(async () => {
      const v = await read().catch(() => null);
      return v && v.kind === tag && same(v.fg, hex(GREY)) === wantGrey ? v : null;
    }, 20000, 300)) || read().catch(() => null);
  };
  try {
    await c.send(ASK);
    const ended = await c.ended(TURN.closing);
    check(!!ended, "the stand-in's turn with its Bash call ends", ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the turn with its Bash call');
    if (!ended) return;

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      const v = await readIn(tag, false);
      if (!check(!!v && v.command === TURN.bash.command, `${themeName}: the Bash row is open on its command, ${TURN.bash.command}`, v)) continue;
      check(same(v.color, v.want), `${themeName}: the command is drawn in the panel's reading ink worked out from the text colour`, { color: v.color, want: v.want, fg: v.fg });
      if (tag === 'dark') check(lighter(v.color, v.fg), `${themeName}: the command is lighter than the text colour, as its reading ink is`, { color: v.color, fg: v.fg });
      else if (tag.startsWith('high-contrast')) check(same(v.color, v.fg), `${themeName}: the command is in the text colour itself`, { color: v.color, fg: v.fg });
      check(/^"\$ "$/.test(v.sign) && !same(v.signColor, v.color), `${themeName}: the "$ " before it keeps a colour of its own, not the command's ink`, { sign: v.sign, color: v.signColor, command: v.color });
      check(v.printed === TURN.bash.output && same(v.printedColor, v.boxColor), `${themeName}: what it printed keeps the colour its box passes down`, { printed: v.printed, color: v.printedColor, box: v.boxColor });
      const opts = { features: ['claude-shell-ink'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${themeName}. The row "Bash ${TURN.bash.description}" is open on one box: a ${tag.startsWith('high-contrast') ? 'dim' : 'grey'} "$ " and after it "${TURN.bash.command}" ${tag === 'dark' ? 'a little brighter than the reply text above it' : 'in the colour of the reply text above it'}, then under a thin line what it printed, "${TURN.bash.output}". Not: the command as dim as the "$ ", nor ${tag === 'dark' ? 'the command the same grey as the reply text' : 'the command lighter than the reply text'}.` };
      if (tag === 'dark') await shot('claude-shell-ink-01-dark', opts);
      else if (tag === 'light') await shot('claude-shell-ink-03-light', opts);
      else if (tag === 'high-contrast') await shot('claude-shell-ink-04-high-contrast', opts);
      else await shot('claude-shell-ink-05-high-contrast-light', opts);

      if (tag !== 'dark') continue;
      await tint(true);
      const g = await readIn('dark', true);
      check(!!g && same(g.color, g.want), `${themeName} with the text colour ${GREY}: the command is drawn in the reading ink, the text colour lifted to a lightness of .79 and then .07 lighter`,
        g && { color: g.color, want: g.want, fg: g.fg });
      check(!!g && lighter(g.color, g.fg) && lighter(g.want, v.fg), `${themeName} with the text colour ${GREY}: the command is much lighter than that grey, lighter than Dark 2026's own text`,
        g && { color: g.color, fg: g.fg, ownText: v.fg });
      await shot('claude-shell-ink-02-dark-grey-text', { features: ['claude-shell-ink'], part: common.EDITOR,
        expect: `A Claude Code conversation in Dark 2026 with its text in a mid grey (${GREY}). The row "Bash ${TURN.bash.description}" is open on one box: a dim "$ " and after it "${TURN.bash.command}" in a light grey, clearly brighter than the mid grey reply text above it. Not: the command the same mid grey as the reply text.` });
      await tint(false);
    }
  } finally {
    if (grey) await tint(false).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readInk };
